"""Makes the recipe (recipe/romfs.json) from a finished copy of the mod and the untouched game: what each of the mod's
files is, told as the game's own files and the changes made to them. Run by the mod's maker, never by a player.
usage: make_recipe.py <game romfs> <mod romfs> <index.pkl> <out recipe.json>"""
import os,sys,json,pickle,hashlib,binascii,collections,re
HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,next(p for p in (os.path.join(HERE,'..','package','builder'),os.path.join(HERE,'..','pkg','builder')) if os.path.isdir(p)))
import gamefiles as g, changes as c, byml
from dropped import DROP,why
GAME,MOD,INDEX,OUT=sys.argv[1:5]
G=g.Game(GAME); js=lambda v:json.dumps(v,ensure_ascii=False,separators=(',',':'))
def mod(rel):
    b=open(os.path.join(MOD,rel),'rb').read(); return G.z.unpack(b,rel) if rel.endswith('.zs') else b
def zid(rel): return g.dict_id(open(os.path.join(MOD,rel),'rb').read()) if rel.endswith('.zs') else None
index=pickle.load(open(INDEX,'rb')); H=lambda d:hashlib.sha1(bytes(d)).digest()[:10]
byhash=collections.defaultdict(list); bysuf=collections.defaultdict(list); suf=lambda k:k.split('/')[0]+'|'+re.sub(r'^[^.]*\.','',os.path.basename(k))
for a,l in index.items():
    for k,h,n in l or (): byhash[h].append((a,k))
files=sorted(os.path.relpath(os.path.join(r,f),MOD).replace(os.sep,'/') for r,_,fs in os.walk(MOD) for f in fs)
MASK=re.compile(r'Mask_Zora|^Tex/Bryblee_Mask_'); OWN=bytearray()   # (Bryblee's own mask: what is not the game's in its files goes in recipe/own.bin, whole)
PIC=[0x1000,0x1000+180224]   # (where an icon's picture is in its file)
sys.path.insert(0,os.path.join(HERE,'..','package')); import build
FACES={f for l in build.face_icons({f:0 for f in files}).values() for f in l}   # (drawn on the player's PC, over the plain icon: never the mod's own, which has the drawing in it)
KEPT=json.load(open(os.path.join(HERE,'..','package','recipe','romfs.json'),encoding='utf-8'))['files']
R={}; literal=collections.Counter(); notes=[]
def tree(b):
    try: y,e,v=byml.load(b)
    except Exception: return None
    return (y,e,v) if byml.dump(y,e,v)==bytes(b) else None
def member(d,name,base):
    """How to make one file of an archive: nearest file of the same kind, and the steps from it."""
    t=tree(d); kind=suf(name)
    if t is None: raise SystemExit(f'{name}: not a settings file that can be put back exactly')
    y,e,v=t; best=None
    for a in dict.fromkeys(base):
        for k in G.pack(f'Pack/Actor/{a}.pack.zs'):
            if suf(k)!=kind: continue
            u=tree(G.member(f'Pack/Actor/{a}.pack.zs',k))
            if u is None or u[1:]!=(e,v): continue
            s=c.steps(u[0],y); n=len(js(s))
            if best is None or n<best[0]: best=(n,a,k,s)
    whole=c.out(y); n=len(js(whole))
    if best is None or n<=best[0]: return {'new':whole,'v':[e,v]}
    return {'of':[best[1],best[2]],'do':best[3]}
k0=lambda y,l:'EquipmentArray' if any(l is q for q in y['EquipmentArray']) else 'ItemArray'
def like(rel,s):
    """The game archive with the most of this one's files."""
    n=collections.Counter()
    for k,d in s.items():
        for a,kk in byhash.get(H(d),()):
            if kk==k: n[a]+=1
    if not n: return None
    top=max(n.values()); same=[a for a in n if n[a]==top]; me=os.path.basename(rel)[:-8]
    return min(same,key=lambda a:(a!=me,len(index[a]),a))
