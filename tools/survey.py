"""Bryblee: what a creature's game files say, before a form is written for it (docs/adding-souls.md section 2, step 1).
Prints, for each actor: its animation graph and the graph's commands (the states actors.play takes), its clips with their
lengths in frames, its movement speeds, the size of its model, whether its pack has an attack sensor (form_weapons.py
needs one) and how many 3.0 icons / pickups its Soul has. Read-only: it writes nothing, and its output is game data, so
it is never committed.
usage: survey.py <game romfs> [--brief] <actor> [<actor> ...]     e.g. survey.py ~/.../romfs Enemy_Keese Enemy_Guay"""
import os,sys,struct
sys.path[:0]=[os.path.expanduser(os.path.dirname(os.path.abspath(__file__))+'/../../from-3.0/work/Souls-staging/tools')]
import gamefs,byml2
def cstr(b,o): return b[o:b.index(b'\0',o)].decode('latin1')
def commands(b):
    """The graph's command names (ASB 0x41b: count at 0xc, entries of 0x30 at the header's end, names in the string pool)."""
    if b[:4]!=b'ASB ' or struct.unpack_from('<I',b,4)[0]!=0x41b: raise ValueError('not an ASB 0x41b')
    n,head=struct.unpack_from('<I',b,0xc)[0],struct.unpack_from('<I',b,0x10)[0]
    # (the pool starts where the last of the header's section offsets points: the one that gives every name whole)
    for k in range(0x14,head,4):
        pool=struct.unpack_from('<I',b,k)[0]
        if not head<pool<len(b) or b[pool-1]: continue
        try: out=[cstr(b,struct.unpack_from('<I',b,head+0x30*i)[0]+pool) for i in range(n)]
        except (ValueError,struct.error): continue
        if all(s and (s[0].isalpha() or s[0]=='_') and s.isprintable() for s in out) and all(b[struct.unpack_from('<I',b,head+0x30*i)[0]+pool-1]==0 for i in range(n)) and out==sorted(out): return out
    raise ValueError('no string pool found')
def clips(b):
    """[(clip, frames)] of an .anim.bfres (FSKA entries of 0x50 from the first; the frame count at +0x40)."""
    n=len(gamefs.anim_names(b)); p=struct.unpack_from('<Q',b,0x58)[0]; out=[]
    if b[p:p+4]!=b'FSKA': p=b.find(b'FSKA')
    for i in range(n):
        o=p+0x50*i
        if b[o:o+4]!=b'FSKA': break
        out.append((gamefs.s16(b,struct.unpack_from('<Q',b,o+8)[0]),struct.unpack_from('<I',b,o+0x40)[0]))
    return out
def chain(src,actor):
    """The actor's components with its $parent chain's, the nearest wins (as gen_forms.py)."""
    k=f'Actor/{actor}.engine__actor__ActorParam.bgyml'; out={}
    while k and k in src:
        y=byml2.load(src[k])[0]
        for a,v in (y.get('Components') or {}).items(): out.setdefault(a,v)
        p=y.get('$parent'); k=(p[len('Work/'):-len('.gyml')]+'.bgyml') if p else None
    return out
def study(fs,rows,actor):
    src=gamefs.sarc(fs.read('Pack','Actor',actor+'.pack.zs')); c=chain(src,actor); d={'actor':actor,'files':list(src)}
    ref=(c.get('ASRef') or '').lstrip('?'); d['graph']=ref
    try: d['states']=commands(fs.read('AS',os.path.basename(ref)+'.zs')) if ref else []
    except Exception as e: d['states']=[]; d['graph']+=f' ({e})'
    row=rows.get(actor,{}); d['row']=row
    d['clips']=[]
    for a in row.get('AnimationResources') or []:
        f=(a.get('ModelProjectName') if isinstance(a,dict) else a)
        rel=f'{f}.anim.bfres.zs'
        if fs.exists('Model',rel): d['clips']+=clips(fs.read('Model',rel))
    d['speeds']={}   # (its own file first: the Guay's pack holds the Keese's too)
    for k in sorted(src,key=lambda k:os.path.basename(k).split('.')[0]!=actor):
        if '/MovementParam/' in k:
            y=byml2.load(src[k])[0]
            for a,v in y.items():
                if 'Speed' in a and isinstance(v,(int,float)): d['speeds'].setdefault(a,v)
    lo,hi=row.get('ModelAabbMin'),row.get('ModelAabbMax')
    d['size']=tuple(round(float(hi[x])-float(lo[x]),2) for x in 'XYZ') if lo and hi and 'X' in lo else (lo,hi)
    d['weapon']=[os.path.basename(k).split('.')[0] for k in src if 'SensorParam/' in k and '_Atk' in k]
    return d
if __name__=='__main__':
    a=[x for x in sys.argv[1:] if x!='--brief']; brief='--brief' in sys.argv
    fs=gamefs.RomFS(a[0]); rows={r['__RowId']:r for r in byml2.load(fs.read('RSDB','ActorInfo.Product.111.rstbl.byml.zs'))[0]}
    for actor in a[1:]:
        try: d=study(fs,rows,actor)
        except Exception as e: print(f'== {actor}: {type(e).__name__}: {e}'); continue
        print(f"== {actor}: {d['graph']}; {len(d['states'])} states, {len(d['clips'])} clips; size {d['size']}; weapon {d['weapon'] or 'none'}")
        print('   speeds:',d['speeds'])
        print('   states:',' '.join(d['states']))
        if not brief: print('   clips:',' '.join(f'{n}:{f}' for n,f in d['clips']))
