"""Changes to a file of the game, as data: what a recipe holds in place of the file. For the game's settings files (BYML):
a list of steps on the tree. For any other: pieces copied from the game's file, with the few bytes between them."""
import struct
from byml import U64,I64,F64,UInt,Bin

# ---- values as JSON (each keeps its kind: a wrong kind is another file) ------------------------------------------------
def out(v):
    if v is None or isinstance(v,(bool,str)): return v
    if isinstance(v,U64): return {'U':int(v)}
    if isinstance(v,I64): return {'I':int(v)}
    if isinstance(v,F64): return {'F':float(v)}
    if isinstance(v,UInt): return {'u':int(v)}
    if isinstance(v,Bin): return {'b':v.hex()}
    if isinstance(v,(int,float)): return v
    if isinstance(v,list): return [out(x) for x in v]
    if isinstance(v,dict): return {'d':{k:out(x) for k,x in v.items()}}
    raise TypeError(type(v))
KIND={'U':U64,'I':I64,'F':F64,'u':UInt,'b':lambda x:Bin(bytes.fromhex(x))}
def back(v):
    if isinstance(v,list): return [back(x) for x in v]
    if isinstance(v,dict):
        (k,x),=v.items()
        return {a:back(b) for a,b in x.items()} if k=='d' else KIND[k](x)
    return v
def same(a,b):
    if type(a) is not type(b): return False
    if isinstance(a,dict): return a.keys()==b.keys() and all(same(a[k],b[k]) for k in a)
    if isinstance(a,list): return len(a)==len(b) and all(map(same,a,b))
    if isinstance(a,float): return struct.pack('<d',a)==struct.pack('<d',b)
    return a==b

# ---- steps: [path, "=", value] set, [path, "x"] taken out, [path, "[]", [[from, to] | [value], ...]] a list put together --
def steps(a,b,path=()):
    if same(a,b): return []
    p=list(path)
    if isinstance(a,dict) and isinstance(b,dict):
        o=[[p+[k],'x'] for k in a if k not in b]
        for k in b: o+=steps(a[k],b[k],path+(k,)) if k in a else [[p+[k],'=',out(b[k])]]
        return o
    if isinstance(a,list) and isinstance(b,list):
        if len(a)==len(b):
            o=[]
            for i,(x,y) in enumerate(zip(a,b)): o+=steps(x,y,path+(i,))
            return o
        import difflib
        ids={}; key=lambda v:ids.setdefault(repr(out(v)),len(ids)); A=[key(v) for v in a]; B=[key(v) for v in b]; q=[]
        for t,i,j,k,l in difflib.SequenceMatcher(None,A,B,autojunk=False).get_opcodes():
            if t=='equal': q.append([i,j])
            else: q+=[[out(v)] for v in b[k:l]]
        return [[p,'[]',q]]
    return [[p,'=',out(b)]]
def apply(root,st):
    box=[root]
    for s in st:
        path=[0]+s[0]; at=box
        for k in path[:-1]: at=at[k]
        k=path[-1]
        if s[1]=='=': at[k]=back(s[2])
        elif s[1]=='x': del at[k]
        else:
            old=at[k]; new=[]
            for q in s[2]: new+=old[q[0]:q[1]] if len(q)==2 else [back(q[0])]
            at[k]=new
    return box[0]

# ---- any other file: [from, length] of the game's file, or "hex", or ["own", from, length] of recipe/own.bin (the mask's own
# mesh and pictures: the mod's, nothing of the game's) -------------------------------------------------------
def pieces(a,b,least=12):
    """b as pieces of a. (Matches found by 8-byte keys, stretched both ways.)"""
    a=bytes(a); b=bytes(b); at={}
    for i in range(0,len(a)-8,4): at.setdefault(a[i:i+8],i)
    o=[]; lit=bytearray(); j=0; near=0
    def flush():
        if lit: o.append(lit.hex()); lit.clear()
    while j<len(b):
        i=near if near<len(a) and a[near:near+8]==b[j:j+8] and j+8<=len(b) else at.get(b[j:j+8])
        if i is None: lit.append(b[j]); j+=1; near+=1; continue
        back_=0
        while back_<len(lit) and i-back_>0 and a[i-back_-1]==lit[-1-back_]: back_+=1
        n=8; step=4096
        while step:
            while a[i+n:i+n+step]==b[j+n:j+n+step] and i+n+step<=len(a) and j+n+step<=len(b): n+=step
            step//=2 if step>1 else step+1
        if n+back_<least: lit.append(b[j]); j+=1; near=i+1; continue
        if back_: del lit[-back_:]
        flush(); o.append([i-back_,n+back_]); j+=n; near=i+n
    flush(); return o
def join(a,ps,own=b''): return b''.join(bytes.fromhex(p) if isinstance(p,str) else own[p[1]:p[1]+p[2]] if p[0]=='own' else bytes(a[p[0]:p[0]+p[1]]) for p in ps)
