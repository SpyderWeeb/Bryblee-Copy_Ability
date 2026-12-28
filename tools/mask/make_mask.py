"""A mask of Bryblee's own as the game's files: Model/<slot>.<slot>.bfres.zs (BFRES 10.4) and its five BNTX textures,
or its _Shop model (what Link holds up when he gets it and shops show: no hair bones) and its two menu icons.
The model is the game's own Zora mask (its material and shader) with the mesh, the bones and the texture names replaced; so what
this writes is made from the player's game: never commit or share it. The mask's own source (source/<id>.npz) is Bryblee's.
usage: make_mask.py <game romfs> <source/<id>.npz> <out romfs> [<source/<id>_icon.npz>]"""
import sys,os,struct,subprocess
import numpy as np
H=os.path.expanduser('~'); sys.path[:0]=[H+'/rel',os.path.dirname(os.path.abspath(__file__))+'/../../../from-3.0/work/Souls-staging/tools']
import gamefs,bfres
GAME,SRC,OUT=sys.argv[1:4]; ICON=sys.argv[4] if len(sys.argv)>4 else None; SLOT='Armor_Child_Mask_Zora'; fs=gamefs.RomFS(GAME); P=struct.pack_into; U=struct.unpack_from
def rd(rel): return subprocess.run(['zstd','-dqc','-D',fs.dict_for(rel),os.path.join(GAME,rel)],capture_output=True,check=True).stdout
def wr(rel,b):   # (packed as the game's own such file is, its unpacked size said in the frame: the game refuses one that does not say it)
    like=rel if fs.exists(*rel.split('/')) else f'Tex/Mt_Mask_{SLOT}_Rgh.bntx.zs'; p=os.path.join(OUT,rel); fs.compress(bytes(b),rel,p,like=like); print('  ',rel,len(b),'->',os.path.getsize(p))
up=lambda v,a:(v+a-1)//a*a
# ---- what the writer adds goes to the file's end, after the mesh's buffers; the game's own files have all of it before them
def forward(b):
    F=bfres.Fres(b); b0=U('<Q',b,U('<Q',b,0xB0)[0]+8)[0]; te=U('<Q',b,F.u64(F.u64(F.model().off+0x28)+0x18)+8)[0]+0x120; rl=F.rlt_off; T=b[te:rl]; G=up(len(T),0x1000); nr=te+G
    mv=lambda v:v if v<b0 else v+G if v<te else v-te+b0 if v<rl else v-rl+nr
    n=bytearray(b[:b0]+T.ljust(G,b'\0')+b[b0:te]); locs=[l for _,l in F.pointers()]; assert len(n)==nr
    for l in locs: v=U('<Q',b,l)[0]; P('<Q',n,mv(l),mv(v)) if v else None
    t=bytearray(b[rl:]); ns=U('<I',t,8)[0]; P('<I',t,4,nr); ne=0
    for i in range(ns): o=0x10+i*0x18; ps,sz,f0,c=U('<IIII',t,o+8); P('<II',t,o+8,mv(ps),b0+len(T) if i==0 else sz); ne+=c
    for i in range(ne): o=0x10+ns*0x18+8*i; P('<I',t,o,mv(U('<I',t,o)[0]))
    n+=t; P('<II',n,0x18,nr,len(n)); P('<I',n,F.str_block+8,nr-F.str_block); n=bytes(n); N=bfres.Fres(n); assert sorted(mv(l) for l in locs)==sorted(l for _,l in N.pointers()) and N.check()
    ob=U('<Q',n,N.u64(N.model().skl+0x10)-0 if False else N.model().skl+0x10)[0]; assert ob<b0+G<=U('<Q',n,U('<Q',n,0xB0)[0]+8)[0] and n[b0+G:nr-0x120]==b[b0:te-0x120]
    return n
