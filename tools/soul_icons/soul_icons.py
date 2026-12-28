"""Bryblee v1.0.4: each Soul's icon shows its creature: the game's own bottled Poe, the creature's face over the Poe's, the
purple soul behind it. The faces are drawn here from the creatures' own models and textures, read from the player's game (faces.py:
where each is looked at from), so nothing of this is ever in the repository. Writes, for each Soul, its icon (Item_M034d9bfb_Soul<id>),
its grey one while it rests (Grey<id>) and its pickup's (Item_Soul_<id>), as BC3 in the game's own container: the same size in bytes.
Needs gcc once (astcd.c: ASTC textures; rast.c: the drawing), numpy and Pillow.
usage: python3 -O soul_icons.py <folder of Bryblee-Complete> <out romfs> [sheet.png]"""
import os,sys,re,struct,subprocess,types,collections
HERE=os.path.dirname(os.path.abspath(__file__)); D=os.path.join(os.path.abspath(sys.argv[1]),''); DEST=sys.argv[2]
for n_ in ('astcd','rast'):
    if not os.path.exists(f'/tmp/{n_}.so') or os.path.getmtime(f'/tmp/{n_}.so')<os.path.getmtime(f'{HERE}/{n_}.c'): subprocess.run(['gcc','-O3','-ffast-math','-w','-shared','-fPIC','-o',f'/tmp/{n_}.so',f'{HERE}/{n_}.c','-lm'],check=True)
sys.path[:0]=[HERE,D+'Dev/Bryblee-Release/package/builder',D+'Dev/Bryblee/tools',D+'Dev/from-3.0/reference/OoT-Character-Select/tools',D+'Dev/from-3.0/work/Souls-staging/tools']
os.environ['BRYBLEE_NUP']=D+'Game/'+[f for f in os.listdir(D+'Game') if f.endswith('.nup')][0]
import gamefiles,t2d; sys.modules['texture2ddecoder']=t2d
g=gamefiles.Game(D+'Longshot/builds/default'); n={x.decode() for x in g.src.files}
nx=types.ModuleType('nxfmt'); nx.ROMFS=''; nx.read=lambda p:g.read(p); sys.modules['nxfmt']=nx
import bfres,bntx,npcportrait as P,byml5,gamefs,numpy as np,ctypes as C
from PIL import Image,ImageDraw,ImageFilter
ai=byml5.load(g.read('RSDB/ActorInfo.Product.111.rstbl.byml.zs')); ai=ai[0] if isinstance(ai,tuple) else ai; ai={r['__RowId']:r for r in ai}
B=dict(Keese='Enemy_Keese',GohmaLarva='Enemy_Gohma_Larva',BabyDodongo='Enemy_BabyDodongo',TorchSlug='Enemy_TorchSlug',Freezard='Enemy_Freezard',Floormaster='Enemy_Floormaster',Guay='Enemy_Guay',Poe='Enemy_Poe',Biri='Enemy_Biri',Peahat='Enemy_Peahat',Leever='Enemy_Leever',Stinger='Enemy_Stinger',Gohma='Enemy_DungeonBoss_Gohma',Volvagia='Enemy_DungeonBoss_Volvagia')
B.update(Stalfos='Enemy_Stalfos',PhantomGanon='Enemy_DungeonBoss_PhantomGanon',Lizalfos='Enemy_Lizalfos',Moblin='Enemy_Moblin',Dinolfos='Enemy_Dinolfos',SkullKid='Enemy_SkullKid',Wolfos='Enemy_Wolfos',GerudoThief='Enemy_GerudoThief',IronKnuckle='Enemy_IronKnuckle',Kotake='Enemy_DungeonBoss_Kotake',Koume='Enemy_DungeonBoss_Koume',Twinrova='Enemy_DungeonBoss_Twinrova',Ganondorf='Enemy_DungeonBoss_Ganondorf',Ganon='Enemy_DungeonBoss_Ganon',Stalchild='Enemy_Stalchild',KingDodongo='Enemy_DungeonBoss_Dodongo',Dodongo='Enemy_Dodongo',Tektite='Enemy_Tektite_Red')
def model_of(a):
    r=ai.get(a)
    if not r: return None
    return f"Model/{r['ModelProjectName']}.{r['FmdbName']}.bfres.zs"
