"""Bryblee v0.3.3: a transform stand-in actor per Soul, Enemy_<Soul>_BrybleeForm.
Each is the game's cutscene stand-in for a Dinolfos (Enemy_Dinolfos_Haribote: a behaviour that only plays the
animation it is told, and the template's dummy physics) with the creature's own animation graph, animations, model and
effect/sound links in place of the Dinolfos's. Its rows in ActorInfo and GameActorInfo are the template's with the
creature's model fields. usage: gen_forms.py <tree romfs (game files, dictionaries)> <mod romfs (its RSDB tables)> <out romfs>"""
import os,sys,copy
T,MOD,OUT=sys.argv[1:4]
CS=os.path.expanduser('~/mnt/reference/OoT-Character-Select/tools')   # (bfres.py, npcrig.py: OoT Character Select, MIT)
sys.path[:0]=[os.path.expanduser('~/mnt/Souls-staging/tools'),CS]
import gamefs,byml2,subprocess
from make_body import swap_hands   # (the 3.0 Soul bodies' weapon swap: a rigid weapon bone moved to the other hand, mirrored)
fs=gamefs.RomFS(T)
TEMPLATE='Enemy_Dinolfos_Haribote'
FORMS={   # Soul -> (the creature's actor, its ASRef)
  'Stalfos':('Enemy_Stalfos',None),
  'Lizalfos':('Enemy_Lizalfos',None),
  'PhantomGanon':('Enemy_DungeonBoss_PhantomGanon',None),
}
SWAP=('ASRef','AnimationRef','ModelInfoRef','ELinkRef','SLinkRef','AnimeDrivenMoveRef')
# A creature holding its weapon in its right hand also gets a variant with its weapons swapped (Enemy_<Soul>_BrybleeFormL):
# its model as Model/Bryblee_<Soul>_L.<fmdb>.bfres, the weapon bone (right) moved to the left hand at the mirror image of
# its rest place and the shield's (left) to the right (make_body.swap_hands). Its animations are the creature's own.
MIRROR={'Stalfos':('Weapon_R','Weapon_L','Wrist_R','Wrist_L')}
def read_mod(rel):
    return subprocess.run(['zstd','-dqc','-D',fs.dict_for(rel),os.path.join(MOD,rel)],capture_output=True,check=True).stdout
def actor_param(files,name):
    k=f'Actor/{name}.engine__actor__ActorParam.bgyml'; return k,byml2.load(files[k])
tpl=gamefs.sarc(fs.read('Pack','Actor',TEMPLATE+'.pack.zs'))
tk,(tp,te,tv)=actor_param(tpl,TEMPLATE)
AI='RSDB/ActorInfo.Product.111.rstbl.byml.zs'; GAI='RSDB/GameActorInfo.Product.111.rstbl.byml.zs'
ai,aie,aiv=byml2.load(read_mod(AI)); gai,gaie,gaiv=byml2.load(read_mod(GAI))
arow={r['__RowId']:r for r in ai}; grow={r['__RowId']:r for r in gai}
variants=[(soul,creature,'') for soul,(creature,_) in FORMS.items()]+[(soul,FORMS[soul][0],'L') for soul in MIRROR]
for soul,creature,var in variants:
    name=f'Enemy_{soul}_BrybleeForm{var}'
    src=gamefs.sarc(fs.read('Pack','Actor',creature+'.pack.zs'))
    ck,(cp,_,_)=actor_param(src,creature)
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
    g=copy.deepcopy(grow[TEMPLATE]); g['__RowId']=name
    if 'ModelVariationAnims' in grow[creature]: g['ModelVariationAnims']=copy.deepcopy(grow[creature]['ModelVariationAnims'])
    arow[name]=r; grow[name]=g
    print(name,':',', '.join(f'{k}={v}' for k,v in comps.items()))
ai=sorted(arow.values(),key=lambda r:r['__RowId']); gai=sorted(grow.values(),key=lambda r:r['__RowId'])
fs.compress(byml2.dump(ai,aie,aiv),AI,os.path.join(OUT,AI),like=AI)
fs.compress(byml2.dump(gai,gaie,gaiv),GAI,os.path.join(OUT,GAI),like=GAI)
# check: read back
print('rows:',len(ai),len(gai))
