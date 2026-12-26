"""Three masks of Bryblee's own: shell, parts, hair on chains of bones, one painted 1024 texture each. -> <id>.glb, <id>.npz
Frame: Link's head bone, metres; +x his left, +y up, +z ahead. A vertex hangs on ONE bone (as the game's masks do)."""
import numpy as np, json, struct, io, sys
from PIL import Image
rng=np.random.default_rng(7); V=np.array; N=1024
def lerp(a,b,t): return a+(b-a)*t
def ss(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def unit(v): return v/np.maximum(np.linalg.norm(v,axis=-1,keepdims=True),1e-9)
def hexc(h): return V([int(h[i:i+2],16) for i in (1,3,5)])/255.
# ---- where things are in the texture (u0,v0,u1,v1), v down
FACE=(0,0,.5,.5); HAIR=(.5,0,.75,.5); HAIR2=(.75,0,1,.5); WING=(0,.5,.5,1); SW=(.5,.5,1,1)   # (SW: 4 x 4 swatches, each a ramp downward)
def sw(i,t=.5,s=.5): x,y=i%4,i//4; return V([.5+(x+.1+.8*np.clip(s,0,1))/8,.5+(y+.08+.84*np.clip(t,0,1))/8])
class Mesh:
    def __init__(s): s.p=[];s.t=[];s.f=[];s.b=[];s.n=0;s.nr=[]
    def add(s,p,uv,f,bone=0,smooth=None):
        p=np.asarray(p,float).reshape(-1,3); uv=np.asarray(uv,float).reshape(-1,2); f=np.asarray(f,int).reshape(-1,3); bone=np.broadcast_to(bone,(len(p),))
        n=np.zeros_like(p); fn=np.cross(p[f[:,1]]-p[f[:,0]],p[f[:,2]]-p[f[:,0]]); w=np.arange(len(p)) if smooth is None else np.asarray(smooth)
        for k in range(3): np.add.at(n,w[f[:,k]],fn)
        s.p.append(p);s.t.append(uv);s.f.append(f+s.n);s.b.append(bone.copy());s.nr.append(unit(n[w]));s.n+=len(p)
    def done(s): return [np.concatenate(x) for x in (s.p,s.nr,s.t,s.b,s.f)]
def grid(nu,nv,wrap=False):
    f=[]
    for j in range(nv-1):
        for i in range(nu-1): a=j*nu+i; f+=[(a,a+1,a+nu+1),(a,a+nu+1,a+nu)]
    sm=np.arange(nu*nv)
    if wrap: sm=sm.reshape(nv,nu); sm[:,-1]=sm[:,0]; sm=sm.reshape(-1)
    return V(f),sm
# ---- the shell: a patch of an egg between two edge curves, with a face pressed into it
def shell(m,W,D,Hh,cy,low,top,relief,th=80,nu=57,nv=49,thick=.009,inner=2,rim=0):
    a=np.linspace(-1,1,nu); t=np.linspace(0,1,nv); A,Tt=np.meshgrid(a,t); lo,hi=low(A),top(A); y=lo+(hi-lo)*Tt
    def at(A,y,off):
        q=np.sqrt(np.maximum(.04,1-((y-cy)/Hh)**2)); th_=np.radians(th)*A; x=(W+off)*q*np.sin(th_); z=(D+off)*q*np.cos(th_); return np.stack([x,y,z],-1)
    P=at(A,y,0); X,Y=P[...,0]/W,(P[...,1]-cy)/Hh; d=relief(X,Y); out=unit(np.stack([P[...,0]*.35,np.zeros_like(X),P[...,2]+.02],-1)); P=P+out*d[...,None]
    uv=np.stack([FACE[0]+.25+P[...,0]/.36*.5*.96,FACE[1]+.25-(P[...,1]-cy)/.46*.5*.96],-1); f,_=grid(nu,nv); m.add(P,uv,f)
    B=at(A,y,-thick)+out*np.minimum(d,0)[...,None]*.6; g=np.stack([sw(inner,.5)]*(nu*nv)); m.add(B[::2,::2],g[:len(range(0,nv,2))*len(range(0,nu,2))],grid((nu+1)//2,(nv+1)//2)[0][:,::-1])
    # the rolled edge
    loop=np.concatenate([P[0,:],P[1:,-1],P[-1,-2::-1],P[-2:0:-1,0]]); return P,loop
def ring_tube(m,loop,r,i,bone=0,sides=6,closed=True,flat=1.):
    n=len(loop); T=unit(np.roll(loop,-1,0)-np.roll(loop,1,0)) if closed else unit(np.gradient(loop,axis=0)); c=loop.mean(0) if closed else V([0,.07,-.02]); O=unit(loop-c); O=unit(O-(O*T).sum(-1,keepdims=True)*T); Bn=np.cross(T,O); r=np.broadcast_to(r,(n,)); k=n+1 if closed else n
    ang=np.linspace(0,2*np.pi,sides+1); P=[];U=[]
    for j in range(k):
        q=j%n
        for h in ang: P.append(loop[q]+(O[q]*np.cos(h)+Bn[q]*np.sin(h)*flat)*r[q]); U.append(sw(i,.5-.45*np.cos(h),.5))
    f,sm=grid(sides+1,k,True)
    if closed: sm=sm.reshape(k,-1); sm[-1]=sm[0]; sm=sm.reshape(-1)
    m.add(P,U,f[:,::-1],bone,sm)
def ball(m,c,r,i,nu=13,nv=9,bone=0,rot=None):
    th=np.linspace(0,np.pi,nv); ph=np.linspace(0,2*np.pi,nu); P=[(np.sin(t)*np.cos(h),np.cos(t),np.sin(t)*np.sin(h)) for t in th for h in ph]; P=V(P)*r
    if rot is not None: P=P@np.asarray(rot).T
    f,sm=grid(nu,nv,True); sm=sm.reshape(nv,nu); sm[0]=sm[0,0]; sm[-1]=sm[-1,0]; m.add(P+c,[sw(i,j/(nv-1)) for j in range(nv) for _ in range(nu)],f,bone,sm.reshape(-1))
def gem(m,c,w,h,d,i):   # (a cut flame-drop, faceted)
    o=V([(0,1.25,0),(.55,.35,0),(.8,-.25,0),(.45,-.8,0),(0,-1,0),(-.45,-.8,0),(-.8,-.25,0),(-.55,.35,0)])*V([w,h,1]); inn=o*V([.5,.5,1])+V([0,-.05*h,d]); mid=V([0,-.05*h,d*1.05])
    for k in range(8):
        a,b,A,B=o[k],o[(k+1)%8],inn[k],inn[(k+1)%8]; s=.15+.7*((k*3)%8)/8; m.add(V([a,A,B,b])+c,[sw(i,s)]*4,[(0,1,2),(0,2,3)][::1]) ; m.add(V([A,mid,B])+c,[sw(i,.05+.1*(k%2))]*3,[(0,1,2)])
def blade(m,outline,spine,normal,cup,bone=0,rect=WING,nt=17,nw=9,thick=.003,flip=False,i=None):
    """A wing or petal: along `spine` (n x 3), as wide as `outline`(t) to its two sides, cupped, both faces."""
    t=np.linspace(0,1,nt); S=np.stack([np.interp(t,np.linspace(0,1,len(spine)),spine[:,k]) for k in range(3)],-1); T=unit(np.gradient(S,axis=0)); nrm=unit(np.broadcast_to(normal,S.shape)-(np.broadcast_to(normal,S.shape)*T).sum(-1,keepdims=True)*T); side=np.cross(T,nrm); l,r=outline(t); w=np.linspace(0,1,nw)
    for face in (1,-1):
        P=[];U=[]
        for j in range(nt):
            for q in w:
                x=lerp(-l[j],r[j],q); e=(2*q-1); P.append(S[j]+side[j]*x+nrm[j]*(cup(t[j],e)+face*thick*(1-e*e)*(1-.6*t[j])+face*.0004)); U.append((lerp(rect[0]+.006,rect[2]-.006,q if not flip else 1-q),lerp(rect[1]+.006,rect[3]-.006,t[j])) if i is None else sw(i,t[j],q))
        f,_=grid(nw,nt); m.add(P,U,f if face<0 else f[:,::-1],bone)
def catmull(P,n):
    P=np.vstack([2*P[0]-P[1],P,2*P[-1]-P[-2]]); o=[]
    for s in np.linspace(0,len(P)-3-1e-6,n):
        k=int(s); t=s-k; a,b,c,d=P[k:k+4]; o.append(.5*((2*b)+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t**3))
    return V(o)
# ---- hair: chains fall over a head and shoulders, then locks are wound round them
SOLIDS=[((0,.085,-.015),(0,.085,-.015),.152),((0,-.05,-.03),(0,-.12,-.03),.055),((-.12,-.2,-.03),(.12,-.2,-.03),.062),((0,-.22,-.03),(0,-.5,-.03),.115)]
def push(p,r):
    for a,b,R in SOLIDS:
        a,b=V(a),V(b); ab=b-a; L=ab@ab; t=np.clip(((p-a)@ab)/L,0,1) if L>0 else np.zeros(len(p)); c=a+t[:,None]*ab; d=p-c; n=np.linalg.norm(d,axis=1); k=n<R+r; p[k]=c[k]+d[k]/np.maximum(n[k,None],1e-6)*(R+r)
    return p
def fall(root,way,seg,n,stiff=.0,r=.022,steps=500,g=(0,-1,-.1)):
    way=unit(V(way)); p=root+np.arange(n+1)[:,None]*seg*way; rest=p.copy(); old=p.copy(); g=V(g)*.0009
    for s in range(steps):
        v=(p-old)*.9; old=p.copy(); p=p+v+g; k=stiff*np.linspace(1,0,n+1)[:,None]**2; p=p+(rest-p)*k
        for _ in range(12):
            p[0]=root; p[1]=root+way*seg
            for i in range(1,n):
                d=p[i+1]-p[i]; L=np.linalg.norm(d); e=d*(1-seg/L); q=0 if i==1 else .5; p[i]+=e*q; p[i+1]-=e*(1-q)
            p[2:]=push(p[2:],r)
    return p
def along(ctrl,n,wave=0.,ph=0.):
    """A guide curve cut into n equal pieces."""
    C=catmull(V(ctrl,float) if False else np.asarray(ctrl,float),160); t=np.linspace(0,1,160); T=unit(np.gradient(C,axis=0)); S=unit(np.cross(T,V([0,.3,1.]))); C=C+S*(wave*np.sin(ph+t*9.5)*ss(.25,.6,t))[:,None]
    d=np.r_[0,np.cumsum(np.linalg.norm(np.diff(C,axis=0),axis=1))]; q=np.linspace(0,d[-1],n+1); return np.stack([np.interp(q,d,C[:,k]) for k in range(3)],-1)
class Hair:
    def __init__(s): s.bones=[('Head',-1,V([0,0,0.]))]; s.ch=[]
    def chain(s,name,pts,**kw):
        ids=[]; par=0
        for k in range(len(pts)-1): s.bones.append((f'Hair_{name}_{k+1}',par,pts[k])); par=len(s.bones)-1; ids.append(par)
        s.ch.append({'name':name,'bones':ids,'tip':[float(x) for x in pts[-1]],**kw}); return ids
def lock(m,pts,ids,off,width,rect,curl=0.,phase=0.,flat=.42,sides=7,end=1.,taper=.75,root=.55):
    """One lock along a chain: two rings a bone, each ring on that bone alone."""
    n=len(ids); k=2*n+1; C=catmull(pts,k); T=unit(np.gradient(C,axis=0)); O=C-V([0,.06,-.02]); O[:,1]*=.25; O=unit(O-(O*T).sum(-1,keepdims=True)*T); S=np.cross(T,O); P=[];U=[];B=[]; ang=np.linspace(0,2*np.pi,sides+1); t=np.linspace(0,1,k)
    lim=min(k,int(round(end*(k-1)))+1); tt=np.linspace(0,1,lim)
    for j in range(lim):
        u=tt[j]; w=width*(root*.45+(1-root*.45)*ss(-.03,.17,u))*(1-u**2.2)**taper; w=max(w,.0006); h=phase+curl*u*2*np.pi; o=off[0]*(1+.5*u)*S[j]+off[1]*O[j]+(np.cos(h)*S[j]+np.sin(h)*O[j])*abs(curl)*.011*ss(.08,.5,u)
        for a in ang: P.append(C[j]+o+(S[j]*np.cos(a)+O[j]*np.sin(a)*flat)*w); U.append((lerp(rect[0]+.01,rect[2]-.01,a/(2*np.pi)),lerp(rect[1]+.008,rect[3]-.008,u*.98))); B.append(ids[min(n-1,j//2)])
    f,sm=grid(sides+1,lim,True); m.add(P,U,f,V(B),sm)
    q=len(P)//lim; m.add(np.vstack([P[:q],C[0]+off[1]*O[0]-T[0]*width*.25]),U[:q]+[U[0]],[(i+1,i,q) for i in range(q-1)],ids[0])   # (its root closed)
# ---- painting
def canvas(): return np.zeros((N,N,3)),np.full((N,N),.6),np.zeros((N,N))
def region(r): y,x=np.mgrid[int(r[1]*N):int(r[3]*N),int(r[0]*N):int(r[2]*N)]; return (slice(int(r[1]*N),int(r[3]*N)),slice(int(r[0]*N),int(r[2]*N))),(x+.5-r[0]*N)/((r[2]-r[0])*N),(y+.5-r[1]*N)/((r[3]-r[1])*N)
def over(a,c,m): return a*(1-m[...,None])+np.asarray(c)*m[...,None]
def noise(sh,k,seed): r=np.random.default_rng(seed).random((k[1],k[0])).astype(np.float32); import cv2; return cv2.resize(r,(sh[1],sh[0]),interpolation=cv2.INTER_CUBIC)
def paint_hair(img,rg,r,cols,seed,rough=.42):
    s,u,v=region(r); t=v; c=np.stack([np.interp(t,np.linspace(0,1,len(cols)),[hexc(h)[k] for h in cols]) for k in range(3)],-1); st=noise(u.shape,(46,5),seed)*.6+noise(u.shape,(110,3),seed+1)*.4; c=c*(.62+.76*st)[...,None]; b=np.exp(-((v-.16)/.05)**2)*.35+np.exp(-((v-.5)/.07)**2)*.18; c=c+(b*(.5+st))[...,None]*hexc(cols[-1])*.8; img[s]=np.clip(c,0,1); rg[s]=rough
def swatches(img,rg,mt,l):
    for i,(a,b,ro,me) in enumerate(l):
        x,y=i%4,i//4; s=(slice(N//2+y*N//8,N//2+(y+1)*N//8),slice(N//2+x*N//8,N//2+(x+1)*N//8)); t=np.linspace(0,1,N//8)[:,None,None]; img[s]=hexc(a)*(1-t)+hexc(b)*t; rg[s]=ro; mt[s]=me
def face_xy(cy): s,u,v=region(FACE); return s,(u-.5)*.36/.96,cy-(v-.5)*.46/.96
def line(X,Y,P,w):   # (distance to a polyline, tapering)
    P=V(P); d=np.full(X.shape,9.); 
    for a,b in zip(P[:-1],P[1:]): ab=b-a; t=np.clip(((X-a[0])*ab[0]+(Y-a[1])*ab[1])/max(ab@ab,1e-12),0,1); d=np.minimum(d,np.hypot(X-a[0]-t*ab[0],Y-a[1]-t*ab[1]))
    return 1-ss(w*.7,w*1.3,d)
def bez(a,b,c,n=24): t=np.linspace(0,1,n)[:,None]; return (1-t)**2*V(a)+2*t*(1-t)*V(b)+t*t*V(c)
def almond(X,Y,c,w,h,tilt,k=1.6):
    ca,sa=np.cos(tilt),np.sin(tilt); x=((X-c[0])*ca+(Y-c[1])*sa)/w; y=(-(X-c[0])*sa+(Y-c[1])*ca)/h; e=1-np.abs(x)**k; return (1-ss(-.12,.12,np.abs(y)-e))*(1-ss(1,1.05,np.abs(x))),x,y
G=lambda x,s:np.exp(-(x/s)**2)
exec(open('designs.py').read())
def glb(name,m,h,img,rg,mt,extra):
    p,n,t,b,f=m.done(); W=[]; 
    for q,(nm,par,pos) in enumerate(h.bones): W.append(pos)
    W=V(W); bufs=[]; views=[]; acc=[]
    def view(d,target=None): 
        while sum(map(len,bufs))%4: bufs.append(b'\0')
        views.append({'buffer':0,'byteOffset':sum(map(len,bufs)),'byteLength':len(d),**({'target':target} if target else {})}); bufs.append(d); return len(views)-1
    def ac(a,ct,ty,tg=None,mm=False): acc.append({'bufferView':view(a.tobytes(),tg),'componentType':ct,'count':len(a),'type':ty,**({'min':a.min(0).tolist(),'max':a.max(0).tolist()} if mm else {})}); return len(acc)-1
    J=np.zeros((len(p),4),np.uint8); J[:,0]=b; Wt=np.zeros((len(p),4),np.float32); Wt[:,0]=1
    at={'POSITION':ac(p.astype('f4'),5126,'VEC3',34962,True),'NORMAL':ac(n.astype('f4'),5126,'VEC3',34962),'TEXCOORD_0':ac(t.astype('f4'),5126,'VEC2',34962),'JOINTS_0':ac(J,5121,'VEC4',34962),'WEIGHTS_0':ac(Wt,5126,'VEC4',34962)}; ix=ac(f.astype('u2').reshape(-1),5123,'SCALAR',34963)
    ib=np.tile(np.eye(4,dtype='f4'),(len(W),1,1)); ib[:,3,:3]=-W; iba=ac(ib.reshape(-1,16),5126,'MAT4')
    im=[]
    for a in (img,np.stack([np.ones_like(rg),rg,mt],-1)): o=io.BytesIO(); Image.fromarray((np.clip(a,0,1)*255+.5).astype('u1')).save(o,'PNG'); im.append({'bufferView':view(o.getvalue()),'mimeType':'image/png'})
    nodes=[{'name':nm,'translation':[float(x) for x in (pos-(W[par] if par>=0 else 0))]} for nm,par,pos in h.bones]
    for q,(nm,par,pos) in enumerate(h.bones):
        if par>=0: nodes[par].setdefault('children',[]).append(q)
    nodes.append({'name':name,'mesh':0,'skin':0}); g={'asset':{'version':'2.0','generator':'Bryblee mask maker'},'scene':0,'scenes':[{'nodes':[0,len(nodes)-1]}],'nodes':nodes,'meshes':[{'name':name,'primitives':[{'attributes':at,'indices':ix,'material':0}]}],'skins':[{'joints':list(range(len(W))),'inverseBindMatrices':iba,'skeleton':0}],'materials':[{'name':'Mt_Mask','pbrMetallicRoughness':{'baseColorTexture':{'index':0},'metallicRoughnessTexture':{'index':1}}}],'textures':[{'source':0,'sampler':0},{'source':1,'sampler':0}],'samplers':[{'magFilter':9729,'minFilter':9987}],'images':im,'accessors':acc,'bufferViews':views,'extras':{'hair':h.ch,**extra}}
    B=b''.join(bufs); B+=b'\0'*(-len(B)%4); g['buffers']=[{'byteLength':len(B)}]; j=json.dumps(g,separators=(',',':')).encode(); j+=b' '*(-len(j)%4); open(name+'.glb','wb').write(struct.pack('<4sII',b'glTF',2,28+len(j)+len(B))+struct.pack('<I4s',len(j),b'JSON')+j+struct.pack('<I4s',len(B),b'BIN\0')+B)
    np.savez_compressed(name+'.npz',p=p,n=n,t=t,b=b,f=f,W=W,par=V([x[1] for x in h.bones]),names=V([x[0] for x in h.bones]),img=(np.clip(img,0,1)*255+.5).astype('u1'),rg=(rg*255).astype('u1'),mt=(mt*255).astype('u1'))
    print(name,len(p),'vertices',len(f),'triangles',len(W)-1,'hair bones; box',p.min(0).round(3),p.max(0).round(3))
if __name__=='__main__':
    for d in (sys.argv[1:] or ('glimmerwing','duskmoth','bellcap')): globals()[d]()