R=C.CDLL('/tmp/rast.so'); fp=C.POINTER(C.c_float); ip=C.POINTER(C.c_int); bp=C.POINTER(C.c_uint8)
B['GerudoThief']='Enemy_MiddleBoss_GerudoThief'; B['IronKnuckle']='Enemy_IronKnuckle_Black'
_at0=P._attr
def _attr(buf,stride,count,offset,fmt):
    k={0x0a03:1,0x1203:2,0x1503:4}.get(fmt)
    if not k: return _at0(buf,stride,count,offset,fmt)
    idx=(np.arange(count)*stride+offset)[:,None]+np.arange(2*k)[None,:]; return np.frombuffer(buf[idx].tobytes(),'<u2').reshape(count,k).astype(np.int32)
P._attr=_attr
_tx={}
def tex(v):
    if v not in _tx:
        q=f'Tex/{v}.bntx.zs'
        if q not in n:
            _tx[v]=None
        else:
            b=bntx.Bntx(g.read(q)); t=b.tex.get(v) or list(b.tex.values())[0]
            try: _tx[v]=np.ascontiguousarray(t.rgba())
            except Exception as e: print('  texture',v,repr(t),e); _tx[v]=None
    return _tx[v]
_ld={}
def load(i):
    if i in _ld: return _ld[i]
    f=bfres.Fres(g.read(model_of(B[i]))); m=f.model(); W=[]
    for xf in bfres.world_matrices(m.bones): w=np.eye(4); w[:3,:3],w[:3,3]=np.array(xf.r),np.array(xf.t); W.append(w)
    out=[]
    for s in m.shapes:
        try: pos,nrm,uv,tris=P.shape_geometry(f,m,s,W)
        except Exception as e: print('  shape',i,s.name,repr(e)[:100]); continue
        mi=P.material_info(f,m,s.material); a=mi.get('_a0'); A=tex(a) if a else None
        if A is None:
            cn=P.common_name(a,B[i]) if a else None; A=tex(cn) if cn else None
        AO=tex(mi['_ao0']) if '_ao0' in mi else None; E=tex(mi['_e0']) if '_e0' in mi else None
        bone=m.bones[s.bone].name if s.weights==0 else ''
        out.append(dict(name=s.name,mat=m.material_names[s.material],pos=pos,nrm=nrm,uv=uv,tris=tris,tex=A,ao=AO,samplers=mi,bone=bone))
    r=(out,{b.name:W[k] for k,b in enumerate(m.bones)}); _ld[i]=r; return r
