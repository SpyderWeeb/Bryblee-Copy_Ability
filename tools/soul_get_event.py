"""Bryblee v0.11.5: the game's own "You got the ... Soul!" scene (Link holds the item up, the game's message box: the event
flow GetPouchContent) on every Soul's pickup. The game plays it for an item once (its flag HavePlayedGetEvent.<item>), or
each time for one whose PouchContentParam says PlayGetEventManyTimes, as the shields, masks and heart pieces do. That is set
here, with GetType Large, in each Soul's pickup (Obj_Soul_<Id>) and item (Item_Soul_<Id>); nothing else of them changes.
usage: soul_get_event.py <game romfs (dictionaries)> <mod romfs> <out romfs> [<Id> ...]     (none: every Soul)"""
import os,sys,re,subprocess
T,MOD,OUT=sys.argv[1:4]; ONLY=sys.argv[4:]
sys.path[:0]=[os.path.expanduser(os.path.dirname(os.path.abspath(__file__))+'/../../from-3.0/work/Souls-staging/tools')]
import gamefs,byml2
fs=gamefs.RomFS(T); n=0
rd=lambda p,rel: subprocess.run(['zstd','-dqc','-D',fs.dict_for(rel),p],capture_output=True,check=True).stdout
for f in sorted(os.listdir(os.path.join(MOD,'Pack/Actor'))):
    m=re.match(r'(Obj|Item)_Soul_(\w+)\.pack\.zs$',f)
    if not m or (ONLY and m[2] not in ONLY): continue
    rel='Pack/Actor/'+f; files=gamefs.sarc(rd(os.path.join(MOD,rel),rel)); done=0
    for k in files:
        if re.match(rf'Component/PouchContentParam/(Obj|Item)_Soul_{m[2]}\.',k):
            y,e,v=byml2.load(files[k]); was=dict(y)
            y['PlayGetEventManyTimes']=type(y['IsOpenActionGuide'])(True)
            y['GetType']=type(y['Category'])(gamefs.mm3('Large'))   # (the large scene, as the shields' own; the pickups had none)
            files[k]=byml2.dump(dict(sorted(y.items())),e,v); back=byml2.load(files[k])[0]
            SET=('PlayGetEventManyTimes','GetType'); assert back['PlayGetEventManyTimes'] is True and back['GetType']==1746592023 and {a:b for a,b in back.items() if a not in SET}=={a:b for a,b in was.items() if a not in SET},k
            done+=1
    assert done,f
    fs.compress(gamefs.sarc_build(files),rel,os.path.join(OUT,rel),like=f'Pack/Actor/{m[1]}_'+('DekuNut' if m[1]=='Obj' else 'Boomerang')+'.pack.zs'); assert gamefs.sarc(rd(os.path.join(OUT,rel),rel))==files; n+=1
print('packs set:',n)
