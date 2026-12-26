"""The installer's own picture: a violet Soul flame behind a small mask's two eye slits. Drawn here, nothing of the game's.
usage: make_icon.py <out folder>"""
import sys,os,math
from PIL import Image,ImageDraw,ImageFilter
OUT=sys.argv[1]; os.makedirs(OUT,exist_ok=True); N=1024
def flame(c,w,h,col,im):
    pts=[]; cx,by=c
    for i in range(361):
        a=math.radians(i); x=math.sin(a); y=-math.cos(a); up=max(0,-y)
        k=(1-up**1.5*0.93); pts.append((cx+x*w*k+math.sin(up*3.4)*w*0.20*up,by-h*0.32+(y*h*0.68 if y<0 else y*h*0.32)))
    ImageDraw.Draw(im).polygon(pts,fill=col)
im=Image.new('RGBA',(N,N)); flame((512,960),400,900,(76,29,149,255),im); flame((512,930),300,660,(139,92,246,255),im); flame((512,900),200,430,(216,200,255,255),im)
d=ImageDraw.Draw(im)
for s in (-1,1): d.polygon([(512+s*52,742),(512+s*176,664),(512+s*196,730),(512+s*120,784)],fill=(30,12,60,255))
for n in (256,64): im.resize((n,n),Image.LANCZOS).save(os.path.join(OUT,f'bryblee-{n}.png'))
im.resize((256,256),Image.LANCZOS).save(os.path.join(OUT,'bryblee.ico'),sizes=[(s,s) for s in (16,24,32,48,64,128,256)])
