"""Bryblee v0.9.31: a Soul as a bottle with a soul in it. The 3.0 Souls work drew a Soul's pickup (Obj_Soul_<id>) as the
Deku Nut, and its got-item model (Item_Soul_<id>) as its creature: both now draw the game's bottled Poe (Item_Bottle_Poe:
its model, its colour animation, its animations and its effect link), the purple soul in a jar the Souls' icons show.
Only the pickup's and the item's look change: what picking it up gives is the same.
usage: soul_bottles.py <tree romfs (dictionaries)> <mod romfs> <profile romfs> <id>[,<id>...]
Compressed in ~/restic (gamefs.compress writes temp files beside its output), then copied into both romfs folders."""
import os,sys,subprocess,copy
T,MOD,PROF,IDS=sys.argv[1],sys.argv[2],sys.argv[3],sys.argv[4].split(',')
sys.path[:0]=[os.path.expanduser(os.path.dirname(os.path.abspath(__file__))+'/../../from-3.0/work/Souls-staging/tools')]
import gamefs,byml2
fs=gamefs.RomFS(T)
BOTTLE='Item_Bottle_Poe'
bp=gamefs.sarc(fs.read('Pack','Actor',BOTTLE+'.pack.zs'))
def one(files,suffix):
    return byml2.load(bp[[k for k in bp if k.startswith(f'Component/{suffix}/{BOTTLE}.')][0]])[0]
B_MODEL=one(bp,'ModelInfo'); B_ANIM=one(bp,'AnimationParam')
def unz(rel,root): return subprocess.run(['zstd','-dqc','-D',fs.dict_for(rel),os.path.join(root,rel)],capture_output=True,check=True).stdout
def set_file(files,prefix,value,keep_dollar=True):
    k=[k for k in files if k.startswith(prefix)]
    assert len(k)==1,(prefix,k)
    y,e,v=byml2.load(files[k[0]])
    new=copy.deepcopy(value)
    files[k[0]]=byml2.dump(new,e,v)
    return k[0]
for i in IDS:
    for actor in (f'Obj_Soul_{i}',f'Item_Soul_{i}'):
        rel=f'Pack/Actor/{actor}.pack.zs'
        files=gamefs.sarc(unz(rel,MOD))
        done=[set_file(files,f'Component/ModelInfo/{actor}.',B_MODEL), set_file(files,f'Component/AnimationParam/{actor}.',B_ANIM)]
        el=[k for k in files if k.startswith(f'Component/ELink/{actor}.')]
        if el:
            y,e,v=byml2.load(files[el[0]]); y['UserName']=BOTTLE; files[el[0]]=byml2.dump(y,e,v); done.append(el[0])
        tmp=os.path.join(os.path.expanduser('~/restic'),rel)
        os.makedirs(os.path.dirname(tmp),exist_ok=True)
        fs.compress(gamefs.sarc_build(files),rel,tmp,like=rel)
        back=gamefs.sarc(subprocess.run(['zstd','-dqc','-D',fs.dict_for(rel),tmp],capture_output=True,check=True).stdout)
        assert set(back)==set(files) and all(back[k]==files[k] for k in done)
        data=open(tmp,'rb').read()
        for root in (MOD,PROF): open(os.path.join(root,rel),'wb').write(data)
        print(actor,': bottled', [d.split('/')[1] for d in done])
# The actors' rows in RSDB/ActorInfo keep their model too (what the game loads before the pack's own): the bottled
# Poe's model fields copied into each Soul's two rows
AI='RSDB/ActorInfo.Product.111.rstbl.byml.zs'
FIELDS=('AnimationResources','FmdbName','ModelAabbMax','ModelAabbMin','ModelProjectName','ModelVariationFmabName')
d,e,v=byml2.load(unz(AI,MOD))
rows=d if isinstance(d,list) else d['Rows']
bottle=[r for r in rows if isinstance(r,dict) and r.get('__RowId')==BOTTLE][0]
want={f'{p}_{i}' for i in IDS for p in ('Obj_Soul','Item_Soul')}
n=0
for r in rows:
    if isinstance(r,dict) and r.get('__RowId') in want:
        for f in FIELDS:
            if f in bottle: r[f]=copy.deepcopy(bottle[f])
        n+=1
assert n==len(want),(n,want)
tmp=os.path.join(os.path.expanduser('~/restic'),AI); os.makedirs(os.path.dirname(tmp),exist_ok=True)
fs.compress(byml2.dump(d,e,v),AI,tmp,like=AI)
data=open(tmp,'rb').read()
for root in (MOD,PROF): open(os.path.join(root,AI),'wb').write(data)
print('ActorInfo: rows bottled:',n)
