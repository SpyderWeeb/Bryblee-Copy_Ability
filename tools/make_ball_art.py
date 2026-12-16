"""Bryblee v0.9.8: Phantom Ganon's energy ball drawn by the mod, in layers (original pictures, made here; none of the
game's): a haze, a white core, the shell's rim (a ring: a billboard always faces the camera, so a ring reads as a
sphere's edge), and three spark pictures shown in turn. 256 x 256 RGBA, white or near white where the script tints them.
usage: make_ball_art.py <out folder> [<another out folder> ...]  (writes assets/pgball_*.png in each)"""
import os,sys,math,random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
N=256
yy,xx=np.mgrid[0:N,0:N]; r=np.hypot(xx-(N-1)/2,yy-(N-1)/2)/(N/2)   # 0 at the middle, 1 at the edge
def save(name,rgb,a):
    img=np.dstack([np.clip(rgb[...,i],0,255) for i in range(3)]+[np.clip(a,0,255)]).astype(np.uint8)
    for out in OUTS:
        d=os.path.join(out,'assets'); os.makedirs(d,exist_ok=True)
        Image.fromarray(img,'RGBA').save(os.path.join(d,f'pgball_{name}.png'))
def col(c,shape=r): return np.stack([np.full_like(shape,c[0],dtype=float),np.full_like(shape,c[1],dtype=float),np.full_like(shape,c[2],dtype=float)],-1)
OUTS=sys.argv[1:]
# haze: a soft teal-white glow, falling off to nothing at the edge
a=255*np.clip(1-r,0,1)**2.2
save('haze',col((210,255,245)),a)
# core: white in the middle, cyan toward its edge, a hard-ish bright ball in a soft glow
t=np.clip(r/0.55,0,1)
rgb=np.stack([255-(255-150)*t**1.5,255-(255-250)*t,255-(255-240)*t],-1)
a=255*(np.clip(1-(r/0.30)**4,0,1)*0.9+np.clip(1-r/0.55,0,1)**1.6*0.7); a=np.clip(a,0,255)
save('core',rgb,a)
# ring: the shell's rim at 0.42 of the half-size, thin and bright, with a faint inside
rim=np.exp(-((r-0.42)/0.035)**2); inside=np.clip(1-(r/0.42)**6,0,1)*0.10
save('ring',col((235,255,250)),255*np.clip(rim+inside,0,1)*np.clip((1-r)*4,0,1))
# sparks: wisps and motes round the shell (0.25 to 0.5 of the half-size), three different scatters
for k in range(3):
    random.seed(1000+k)
    big=Image.new('RGBA',(N*2,N*2),(0,0,0,0)); d=ImageDraw.Draw(big)
    for _ in range(14):   # curved wisps
        ang=random.uniform(0,2*math.pi); rad=random.uniform(0.30,0.46)*N; sweep=random.uniform(0.25,0.7); w=random.randint(2,5)
        pts=[]
        for s in range(12):
            a2=ang+sweep*s/11; rr=rad+math.sin(s/11*math.pi)*random.uniform(-6,10)
            pts.append((N+rr*2*math.cos(a2)*0.5*2/2*1.0*1, N+rr*2*math.sin(a2)*0.5*2/2*1.0*1))
        c=(random.randint(120,200),255,random.randint(215,245),random.randint(150,230))
        d.line(pts,fill=c,width=w*2,joint='curve')
    for _ in range(40):   # motes
        ang=random.uniform(0,2*math.pi); rad=random.uniform(0.22,0.50)*N*2; s=random.randint(2,6)
        x=N+rad*math.cos(ang); y=N+rad*math.sin(ang)
        c=(255,255,255,random.randint(160,255)) if random.random()<0.6 else (40,90,80,random.randint(120,200))
        d.ellipse([x-s,y-s,x+s,y+s],fill=c)
    glow=big.filter(ImageFilter.GaussianBlur(6))
    out=Image.alpha_composite(glow,big).resize((N,N),Image.LANCZOS)
    arr=np.array(out).astype(float)
    save(f'spark{k}',arr[...,:3],arr[...,3])
print('made', ['haze','core','ring','spark0','spark1','spark2'],'in',OUTS)
