"""Bryblee v1.0.7: the creatures' stand-ins are not seen in the game's scenes. A scene of the game says what it does with the
actors that have no part in it (Event/EventSetting: EventSettingComponentList), and may name some it hides (its
ExceptionalActorSetting's ForceHideActors: the game's own scenes hide dropped rupees so). This writes Longshot patches (keys
only, nothing of the game's files) that name every stand-in in each kind of scene that holds the world still, and in the
arrivals (NoPauseEvent); not in the ones that run beside play (NPCNear, SubEvent, NPCEachFrame), where the creature stays.
A kind with no such list is given one the game has and hardly uses, the island's of the Water Temple's last room (LIST).
Run again when a stand-in is added (tools/gen_forms.py), and copy the folder to the profile too.
usage: gen_scenes.py [<folder to write to>]     (none: patches/Scenes)"""
import os,re,sys,json
HERE=os.path.dirname(os.path.abspath(__file__)); D=os.path.join(HERE,'../../../')
sys.path[:0]=[HERE,D+'Dev/Bryblee-Release/package/builder',D+'Dev/from-3.0/work/Souls-staging/tools']
os.environ['BRYBLEE_NUP']=D+'Game/'+[f for f in os.listdir(D+'Game') if f.endswith('.nup')][0]
import gamefiles,byml5
g=gamefiles.Game(D+'Longshot/builds/default')
L=lambda v:(lambda y:y[0] if isinstance(y,tuple) else y)(byml5.load(v))
OUT=sys.argv[1] if len(sys.argv)>1 else os.path.join(HERE,'../patches/Scenes'); LIST='Dm_WaterTemple_BossIn'; BESIDE={'NPCNear','NPCChaseNear','NPCGatherNear','SubEvent','NPCEachFrame','NoPauseEventWithIgnoreDissentPlay'}
A='Event/EventSetting/EventSettingComponentList/'; B='Event/EventSetting/EventSettingComponent/ExceptionalActorSetting/'
fs=[f.decode() for f in g.src.files]; short=lambda s:s.split('/')[-1].split('.')[0]
lists={short(f):(f,L(g.read(f))) for f in fs if f.startswith(A)}; exc={short(f):(f,L(g.read(f))) for f in fs if f.startswith(B)}
mine=sorted(x[:-8] for x in os.listdir(D+'Profile/mods/bryblee/romfs/Pack/Actor') if re.match(r'(Enemy_\w+_BrybleeForm|Bryblee_)',x))
def own(n):   # the kind up its $parent chain whose list it uses
    while n:
        y=lists[n][1]; c=y.get('Components',{}).get('ExceptionalActorSetting')
        if c: return n,short(c)
        p=y.get('$parent'); 
        if not p: return n,None
        n=short(p)
use=set(); give=set(); fix=set()
for n in lists:
    if n in BESIDE: continue
    r,c=own(n)
    if c and c in exc: use.add(c)
    elif c: print('no such list in the game:',r,lists[r][1]['Components']['ExceptionalActorSetting']); fix.add(r)
    else: give.add(r)
assert not give&BESIDE,give&BESIDE
use.add(LIST)
def write(name,target,why,ops): json.dump({'target':target,'description':why,'ops':ops},open(os.path.join(OUT,name+'.json'),'w',newline='\n'),indent=1)
for n in sorted(give): write('kind-'+n,lists[n][0],"The creatures' stand-ins are not seen in this kind of scene",
    [{'op':'add','path':'Components/ExceptionalActorSetting','value':f'?{B}{LIST}.engine__event__ExceptionalActorSetting.bgyml'}])
for n in sorted(fix): write('kind-'+n,lists[n][0],"The creatures' stand-ins are not seen in this kind of scene",
    [{'op':'set','path':'Components/ExceptionalActorSetting','value':f'?{B}{LIST}.engine__event__ExceptionalActorSetting.bgyml'}])
ref=[f'Work/Actor/{m}.engine__actor__ActorParam.gyml' for m in mine]
for n in sorted(use):
    # (a list of its own takes the place of its $parent's; one with none takes its $parent's, which is written too)
    y=exc[n][1]
    if 'ForceHideActors' in y: ops=[{'op':'add','path':'ForceHideActors/-','value':r} for r in ref]
    elif '$parent' in y: use_parent=short(y['$parent']); assert use_parent in use,(n,use_parent); continue
    else: ops=[{'op':'add','path':'ForceHideActors','value':ref}]
    write('list-'+n,exc[n][0],"The creatures' stand-ins are not seen in these scenes",ops)
for n in use:
    p=exc[n][1].get('$parent')
    if p: print(n,'parent',short(p))
print(len(give),sorted(give)); print(len(use),sorted(use)); print(len(mine),'stand-ins'); print([n for n in BESIDE if n not in lists], [n for n in exc if n not in use])
