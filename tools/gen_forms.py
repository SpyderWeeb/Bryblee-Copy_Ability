"""Bryblee v0.3.3: a transform stand-in actor per Soul, Enemy_<Soul>_BrybleeForm.
Each is the game's cutscene stand-in for a Dinolfos (Enemy_Dinolfos_Haribote: a behaviour that only plays the
animation it is told, and the template's dummy physics) with the creature's own animation graph, animations, model and
effect/sound links in place of the Dinolfos's. Its rows in ActorInfo and GameActorInfo are the template's with the
creature's model fields. usage: gen_forms.py <tree romfs (game files, dictionaries)> <mod romfs (its RSDB tables)> <out romfs>"""
import os,sys,copy
T,MOD,OUT=sys.argv[1:4]
CS=next((p for p in map(os.path.expanduser,('~/mnt/reference/OoT-Character-Select/tools',os.path.dirname(os.path.abspath(__file__))+'/../../from-3.0/reference/OoT-Character-Select/tools')) if os.path.isdir(p)),'')   # (bfres.py, npcrig.py: OoT Character Select, MIT)
sys.path[:0]=[os.path.expanduser(os.path.dirname(os.path.abspath(__file__))+'/../../from-3.0/work/Souls-staging/tools'),CS]
import gamefs,byml2,subprocess
import numpy as np
from make_body import swap_hands   # (the 3.0 Soul bodies' weapon swap: a rigid weapon bone moved to the other hand, mirrored)
fs=gamefs.RomFS(T)
TEMPLATE='Enemy_Dinolfos_Haribote'
FORMS={   # Soul -> (the creature's actor, its ASRef)
  'Stalfos':('Enemy_Stalfos',None),
  'Lizalfos':('Enemy_Lizalfos',None),
  'PhantomGanon':('Enemy_DungeonBoss_PhantomGanon',None),
  # (v0.10.0: the rest of the 3.0 list, less the Business Scrub, the grabbers and the creatures fixed to one spot)
  'Moblin':('Enemy_Moblin',None),
  'GreatMoblin':('Enemy_Moblin_Club',None),
  'Dinolfos':('Enemy_Dinolfos',None),
  'SkullKid':('Enemy_SkullKid',None),
  'Wolfos':('Enemy_Wolfos',None),
  'DarkLink':('Enemy_MiddleBoss_DarkLink',None),
  'GerudoThief':('Enemy_MiddleBoss_GerudoThief',None),
  'IronKnuckle':('Enemy_IronKnuckle_Silver',None),
  'Kotake':('Enemy_DungeonBoss_Kotake',None),
  'Koume':('Enemy_DungeonBoss_Koume',None),   # (v0.10.43: Kotake's sister, her fire: Kotake's model in her colour)
  'Twinrova':('Enemy_DungeonBoss_Twinrova',None),
  'Ganondorf':('Enemy_DungeonBoss_Ganondorf',None),
  'Ganon':('Enemy_DungeonBoss_Ganon',None),
  'Stalchild':('Enemy_Stalchild',None),
  'KingDodongo':('Enemy_DungeonBoss_Dodongo',None),
  'Dodongo':('Enemy_Dodongo',None),
  'Tektite':('Enemy_Tektite_Red',None),
  # (v0.10.1: Skull Kid's nut, the shot of his ranged attack: a stand-in with the Deku Nut's model, moved by the mod)
  'SkullKidNut':('Item_DekuNut',None),
  # (v0.12.0: group 2, src/souls.ts GROUP2_SOULS; BabyDodongo is Enemy_BabyDodongo, never the Dodongo above)
  'Keese':('Enemy_Keese',None),
  'GohmaLarva':('Enemy_Gohma_Larva',None),
  'BabyDodongo':('Enemy_BabyDodongo',None),
  'TorchSlug':('Enemy_TorchSlug',None),
  'Freezard':('Enemy_Freezard',None),
  'Floormaster':('Enemy_Floormaster',None),
  'Guay':('Enemy_Guay',None),
  'Poe':('Enemy_Poe',None),
  'Biri':('Enemy_Biri',None),
  'Peahat':('Enemy_Peahat',None),
  'Leever':('Enemy_Leever',None),
  'Stinger':('Enemy_Stinger',None),
  # (the Peahat's shot: a larva, flown by the mod)
  'PeahatLarva':('Enemy_Peahat_Larva',None),
  # (v0.14.0: group 3, the user's choice of the last bosses: Gohma and Volvagia; Bongo Bongo, his body and
  # his two hands, was made in v0.14.0 and taken out in v0.14.1. The egg is what Gohma lays: hatched, a larva (GohmaLarva above))
  'Gohma':('Enemy_DungeonBoss_Gohma',None),
  'GohmaEgg':('Enemy_Gohma_Egg',None),
  'Volvagia':('Enemy_DungeonBoss_Volvagia',None),
}
# (v0.14.0) A creature drawn at another size: ModelInfo's DebugModelScale, as the game's own dogs (0.85) and boulders (0.8)
# have it: {'Id':0.35}. (Bongo Bongo's until v0.14.1; none now)
SCALE={}
# (v0.10.1) A plain twin with no weapon (Enemy_<Soul>_BrybleeFormP), the stand-in the form falls back to when the game
# gives the armed one up (form_weapons.py arms only Enemy_<Soul>_BrybleeForm)
PLAIN={'GreatMoblin','Stalchild','Tektite','GohmaLarva','BabyDodongo','TorchSlug','Floormaster','Guay','Poe','Gohma'}
ONLY=[a for a in sys.argv[4:]]   # (v0.10.0: soul ids to make; none: all)
SWAP=('ASRef','AnimationRef','ModelInfoRef','ELinkRef','SLinkRef','AnimeDrivenMoveRef')
# A creature holding its weapon in its right hand also gets a variant with its weapons swapped (Enemy_<Soul>_BrybleeFormL):
# its model as Model/Bryblee_<Soul>_L.<fmdb>.bfres, the weapon bone (right) moved to the left hand at the mirror image of
# its rest place and the shield's (left) to the right (make_body.swap_hands). Its animations are the creature's own.
MIRROR={'Stalfos':('Weapon_R','Weapon_L','Wrist_R','Wrist_L')}
def read_mod(rel):   # (v0.10.0: the tables already written to OUT by an earlier run of a batch, else the mod's)
    root=OUT if os.path.exists(os.path.join(OUT,rel)) else MOD
    return subprocess.run(['zstd','-dqc','-D',fs.dict_for(rel),os.path.join(root,rel)],capture_output=True,check=True).stdout
