"""Each Soul's icon with its creature's face: the game's own bottled Poe, the creature's face over the Poe's, a purple soul behind.
The faces are drawn here, from the creatures' own models and textures in the player's game, so no picture of the game is in this
package. Only looks: where one can't be made, the plain icon (a purple Poe) stays.
What is known of the model files (BFRES) and of the textures' order was learnt with the help of OoT-Character-Select
(MIT, (c) 2026 snaildev99) and NupExplorer. Needs numpy and Pillow."""
import io,re,struct
from functools import lru_cache
import numpy as np
from PIL import Image,ImageFilter
import astc,byml
from gamefiles import BuildError
U=struct.unpack_from
# ---- whose face: the creature, then where it is looked at from: (centre, half the width, yaw, pitch, left out, more), in metres
LENS='Eye_Outer|EyeOuter|Lens|Glitter|EyeShadow|\\|Mt_Shadow'
B='Enemy_DungeonBoss_'
FACES=dict(
 Stalfos=('Enemy_Stalfos',(0,2.43,.1),.31,-16,0,LENS+'|Shield|Sword',{'amb':.7}),
 PhantomGanon=(B+'PhantomGanon',(0,2.55,.1),.37,-10,0,LENS+'|Spear',{'amb':.75}),
 Lizalfos=('Enemy_Lizalfos',(.07,2.34,.1),.27,-32,6,LENS+'|Sword',{}),
 Moblin=('Enemy_Moblin',(0,3.55,.1),.47,-16,0,LENS+'|Spear',{}),
 Dinolfos=('Enemy_Dinolfos',(0,2.10,.15),.31,-32,6,LENS+'|Sword',{}),
 SkullKid=('Enemy_SkullKid',(0,1.18,.05),.30,-10,0,'Flute|\\|Mt_Eye_Outer',{'mul':{'.':(1.7,1.6,1.5)},'emis':{'Mt_Eye':.8}}),
 Wolfos=('Enemy_Wolfos',(-.02,1.66,1.0),.46,-28,6,LENS+'|AlphaMask',{}),
 GerudoThief=('Enemy_MiddleBoss_GerudoThief',(0,1.85,.05),.22,-14,0,LENS,{}),
 IronKnuckle=('Enemy_IronKnuckle_Black',(0,2.62,.05),.50,0,0,'Weapon',{'mul':{'.':(.62,.62,.72)}}),
 Kotake=(B+'Kotake',(0,2.95,1.2),1.15,-14,0,LENS+'|CrystalHead_|CrystalHeadShape|Koume|BossHead_Glitter|Broom',{'mul':{'Hair|Crystal|Snow|Rock':(.75,1.05,1.5)}}),
 Koume=(B+'Koume',(0,2.95,1.2),1.15,-14,0,LENS+'|CrystalHead|BossHead|Kotake|RockIce|Snow|\\|Mt_Stone$|\\|Mt_Stone_In$|Broom',{'mul':{'Mt_Koumehair$':(4.5,1.5,.5)},'emis':{'Mt_Koumehair$':.45}}),
 Twinrova=(B+'Twinrova',(0,7.15,.0),1.25,-10,0,LENS+'|CrystalHead_|Broom|\\|Mt_Gem$',{}),
 Ganondorf=(B+'Ganondorf',(0,2.46,.05),.27,-14,0,LENS+'|Stone_Adult',{'amb':.8}),
 Ganon=(B+'Ganon',(0,8.05,.8),1.15,-12,0,LENS+'|Blade|Miasma',{'amb':.8,'emis':{'Mt_Eyes':1.}}),
 Stalchild=('Enemy_Stalchild',(0,1.40,.1),.29,-14,0,LENS,{}),
 KingDodongo=(B+'Dodongo',(.0,3.0,1.9),1.35,-24,8,LENS,{'amb':.8,'emis':{'Mt_Eyes':1.},'mul':{'Mt_Eyes':(4,.9,.3)}}),
 Dodongo=('Enemy_Dodongo',(0,.46,.4),.52,-24,8,LENS,{}),
 Tektite=('Enemy_Tektite_Red',(0,.40,.0),.40,-8,4,'Lens|\\|Mt_Black',{}),
 Keese=('Enemy_Keese',(0,.36,.0),.16,-12,4,LENS,{'mul':{'Mt_Eye$':(3.2,.25,.1)},'emis':{'Mt_Eye$':1.}}),
 GohmaLarva=('Enemy_Gohma_Larva',(0,.46,.1),.40,-10,4,LENS+'|\\|Mt_Crystal',{'amb':.8}),
 BabyDodongo=('Enemy_BabyDodongo',(0,.33,.35),.30,-28,8,LENS,{}),
 TorchSlug=('Enemy_TorchSlug',(0,.27,.1),.42,-20,16,LENS+'|Crater|Body_Alp',{'mul':{'.':(1.5,1.4,1.3)}}),
 Freezard=('Enemy_Freezard',(0,1.22,.2),.62,-10,0,'Eye_Outside',{'emis':{'Eye_Inside':.8}}),
 Floormaster=('Enemy_Floormaster',(.10,.42,.1),.85,-8,24,'',{}),
 Guay=('Enemy_Guay',(0,.0,.26),.24,-38,8,LENS,{}),
 Poe=('Enemy_Poe',(0,1.0,.2),.40,-8,0,LENS,{'mul':{'.':(1.5,1.5,1.5)},'eyes':('Mt_Eye$',(1.,.72,.12))}),
 Biri=('Enemy_Biri',(0,-.06,0),.36,-8,-4,'Body_Alpha_In|Led',{'cut':0.,'mul':{'Body_Alp$':(.55,1.25,1.5),'Mt_Body$':(1.5,1.1,1.5)}}),
 Peahat=('Enemy_Peahat',(0,2.9,0),2.0,-10,8,'Brade',{}),
 Leever=('Enemy_Leever',(0,.72,0),.72,-10,6,'',{}),
 Stinger=('Enemy_Stinger',(0,-.02,.2),.34,-16,14,LENS,{}),
 Gohma=(B+'Gohma',(0,1.30,.3),1.05,-10,4,LENS+'|\\|Mt_Crystal',{'amb':.9}),
 Volvagia=(B+'Volvagia',(-.05,.62,4.5),1.55,-30,6,LENS+'|Bone|Breath|Scratch|Hair_01|Lava_Body|\\|Mt_Body',{'amb':.8,'mul':{'Mt_Eye$':(9,2.2,.3),'Mt_Fiber|Mt_Hair':(3.2,1.1,.45)},'emis':{'Mt_Eye$':1.,'Mt_Fiber|Mt_Hair':.3}}),
)
def names(soul): return [f'UI/Tex/Icon/Item_M034d9bfb_Soul{soul}.bntx.zs',f'UI/Tex/Icon/Item_M034d9bfb_Grey{soul}.bntx.zs',f'UI/Tex/Icon/Item_Soul_{soul}.bntx.zs']
def must(ok,why):
    if not ok: raise BuildError(why)

