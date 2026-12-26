"""Reading and writing the game's own file kinds: zstd (with the game's dictionaries), SARC archives, message files (MSBT)
and the resource size table (RESTBL). The game's folder is only ever read."""
import os,struct,subprocess,tempfile,shutil,sys

class BuildError(Exception): pass

# ---- zstd: the `zstandard` package (what the packed installer has), Python's own (3.14 on), else the zstd program -------
def _backend():
    try:
        import zstandard; return 'package',zstandard
    except ImportError: pass
    try:
        from compression import zstd; return 'python',zstd
    except ImportError: pass
    exe=shutil.which('zstd')
    if exe: return 'program',exe
    raise BuildError('No zstd found: pip install zstandard (or Python 3.14 or later).')
class Zstd:
    def __init__(self):
        self.kind,self.lib=_backend(); self.dicts={}; self.tmp=None; self._d={}; self._c={}
    def add(self,data):
        if data[:4]!=b'\x37\xa4\x30\xec': return
        i=int.from_bytes(data[4:8],'little'); self.dicts[i]=bytes(data)
    def _file(self,i):
        if self.tmp is None: self.tmp=tempfile.mkdtemp(prefix='bryblee_zs_')
        p=os.path.join(self.tmp,f'{i}.dict')
        if not os.path.exists(p): open(p,'wb').write(self.dicts[i])
        return p
    def close(self):
        if self.tmp: shutil.rmtree(self.tmp,ignore_errors=True); self.tmp=None
    def unpack(self,data,what='a file'):
        i=dict_id(data)
        if i and i not in self.dicts: raise BuildError(f'{what}: packed with a dictionary this game copy does not have ({i})')
        if self.kind=='package':
            z=self.lib
            if i not in self._d: self._d[i]=z.ZstdDecompressor(dict_data=z.ZstdCompressionDict(self.dicts[i])) if i else z.ZstdDecompressor()
            return self._d[i].decompressobj().decompress(data)
        if self.kind=='python':
            z=self.lib; return z.decompress(data,zstd_dict=z.ZstdDict(self.dicts[i])) if i else z.decompress(data)
        r=subprocess.run([self.lib,'-dqc']+(['-D',self._file(i)] if i else []),input=data,capture_output=True)
        if r.returncode: raise BuildError(f'{what}: {r.stderr.decode(errors="replace").strip()}')
        return r.stdout
    def pack(self,data,i=0,level=19):
        if self.kind=='package':
            z=self.lib
            if (i,level) not in self._c:
                self._c[i,level]=z.ZstdCompressor(level=level,write_content_size=True,**({'dict_data':z.ZstdCompressionDict(self.dicts[i])} if i else {}))
            return self._c[i,level].compress(data)
        if self.kind=='python':
            z=self.lib; return z.compress(data,options={z.CompressionParameter.compression_level:level,z.CompressionParameter.content_size_flag:1},**({'zstd_dict':z.ZstdDict(self.dicts[i])} if i else {}))
        # (from a file, not a pipe: zstd then writes the size into the frame, as every file of the game has it)
        d=tempfile.mkdtemp(prefix='bryblee_zc_')
        try:
            a,b=os.path.join(d,'a'),os.path.join(d,'b'); open(a,'wb').write(data)
            subprocess.run([self.lib,'-qf',f'-{level}','--content-size']+(['-D',self._file(i)] if i else [])+[a,'-o',b],check=True)
            return open(b,'rb').read()
        finally: shutil.rmtree(d,ignore_errors=True)
def dict_id(b):
    if b[:4]!=b'\x28\xb5\x2f\xfd': raise BuildError('not a zstd file')
    f=b[4]&3; pos=5+(0 if (b[4]>>5)&1 else 1); return 0 if f==0 else int.from_bytes(b[pos:pos+{1:1,2:2,3:4}[f]],'little')

INDEX='longshot_romfs.idx'
class Folder:
    """The game's files unpacked in a folder."""
    def __init__(self,root): self.root=root
    def path(self,rel): return os.path.join(self.root,*rel.split('/'))
    def has(self,rel): return os.path.isfile(self.path(rel))
    def get(self,rel):
        with open(self.path(rel),'rb') as f: return f.read()