def chain_comps(src,creature):   # (v0.10.0: the components with its $parent chain's, the nearest wins: Kotake's, the Club Moblin's)
    k=f'Actor/{creature}.engine__actor__ActorParam.bgyml'; out={}
    while k and k in src:
        y=byml2.load(src[k])[0]
        for n,v in y.get('Components',{}).items(): out.setdefault(n,v)
        par=y.get('$parent'); k=(par[len('Work/'):-len('.gyml')]+'.bgyml') if par else None
    return out
def actor_param(files,name):
    k=f'Actor/{name}.engine__actor__ActorParam.bgyml'; return k,byml2.load(files[k])
tpl=gamefs.sarc(fs.read('Pack','Actor',TEMPLATE+'.pack.zs'))
tk,(tp,te,tv)=actor_param(tpl,TEMPLATE)
AI='RSDB/ActorInfo.Product.111.rstbl.byml.zs'; GAI='RSDB/GameActorInfo.Product.111.rstbl.byml.zs'
ai,aie,aiv=byml2.load(read_mod(AI)); gai,gaie,gaiv=byml2.load(read_mod(GAI))
arow={r['__RowId']:r for r in ai}; grow={r['__RowId']:r for r in gai}
variants=[(soul,creature,'') for soul,(creature,_) in FORMS.items()]+[(soul,FORMS[soul][0],'L') for soul in MIRROR]+[(soul,FORMS[soul][0],'P') for soul in sorted(PLAIN)]
if ONLY: variants=[v for v in variants if v[0] in ONLY]
for soul,creature,var in variants:
    name=f'Enemy_{soul}_BrybleeForm{var}'
    src=gamefs.sarc(fs.read('Pack','Actor',creature+'.pack.zs'))
    ck,(cp,_,_)=actor_param(src,creature); cp={'Components':chain_comps(src,creature)}
    files={k:v for k,v in tpl.items() if k!=tk}
    comps={}
    for ref in SWAP:
        v=cp['Components'].get(ref)
        if v is None: continue
        comps[ref]=v; path=v.lstrip('?')
        if path in src: files[path]=src[path]          # (the creature's component file, into the new pack)
    project=None
    if var=='L':
        mi_path=comps['ModelInfoRef'].lstrip('?'); mi,me,mv=byml2.load(src[mi_path])
        fmdb=mi['FmdbName']; project=f'Bryblee_{soul}_L'
        model=fs.read('Model',f"{mi['ModelProjectName']}.{fmdb}.bfres.zs")
        built,hands=swap_hands(model,*MIRROR[soul])
        mrel=f'Model/{project}.{fmdb}.bfres.zs'
        fs.compress(built,mrel,os.path.join(OUT,mrel),like=f"Model/{mi['ModelProjectName']}.{fmdb}.bfres.zs")
        mi=copy.deepcopy(mi); mi['ModelProjectName']=project
        new_mi=f'Component/ModelInfo/{project}.engine__component__ModelInfo.bgyml'
        files[new_mi]=byml2.dump(mi,me,mv); comps['ModelInfoRef']='?'+new_mi
        print(name,': weapons swapped',hands)
    if soul in SCALE:
        mi_path=comps['ModelInfoRef'].lstrip('?'); mi,me,mv=byml2.load(files[mi_path]); f32=float(np.float32(SCALE[soul]))
        mi=copy.deepcopy(mi); mi['DebugModelScale']={a:f32 for a in 'XYZ'}
        new_mi=f'Component/ModelInfo/{name}.engine__component__ModelInfo.bgyml'; del files[mi_path]
        files[new_mi]=byml2.dump(dict(sorted(mi.items())),me,mv); comps['ModelInfoRef']='?'+new_mi
    p=copy.deepcopy(tp); p['Components']=comps        # (the template's own overrides gone: its dummy physics stays)
    files[f'Actor/{name}.engine__actor__ActorParam.bgyml']=byml2.dump(p,te,tv)
    rel=f'Pack/Actor/{name}.pack.zs'
    fs.compress(gamefs.sarc_build(files),rel,os.path.join(OUT,rel),like=f'Pack/Actor/{TEMPLATE}.pack.zs')
    # rows: the template's, with the creature's model fields
    r=copy.deepcopy(arow[TEMPLATE]); body=arow[creature]; r['__RowId']=name
    for k in ('AnimationResources','FmdbName','ModelProjectName','ModelAabbMin','ModelAabbMax','ELinkUserName','SLinkUserName',
              'ModelVariationFmabName','ModelVariationFmabFrame','ApplyScaleType'):
        if k in body: r[k]=copy.deepcopy(body[k])
        elif k in r and k in ('ELinkUserName','SLinkUserName'): del r[k]
    for k in ('InstanceHeapSize','PreActorRenderInfoHeapSize'):
        if k in body and k in r: r[k]=type(r[k])(max(int(r[k]),int(body[k])))
    if 'ActorName' in r: r['ActorName']=name
    if project: r['ModelProjectName']=project
    if soul in SCALE: r['DebugModelScale']={a:f32 for a in 'XYZ'}; r=dict(sorted(r.items()))
    g=copy.deepcopy(grow[TEMPLATE]); g['__RowId']=name
    if 'ModelVariationAnims' in grow[creature]: g['ModelVariationAnims']=copy.deepcopy(grow[creature]['ModelVariationAnims'])
    arow[name]=r; grow[name]=g
    print(name,':',', '.join(f'{k}={v}' for k,v in comps.items()))
ai=sorted(arow.values(),key=lambda r:r['__RowId']); gai=sorted(grow.values(),key=lambda r:r['__RowId'])
fs.compress(byml2.dump(ai,aie,aiv),AI,os.path.join(OUT,AI),like=AI)
fs.compress(byml2.dump(gai,gaie,gaiv),GAI,os.path.join(OUT,GAI),like=GAI)
# check: read back
print('rows:',len(ai),len(gai))