s=np.load(SRC)
def model(shop):
    rel=f'Model/{SLOT}.{SLOT}{"_Shop" if shop else ""}.bfres.zs'; raw=bytearray(rd(rel)); T0=bfres.Fres(bytes(raw)); m0=T0.model(); hd=len(m0.bones)-1; assert m0.bones[hd].name==('Skl_Root' if shop else 'Head_2') and m0.smooth_count==0 and m0.rigid_count==1
    Rw=np.array(bfres.world_matrices(m0.bones)[hd].r); Tw=np.array(bfres.world_matrices(m0.bones)[hd].t); assert np.abs(Tw).max()<1e-4
    # ---- vertices: each in its own bone's frame (every hair bone rests turned as Head_2 is)
    b=s['b'].astype(int)*(not shop); p=(s['p']-s['W'][b])@Rw; n=s['n']@Rw; f=s['f']; N=len(p); assert N<65536
    uv=np.clip(s['t'],0,1); e1=s['p'][f[:,1]]-s['p'][f[:,0]]; e2=s['p'][f[:,2]]-s['p'][f[:,0]]; d1=s['t'][f[:,1]]-s['t'][f[:,0]]; d2=s['t'][f[:,2]]-s['t'][f[:,0]]; det=d1[:,0]*d2[:,1]-d2[:,0]*d1[:,1]; ok=np.abs(det)>1e-12; tf=np.zeros_like(e1); tf[ok]=(e1[ok]*d2[ok,1:2]-e2[ok]*d1[ok,1:2])/det[ok,None]
    t=np.zeros_like(p)
    for k in range(3): np.add.at(t,f[:,k],tf)
    t=t-s['n']*(t*s['n']).sum(1,keepdims=True); L=np.linalg.norm(t,axis=1); alt=np.cross(s['n'],[0,1,.01]); t[L<1e-6]=alt[L<1e-6]; t/=np.maximum(np.linalg.norm(t,axis=1,keepdims=True),1e-9); t=t@Rw
    def snorm(v,w): q=np.round(np.clip(v,-1,1)*511).astype(np.int64)&0x3FF; return (q[:,0]|q[:,1]<<10|q[:,2]<<20|(w&3)<<30).astype('<u4')
    vt=np.zeros(N,np.dtype([('p','<f4',3),('n','<u4'),('t','<u4'),('u','<u2',2),('i','u1'),('x','u1',3)])); vt['p']=p; vt['n']=snorm(n,0); vt['t']=snorm(t,1); vt['u']=np.round(uv*65535); vt['i']=b; assert vt.itemsize==28
    idx=f.astype('<u2').tobytes(); vb=vt.tobytes()
    # ---- the file again with buffers of the new size
    bi=U('<Q',raw,0xB0)[0]; b0=U('<Q',raw,bi+8)[0]; bz=U('<I',raw,bi+4)[0]; mp=b0+bz; rlt=U('<I',raw,0x18)[0]; assert mp+0x120==rlt
    isz=up(len(idx),0x100); tot=up(isz+len(vb),0x1000); buf=(idx.ljust(isz,b'\0')+vb).ljust(tot,b'\0'); dl=tot-bz; tail=bytearray(raw[rlt:]); new=raw[:b0]+buf+raw[mp:rlt]
    for si,loc in T0.pointers():
        v=U('<Q',raw,loc)[0]
        if v>=mp: assert loc<b0; P('<Q',new,loc,v+dl)
    P('<I',new,bi+4,tot); nr=rlt+dl; P('<I',tail,4,nr)
    for i,(pos,size) in enumerate(((None,None),(b0,isz),(b0+isz,tot-isz),(mp+dl,None),(mp+dl,None),(nr,None))):
        o=0x10+i*0x18
        if pos is not None: P('<I',tail,o+8,pos)
        if size is not None: P('<I',tail,o+12,size)
    new+=tail; P('<II',new,0x18,nr,len(new)); P('<I',new,T0.str_block+8,nr-T0.str_block)
    F=bfres.Fres(bytes(new)); m=F.model(); d=F.data; fm=m.off; fv=F.u64(fm+0x20); sh=F.u64(fm+0x28)
    P('<I',d,F.u64(fv+0x30),len(vb)); P('<I',d,fv+0x48,isz); P('<I',d,fv+0x50,N); mesh=F.u64(sh+0x18)
    for k in range(3):   # (its three distances: the one mesh for all, as it is small)
        o=mesh+k*0x38; P('<I',d,F.u64(o),0); P('<I',d,F.u64(o)+4,len(f)*3); P('<I',d,F.u64(o+0x18),len(idx)); P('<I',d,o+0x20,0); P('<II',d,o+0x2C,len(f)*3,0)
    # What the game sees or skips it by. The box: of the vertices as stored, each in its own bone's space. The spheres: ONE FOR EACH
    # bone the shape uses, round that bone's vertices in that bone's space (all 1,426 of the game's shapes that were read have it so)
    if shop: bx,ball=[0,0,0,.45,.45,.45],[(0,0,0,.65)]
    else:
        lo,hi=p.min(0),p.max(0); bx=[*(lo+hi)/2,*(hi-lo)/2]; ball=[]
        for q in range(len(s['W'])):
            v=p[b==q]; c=(v.min(0)+v.max(0))/2 if len(v) else np.zeros(3); ball.append((*c,float(np.linalg.norm(v-c,axis=1).max())*1.05 if len(v) else .01))
    for k in range(6): P('<6f',d,F.u64(sh+0x38)+24*k,*bx)
    if len(ball)>1: P('<Q',d,sh+0x40,F.alloc(np.array(ball,'<f4').tobytes(),16))
    else: P('<4f',d,F.u64(sh+0x40),*ball[0])
    # ---- the bones: Head_2 is the mask's own, the hair's hang on it, each with a rigid matrix
    if not shop:
        bones=list(m.bones); names=[str(x) for x in s['names']]; W=s['W']@Rw; at=lambda q:hd if q==0 else len(m.bones)+q-1; ref=bones[hd]
        for q in range(1,len(W)): bones.append(bfres.Bone(names[q],at(s['par'][q]),-1,q,ref.billboard if hasattr(ref,'billboard') else -1,0x03801001,(1,1,1),(0,0,0,1),tuple(W[q]-W[s['par'][q]])))
        ptr=[m.name_ptr.get(x.name) or F.add_string(x.name) for x in bones]; arr=F.alloc(b''.join(x.pack(i,ptr[i]) for i,x in enumerate(bones))); F.add_reloc(arr,len(bones),3,8); root=F.u64(m.dict_off+16); blob=struct.pack('<Ii',0,len(bones))
        for (r_,l_,g_),key in zip(bfres.resdic_build([x.name.encode() for x in bones]),[root]+ptr): blob+=struct.pack('<iHHQ',r_,l_,g_,key)
        dic=F.alloc(blob); F.add_reloc(dic+16,len(bones)+1,1,1); rig=[hd]+list(range(hd+1,len(bones))); mb=F.alloc(struct.pack(f'<{len(rig)}H',*rig)); sb=F.alloc(struct.pack(f'<{len(rig)}H',*rig)); P('<QQQ',d,m.skl+8,dic,arr,mb); P('<3H',d,m.skl+0x38,len(bones),0,len(rig)); P('<Q',d,sh+0x20,sb); P('<H',d,sh+0x58,len(rig))
    # ---- its textures' names
    mat=F.u64(fm+0x38); ta=F.u64(mat+0x20); KIND=('Alb','Nrm','Rgh','Mtl','AO')
    for k,x in enumerate(KIND): assert F.string(F.u64(ta+8*k)).endswith('_'+x); P('<Q',d,ta+8*k,F.add_string('Bryblee_Mask_'+x))
    out=F.build(); bfres.Fres(out); S_=bfres.Fres(out); w=S_.u64(S_.u64(S_.model().off+0x28)+0x18); assert all(U('<II',out,S_.u64(w+0x38*k))==(0,len(f)*3) and U('<I',out,w+0x38*k+0x2C)[0]==len(f)*3 for k in range(3)),'a distance would not be drawn whole'; sp=S_.u64(S_.u64(S_.model().off+0x28)+0x40); nk=U('<H',out,S_.u64(S_.model().off+0x28)+0x58)[0]; B_=np.frombuffer(out[sp:sp+16*nk],'<f4').reshape(-1,4); assert nk==len(ball) and np.isfinite(B_).all() and (B_[:,3]>0).all() and all((np.linalg.norm(p[b==q]-B_[q,:3],axis=1)<=B_[q,3]).all() for q in range(nk)),'a bone has no right sphere'; print(os.path.basename(SRC)); out=out if shop else forward(out); wr(rel,out)
