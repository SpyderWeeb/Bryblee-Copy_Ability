"""Bryblee: what each state of a creature's animation graph plays, and when it hits (docs/adding-souls.md section 2).
For every command of AS/<graph>.root.asb (the states actors.play takes): its tree of nodes down to the clips, each with
its length in frames, the blackboard value a selector picks by, and the events on it (AnimationEvent/AsNode/<graph>.baev:
AtCollision, the weapon's sensors on, with its frames). A baev container belongs to the event node (type 10) whose GUID,
written out, has the container's key as its FNV-1a hash. Read-only; its output is game data, so it is never committed.
usage: graph.py <game romfs> <actor> [<state regex>]"""
import os,sys,struct,re
sys.path[:0]=[os.path.expanduser(os.path.dirname(os.path.abspath(__file__))+'/../../from-3.0/work/Souls-staging/tools'),os.path.dirname(os.path.abspath(__file__))]
import gamefs,byml2,survey
KIND={1:'by',2:'by',3:'clip',6:'blend',7:'seq',8:'int',9:'together',11:'mat',12:'ctl',14:'random',16:'state'}
def baev(b):
    u=lambda o:struct.unpack_from('<I',b,o)[0]; q=lambda o:struct.unpack_from('<Q',b,o)[0]; f=lambda o:struct.unpack_from('<f',b,o)[0]
    s=lambda o:b[o:b.index(b'\0',o)].decode('latin1')
    r=b.find(struct.pack('<I',0x20100))+8; c,nc=q(r+24),u(r+32); d,nd=q(r+8),u(r+16); out=[]
    keys={u(d+0x18*i):[u(q(d+0x18*i+8)+4*k) for k in range(u(d+0x18*i+16))] for i in range(nd)}
    for i in range(nc):
        e=c+0x18*i; ev=q(e); st=u(e+12); evs=[]
        for k in range(u(e+8)):
            x=ev+st*k; rg=q(x+0x18); n=u(x+0x20)
            evs.append((s(q(x)),[(f(rg+0x18*j+0x10),f(rg+0x18*j+0x14)) for j in range(n)]))
        out.append((u(e+20),evs))
    return keys,out
def key(g):   # (the FNV-1a hash of the node's GUID, written out)
    a,b,c=struct.unpack_from('<IHH',g); h=0x811c9dc5
    for x in ('%08x-%04x-%04x-%s-%s'%(a,b,c,g[8:10].hex(),g[10:].hex())).encode(): h=((h^x)*0x01000193)&0xffffffff
    return h
class Graph:
    def __init__(self,b,events,clips):
        self.b=b; u=self.u=lambda o:struct.unpack_from('<I',b,o)[0]
        self.n=u(0xc); self.head=u(0x10); self.nn=u(0x14); self.no=u(0x18); self.clips=clips
        names=survey.commands(b)
        for k in range(0x14,self.head,4):   # (the pool the command names come from, as survey.commands)
            p=u(k)
            if self.head<p<len(b) and not b[p-1]:
                try:
                    if [survey.cstr(b,u(self.head+0x30*i)+p) for i in range(self.n)]==names: self.pool=p; break
                except Exception: pass
        self.cmd={names[i]:u(self.head+0x30*i+0x2c) for i in range(self.n)}
        self.off=[u(self.no+0x24*i+8) for i in range(self.nn)]; self.type=[struct.unpack_from('<H',b,self.no+0x24*i)[0] for i in range(self.nn)]
        ends=sorted(set(self.off))+[self.off[-1]+0x200]; self.end=[min(ends[ends.index(o)+1],len(b)) for o in self.off]
        evn=[i for i in range(self.nn) if self.type[i]==10]
        keys,cont=events; self.ev={}
        for i in evn:
            k=keys.get(key(b[self.no+0x24*i+0x14:self.no+0x24*i+0x24]))
            if k: self.ev[i]=(cont[k[0]][0],[e for j in k for e in cont[j][1]])
        self.evok=(len(self.ev),len(evn))
    def s(self,o):
        try: return survey.cstr(self.b,self.pool+o)
        except Exception: return '?'
    def param(self,w0,w1):   # (a value, or the blackboard entry it reads)
        if w0>>24&0x80 or w0>>24&0x90: return f'bb{w0&0xffff}'
        return None
    def children(self,i):
        o,e=self.off[i],self.end[i]; ws=[self.u(o+4*k) for k in range((e-o)//4)]
        ptr=sorted({w for w in ws if o<w<e and w%4==0}); out=[]
        for k,p in enumerate(ptr):
            q=ptr[k+1] if k+1<len(ptr) else e
            ent=[self.u(x) for x in range(p,q,4)]
            if ent and ent[-1]<self.nn: out.append((ent[:-1],ent[-1]))
        return out
    def label(self,ent):
        out=[]
        for w in ent:
            if w in (0,): continue
            f=struct.unpack('<f',struct.pack('<I',w))[0]
            if w==0xffffffff: out.append('else')
            elif 1e-3<abs(f)<1e5: out.append(f'{f:g}')
            elif w<4096: out.append(str(w))
            else: out.append(self.s(w-0) if False else hex(w))
        return ','.join(out)
    def tree(self,i,d=0,seen=()):
        if i in seen or d>9: return ['  '*d+f'^{i}']
        t=self.type[i]; o=self.off[i]; pad='  '*d
        if t==10:
            fr,evs=self.ev.get(i,(None,[])); evs=[(n,r) for n,r in evs if n in KEEP or n.startswith('At')]
            return [pad+'* '+'; '.join(f"{n} "+','.join(f'{a:g}-{b:g}' for a,b in r) for n,r in evs)] if evs else []
        head=KIND.get(t,f't{t}')
        if t==3:
            nm=self.s(self.u(o+4)); head+=f' {nm} {self.clips.get(nm,"?")}'
        if t==11: return []
        if t==12:
            f=lambda k:struct.unpack_from('<f',self.b,o+4*k)[0]; vals=[(k,round(f(k),3)) for k in (1,3,5) if f(k) not in (0,)]
            return [pad+'ctl start/end '+str(vals)+(' loop' if self.u(o+4*11)&1 or self.u(o+4*12)==1 else '')]
        out=[pad+head]
        for ent,c in self.children(i):
            sub=self.tree(c,d+1,seen+(i,)); lb=self.label(ent)
            if sub and lb: sub[0]=sub[0]+f'   [{lb}]'
            out+=sub
        return out
KEEP={'ObjThrow','Hold','JumpStart','Land','Launch','Shot','Burst'}
def load(fs,rows,actor):
    d=survey.study(fs,rows,actor); base=os.path.basename(d['graph'])
    ab=fs.read('AS',base+'.zs'); g=base[:-len('.asb')]
    ev=baev(fs.read('AnimationEvent','AsNode',g+'.baev.zs')) if fs.exists('AnimationEvent','AsNode',g+'.baev.zs') else ({},[])
    return Graph(ab,ev,dict(d['clips']))
if __name__=='__main__':
    fs=gamefs.RomFS(sys.argv[1]); rows={r['__RowId']:r for r in byml2.load(fs.read('RSDB','ActorInfo.Product.111.rstbl.byml.zs'))[0]}
    g=load(fs,rows,sys.argv[2]); rx=re.compile(sys.argv[3] if len(sys.argv)>3 else '.')
    print('event nodes matched: %d of %d'%g.evok)
    for c,i in sorted(g.cmd.items()):
        if rx.search(c): print(f'[{c}]'); print('\n'.join(g.tree(i,1)))
