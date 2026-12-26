"""Recolours a picture of the game in place. The game's pictures are ASTC (4x4 blocks of 16 bytes); each block names two
or more colours and how far each pixel lies between them. Only those colours are changed: no picture is unpacked and
packed again, so nothing is lost and no codec is needed. (ASTC specification, Khronos Data Format, chapter 23.)"""
from functools import lru_cache
LEVELS=[(2,0,1),(3,3,0),(4,0,2),(5,5,0),(6,3,1),(8,0,3),(10,5,1),(12,3,2),(16,0,4),(20,5,2),(24,3,3),(32,0,5),(40,5,3),(48,3,4),(64,0,6),(80,5,4),(96,3,5),(128,0,7),(160,5,5),(192,3,6),(256,0,8)]
KIND={n:(b,k) for n,b,k in LEVELS}
def ise_bits(n,level): b,k=KIND[level]; return n*k+(-(-8*n//5) if b==3 else -(-7*n//3) if b==5 else 0)
def _trits(T):
    b=lambda i:(T>>i)&1; v=lambda h,l:(T>>l)&((1<<(h-l+1))-1)
    if v(4,2)==7: C=(v(7,5)<<2)|v(1,0); t4=t3=2
    else:
        C=v(4,0)
        if v(6,5)==3: t4=2; t3=b(7)
        else: t4=b(7); t3=v(6,5)
    c=lambda i:(C>>i)&1
    if C&3==3: t2=2; t1=c(4); t0=(c(3)<<1)|(c(2)&(1^c(3)))
    elif (C>>2)&3==3: t2=2; t1=2; t0=C&3
    else: t2=c(4); t1=(C>>2)&3; t0=(c(1)<<1)|(c(0)&(1^c(1)))
    return t0,t1,t2,t3,t4
def _quints(Q):
    b=lambda i:(Q>>i)&1
    if (Q>>1)&3==3 and (Q>>5)&3==0: return 4,4,(b(0)<<2)|((b(4)&(1^b(0)))<<1)|(b(3)&(1^b(0)))
    if (Q>>1)&3==3: q2=4; C=(((Q>>3)&3)<<3)|((3^((Q>>5)&3))<<1)|b(0)
    else: q2=(Q>>5)&3; C=Q&31
    return ((C>>3)&3,4,q2) if C&7==5 else (C&7,(C>>3)&3,q2)
TR=[_trits(i) for i in range(256)]; QU=[_quints(i) for i in range(128)]
TI={}; QI={}
for i,t in enumerate(TR): TI.setdefault(t,i)
for i,t in enumerate(QU): QI.setdefault(t,i)
SHAPE={3:(5,(2,2,1,2,1)),5:(3,(3,2,2))}   # how many go together; how many bits of the packed part follow each
def ise_read(v,at,n,level):
    b,k=KIND[level]; out=[]; m=(1<<k)-1; end=at+ise_bits(n,level)
    get=lambda p,w:((v>>p)&((1<<w)-1)) if p+w<=end else ((v>>p)&((1<<max(0,end-p))-1))
    if not b: return [(v>>(at+i*k))&m for i in range(n)]
    many,parts=SHAPE[b]
    while len(out)<n:
        low=[]; T=0; s=0
        for w in parts: low.append(get(at,k)); at+=k; T|=get(at,w)<<s; at+=w; s+=w
        out+=[(d<<k)|l for d,l in zip((TR if b==3 else QU)[T],low)]
    return out[:n]
def ise_write(vals,level):
    """-> (bits, how many)"""
    b,k=KIND[level]; n=len(vals); v=0; at=0; m=(1<<k)-1
    if not b:
        for x in vals: v|=x<<at; at+=k
        return v,at
    many,parts=SHAPE[b]
    for i in range(0,n,many):
        g=(list(vals[i:i+many])+[0]*many)[:many]; T=(TI if b==3 else QI)[tuple(x>>k for x in g)]
        for x,w in zip(g,parts): v|=(x&m)<<at; at+=k; v|=(T&((1<<w)-1))<<at; T>>=w; at+=w
    total=ise_bits(n,level); return v&((1<<total)-1),total
@lru_cache(None)
def colours(level):
    """The 0-255 value of each stored number at this level."""
    b,k=KIND[level]; out=[]
    for x in range(level):
        l=x&((1<<k)-1); d=x>>k
        if not b:
            r=0; s=8-k
            while s>-k: r|=(l<<s) if s>=0 else (l>>-s); s-=k
            out.append(r&255); continue
        A=0x1ff if l&1 else 0; h=l>>1; B=0
        if b==3:
            C={1:204,2:93,3:44,4:22,5:11,6:5}[k]
            if k==2: B=h*0b100010110
            elif k==3: B=(h<<7)|(h<<2)|h
            elif k==4: B=(h<<6)|h
            elif k==5: B=(h<<5)|(h>>2)
            elif k==6: B=(h<<4)|(h>>4)
        else:
            C={1:113,2:54,3:26,4:13,5:6}[k]
            if k==2: B=h*0b100001100
            elif k==3: B=(h<<7)|(h<<1)|(h>>1)
            elif k==4: B=(h<<6)|(h>>1)
            elif k==5: B=(h<<5)|(h>>3)
        T=(d*C+B)^A; out.append((A&0x80)|(T>>2))
    return out
@lru_cache(None)
def nearest(level):
    c=colours(level); return [min(range(level),key=lambda i:abs(c[i]-t)) for t in range(256)]
@lru_cache(None)
def _signed(level):
    """base+offset pairs: {(first colour, offset): the two stored numbers}"""
    c=colours(level); o={}
    for i,a in enumerate(c):
        for j,b in enumerate(c):
            base=(a>>1)|(b&0x80); d=(b>>1)&0x3f; d-=0x40 if d&0x20 else 0
            o.setdefault((base,d),(i,j))
    return o
@lru_cache(None)
def pair(level,t0,t1):
    """The stored base and offset nearest to going from t0 to t1. -> (numbers, first, offset)"""
    k,v=min(_signed(level).items(),key=lambda q:abs(q[0][0]-t0)+abs(max(0,min(255,q[0][0]+q[0][1]))-t1)+(1000 if q[0][1]<0 else 0)); return v,k
def layout(v):
    """Where a block's colours are: None for a one-colour block, else (parts, kinds, bit, how many, level, weight info)."""
    m=v&0x7ff
    if m&0x1ff==0x1fc: return None
    bit=lambda i:(m>>i)&1; A=(m>>5)&3; B=(m>>7)&3; D=bit(10); H=bit(9)
    if m&3:
        R=bit(4)|bit(0)<<1|bit(1)<<2; q=(m>>2)&3
        if q==0: w,h=B+4,A+2
        elif q==1: w,h=B+8,A+2
        elif q==2: w,h=A+2,B+8
        elif B&2: w,h=(B&1)+2,A+2
        else: w,h=A+2,(B&1)+6
    else:
        R=bit(4)|bit(2)<<1|bit(3)<<2; q=(m>>7)&3
        if q==0: w,h=12,A+2
        elif q==1: w,h=A+2,12
        elif q==2: w,h=A+6,((m>>9)&3)+6; D=H=0
        else: w,h=((6,10),(10,6))[A&1]
    wl=((2,3,4,5,6,8),(10,12,16,20,24,32))[H][R-2]; wn=w*h*(D+1); wb=ise_bits(wn,wl); parts=((v>>11)&3)+1; top=128-wb
    if parts==1: kinds=[(v>>13)&15]; at=17
    else:
        s=(v>>23)&3; at=29
        if s==0: kinds=[(v>>25)&15]*parts
        else:
            x=3*parts-4; top-=x; e=((v>>25)&15)|(((v>>top)&((1<<x)-1))<<4)
            kinds=[((s-1+((e>>i)&1))<<2)|((e>>(parts+2*i))&3) for i in range(parts)]
    if D: top-=2
    n=sum(((k>>2)+1)*2 for k in kinds); level=max(l for l,_,_ in LEVELS if l>=6 and ise_bits(n,l)<=top-at)
    return parts,kinds,at,n,level,(w,h,D,wl,wn,top)
def ends(kind,q):
    """The two colours (r,g,b,a) that stored values say."""
    if kind==0: return (q[0],)*3+(255,),(q[1],)*3+(255,)
    if kind==1: a=(q[0]>>2)|(q[1]&0xc0); b=min(255,a+(q[1]&0x3f)); return (a,)*3+(255,),(b,)*3+(255,)
    if kind==4: return (q[0],)*3+(q[2],),(q[1],)*3+(q[3],)
    def bts(i): a,b=q[i+1],q[i]; d=(a>>1)&0x3f; return (b>>1)|(a&0x80),d-0x40 if d&0x20 else d
    cl=lambda x:max(0,min(255,x)); bc=lambda c:((c[0]+c[2])>>1,(c[1]+c[2])>>1,c[2],c[3])
    if kind==5: (a,d),(p,e)=bts(0),bts(2); return (a,)*3+(p,),(cl(a+d),)*3+(cl(p+e),)
    if kind in (6,10): x=(255,255) if kind==6 else (q[4],q[5]); return tuple((c*q[3])>>8 for c in q[:3])+(x[0],),tuple(q[:3])+(x[1],)
    if kind in (8,12):
        x=(255,255) if kind==8 else (q[6],q[7]); a=(q[0],q[2],q[4],x[0]); b=(q[1],q[3],q[5],x[1])
        return (a,b) if sum(b[:3])>=sum(a[:3]) else (bc(b),bc(a))
    if kind in (9,13):
        z=[bts(i) for i in range(0,len(q),2)]; z+= [(255,0)] if kind==9 else []
        a=tuple(cl(p) for p,_ in z); b=tuple(cl(p+d) for p,d in z)
        return (a,b) if sum(d for _,d in z[:3])>=0 else (bc(b),bc(a))
    raise ValueError(f'colour kind {kind} not in the game\'s icons')
def put(kind,s,q,level,change):
    """The stored numbers of the changed colours."""
    near=nearest(level); cl=lambda c:[max(0,min(255,int(round(x)))) for x in c]; s=list(s); a,b=ends(kind,q); t0,t1=cl(change(a[:3])),cl(change(b[:3]))
    mean=lambda t:int(round(sum(t)/3))
    if kind in (0,4): s[0],s[1]=near[mean(t0)],near[mean(t1)]
    elif kind in (6,10): s[:3]=[near[x] for x in t1]
    elif kind in (8,12):
        if sum(t1)<sum(t0): t0=t1=[(x+y)//2 for x,y in zip(t0,t1)]
        n0,n1=[near[x] for x in t0],[near[x] for x in t1]; c=colours(level)
        if sum(c[i] for i in n1)<sum(c[i] for i in n0): n0=n1
        if kind==12 and a[3]!=q[6]: s[6],s[7]=s[7],s[6]   # (stored the other way round: its two alphas too)
        s[0:6]=[x for p in zip(n0,n1) for x in p]
    elif kind in (1,5):
        if kind==5: (s[0],s[1]),_=pair(level,mean(t0),mean(t1))
        else:
            c=colours(level); m0,m1=mean(t0),mean(t1); g=lambda i,j:((c[i]>>2)|(c[j]&0xc0),c[j]&0x3f)
            s[0],s[1]=min(((i,j) for i in range(level) for j in range(level)),key=lambda p:abs(g(*p)[0]-m0)+abs(min(255,sum(g(*p)))-m1))
    elif kind in (9,13):
        if sum(t1)<sum(t0): t0=t1=[(x+y)//2 for x,y in zip(t0,t1)]
        zs=[pair(level,x,y) for x,y in zip(t0,t1)]
        if kind==13 and _alpha_swapped(q): z=pair_any(level,a[3],b[3]); s[6],s[7]=z
        s[0:6]=[x for z in zs for x in z[0]]
    return s
def _alpha_swapped(q): return sum(((q[i+1]>>1)&0x3f)-(0x40 if (q[i+1]>>1)&0x20 else 0) for i in (0,2,4))<0
@lru_cache(None)
def pair_any(level,t0,t1): return min(_signed(level).items(),key=lambda q:abs(q[0][0]-t0)+abs(max(0,min(255,q[0][0]+q[0][1]))-t1))[1]
def recolour(data,change):
    """data: the picture's blocks. change: (r,g,b) 0-255 -> (r,g,b)."""
    out=bytearray(data); done={}
    for p in range(0,len(data)-15,16):
        raw=data[p:p+16]
        if raw not in done: done[raw]=_block(raw,change)
        out[p:p+16]=done[raw]
    return bytes(out)
def _block(raw,change):
    v=int.from_bytes(raw,'little')
    if not v: return raw
    L=layout(v)
    if L is None:   # (one colour, 16 bits a channel)
        c=[(v>>(64+16*i))&0xffff for i in range(3)]; t=change(tuple(x/257 for x in c))
        for i,x in enumerate(t): v=v&~(0xffff<<(64+16*i))|max(0,min(65535,int(round(x*257))))<<(64+16*i)
        return v.to_bytes(16,'little')
    parts,kinds,at,n,level,_=L; s=ise_read(v,at,n,level); c=colours(level); new=[]; i=0
    for k in kinds: m=((k>>2)+1)*2; new+=put(k,s[i:i+m],[c[x] for x in s[i:i+m]],level,change); i+=m
    bits,total=ise_write(new,level); mask=((1<<total)-1)<<at
    return (v&~mask|bits<<at).to_bytes(16,'little')

def grey(c): l=(c[0]*0.299+c[1]*0.587+c[2]*0.114)*0.85; return l,l,l