def draw(i,size,centre,half,yaw=0,pitch=0,skip=None,only=None,cut=.4,ss=3,amb=.55,mul={},emis={},lights=((-.45,.55,.7,.75),(.7,.15,.45,.28),(0,.35,-.95,.35)),two=True):
    sh,_=load(i); S=size*ss; zb=np.full(S*S,-1e9,np.float32); cb=np.zeros((S*S,4),np.float32)
    y,p=np.radians(yaw),np.radians(pitch); Ry=np.array([[np.cos(y),0,np.sin(y)],[0,1,0],[-np.sin(y),0,np.cos(y)]]); Rx=np.array([[1,0,0],[0,np.cos(p),-np.sin(p)],[0,np.sin(p),np.cos(p)]]); M=Rx@Ry
    Lt=np.array(lights,np.float32); Lt[:,:3]/=np.linalg.norm(Lt[:,:3],axis=1,keepdims=True)
    for s in sh:
        k=s['name']+'|'+s['mat']
        if skip and re.search(skip,k) or only and not re.search(only,k): continue
        T=s['tex'] if s['tex'] is not None else np.full((1,1,4),128,np.uint8)
        q=(s['pos']-np.array(centre))@M.T; v=np.stack([S/2+q[:,0]/half*S/2,S/2-q[:,1]/half*S/2,q[:,2]],1).astype(np.float32); nn=np.ascontiguousarray((s['nrm']@M.T).astype(np.float32)); uv=np.ascontiguousarray(s['uv'][:,:2].astype(np.float32)); t=np.ascontiguousarray(s['tris'].astype(np.int32)); T=np.ascontiguousarray(T); A=s['ao']; A=np.ascontiguousarray(A) if A is not None else None
        mu=np.array(next((c for r,c in mul.items() if re.search(r,k)),(1,1,1)),np.float32); em=next((c for r,c in emis.items() if re.search(r,k)),0.)
        R.rast(len(t),t.ctypes.data_as(ip),v.ctypes.data_as(fp),uv.ctypes.data_as(fp),nn.ctypes.data_as(fp),T.shape[1],T.shape[0],T.ctypes.data_as(bp),A.shape[1] if A is not None else 0,A.shape[0] if A is not None else 0,A.ctypes.data_as(bp) if A is not None else None,C.c_float(cut),int(two),S,S,zb.ctypes.data_as(fp),cb.ctypes.data_as(fp),Lt.ctypes.data_as(fp),len(Lt),C.c_float(amb),mu.ctypes.data_as(fp),C.c_float(em))
    im=cb.reshape(S,S,4).reshape(size,ss,size,ss,4).mean((1,3)); a=im[:,:,3:]; rgb=np.where(a>0,im[:,:,:3]/np.maximum(a,1e-6),0); return np.dstack([np.sqrt(np.clip(rgb,0,1)),a[:,:,0]])
