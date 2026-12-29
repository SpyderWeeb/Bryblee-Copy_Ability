"""Every file the builder made against the mod's own, unpacked. usage: compare.py <game romfs> <built folder> <mod folder>"""
import sys,os; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,next(p for p in (os.path.join(HERE,'..','package','builder'),os.path.join(HERE,'..','pkg','builder')) if os.path.isdir(p)))
import gamefiles as g,collections
import build,icons,numpy as np
from dropped import why
G=g.Game(sys.argv[1]); A,B=sys.argv[2:4]; DRAWN={f for l in build.face_icons(build.load('romfs.json')['files']).values() for f in l}
def alike(x,y):
    """Two icons as pictures: how far apart, of 255."""
    q=[]; yy,xx=np.mgrid[0:341,0:341]
    for b in (x,y): q.append(icons.Tex(b,'').at_(xx.reshape(-1),yy.reshape(-1)).astype(float))
    m=q[0][:,3]>40; return float(np.abs(q[0]-q[1])[m].mean())
ls=lambda r:{os.path.relpath(os.path.join(d,f),r).replace(os.sep,'/') for d,_,fs in os.walk(r) for f in fs}
rd=lambda p:G.z.unpack(open(p,'rb').read()) if p.endswith('.zs') else open(p,'rb').read(); n=collections.Counter(); left=collections.Counter()
for t in ('romfs','sounds'):
    a,b=ls(f'{A}/{t}'),ls(f'{B}/{t}')
    for f in sorted(a|b):
        if f not in b: print('only built:',t,f)
        elif f not in a: left[why(f) or ('sound of a form taken out' if t=='sounds' else 'same as the game\'s own' if G.has(f) and G.read(f)==rd(f'{B}/romfs/{f}') else 'UNEXPLAINED '+f)]+=1
        else:
            x,y=rd(f'{A}/{t}/{f}'),rd(f'{B}/{t}/{f}'); n[t+(' the same' if x==y else ' different')]+=1
            if f in DRAWN:
                if x!=y: d=alike(x,y); n['  of these drawn icons']+=1; d<2 or print('different:',t,f,'drawn otherwise:',round(d,1))
            elif x!=y: n['  of these grey icons']+=bool(why(f)); why(f) or print('different:',t,f,len(x),len(y))
print(dict(n)); print('left out on purpose:',dict(left))