ROWS={'RSDB/ActorInfo.Product.111.rstbl.byml.zs','RSDB/GameActorInfo.Product.111.rstbl.byml.zs','RSDB/PouchActorInfo.Product.111.rstbl.byml.zs'}
dropped=collections.defaultdict(list)
for rel in files:
    if rel in FACES:
        if rel not in KEPT: raise SystemExit(f'{rel}: no recipe of its plain icon. Make the plain one (tools/soul_bottles.py, rest_icons.py), and the recipe from that, first.')
        R[rel]=KEPT[rel]; continue
    w=why(rel)
    if w is None and G.has(rel) and G.read(rel)==mod(rel): w='same as the game\'s own'
    grey=w and w.startswith('grey icon')
    if w and not grey: dropped[w].append(rel); continue
    b=mod(rel); r={'z':zid(rel)} if rel.endswith('.zs') else {}
    if rel.startswith('Pack/Actor/'):
        s=g.sarc(b); a=like(rel,s); ref=g.sarc(G.read(f'Pack/Actor/{a}.pack.zs')) if a else {}
        r.update(kind='pack',like=a); less=[k for k in ref if k not in s]; more={}
        if less: r['less']=less
        near=[a] if a else []
        for k,d in s.items():
            if k in ref and bytes(ref[k])==bytes(d): continue
            hit=byhash.get(H(d))
            if hit:
                x=min(hit,key=lambda x:(x[1]!=k,x[0]!=a,x[0])); more[k]={'of':list(x)}; near.append(x[0])
        for k,d in s.items():
            if not (k in ref and bytes(ref[k])==bytes(d)) and k not in more: more[k]=member(d,k,near+['Item_Bottle_Poe','Obj_Heart','Enemy_Stalfos'])
        if more: r['more']=more
        if not g.sarc_build(s)==b: notes.append(rel+': archive built differently')
    elif rel in ROWS:
        y,e,v=byml.load(b); u=byml.load(G.read(rel))[0]; key='__RowId'
        assert [x[key] for x in u]==[x[key] for x in y if x[key] in {q[key] for q in u}],rel
        old={x[key]:x for x in u}; rows=[]
        for x in y:
            i=x[key]
            if i in old and c.same(old[i],x): continue
            if why(i): dropped[why(i)].append(rel+' row '+i); continue
            if i in old: rows.append([i,i,c.steps(old[i],x)]); continue
            rows.append([i,None,x])
        order=[x[key] for x in y]; r.update(kind='rows',order='sorted' if order==sorted(order) else 'end')
        # the nearest of the game's rows to start from
        for q in rows:
            if q[1] is None:
                best=None; words=set(re.findall('[A-Z][a-z]+',q[0]))
                cand=sorted(old,key=lambda n:-len(words&set(re.findall('[A-Z][a-z]+',n))))[:60]
                for n in cand:
                    s=c.steps(old[n],q[2]); m=len(js(s))
                    if best is None or m<best[0]: best=(m,n,s)
                q[1]=best[1]; q[2]=best[2]
        r['rows']=rows
    elif 'rsizetable' in rel:
        o,n=g.rstbl_load(G.read(rel)),g.rstbl_load(b); assert o['names']==n['names'] and not set(o['crc'])-set(n['crc'])
        r['kind']='sizes'; r['_new']={h:s for h,s in n['crc'].items() if o['crc'].get(h)!=s}
    elif rel.startswith('Mals/'):
        o,n=g.sarc(G.read(rel)),g.sarc(b); k='ActorMsg/PouchContent.msbt'; assert [x for x in n if bytes(n[x])!=bytes(o.get(x,b''))]==[k] and len(o)==len(n)
        p,q=g.msbt_load(o[k]),g.msbt_load(n[k]); pm,qm=dict(p['msgs']),dict(q['msgs']); assert not set(pm)-set(qm)
        ch=[l for l in qm if pm.get(l)!=qm[l]]; r.update(kind='text',member=k,set={l:(lambda t:t if t.encode()==qm[l] else {'hex':qm[l].hex()})(qm[l].decode('utf-8','replace')) for l in ch})
        q2=dict(p); q2['msgs']=[(l,qm[l]) for l,_ in p['msgs']]+[(l,t) for l,t in q['msgs'] if l not in pm]
        if g.msbt_build(q2)!=bytes(n[k]): notes.append(rel+': messages built differently')
        r['changed']=[l for l in ch if l in pm]
    elif rel.endswith(('.bgyml','.byml.zs')):
        y,e,v=byml.load(b)
        if 'PouchTable' in rel:   # (its lists name actors: none that is left out)
            for l in (l for k in ('EquipmentArray','ItemArray') for l in y[k]):
                for q in [q for q in l['Actor'] if why(q['ActorShort'])]:
                    if q['ActorShort'] not in {n['ActorShort'] for m in byml.load(G.read(rel))[0][k0(y,l)] for n in m['Actor']}: l['Actor'].remove(q); dropped[why(q['ActorShort'])].append(rel+' entry '+q['ActorShort'])
        r.update(kind='settings',do=c.steps(byml.load(G.read(rel))[0],y))
    else:
        src=rel if G.has(rel) else 'Tex/Mt_Mask_Armor_Child_Mask_Zora_Rgh.bntx.zs' if rel.startswith('Tex/Bryblee_Mask_') else 'UI/Tex/Icon/Item_Bottle_Poe.bntx.zs' if '/Icon/' in rel else 'UI/Tex/IconSh/Item_Bottle_Poe_Sh.bntx.zs'
        if grey: b=b[:PIC[0]]+G.read(src)[PIC[0]:PIC[1]]+b[PIC[1]:]; r['grey']=PIC
        p=c.pieces(G.read(src),b); lit=sum(len(x)//2 for x in p if isinstance(x,str)); literal[rel]=lit
        if MASK.search(rel):
            for i,x in enumerate(p):
                if isinstance(x,str) and len(x)>400: p[i]=['own',len(OWN),len(x)//2]; OWN+=bytes.fromhex(x)
            lit=0
        r.update(kind='pieces',of=src,p=p)
        if lit>4000: notes.append(f'{rel}: {lit} literal bytes')
    R[rel]=r
# sizes: only of files that are kept
known={}
for rel in files:
    n=rel[:-3] if rel.endswith('.zs') else rel
    known[binascii.crc32(n.encode())]=rel
for a,l in index.items():
    for k,h,n in l or (): known.setdefault(binascii.crc32(k.encode()),'member '+k)
for rel in files:
    if rel.startswith('Pack/') and rel.endswith('.zs'):
        for k in g.sarc(mod(rel)): known.setdefault(binascii.crc32(k.encode()),'member '+k)
own={k for r in R.values() if r['kind']=='pack' for k in r.get('more',{})}
for rel,r in R.items():
    if r['kind']!='sizes': continue
    new=r.pop('_new'); r['set']={}
    for h,s in new.items():
        k=known.get(h)
        if k and (k in R or k[:7]=='member ' and k[7:] in own): r['set'][k[7:] if k[:7]=='member ' else k[:-3] if k.endswith('.zs') else k]=s
        else: dropped['size of a file left out, or of another mod\'s'].append(k or str(h))
open(os.path.join(os.path.dirname(OUT),'own.bin'),'wb').write(OWN); print('own.bin',len(OWN))
json.dump({'files':R},open(OUT,'w',encoding='utf-8'),ensure_ascii=False,separators=(',',':'))
json.dump(dropped,open(os.path.splitext(OUT)[0]+'-left-out.txt','w'),indent=1)
print(len(R),'files;',os.path.getsize(OUT),'bytes'); print(collections.Counter(r['kind'] for r in R.values()))
for w,l in dropped.items(): print('left out:',w,len(l))
print('\n'.join(notes[:40]))