class Package:
    """The game's files where Longshot reads them: inside the player's .nup, by the index Longshot's builder left in the
    game folder it built (its format: Longshot, builder/crates/game-files/src/romfs.rs, version 1)."""
    def __init__(self,index,z):
        b=open(index,'rb').read(); self.z=z
        if b[:4]!=b'LSRI' or struct.unpack_from('<I',b,4)[0]!=1: raise BuildError(f'{index}: an index of a Longshot this program does not know yet')
        n,=struct.unpack_from('<I',b,8); size,=struct.unpack_from('<Q',b,0x10); toc=b[0x18:0x38]; pl,=struct.unpack_from('<I',b,0x38); self.nup=b[0x40:0x40+pl].decode()
        at=0x40+(pl+7)//8*8; names=at+32*n; self.files={}
        for off,sz,st,no,nl,codec,_ in struct.iter_unpack('<QQQIHBB',b[at:names]): self.files[b[names+no:names+no+nl]]=(off,sz,st,codec)
        self.nup=os.environ.get('BRYBLEE_NUP',self.nup)
        try: self.f=open(self.nup,'rb',buffering=0)
        except OSError: raise BuildError(f'Your copy of the game is not where Longshot was built from ({self.nup}). Put it back there, or build Longshot again from where it is now.')
        if self.f.seek(0,2)!=size or self._at(0x18,32)!=toc: raise BuildError(f'{self.nup} is not the copy Longshot was built from. Build Longshot again, then this.')
    def _at(self,o,n):
        self.f.seek(o); out=bytearray()
        while len(out)<n:
            p=self.f.read(n-len(out))
            if not p: raise BuildError(f'{self.nup}: could not be read (at {o})')
            out+=p
        return bytes(out)
    def has(self,rel): return rel.encode() in self.files
    def get(self,rel):
        if rel.encode() not in self.files: raise FileNotFoundError(rel)
        off,size,stored,codec=self.files[rel.encode()]; b=self._at(off,stored if codec else size)
        if codec: b=self.z.unpack(b,rel)
        if len(b)!=size: raise BuildError(f'{rel}: damaged in {self.nup}')
        return b
class Game:
    """The player's own game, read only: `root` is its romfs folder, a dump folder with romfs/ in it, or a game folder
    Longshot built (whose index says where in the .nup each file is)."""
    def __init__(self,root):
        self.root=root; self.z=Zstd(); self._packs={}; self._order=[]
        i=root if os.path.basename(root)==INDEX else next((q for q in (os.path.join(root,INDEX),os.path.join(root,'data',INDEX)) if os.path.exists(q)),os.path.join(root,INDEX))
        for r in (root,os.path.join(root,'romfs')):
            if os.path.exists(os.path.join(r,'Pack','ZsDic.pack.zs')): self.src=Folder(r); break
        else:
            if not os.path.exists(i): raise BuildError(f'{root}: no game files found here (neither Pack/ZsDic.pack.zs nor {INDEX}).')
            self.src=Package(i,self.z)
        for d in sarc(self.z.unpack(self.src.get('Pack/ZsDic.pack.zs'))).values(): self.z.add(d)
    def has(self,rel): return self.src.has(rel)
    def packed(self,rel):
        try: return self.src.get(rel)
        except FileNotFoundError: raise BuildError(f'This copy of the game has no {rel}')
    def read(self,rel): b=self.packed(rel); return self.z.unpack(b,rel) if rel.endswith('.zs') else b
    def pack(self,rel):
        """An archive's files, the last few kept."""
        if rel not in self._packs:
            self._packs[rel]=sarc(self.read(rel)); self._order.append(rel)
            if len(self._order)>48: self._packs.pop(self._order.pop(0))
        return self._packs[rel]
    def member(self,rel,name):
        s=self.pack(rel)
        if name not in s: raise BuildError(f'{rel}: no {name} in this copy of the game')
        return s[name]

def sarc(b):
    b=bytes(b); o=0x14; n=struct.unpack_from('<H',b,o+6)[0]; o+=12; names=o+16*n+8; base=struct.unpack_from('<I',b,12)[0]; out={}
    for i in range(n):
        _,a,s,e=struct.unpack_from('<IIII',b,o+16*i); p=names+(a&0xffff)*4; out[b[p:b.index(b'\0',p)].decode()]=b[base+s:base+e]
    return out
