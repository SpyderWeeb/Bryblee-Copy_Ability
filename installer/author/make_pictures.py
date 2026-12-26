"""The two pictures the mod had from elsewhere, drawn anew (nothing of the game's in them): the aiming mark and the plain
energy ball. usage: make_pictures.py <assets folder>"""
import sys,os
from PIL import Image,ImageDraw,ImageFilter
OUT=sys.argv[1]; N=128; S=8
# the aiming mark: four pointed darts round a small diamond, white with a soft dark edge
m=Image.new('L',(N*S,N*S),0); d=ImageDraw.Draw(m); c=N*S/2; p=lambda pts:d.polygon([(c+x*S,c+y*S) for x,y in pts],fill=255)
for a in ((1,0),(0,1),(-1,0),(0,-1)):
    r=lambda u,v:(a[0]*u-a[1]*v,a[1]*u+a[0]*v); p([r(15,0),r(23,-3),r(43,-1.6),r(43,1.6),r(23,3)])
p([(2.6,0),(0,2.6),(-2.6,0),(0,-2.6)]); m=m.resize((N,N),Image.LANCZOS)
edge=m.filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.GaussianBlur(1.6)).point(lambda v:min(255,int(v*0.9)))
im=Image.merge('RGBA',[Image.new('L',(N,N),0)]*3+[edge]); im.alpha_composite(Image.merge('RGBA',[Image.new('L',(N,N),255)]*3+[m])); im.save(os.path.join(OUT,'reticle.png'))
# the energy ball: a white heart, a yellow-green body, a dark haze
b=Image.new('RGBA',(N,N)); px=b.load(); ss=lambda a,z,x:(lambda t:t*t*(3-2*t))(max(0,min(1,(x-a)/(z-a))))
for y in range(N):
    for x in range(N):
        r=((x-63.5)**2+(y-63.5)**2)**.5/64; heart=1-ss(0.06,0.24,r); body=1-ss(0.18,0.34,r); haze=(1-ss(0.2,0.98,r))*0.4
        a=max(body,haze); k=body/a if a else 0; col=[(h*heart+q*(1-heart))*k+z*(1-k) for h,q,z in zip((255,255,255),(222,244,96),(38,44,20))]; px[x,y]=(*[int(v+.5) for v in col],int(a*255+.5))
b.save(os.path.join(OUT,'energyball.png'))