model(False); model(True)
# ---- textures: BC1 colour (1024, ten sizes), BC4 roughness, metal and shade (64, seven)
def tiles(w,h,bh):   # (this console's order inside 512 bytes, not the first Switch's)
    gx=up(w*8,64)//64
    while bh>1 and 1<<int(np.ceil(np.log2(max(h,1))))<bh*8: bh//=2
    y,x=np.mgrid[0:h,0:w]; xb=x*8; g=y//(8*bh)*512*bh*gx+xb//64*512*bh+y%(8*bh)//8*512; a,c=xb&63,y&7; return (g+(a>>5<<8)+(c>>2<<7)+((a>>4&1)<<6)+((c&3)<<4)+(a&15)).reshape(-1),gx*64*up(h,8*bh)
def tile(bl,w,h,bh): a,z=tiles(w,h,bh); o=np.zeros(z,np.uint8); o[(a[:,None]+np.arange(8)).reshape(-1)]=np.frombuffer(bl,np.uint8); return o.tobytes()
def untile(b,w,h,bh): a,z=tiles(w,h,bh); return np.frombuffer(b,np.uint8)[(a[:,None]+np.arange(8))].tobytes()
def blk(a): h,w=a.shape[:2]; a=np.pad(a,((0,-h%4),(0,-w%4),(0,0)),'edge'); h,w=a.shape[:2]; return a.reshape(h//4,4,w//4,4,-1).transpose(0,2,1,3,4).reshape(-1,16,a.shape[-1]).astype(float)
def bc1(a):
    B=blk(a); mean=B.mean(1,keepdims=True); D=B-mean; cv=np.einsum('nij,nik->njk',D,D); ax=np.ones((len(B),3))
    for _ in range(6): ax=np.einsum('njk,nk->nj',cv,ax)+1e-6; ax/=np.linalg.norm(ax,axis=1,keepdims=True)
    q=np.einsum('nij,nj->ni',D,ax); hi=mean[:,0]+ax*q.max(1,keepdims=True); lo=mean[:,0]+ax*q.min(1,keepdims=True); pk=lambda c:(lambda c:(np.round(c[:,0]*31/255).astype(int)<<11)|(np.round(c[:,1]*63/255).astype(int)<<5)|np.round(c[:,2]*31/255).astype(int))(np.clip(c,0,255)); c0,c1=pk(hi),pk(lo); sw=c0<c1; c0,c1=np.where(sw,c1,c0),np.where(sw,c0,c1); un=lambda c:np.stack([(c>>11)*255/31,(c>>5&63)*255/63,(c&31)*255/31],-1); A,Z=un(c0),un(c1); pal=np.stack([A,Z,(2*A+Z)/3,(A+2*Z)/3],1); sel=((B[:,:,None]-pal[:,None])**2).sum(-1).argmin(2); sel[c0==c1]=0
    return np.rec.fromarrays([c0.astype('<u2'),c1.astype('<u2'),(sel<<(2*np.arange(16))).sum(1).astype('<u4')]).tobytes()
def bc4(a):
    B=blk(a[...,None])[...,0]; hi,lo=B.max(1).round(),B.min(1).round(); pal=np.stack([hi,lo]+[((7-i)*hi+i*lo)/7 for i in range(1,7)],1); sel=np.abs(B[:,:,None]-pal[:,None]).argmin(2); sel[hi==lo]=0; bits=(sel.astype(object)<<(3*np.arange(16))).sum(1); return b''.join(struct.pack('<BB',int(h),int(l))+int(x).to_bytes(6,'little') for h,l,x in zip(hi,lo,bits))
def half(a): h,w=a.shape[:2]; return a.reshape(h//2,2,w//2,2,-1).mean((1,3)).reshape((h//2,w//2)+a.shape[2:])
FMT={'Alb':(0x1a06,(2,3,4,5)),'Nrm':(0x1a01,(2,3,4,5)),'Rgh':(0x1d01,(2,2,2,2)),'Mtl':(0x1d01,(2,2,2,2)),'AO':(0x1d01,(2,2,2,2))}
def bntx(kind,img,enc,size,mips):
    t=bytearray(rd(f'Tex/Mt_Mask_{SLOT}_Rgh.bntx.zs')); r=t.find(b'BRTI'); fmt,sw=FMT[kind]; P('<I',t,r+0x1c,fmt); t[r+0x58:r+0x5c]=bytes(sw); P('<I',t,r+0x34,4 if size>64 else 1); base=U('<Q',t,U('<Q',t,r+0x70)[0])[0]; old=U('<I',t,0x18)[0]; bh=1<<U('<I',t,r+0x34)[0]; nm=('Bryblee_Mask_'+kind).encode(); st=U('<Q',t,r+0x60)[0]; ln=U('<H',t,st)[0]; assert len(nm)<=ln; t[st:st+2+ln]=(struct.pack('<H',len(nm))+nm).ljust(2+ln,b'\0'); assert U('<I',t,0x10)[0]==st+2
    dc=t.find(b'_DIC'); 
    for i,(a,l,g_) in enumerate(bfres.resdic_build([nm])): P('<iHH',t,dc+8+16*i,a,l,g_)
    data=b''; offs=[]; a=img.astype(float)
    for k in range(mips):
        q=max(1,(size>>k)+3>>2); offs.append(base+len(data)); data+=tile(enc(a),q,q,bh).ljust(512,b'\0'); a=half(a) if a.shape[0]>1 else a
    P('<H',t,r+0x16,mips); P('<II',t,r+0x24,size,size); P('<I',t,r+0x50,len(data)); mt_=U('<Q',t,r+0x70)[0]
    for k,o in enumerate(offs): P('<Q',t,mt_+8*k,o)
    end=up(base+len(data),0x1000); rl=bytearray(t[old:]); bd=t.find(b'BRTD'); P('<Q',t,bd+8,end-bd); t=t[:base]+data.ljust(end-base,b'\0'); P('<I',rl,4,end); P('<I',rl,0x10+0x18+12,end-bd); t+=rl; P('<II',t,0x18,end,len(t)); wr(f'Tex/Bryblee_Mask_{kind}.bntx.zs',bytes(t))
sh64=lambda a:np.asarray(a,float).reshape(64,16,64,16).mean((1,3))
bntx('Alb',s['img'],bc1,1024,10); bntx('Nrm',np.tile(np.array([128.,128.,255.]),(64,64,1)),bc1,64,7); bntx('Rgh',sh64(s['rg']),bc4,64,7); bntx('Mtl',sh64(s['mt']),bc4,64,7); bntx('AO',np.full((64,64),255.),bc4,64,7)

# ---- the menu's icon and its shadow: BC3, in the game's own icon's container (the same number of bytes)
def bc3(a):
    al=blk(a[...,3:])[...,0]; rgb=a[...,:3]*1.; m=a[...,3:]>0; hi,lo=al.max(1).round(),al.min(1).round(); pal=np.stack([hi,lo]+[((7-i)*hi+i*lo)/7 for i in range(1,7)],1); sel=np.abs(al[:,:,None]-pal[:,None]).argmin(2); sel[hi==lo]=0; bits=(sel.astype(object)<<(3*np.arange(16))).sum(1)
    B=blk(rgb); M=blk(m*1.)[...,0]; w=M.sum(1,keepdims=True); mean=(B*M[...,None]).sum(1)/np.maximum(w,1); flat=np.where(M[...,None]>0,B,mean[:,None]); h=a.shape[0]+3>>2; W_=a.shape[1]+3>>2; img=flat.reshape(h,W_,4,4,3).transpose(0,2,1,3,4).reshape(h*4,W_*4,3); C=np.frombuffer(bc1(img),np.uint8).reshape(-1,8)
    return b''.join(struct.pack('<BB',int(x),int(y))+int(z).to_bytes(6,'little')+c.tobytes() for x,y,z,c in zip(hi,lo,bits,C))
def tiles16(w,h,bh):
    gx=up(w*16,64)//64; y,x=np.mgrid[0:h,0:w]; xb=x*16; g=y//(8*bh)*512*bh*gx+xb//64*512*bh+y%(8*bh)//8*512; a,c=xb&63,y&7; return (g+(a>>5<<8)+(c>>2<<7)+((a>>4&1)<<6)+((c&3)<<4)).reshape(-1)
if ICON:
    z=np.load(ICON)
    for rel,a in ((f'UI/Tex/Icon/{SLOT}.bntx.zs',z['icon']),(f'UI/Tex/IconSh/{SLOT}_Sh.bntx.zs',z['sh'])):
        t=bytearray(rd(rel)); r=t.find(b'BRTI'); assert U('<II',t,r+0x24)==(a.shape[1],a.shape[0]) and U('<H',t,r+0x16)[0]==1; n=a.shape[0]+3>>2; o=tiles16(n,n,1<<U('<I',t,r+0x34)[0]); sz=U('<I',t,r+0x50)[0]; assert o.max()+16<=sz
        d=np.zeros(sz,np.uint8); d[(o[:,None]+np.arange(16)).reshape(-1)]=np.frombuffer(bc3(a),np.uint8); P('<I',t,r+0x1c,0x1c06); base=U('<Q',t,U('<Q',t,r+0x70)[0])[0]; t[base:base+sz]=d.tobytes(); wr(rel,bytes(t))
