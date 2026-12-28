"""The keys of an actor's effect link (ELink2): what actors.emitEffect can ask of its stand-in. Read-only; game data.
usage: keys.py <game romfs> <effect user> [...]     (the user: ActorInfo's ELinkUserName)"""
import os,sys,struct,zlib
sys.path[:0]=[os.path.expanduser(os.path.dirname(os.path.abspath(__file__))+'/../../from-3.0/work/Souls-staging/tools')]
import gamefs
def table(b):
    u=lambda o:struct.unpack_from('<I',b,o)[0]; q=lambda o:struct.unpack_from('<Q',b,o)[0]
    n=u(0x48); hs=[u(0x60+4*i) for i in range(n)]; at=(0x60+4*n+7)&~7; return {h:q(at+8*i) for i,h in enumerate(hs)}
def keys(b,users,st,name):
    u=lambda o:struct.unpack_from('<I',b,o)[0]; o=users.get(zlib.crc32(name.encode()))
    if o is None: return None
    s=lambda x:b[st+x:b.index(b'\0',st+x)].decode('utf8','replace')
    nl,nc=u(o+4),u(o+8)
    # the sorted index (a permutation of 0..nc-1), then the entries, 48 bytes each, the key's name first
    for q in range(o+0x30,o+0x30+8*nl+0x40,2):
        if sorted(struct.unpack_from('<%dH'%nc,b,q))==list(range(nc)): break
    else: return ['?']
    e=(q+2*nc+3)&~3
    return [s(u(e+48*i)) for i in range(nc)]
if __name__=='__main__':
    fs=gamefs.RomFS(sys.argv[1]); b=fs.read('ELink2','elink2.Product.110.belnk.zs'); us=table(b)
    st=struct.unpack_from('<I',b,0x58)[0]
    for n in sys.argv[2:]: print(n,keys(b,us,st,n))
