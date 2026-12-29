"""Bryblee: builds the mod's folder from the player's own copy of the game.

    python build.py --game <the game's romfs folder> --out <new folder>

The game's folder is only read. Everything is made in the --out folder, which must be new or one this program made. What
it makes holds parts of the player's own game: it is for that player, not for sharing."""
import argparse,hashlib,json,multiprocessing,os,re,shutil,sys,time,binascii,concurrent.futures as cf
HERE=getattr(sys,'_MEIPASS',None) or os.path.dirname(os.path.dirname(os.path.abspath(__file__))); sys.path.insert(0,os.path.join(HERE,'builder'))
import byml,changes as c,gamefiles as g,sounds,astc
from gamefiles import BuildError
MARK='bryblee-built.json'
def sha(b): return hashlib.sha256(b).hexdigest()
load=lambda n:json.load(open(os.path.join(HERE,'recipe',n),encoding='utf-8'))

def settings(raw,do,what):
    try:
        y,e,v=byml.load(raw); return byml.dump(c.apply(y,do),e,v)
    except (KeyError,IndexError,TypeError) as x: raise BuildError(f'{what}: this copy of the game\'s file is not the one the mod knows ({x!r})')
def make(G,rel,r):
    """One file of the mod, unpacked."""
    k=r['kind']
    if k=='pack':
        s=dict(G.pack(f'Pack/Actor/{r["like"]}.pack.zs')) if r['like'] else {}
        for n in r.get('less',()): s.pop(n,None)
        for n,m in r.get('more',{}).items():
            if 'new' in m: s[n]=byml.dump(c.back(m['new']),*m['v'])
            else:
                b=G.member(f'Pack/Actor/{m["of"][0]}.pack.zs',m['of'][1]); s[n]=settings(b,m['do'],n) if 'do' in m else b
        return g.sarc_build(s)
    b=G.read(r.get('of',rel))
    if k=='settings': return settings(b,r['do'],rel)
    if k=='rows':
        import copy
        y,e,v=byml.load(b); at={x['__RowId']:i for i,x in enumerate(y)}; old=list(y)
        for name,of,do in r['rows']:
            if of not in at: raise BuildError(f'{rel}: no row {of} in this copy of the game')
            row=c.apply(copy.deepcopy(old[at[of]]),do)
            if name in at: y[at[name]]=row
            else: y.append(row)
        if r['order']=='sorted': y.sort(key=lambda x:x['__RowId'])
        return byml.dump(y,e,v)
    if k=='text':
        s=g.sarc(b); m=g.msbt_load(s[r['member']]); new={l:bytes.fromhex(t['hex']) if isinstance(t,dict) else t.encode() for l,t in r['set'].items()}
        m['msgs']=[(l,new.pop(l,t)) for l,t in m['msgs']]+list(new.items()); s[r['member']]=g.msbt_build(m); return g.sarc_build(s)
    if k=='sizes':
        t=g.rstbl_load(b)
        for n,x in r['set'].items(): t['crc'][binascii.crc32(n.encode())]=x
        return g.rstbl_build(t)
    if k=='pieces':
        o=c.join(b,r['p'],_own())
        if 'grey' in r: i,j=r['grey']; o=o[:i]+_grey(o[i:j])+o[j:]
        return o
    raise BuildError(f'{rel}: this program does not know "{k}"')
_ownd=[]
def _own():
    if not _ownd: _ownd.append(open(os.path.join(HERE,'recipe','own.bin'),'rb').read())
    return _ownd[0]
_greys={}
def _grey(p):
    if p not in _greys: _greys[p]=astc.recolour(p,astc.grey)
    return _greys[p]

# ---- the work, shared out over the processor's cores -------------------------------------------------------------------
def _start(game,level):
    global GAME,LEVEL; GAME=g.Game(game); LEVEL=level
def _file(a):
    rel,r=a; b=make(GAME,rel,r); return rel,sha(b),GAME.z.pack(b,r['z'],LEVEL) if 'z' in r else b
def _sound(a):
    name,arc,wave=a
    if arc is None: b=GAME.packed('Sound/Resource/Stream/'+wave)
    else:
        rel=f'Sound/Resource/{arc}.bars.zs'; k=('bars',arc)
        if k not in GAME._packs: GAME._packs.clear(); GAME._order.clear(); GAME._packs[k]=sounds.archive(GAME.read(rel))
        b=GAME._packs[k].get(wave)
        if b is None: raise BuildError(f'{rel}: no {wave} in this copy of the game')
    w=sounds.decode(b,name); return 'sounds/'+name,sha(w),w
def _icons(a):
    """A Soul's icons, with its creature's face if that can be drawn. (What is checked is the plain icon under it.)"""
    soul,files=a; plain={f:make(GAME,f,r) for f,r in files.items()}; new=plain; why=None
    try: import icons; new=icons.icons(GAME,soul,plain)
    except Exception as x: why=f'{soul}: {x!r}'   # (only looks: the plain ones stay)
    return [(f,sha(plain[f]),GAME.z.pack(new[f],files[f]['z'],LEVEL)) for f in files],why