def sarc_build(files,align=8):
    def h(name):
        r=0
        for c in name.encode(): r=(r*0x65+c)&0xffffffff
        return r
    names=sorted(files,key=h); sfnt=bytearray(b'SFNT'+struct.pack('<HH',8,0)); at={}
    for n in names:
        at[n]=(len(sfnt)-8)//4; sfnt+=n.encode()+b'\0'
        while len(sfnt)%4: sfnt.append(0)
    data=bytearray(); spans=[]
    for n in names:
        while len(data)%align: data.append(0)
        s=len(data); data+=files[n]; spans.append((s,len(data)))
    sfat=bytearray(b'SFAT'+struct.pack('<HHI',12,len(names),0x65))
    for n,(s,e) in zip(names,spans): sfat+=struct.pack('<IIII',h(n),0x01000000|at[n],s,e)
    head=0x14+len(sfat)+len(sfnt); base=(head+align-1)//align*align
    body=bytes(sfat)+bytes(sfnt)+b'\0'*(base-head)+bytes(data)
    return b'SARC'+struct.pack('<HHIIHH',0x14,0xFEFF,0x14+len(body),base,0x100,0)+body

def msbt_load(buf):
    E='>' if buf[8:10]==b'\xfe\xff' else '<'; secs=[]; i=0x20; order=[]
    while i<len(buf):
        tag=buf[i:i+4]; sz=struct.unpack_from(E+'I',buf,i+4)[0]; secs.append((tag,buf[i+16:i+16+sz])); order.append(tag); i+=16+((sz+15)//16)*16
    S=dict(secs)
    if not set(S)<={b'LBL1',b'TXT2'}: raise BuildError(f'a message file with sections not known here: {order}')
    d=S[b'LBL1']; groups=struct.unpack_from(E+'I',d,0)[0]; labs={}
    for k in range(groups):
        n,p=struct.unpack_from(E+'II',d,4+8*k)
        for _ in range(n): L=d[p]; labs[struct.unpack_from(E+'I',d,p+1+L)[0]]=d[p+1:p+1+L].decode(); p+=1+L+4
    t=S[b'TXT2']; c=struct.unpack_from(E+'I',t,0)[0]; offs=[struct.unpack_from(E+'I',t,4+4*k)[0] for k in range(c)]+[len(t)]
    return {'E':E,'header':buf[:0x20],'groups':groups,'order':order,'msgs':[(labs[k],t[offs[k]:offs[k+1]]) for k in range(c)]}
def msbt_build(m):
    E=m['E']; msgs=m['msgs']; G=m['groups']
    def lh(s):
        h=0
        for ch in s.encode(): h=(h*0x492+ch)&0xffffffff
        return h%G
    slots=[[] for _ in range(G)]
    for i,(lab,_) in enumerate(msgs): slots[lh(lab)].append((lab,i))
    head=bytearray(struct.pack(E+'I',G)); body=bytearray(); base=4+8*G
    for sl in slots:
        head+=struct.pack(E+'II',len(sl),base+len(body))
        for lab,i in sl: lb=lab.encode(); body+=bytes([len(lb)])+lb+struct.pack(E+'I',i)
    lbl=bytes(head+body); n=len(msgs); at=4+4*n; tb=bytearray(struct.pack(E+'I',n)); data=bytearray()
    for _,raw in msgs: tb+=struct.pack(E+'I',at+len(data)); data+=raw
    txt=bytes(tb+data); out=bytearray(m['header'])
    for tag in m['order']:
        sec={b'LBL1':lbl,b'TXT2':txt}[tag]; out+=tag+struct.pack(E+'I',len(sec))+b'\0'*8+sec
        while len(out)%16: out.append(0xab)
    struct.pack_into(E+'I',out,0x12,len(out)); struct.pack_into(E+'H',out,0x0e,len(m['order'])); return bytes(out)

def rstbl_load(b):
    if b[:6]!=b'RESTBL': raise BuildError('not a resource size table')
    ver,slen,nc,nn=struct.unpack_from('<IIII',b,6); o=22; crc={}; names={}
    for i in range(nc): h,s=struct.unpack_from('<II',b,o+8*i); crc[h]=s
    o+=8*nc
    for i in range(nn): names[b[o:o+slen].split(b'\0')[0].decode()]=struct.unpack_from('<I',b,o+slen)[0]; o+=slen+4
    return {'ver':ver,'slen':slen,'crc':crc,'names':names}
def rstbl_build(t):
    out=bytearray(b'RESTBL'+struct.pack('<IIII',t['ver'],t['slen'],len(t['crc']),len(t['names'])))
    for h in sorted(t['crc']): out+=struct.pack('<II',h,t['crc'][h])
    for n in sorted(t['names']): out+=n.encode().ljust(t['slen'],b'\0')+struct.pack('<I',t['names'][n])
    return bytes(out)
