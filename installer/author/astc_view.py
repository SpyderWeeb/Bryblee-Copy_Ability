"""A whole ASTC 4x4 decoder, to look at pictures while making the mod (not part of what players get)."""
import sys,os,struct; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,next(p for p in (os.path.join(HERE,'..','package','builder'),os.path.join(HERE,'..','pkg','builder')) if os.path.isdir(p)))
from astc import *
def wt(level):
    b,k=KIND[level]; o=[]
    for x in range(level):
        l=x&((1<<k)-1); d=x>>k
        if not b:
            r=0; s=6-k
            while s>-k: r|=(l<<s) if s>=0 else (l>>-s); s-=k
            r&=63
        elif k==0: r=((0,32,63) if b==3 else (0,16,32,47,63))[d]
        else:
            A=0x7f if l&1 else 0; h=l>>1
            if b==3: C,B={1:(50,0),2:(23,h*0b1000101),3:(11,(h<<5)|h)}[k]
            else: C,B={1:(28,0),2:(13,h*0b1000010)}[k]
            T=(d*C+B)^A; r=(A&0x20)|(T>>2)
        o.append(r+1 if r>32 else r)
    return o
def h52(p):
    M=0xffffffff
    p^=p>>15;p=(p-(p<<17))&M;p=(p+(p<<7))&M;p=(p+(p<<4))&M;p^=p>>5;p=(p+(p<<16))&M;p^=p>>7;p^=p>>3;p^=(p<<6)&M;p^=p>>17;return p
def part(seed,x,y,n):
    x*=2;y*=2; seed+=(n-1)*1024; r=h52(seed); s=[(r>>(4*i))&15 for i in range(8)]+[(r>>18)&15,(r>>22)&15,(r>>26)&15,((r>>30)|(r<<2))&15]; s=[a*a for a in s]
    if seed&1: a=4 if seed&2 else 5; b=6 if n==3 else 5
    else: a=6 if n==3 else 5; b=4 if seed&2 else 5
    s=[v>>(a if i%2==0 else b) for i,v in enumerate(s[:8])]
    f=[(s[0]*x+s[1]*y+(r>>14))&63,(s[2]*x+s[3]*y+(r>>10))&63,(s[4]*x+s[5]*y+(r>>6))&63 if n>2 else 0,(s[6]*x+s[7]*y+(r>>2))&63 if n>3 else 0]
    return f.index(max(f))
def block(raw):
    v=int.from_bytes(raw,'little'); L=layout(v)
    if L is None: return [[tuple(((v>>(64+16*i))&0xffff)>>8 for i in range(4))]*4]*4
    parts,kinds,at,n,level,(w,h,D,wl,wn,top)=L; c=colours(level); q=[c[x] for x in ise_read(v,at,n,level)]; E=[];i=0
    for k in kinds: m=((k>>2)+1)*2; E.append(ends(k,q[i:i+m])); i+=m
    rev=int(f'{v:0128b}'[::-1],2); W=wt(wl); ws=[W[x] for x in ise_read(rev,0,wn,wl)]; ccs=(v>>top)&3 if D else -1; seed=(v>>13)&1023; out=[]
    for y in range(4):
        row=[]
        for x in range(4):
            ds=(1024+2)//3; gx=(ds*x*(w-1)+32)>>6; gy=(ds*y*(h-1)+32)>>6; jx,fx,jy,fy=gx>>4,gx&15,gy>>4,gy&15; w11=(fx*fy+8)>>4; f=[16-fx-fy+w11,fx-w11,fy-w11,w11]
            def at_(pl):
                g=lambda a,b:ws[(b*w+a)*(D+1)+pl] if a<w and b<h else 0
                return (g(jx,jy)*f[0]+g(jx+1,jy)*f[1]+g(jx,jy+1)*f[2]+g(jx+1,jy+1)*f[3]+8)>>4
            wa=at_(0); wb=at_(1) if D else wa; a,b=E[part(seed,x,y,parts) if parts>1 else 0]
            row.append(tuple((p*(64-(wb if i==ccs else wa))+r*(wb if i==ccs else wa)+32)>>6 for i,(p,r) in enumerate(zip(a,b))))
        out.append(row)
    return out
def picture(b,mip0=True):
    """A bntx (one 2D ASTC 4x4 picture, block linear) -> PIL image."""
    from PIL import Image
    i=b.find(b'BRTI'); w,h=struct.unpack_from('<II',b,i+0x24); lay=struct.unpack_from('<I',b,i+0x34)[0]&7; n=struct.unpack_from('<I',b,i+0x50)[0]; d=b[0x1000:0x1000+n]
    bw,bh=-(-w//4),-(-h//4); gob=1<<lay; pitch=-(-bw*16//64); im=Image.new('RGBA',(bw*4,bh*4)); px=im.load(); memo={}
    for y in range(bh):
        for x in range(bw):
            X=x*16; o=((y//(8*gob))*pitch*gob+(X//64)*gob+(y%(8*gob))//8)*512+((X%64)//32)*256+((y%8)//4)*128+((X%32)//16)*64+((y%4)//2)*32+(y%2)*16
            r=d[o:o+16]
            if r not in memo: memo[r]=block(r) if any(r) else [[(0,0,0,0)]*4]*4
            for j in range(4):
                for k in range(4): px[x*4+k,y*4+j]=memo[r][j][k]
    return im.crop((0,0,w,h))