from faces import F
def face(i,size=340,ss=2):
    c,h,y,p,sk,ex=F[i]; ex=dict(ex); ey=ex.pop('eyes',None); a=draw(i,size,c,h,y,p,skip=sk or None,ss=ss,**ex)
    if ey:
        e=draw(i,size,c,h,y,p,only=ey[0],ss=ss); k=e[:,:,3:]; print(i,'eyes',round(float(k.sum()))); gw=np.asarray(Image.fromarray((k[:,:,0]*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(3)),float)[...,None]/255
        a[:,:,:3]=np.clip(a[:,:,:3]+np.array(ey[1])*gw*.9,0,1)*(1-k)+np.array(ey[1])*k
    return a
class nd:
    @staticmethod
    def grey_dilation(a,size): return np.asarray(Image.fromarray((np.clip(a,0,1)*255).astype(np.uint8)).filter(ImageFilter.MaxFilter(size[0])),float)/255
    @staticmethod
    def gaussian_filter(a,s): return np.asarray(Image.fromarray((np.clip(a,0,1)*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(s)),float)/255
base=list(bntx.Bntx(g.read('UI/Tex/Icon/Item_Bottle_Poe.bntx.zs')).tex.values())[0].rgba().astype(float)/255
CX,CY,FS=170,221,134
def smooth(x,a,b): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
yy,xx=np.mgrid[0:341,0:341]
def compose(i,fa=None):
    f=fa if fa is not None else face(i,FS,4); o=base.copy()
    r=np.hypot(xx-CX,yy-CY); inside=base[:,:,3]
    # the soul behind: a stronger purple glow over the frown and round the face
    gl=np.exp(-(r/58.)**2.6)*.92; pur=np.array([.66,.30,1.0])*(1-smooth(r,20,78)[...,None]*.42)
    def over(o,rgb,a): a=a[...,None]; A=a+o[:,:,3:]*(1-a); c=(rgb*a+o[:,:,:3]*o[:,:,3:]*(1-a))/np.maximum(A,1e-6); return np.dstack([c,A])
    o=over(o,np.broadcast_to(pur,(341,341,3)),gl)
    L=np.zeros((341,341,4)); x0,y0=CX-FS//2,CY-FS//2; L[y0:y0+FS,x0:x0+FS]=f
    m=1-smooth(r,FS/2*.86,FS/2*.99); al=L[:,:,3]*m
    c=np.where(L[:,:,3:]>0,L[:,:,:3],0)
    # colour carried past the edge, so that thinning it draws no dark rim
    halo=np.clip(nd.gaussian_filter(nd.grey_dilation(al,size=(5,5)),1.6)*1.15,0,1); o=over(o,np.broadcast_to(np.array([.16,.02,.28]),(341,341,3)),halo*.9)
    c=np.clip((c-.5)*1.08+.53,0,1); o=over(o,c,al)
    gloss=np.exp(-(((xx-CX+34)*.8+(yy-CY+38)*.6)/9.)**2)*np.exp(-(((yy-CY+38)*.8-(xx-CX+34)*.6)/26.)**2)*.20; o=over(o,np.ones((341,341,3)),gloss)
    return np.clip(o,0,1)
# ---- BC3, as tools/mask/make_mask.py writes the mask's icon
up=lambda x,a:(x+a-1)//a*a
def blk(a): h,w=a.shape[:2]; a=np.pad(a,((0,-h%4),(0,-w%4),(0,0)),'edge'); h,w=a.shape[:2]; return a.reshape(h//4,4,w//4,4,-1).transpose(0,2,1,3,4).reshape(-1,16,a.shape[-1]).astype(float)
def bc1(a):
    B=blk(a); mean=B.mean(1,keepdims=True); D=B-mean; cv=np.einsum('nij,nik->njk',D,D); ax=np.ones((len(B),3))
    for _ in range(6): ax=np.einsum('njk,nk->nj',cv,ax)+1e-6; ax/=np.linalg.norm(ax,axis=1,keepdims=True)
    q=np.einsum('nij,nj->ni',D,ax); hi=mean[:,0]+ax*q.max(1,keepdims=True); lo=mean[:,0]+ax*q.min(1,keepdims=True); pk=lambda c:(lambda c:(np.round(c[:,0]*31/255).astype(int)<<11)|(np.round(c[:,1]*63/255).astype(int)<<5)|np.round(c[:,2]*31/255).astype(int))(np.clip(c,0,255)); c0,c1=pk(hi),pk(lo); sw=c0<c1; c0,c1=np.where(sw,c1,c0),np.where(sw,c0,c1); un=lambda c:np.stack([(c>>11)*255/31,(c>>5&63)*255/63,(c&31)*255/31],-1); A,Z=un(c0),un(c1); pal=np.stack([A,Z,(2*A+Z)/3,(A+2*Z)/3],1); sel=((B[:,:,None]-pal[:,None])**2).sum(-1).argmin(2); sel[c0==c1]=0
    return np.rec.fromarrays([c0.astype('<u2'),c1.astype('<u2'),(sel<<(2*np.arange(16))).sum(1).astype('<u4')]).tobytes()
def bc3(a):
    al=blk(a[...,3:])[...,0]; rgb=a[...,:3]*1.; m=a[...,3:]>0; hi,lo=al.max(1).round(),al.min(1).round(); pal=np.stack([hi,lo]+[((7-i)*hi+i*lo)/7 for i in range(1,7)],1); sel=np.abs(al[:,:,None]-pal[:,None]).argmin(2); sel[hi==lo]=0; bits=(sel.astype(object)<<(3*np.arange(16))).sum(1)
    B=blk(rgb); M=blk(m*1.)[...,0]; w=M.sum(1,keepdims=True); mean=(B*M[...,None]).sum(1)/np.maximum(w,1); flat=np.where(M[...,None]>0,B,mean[:,None]); h=a.shape[0]+3>>2; W_=a.shape[1]+3>>2; img=flat.reshape(h,W_,4,4,3).transpose(0,2,1,3,4).reshape(h*4,W_*4,3); C=np.frombuffer(bc1(img),np.uint8).reshape(-1,8)
    return b''.join(struct.pack('<BB',int(x),int(y))+int(z).to_bytes(6,'little')+c.tobytes() for x,y,z,c in zip(hi,lo,bits,C))
def tiles16(w,h,bh):
    gx=up(w*16,64)//64; y,x=np.mgrid[0:h,0:w]; xb=x*16; g=y//(8*bh)*512*bh*gx+xb//64*512*bh+y%(8*bh)//8*512; a,c=xb&63,y&7; return (g+(a>>5<<8)+(c>>2<<7)+((a>>4&1)<<6)+((c&3)<<4)).reshape(-1)
W_='M034d9bfb'; fs=gamefs.RomFS(D+'Dev/game-files/romfs'); LIKE='UI/Tex/Icon/Item_Bottle.bntx.zs'; MOD=D+'Dev/Bryblee/romfs/'; U=struct.unpack_from; P_=struct.pack_into
def must(ok,*why):   # (run with -O, which leaves asserts out: bfres.py's own are too strict for some creatures)
    if not ok: raise SystemExit(f'soul_icons: {why}')
def put(name,img):
    rel=f'UI/Tex/Icon/{name}.bntx.zs'; src=MOD+rel; t=bytearray(g.z.unpack(open(src,'rb').read(),rel)); size=len(t); r=t.find(b'BRTI'); a=(np.clip(img,0,1)*255+.5).astype(np.uint8)
    must(U('<II',t,r+0x24)==(341,341) and U('<H',t,r+0x16)[0]==1,name); q=86; o=tiles16(q,q,1<<U('<I',t,r+0x34)[0]); sz=U('<I',t,r+0x50)[0]; must(o.max()+16<=sz,name)
    d=np.zeros(sz,np.uint8); d[(o[:,None]+np.arange(16)).reshape(-1)]=np.frombuffer(bc3(a),np.uint8); P_('<I',t,r+0x1c,0x1c06); base_=U('<Q',t,U('<Q',t,r+0x70)[0])[0]; t[base_:base_+sz]=d.tobytes(); must(len(t)==size,name)
    os.makedirs(os.path.dirname(os.path.join(DEST,rel)),exist_ok=True); fs.compress(bytes(t),rel,os.path.join(DEST,rel),like=LIKE)
    k=list(bntx.Bntx(g.z.unpack(open(os.path.join(DEST,rel),'rb').read(),rel)).tex.values())[0]; must(k.name==name,name); z=k.rgba().astype(float); m=a[:,:,3]>40; e=np.abs(z[:,:,:3]-a[:,:,:3])[m].mean(); must(e<9 and np.abs(z[:,:,3]-a[:,:,3]).mean()<3,name,e); return e
E_=[]; S=[]
for i in F:
    k=compose(i); S.append(k); l=(k[:,:,:3]@np.array([.299,.587,.114]))*.85; E_+=[put(f'Item_{W_}_Soul{i}',k),put(f'Item_{W_}_Grey{i}',np.dstack([l,l,l,k[:,:,3]]))]
    if os.path.exists(MOD+f'UI/Tex/Icon/Item_Soul_{i}.bntx.zs'): E_.append(put(f'Item_Soul_{i}',k))
print(len(E_),'icons; how far off as packed, of 255:',round(max(E_),2),'at most')
if len(sys.argv)>3: sm=[np.asarray(Image.fromarray(((k[:,:,:3]*k[:,:,3:]+.24*(1-k[:,:,3:]))*255).astype(np.uint8)).resize((170,170),Image.LANCZOS)) for k in S]; Image.fromarray(np.vstack([np.hstack(sm[j:j+8]) for j in range(0,32,8)])).save(sys.argv[3])