# ---- textures: only the blocks that are looked at are unpacked ----------------------------------------------------------
BLOCK={0x0b:('RGBA8',1,1,4),0x1a:(71,4,4,8),0x1c:(77,4,4,16),0x1d:(80,4,4,8),0x1e:(83,4,4,16),0x20:(98,4,4,16)}
for i_,(w_,h_) in enumerate(((4,4),(5,4),(5,5),(6,5),(6,6),(8,5),(8,6),(8,8),(10,5),(10,6),(10,8),(10,10),(12,10),(12,12))): BLOCK[0x2d+i_]=('ASTC',w_,h_,16)
def order(w,h,bpp,deep):
    """Where each block is in the picture's data (the game keeps them in groups of 64 bytes by 8 rows)."""
    bh=1<<deep; tall=1
    while tall<h: tall*=2
    while bh>1 and tall<bh*8: bh//=2
    gx=-(-w*bpp//64); y,x=np.mgrid[0:h,0:w]; xb=x*bpp; a,c=xb&63,y&7
    return (y//(8*bh))*512*bh*gx+(xb//64)*512*bh+((y%(8*bh))//8)*512+((a>>5)<<8)+((c>>2)<<7)+(((a>>4)&1)<<6)+((c&3)<<4)+(a&15)
def h52(p):
    m=0xffffffff; p^=p>>15; p=(p-(p<<17))&m; p=(p+(p<<7))&m; p=(p+(p<<4))&m; p^=p>>5; p=(p+(p<<16))&m; p^=p>>7; p^=p>>3; p^=(p<<6)&m; return p^(p>>17)
@lru_cache(4096)
def partition(seed,n,bw,bh):
    y,x=np.mgrid[0:bh,0:bw]
    if bw*bh<31: x=x*2; y=y*2
    seed+=(n-1)*1024; r=h52(seed); s=[(r>>k)&15 for k in (0,4,8,12,16,20,24,28,18,22,26)]+[((r>>30)|(r<<2))&15]; s=[v*v for v in s]
    a,b=((4 if seed&2 else 5),(6 if n==3 else 5)) if seed&1 else ((6 if n==3 else 5),(4 if seed&2 else 5))
    s=[v>>(b if i&1 else a) for i,v in enumerate(s[:8])]
    q=[(s[0]*x+s[1]*y+(r>>14))&63,(s[2]*x+s[3]*y+(r>>10))&63,(s[4]*x+s[5]*y+(r>>6))&63 if n>2 else 0*x,(s[6]*x+s[7]*y+(r>>2))&63 if n>3 else 0*x]
    return np.argmax(np.stack(q),0)
@lru_cache(None)
def weights(level):
    """The 0-64 weight of each stored number at this level."""
    b,k=astc.KIND[level]; out=[]
    for v in range(level):
        l=v&((1<<k)-1); d=v>>k
        if not b:
            r=0; s=6-k
            while s>-k: r|=(l<<s) if s>=0 else (l>>-s); s-=k
            r&=63
        elif not k: r=((0,32,63) if b==3 else (0,16,32,47,63))[d]
        else:
            A=0x7f if l&1 else 0; x=l>>1; C,B_={(3,1):(50,0),(3,2):(23,x*0x45),(3,3):(11,(x<<5)|x),(5,1):(28,0),(5,2):(13,x*0x42)}[b,k]; T=(d*C+B_)^A; r=(A&0x20)|(T>>2)
        out.append(r+1 if r>32 else r)
    return out
@lru_cache(None)
def infill(bw,bh,w,h):
    ds=(1024+bw//2)//(bw-1); dt=(1024+bh//2)//(bh-1); y,x=np.mgrid[0:bh,0:bw]; gs=(ds*x*(w-1)+32)>>6; gt=(dt*y*(h-1)+32)>>6; fs,ft=gs&15,gt&15; i=(gs>>4)+(gt>>4)*w
    d=(fs*ft+8)>>4; return np.stack([i,i+1,i+w,i+w+1]),np.stack([16-fs-ft+d,fs-d,ft-d,d])
def astc_block(raw,bw,bh):
    v=int.from_bytes(raw,'little'); L=astc.layout(v)
    if L is None: return np.broadcast_to(np.array([(v>>(72+16*i))&255 for i in range(4)],np.uint8),(bh,bw,4))
    parts,kinds,at,n,level,(w,h,D,wl,wn,top)=L; c=astc.colours(level); q=[c[x] for x in astc.ise_read(v,at,n,level)]; e=[]; i=0
    for k in kinds: m=((k>>2)+1)*2; e.append(astc.ends(k,q[i:i+m])); i+=m
    r=int(format(v,'0128b')[::-1],2); t=weights(wl); g=[t[x] for x in astc.ise_read(r,0,wn,wl)]; at4,by=infill(bw,bh,w,h)
    plane=lambda g:((np.array(g+[0]*(w+2))[at4]*by).sum(0)+8)>>4
    if D: W=np.repeat(plane(g[0::2])[...,None],4,2); W[...,(v>>top)&3]=plane(g[1::2])
    else: W=plane(g)[...,None]
    E=np.array(e)*257
    if parts>1: E=E[partition((v>>13)&1023,parts,bw,bh)]; a,b=E[:,:,0],E[:,:,1]
    else: a,b=E[0,0],E[0,1]
    return (((a*(64-W)+b*W+32)>>6)>>8).astype(np.uint8)
def dds(blocks,bpp,dx):
    """BC blocks, side by side, by Pillow."""
    n=len(blocks); w=min(n,256)*4; h=-(-n//256)*4; d=blocks.tobytes()+bytes((w*h//16-n)*bpp)
    hd=b'DDS '+struct.pack('<7I',124,0x81007,h,w,len(d),0,1)+b'\0'*44+struct.pack('<2I4s5I',32,4,b'DX10',0,0,0,0,0)+struct.pack('<5I',0x1000,0,0,0,0)+struct.pack('<5I',dx,3,0,1,0)
    im=Image.open(io.BytesIO(hd+d)); im.load()
    if im.mode=='L': a=np.zeros((h,w,4),np.uint8); a[:,:,0]=np.asarray(im); a[:,:,3]=255
    else: a=np.asarray(im.convert('RGBA'))
    return a.reshape(h//4,4,w//4,4,4).transpose(0,2,1,3,4).reshape(-1,4,4,4)[:n]
class Tex:
    def __init__(self,b,name):
        must(b[:4]==b'BNTX',f'{name}: not a texture'); n,=U('<I',b,0x24); at,=U('<Q',b,0x28); l=[]
        for i in range(n):
            r,=U('<Q',b,at+8*i); p,=U('<Q',b,r+0x60); k,=U('<H',b,p); l.append((b[p+2:p+2+k].decode(),r))
        r=dict(l).get(name,l[0][1]); f=U('<I',b,r+0x1c)[0]>>8; must(f in BLOCK,f'{name}: a kind of texture this program does not know ({f:#x})')
        self.w,self.h=U('<II',b,r+0x24); self.kind,self.bw,self.bh,self.bpp=BLOCK[f]; self.nx,self.ny=-(-self.w//self.bw),-(-self.h//self.bh); self.comp=list(b[r+0x58:r+0x5c])
        size,=U('<I',b,r+0x50); d,=U('<Q',b,U('<Q',b,r+0x70)[0]); self.d=np.frombuffer(b,np.uint8,size,d); self.at=order(self.nx,self.ny,self.bpp,U('<I',b,r+0x34)[0]).reshape(-1)
        must(self.at.max()+self.bpp<=size,f'{name}: cut short'); self.slot=np.full(self.nx*self.ny,-1,np.int64); self.have=np.zeros((0,self.bh,self.bw,6),np.uint8)
    def at_(self,x,y):
        """The texels (r,g,b,a, 0-255) at whole numbers."""
        k=(y//self.bh)*self.nx+x//self.bw; new=np.unique(k); new=new[self.slot[new]<0]
        if len(new):
            raw=self.d[self.at[new][:,None]+np.arange(self.bpp)]
            if self.kind=='ASTC':
                seen={}; o=np.empty((len(new),self.bh,self.bw,4),np.uint8)
                for i,q in enumerate(raw):
                    q=q.tobytes(); 
                    if q not in seen: seen[q]=astc_block(q,self.bw,self.bh)
                    o[i]=seen[q]
            elif self.kind=='RGBA8': o=raw.reshape(-1,1,1,4)
            else: o=dds(raw,self.bpp,self.kind)
            z=np.zeros(o.shape[:3]+(6,),np.uint8); z[...,1]=255; z[...,2:]=o; self.slot[new]=len(self.have)+np.arange(len(new)); self.have=np.concatenate([self.have,z])
        return self.have[self.slot[k],y%self.bh,x%self.bw][:,self.comp]

# ---- models ------------------------------------------------------------------------------------------------------------
KINDS={0x18:('<f4',3),0x17:('<f4',2),0x19:('<f4',4),0x12:('2',2),0x15:('2',4),0x09:('1',2),0x0b:('1',4),0x02:('1',1),0x0a:('2',1)}
def attribute(buf,stride,count,offset,fmt):
    f,k=fmt>>8,fmt&255
    if f==0x0e:
        v=np.ndarray((count,),'<u4',buf,offset,(stride,)).astype(np.int64); c=np.stack([(v>>s)&1023 for s in (0,10,20)],1); return np.maximum(np.where(c>511,c-1024,c)/511,-1).astype(np.float32)
    must(f in KINDS and k in (1,2,3,5),f'vertex kind {fmt:#x} is not known'); t,n=KINDS[f]
    if t[0]!='<': t={(1,'1'):'u1',(3,'1'):'u1',(2,'1'):'i1',(1,'2'):'<u2',(3,'2'):'<u2',(2,'2'):'<i2',(5,'2'):'<f2'}[k,t]
    a=np.ndarray((count,n),t,buf,offset,(stride,np.dtype(t).itemsize))
    if k==3: return a.astype(np.int64)
    a=a.astype(np.float32); return a if k==5 else np.maximum(a/{'u1':255,'i1':127,'<u2':65535,'<i2':32767}[t],-1)
def model(d):
    """The shapes of a model file, as they stand at rest: name, material, its textures by use, places, normals, uv, triangles."""
    u64=lambda o:U('<Q',d,o)[0]; text=lambda o:d[o+2:o+2+U('<H',d,o)[0]].decode() if o else ''; must(d[:4]==b'FRES','not a model')
    base=u64(u64(0xb0)+8); m=u64(0x28); sk=u64(m+0x18); bones=u64(sk+0x10); nb,ns,nr=U('<3H',d,sk+0x38); m2b=U(f'<{ns+nr}H',d,u64(sk+0x18)); W=[]
    for i in range(nb):
        o=bones+0x58*i; p,=U('<h',d,o+0x22); (x,y,z),t=U('<3f',d,o+0x3c),U('<3f',d,o+0x4c); (cx,cy,cz),(sx,sy,sz)=np.cos((x,y,z)),np.sin((x,y,z)); w=np.eye(4); w[:3,:3]=[[cz*cy,cz*sy*sx-sz*cx,cz*sy*cx+sz*sx],[sz*cy,sz*sy*sx+cz*cx,sz*sy*cx-cz*sx],[-sy,cy*sx,cy*cx]]; w[:3,3]=t; W.append(w if p<0 else W[p]@w)
    W=np.array(W); shapes=u64(m+0x28); mats=u64(m+0x38); out=[]
    for i in range(U('<H',d,m+0x6a)[0]):
        s=shapes+0x60*i; name=text(u64(s+8)); mi,bone=U('<HH',d,s+0x52); hold=d[s+0x5a]; v=u64(s+0x10); at,na,nbuf,_,count=U('<IBBHI',d,v+0x48); bufs=[]; pos=base+at
        for j in range(nbuf): size,=U('<I',d,u64(v+0x30)+16*j); stride,=U('<I',d,u64(v+0x38)+16*j); pos=(pos+7)&~7; bufs.append((pos,stride)); pos+=size
        A={}; arr=u64(v+8)
        for j in range(na):
            k=text(u64(arr+16*j))
            if k in ('_p0','_n0','_u0','_i0'): f,_,o,q=U('<4H',d,arr+16*j+8); A[k]=attribute(d,bufs[q][1],count,bufs[q][0]+o,f)
        P,N=A['_p0'][:,:3].astype(float),A['_n0'][:,:3].astype(float); uv=A.get('_u0',np.zeros((count,2),np.float32))[:,:2]
        if hold<2: M=W[bone][None] if not hold else W[np.array(m2b)[A['_i0'][:,0]]]; P=(M[:,:3,:3]@P[:,:,None])[:,:,0]+M[:,:3,3]; N=(M[:,:3,:3]@N[:,:,None])[:,:,0]
        N/=np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1e-9); mesh=u64(s+0x18); io_,prim,kind,ic,first=U('<5I',d,mesh+0x20)
        if prim!=3 or kind not in (1,2): continue
        T=np.frombuffer(d,'<u2' if kind==1 else '<u4',ic,base+io_).astype(np.int64).reshape(-1,3)+first
        q=mats+0xb0*mi; ks=u64(q+0x38); tx=u64(q+0x20); keys=[text(u64(ks+8+16*(j+1)+8)) for j in range(U('<I',d,ks+4)[0])] if ks else []
        out.append((name+'|'+text(u64(q+8)),{k:text(u64(tx+8*j)) for j,k in enumerate(keys)},P.astype(np.float32),N.astype(np.float32),uv.astype(np.float32),T))
    return out

# ---- the drawing -------------------------------------------------------------------------------------------------------
class Creature:
    def __init__(self,G,actor):
        rows=byml.load(G.read('RSDB/ActorInfo.Product.111.rstbl.byml.zs'))[0]; r=next((r for r in rows if r['__RowId']==actor),None); must(r,f'no {actor} in this copy of the game')
        self.G,self.actor,self.tex=G,actor,{}; self.shapes=model(bytes(G.read(f"Model/{r['ModelProjectName']}.{r['FmdbName']}.bfres.zs")))
    def texture(self,name):
        if not name: return None
        if name not in self.tex:
            q=name
            if not self.G.has(f'Tex/{q}.bntx.zs') and f'_{self.actor}_' in q: a,b=q.split(f'_{self.actor}_'); q=f"{a[3:] if a.startswith('Mt_') else a}_CmnTex_Chara_{b}"   # (some name one of their own that is not there: the shared one)
            self.tex[name]=Tex(bytes(self.G.read(f'Tex/{q}.bntx.zs')),q) if self.G.has(f'Tex/{q}.bntx.zs') else None
        return self.tex[name]
    def draw(self,size,centre,half,yaw=0,pitch=0,skip=None,only=None,cut=.4,ss=4,amb=.55,mul={},emis={},lights=((-.45,.55,.7,.75),(.7,.15,.45,.28),(0,.35,-.95,.35))):
        S=size*ss; zb=np.full(S*S,-1e9); cb=np.zeros((S*S,4)); y,p=np.radians(yaw),np.radians(pitch); R=np.array([[1,0,0],[0,np.cos(p),-np.sin(p)],[0,np.sin(p),np.cos(p)]])@np.array([[np.cos(y),0,np.sin(y)],[0,1,0],[-np.sin(y),0,np.cos(y)]])
        Lt=np.array(lights); Lt[:,:3]/=np.linalg.norm(Lt[:,:3],axis=1,keepdims=True)
        for k,use,P,N,uv,T in self.shapes:
            if skip and re.search(skip,k) or only and not re.search(only,k): continue
            q=(P-np.array(centre))@R.T; v=np.stack([S/2+q[:,0]/half*S/2,S/2-q[:,1]/half*S/2,q[:,2]],1); nn=N@R.T
            pix,z,t,w=cover(v,T,S,zb)
            if not len(pix): continue
            tx=self.texture(use.get('_a0')); ao=self.texture(use.get('_ao0')); o=np.lexsort((t,-z,pix)); pix,z,t,w=pix[o],z[o],t[o],w[o]; live=np.ones(len(pix),bool)
            while live.any():   # (the nearest point of each pixel; where its texture is clear there, the next one)
                i=np.nonzero(live)[0]; i=i[np.r_[True,pix[i][1:]!=pix[i][:-1]]]; c=T[t[i]]; b=w[i]; u=(uv[c]*b[:,:,None]).sum(1); u-=np.floor(u); s=sample(tx,u); ok=s[:,3]>=cut
                live[i[~ok]]=False; j=i[ok]
                if len(j):
                    n=(nn[c[ok]]*b[ok][:,:,None]).sum(1); n/=np.linalg.norm(n,axis=1,keepdims=True)+1e-9; n=np.where(n[:,2:]<0,-n,n); shade=np.ones(len(j))
                    if ao: shade=ao.at_(np.minimum((u[ok][:,0]*ao.w).astype(np.int64),ao.w-1),np.minimum((u[ok][:,1]*ao.h).astype(np.int64),ao.h-1))[:,0]/255
                    d=amb*(.75+.25*n[:,1])*shade
                    for l in Lt: e=n@l[:3]; d+=np.maximum(e,0)*l[3]*(.4+.6*shade)
                    em=next((x for r,x in emis.items() if re.search(r,k)),0.); d=d*(1-em)+em; m=np.array(next((x for r,x in mul.items() if re.search(r,k)),(1,1,1)))
                    zb[pix[j]]=z[j]; cb[pix[j],:3]=s[ok][:,:3]**2*m*d[:,None]; cb[pix[j],3]=1; done=np.zeros(S*S,bool); done[pix[j]]=True; live&=~done[pix]
        im=cb.reshape(size,ss,size,ss,4).mean((1,3)); a=im[:,:,3:]; return np.dstack([np.sqrt(np.clip(np.where(a>0,im[:,:,:3]/np.maximum(a,1e-6),0),0,1)),a[:,:,0]])
def cover(v,T,S,zb,most=1500000):
    """Which points of the picture each triangle covers, nearer than what is drawn. -> pixel, nearness, triangle, its corners' shares"""
    a,b,c=v[T[:,0]],v[T[:,1]],v[T[:,2]]; ar=(b[:,0]-a[:,0])*(c[:,1]-a[:,1])-(c[:,0]-a[:,0])*(b[:,1]-a[:,1]); lo=np.minimum(np.minimum(a,b),c); hi=np.maximum(np.maximum(a,b),c)
    x0,y0=(np.clip(np.floor(lo[:,i]),0,S).astype(np.int64) for i in (0,1)); x1,y1=(np.clip(np.ceil(hi[:,i]),-1,S-1).astype(np.int64) for i in (0,1)); nx,ny=np.maximum(x1-x0+1,0),np.maximum(y1-y0+1,0); n=nx*ny*(ar!=0); k=np.nonzero(n)[0]; out=[]; i=0; run=np.cumsum(n[k])
    while i<len(k):
        j=max(i+1,int(np.searchsorted(run,(run[i-1] if i else 0)+most,'right'))); q=k[i:j]; i=j; m=n[q]; t=np.repeat(q,m); o=np.arange(m.sum())-np.repeat(np.cumsum(m)-m,m); x=x0[t]+o%nx[t]; y=y0[t]+o//nx[t]; px,py=x+.5,y+.5; A,B_,C=a[t],b[t],c[t]
        w0=((B_[:,0]-px)*(C[:,1]-py)-(C[:,0]-px)*(B_[:,1]-py))/ar[t]; w1=((C[:,0]-px)*(A[:,1]-py)-(A[:,0]-px)*(C[:,1]-py))/ar[t]; w2=1-w0-w1; z=w0*A[:,2]+w1*B_[:,2]+w2*C[:,2]; p=y*S+x; g=(w0>=0)&(w1>=0)&(w2>=0)&(z>zb[p]); out.append((p[g],z[g],t[g],np.stack([w0,w1,w2],1)[g]))
    return tuple(np.concatenate(x) for x in zip(*out)) if out else (np.zeros(0,np.int64),)*4
def sample(tx,u):
    if tx is None: return np.full((len(u),4),128/255)
    f=u*(tx.w,tx.h)-.5; i=np.floor(f).astype(np.int64); f=f-i; g=lambda dx,dy:tx.at_((i[:,0]+dx)%tx.w,(i[:,1]+dy)%tx.h).astype(float); x,y=f[:,:1],f[:,1:]
    return ((g(0,0)*(1-x)+g(1,0)*x)*(1-y)+(g(0,1)*(1-x)+g(1,1)*x)*y)/255
def _filter(a,f,scale=1.): return np.asarray(Image.fromarray((np.clip(a,0,1)*255).astype(np.uint8)).filter(f),float)/255
def face(G,soul,size,ss):
    actor,c,h,y,p,skip,ex=FACES[soul]; ex=dict(ex); eyes=ex.pop('eyes',None); m=Creature(G,actor); a=m.draw(size,c,h,y,p,skip or None,ss=ss,**ex)
    if eyes:
        e=m.draw(size,c,h,y,p,only=eyes[0],ss=ss); k=e[:,:,3:]; q=np.array(eyes[1]); a[:,:,:3]=np.clip(a[:,:,:3]+q*_filter(k[:,:,0],ImageFilter.GaussianBlur(3))[...,None]*.9,0,1)*(1-k)+q*k
    return a
N,CX,CY,FS=341,170,221,134
def picture(G,soul):
    """The whole icon, 0-1."""
    f=face(G,soul,FS,4); t=Tex(bytes(G.read('UI/Tex/Icon/Item_Bottle_Poe.bntx.zs')),'Item_Bottle_Poe'); must((t.w,t.h)==(N,N),'the bottled Poe\'s icon is another size'); yy,xx=np.mgrid[0:N,0:N]; o=t.at_(xx.reshape(-1),yy.reshape(-1)).reshape(N,N,4)/255
    smooth=lambda x,a,b:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1)); r=np.hypot(xx-CX,yy-CY)
    def over(o,rgb,a): a=a[...,None]; A=a+o[:,:,3:]*(1-a); return np.dstack([(rgb*a+o[:,:,:3]*o[:,:,3:]*(1-a))/np.maximum(A,1e-6),A])
    o=over(o,np.array([.66,.30,1.])*(1-smooth(r,20,78)[...,None]*.42),np.exp(-(r/58.)**2.6)*.92)   # (the soul behind it)
    L=np.zeros((N,N,4)); x0,y0=CX-FS//2,CY-FS//2; L[y0:y0+FS,x0:x0+FS]=f; al=L[:,:,3]*(1-smooth(r,FS/2*.86,FS/2*.99)); c=np.where(L[:,:,3:]>0,L[:,:,:3],0)
    o=over(o,np.array([.16,.02,.28]),np.clip(_filter(_filter(al,ImageFilter.MaxFilter(5)),ImageFilter.GaussianBlur(1.6))*1.15,0,1)*.9); o=over(o,np.clip((c-.5)*1.08+.53,0,1),al)
    return np.clip(over(o,np.ones(3),np.exp(-(((xx-CX+34)*.8+(yy-CY+38)*.6)/9.)**2)*np.exp(-(((yy-CY+38)*.8-(xx-CX+34)*.6)/26.)**2)*.20),0,1)
def dim(k): l=(k[:,:,:3]@np.array([.299,.587,.114]))*.85; return np.dstack([l,l,l,k[:,:,3]])

# ---- packed as BC3 -----------------------------------------------------------------------------------------------------
def _blocks(a): h,w=a.shape[:2]; a=np.pad(a,((0,-h%4),(0,-w%4),(0,0)),'edge'); h,w=a.shape[:2]; return a.reshape(h//4,4,w//4,4,-1).transpose(0,2,1,3,4).reshape(-1,16,a.shape[-1]).astype(float)
def bc3(a):
    al=_blocks(a[...,3:])[...,0]; hi,lo=al.max(1).round(),al.min(1).round(); pal=np.stack([hi,lo]+[((7-i)*hi+i*lo)/7 for i in range(1,7)],1); s=np.abs(al[:,:,None]-pal[:,None]).argmin(2); s[hi==lo]=0; bits=(s.astype(np.uint64)<<(3*np.arange(16)).astype(np.uint64)).sum(1)
    q=_blocks(a[...,:3]*1.); m=_blocks((a[...,3:]>0)*1.); mean=(q*m).sum(1,keepdims=True)/np.maximum(m.sum(1,keepdims=True),1); q=np.where(m>0,q,mean)   # (what is clear takes the block's own colour)
    mean=q.mean(1,keepdims=True); D=q-mean; cv=np.einsum('nij,nik->njk',D,D); ax=np.ones((len(q),3))
    for _ in range(6): ax=np.einsum('njk,nk->nj',cv,ax)+1e-6; ax/=np.linalg.norm(ax,axis=1,keepdims=True)
    t=np.einsum('nij,nj->ni',D,ax); pack=lambda c:(lambda c:(np.round(c[:,0]*31/255).astype(int)<<11)|(np.round(c[:,1]*63/255).astype(int)<<5)|np.round(c[:,2]*31/255).astype(int))(np.clip(c,0,255)); c0,c1=pack(mean[:,0]+ax*t.max(1,keepdims=True)),pack(mean[:,0]+ax*t.min(1,keepdims=True)); c0,c1=np.maximum(c0,c1),np.minimum(c0,c1)
    un=lambda c:np.stack([(c>>11)*255/31,((c>>5)&63)*255/63,(c&31)*255/31],-1); A,Z=un(c0),un(c1); pal=np.stack([A,Z,(2*A+Z)/3,(A+2*Z)/3],1); s=((q[:,:,None]-pal[:,None])**2).sum(-1).argmin(2); s[c0==c1]=0
    o=np.zeros((len(q),16),np.uint8); o[:,0]=hi; o[:,1]=lo; o[:,2:8]=bits.astype('<u8').view(np.uint8).reshape(-1,8)[:,:6]; o[:,8:10]=c0.astype('<u2').view(np.uint8).reshape(-1,2); o[:,10:12]=c1.astype('<u2').view(np.uint8).reshape(-1,2); o[:,12:]=(s.astype(np.uint32)<<(2*np.arange(16)).astype(np.uint32)).sum(1).astype('<u4').view(np.uint8).reshape(-1,4); return o
def put(b,img,name):
    """The plain icon's file with this picture in it: the same size, byte for byte."""
    t=bytearray(b); r=t.find(b'BRTI'); must(r>0 and U('<II',t,r+0x24)==(N,N) and U('<H',t,r+0x16)[0]==1,f'{name}: not an icon this program knows'); a=(np.clip(img,0,1)*255+.5).astype(np.uint8); q=-(-N//4); at=order(q,q,16,U('<I',t,r+0x34)[0]); size,=U('<I',t,r+0x50); must(at.max()+16<=size,f'{name}: too small')
    d=np.zeros(size,np.uint8); d[(at.reshape(-1)[:,None]+np.arange(16)).reshape(-1)]=bc3(a).reshape(-1); struct.pack_into('<I',t,r+0x1c,0x1c06); p,=U('<Q',t,U('<Q',t,r+0x70)[0]); t[p:p+size]=d.tobytes(); must(len(t)==len(b),name)
    yy,xx=np.mgrid[0:N,0:N]; z=Tex(bytes(t),name).at_(xx.reshape(-1),yy.reshape(-1)).reshape(N,N,4).astype(float); k=a[:,:,3]>40; must(np.abs(z[:,:,:3]-a[:,:,:3])[k].mean()<9 and np.abs(z[:,:,3]-a[:,:,3]).mean()<3,f'{name}: came out wrong'); return bytes(t)
def icons(G,soul,plain):
    """plain: {file: its plain icon}. -> the same files with the creature's face."""
    k=picture(G,soul); grey=dim(k); return {f:put(b,grey if '_Grey' in f else k,f) for f,b in plain.items()}