def face_icons(files):
    """The recipe's icons that get a face, by Soul."""
    try: from icons import FACES
    except ImportError: return {}   # (no numpy or Pillow here: the plain icons)
    o={}
    for f in files:
        m=re.match(r'UI/Tex/Icon/Item_(?:M034d9bfb_(?:Soul|Grey)|Soul_)(\w+)\.bntx\.zs$',f)
        if m and m[1] in FACES: o.setdefault(m[1],{})[f]=files[f]
    return o
def check_game(G,known):
    """Is it the game version the recipe was made from? (A few of its tables, by their fingerprints.)"""
    for rel,h in known.items():
        if not G.has(rel) or sha(G.read(rel))!=h: raise BuildError(f'This is not the version of the game the mod is made for (1.1.1): {rel} is '+('not in it.' if not G.has(rel) else 'another one, or another mod has changed it in this folder.'))
def build(game,out,say=print,level=19,workers=None,expected=True,only=None,tick=lambda done,total:None):
    t0=time.time(); game=os.path.abspath(game); out=os.path.abspath(out)
    if os.path.commonpath([game,out]) in (game,out) if os.path.splitdrive(game)[0]==os.path.splitdrive(out)[0] else False: raise BuildError('The new folder must be outside the game\'s own.')
    if os.path.exists(out) and os.listdir(out) and not os.path.exists(os.path.join(out,MARK)): raise BuildError(f'{out} has other files in it: give a new folder.')
    recipe=load('romfs.json'); snd=load('sounds.json'); G=g.Game(game)
    want=load('expected.json') if expected else {'game':{},'files':{},'version':'?'}
    say('Checking the game ...'); check_game(G,want['game']); G.z.close()
    tmp=out+'.part'
    if os.path.exists(tmp): shutil.rmtree(tmp)
    os.makedirs(tmp); got={}; bad=[]
    open(os.path.join(tmp,MARK),'w').write('{}')
    def put(rel,b):
        p=os.path.join(tmp,*rel.split('/')); os.makedirs(os.path.dirname(p),exist_ok=True)
        with open(p,'wb') as f: f.write(b)
    faces={s:l for s,l in face_icons(recipe['files']).items() if not only or all(only(f) for f in l)}; drawn={f for l in faces.values() for f in l}; os.environ.setdefault('OPENBLAS_NUM_THREADS','1')
    jobs=[('files',_file,[a for a in recipe['files'].items() if a[0] not in drawn and (not only or only(a[0]))]),('Soul icons',_icons,list(faces.items())),('sounds',_sound,[tuple(s) for s in snd if not only or only('sounds/'+s[0])])]
    total=sum(len(l) for _,f,l in jobs if f is not _icons)+len(drawn); no_face=[]; tick(0,total)
    try:
        # (started anew, not forked, on every system: as Windows does it)
        with cf.ProcessPoolExecutor(workers or min(os.cpu_count() or 1,16),mp_context=multiprocessing.get_context('spawn'),initializer=_start,initargs=(game,level)) as ex:
            for name,fn,l in jobs:
                if not l: continue
                say(f'Making {len(l)} {name} ...')
                for a in ex.map(fn,l,chunksize=1 if fn is _icons else max(1,min(8,len(l)//40))):
                    if fn is _icons: a,why=a; no_face+=[why] if why else []
                    else: a=[a]
                    for rel,h,b in a:
                        rel=rel if fn is _sound else 'romfs/'+rel; put(rel,b); got[rel]=h; tick(len(got),total)
                        if want['files'] and want['files'].get(rel)!=h: bad.append(rel)
        if bad: raise BuildError(f'{len(bad)} files came out other than they should (first: {bad[0]}). Nothing was kept.')
    except BaseException: shutil.rmtree(tmp,ignore_errors=True); raise
    src=os.path.join(HERE,'mod')
    if os.path.isdir(src): shutil.copytree(src,tmp,dirs_exist_ok=True,copy_function=shutil.copyfile)
    if no_face: say(f'{len(no_face)} Souls keep the plain icon ({no_face[0]}).')
    json.dump({'version':want['version'],'files':got,'plain_icons':no_face},open(os.path.join(tmp,MARK),'w'),indent=0)
    if os.path.exists(out): shutil.rmtree(out)
    os.replace(tmp,out); say(f'Done in {time.time()-t0:.0f} seconds: {len(got)} files made, all checked.' if want['files'] else f'Done in {time.time()-t0:.0f} seconds: {len(got)} files (not checked).'); return got
def main():
    p=argparse.ArgumentParser(description='Builds the Bryblee mod from your own copy of the game.'); p.add_argument('--game',required=True); p.add_argument('--out',required=True)
    p.add_argument('--fast',action='store_true',help='pack less tightly (for tests)'); p.add_argument('--unchecked',action='store_true',help=argparse.SUPPRESS); a=p.parse_args()
    try: build(a.game,a.out,level=3 if a.fast else 19,expected=not a.unchecked)
    except BuildError as x: print('\nNot built:',x,file=sys.stderr); return 1
if __name__=='__main__':
    multiprocessing.freeze_support(); sys.exit(main())
