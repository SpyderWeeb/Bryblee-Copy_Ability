"""Bryblee v0.13.0: actors a form carries on its bones (docs/adding-souls.md section 14).
Bryblee_PoeLantern: the Poe's lantern as an actor that only shows: Npc_Equipment_018's (the game's cutscene lantern: the
model of Weapon_PoeCantera and an effect link with its light, LoopLight), without its behaviour, animation, accessory part
and bodies. The mod holds it on the stand-in's Weapon_R, where the real Poe has its own.
Bryblee_SlugFlame: a flame of the game's own fire rules with nothing to see: Dodongo_Bullet_Fire's (a burning body, a
sensor in the layer the game's fires are in), without its shot and its attack, so it hurts nobody by itself; its shape a
capsule 0.4 round and up to 1.9 m, as a torch's own is 1.2 to 1.8 m up. Link's own rules say he cannot burn (IsBurn False).
(v0.13.2) Bryblee_LeeverSand: the Leever's effect link on an actor that does nothing: no graph, so no state starts an effect
by itself, only the keys the mod asks (Run_Trail as it moves), and they end with the actor. Enemy_Leever_BrybleeFormQ: the
Leever's stand-in without its effect link: its graph starts at Wait (AutoPlayASName), whose effect (Appearance_Sign, the sand
that shows where a Leever will come up) the game never ended.
usage: gen_mates.py <game romfs> <mod romfs (its RSDB tables, read)> <out romfs>"""
import os,sys,copy,subprocess,math
T,MOD,OUT=sys.argv[1:4]
sys.path[:0]=[os.path.expanduser(os.path.dirname(os.path.abspath(__file__))+'/../../from-3.0/work/Souls-staging/tools'),os.path.dirname(os.path.abspath(__file__))]
import gamefs,byml2,survey
fs=gamefs.RomFS(T)
def read_mod(rel):
    root=OUT if os.path.exists(os.path.join(OUT,rel)) else MOD
    return subprocess.run(['zstd','-dqc','-D',fs.dict_for(rel),os.path.join(root,rel)],capture_output=True,check=True).stdout
AI='RSDB/ActorInfo.Product.111.rstbl.byml.zs'; GAI='RSDB/GameActorInfo.Product.111.rstbl.byml.zs'
ai,aie,aiv=byml2.load(read_mod(AI)); gai,gaie,gaiv=byml2.load(read_mod(GAI))
arow={r['__RowId']:r for r in ai}; grow={r['__RowId']:r for r in gai}
def path(ref):   # a reference as the file it names in a pack
    k=ref.lstrip('?')
    if k.startswith('Work/'): k=k[5:]
    return k[:-5]+'.bgyml' if k.endswith('.gyml') else k
def strings(v):
    if isinstance(v,str): yield v
    elif isinstance(v,dict):
        for x in v.values(): yield from strings(x)
    elif isinstance(v,(list,tuple)):
        for x in v: yield from strings(x)
def make(name,src,keep,edit=None,row=None,like=None):
    p=gamefs.sarc(fs.read('Pack','Actor',src+'.pack.zs')); c=survey.chain(p,src)
    _,e,v=byml2.load(p[f'Actor/{src}.engine__actor__ActorParam.bgyml'])
    comp={k:c[k] for k in keep if k in c}; own={}
    if like:   # (what an effect actor needs besides, from one that has it)
        q=gamefs.sarc(fs.read('Pack','Actor',like+'.pack.zs')); d=survey.chain(q,like); p={**q,**p}
        for k in ('ActorLogicNodeRef','EventMemberRef','LODRef','ModelBindRef','PreActorSettingRef','SystemSetting','XLinkRef'): comp[k]=d[k]
    if edit: own=edit(p,comp)
    files={f'Actor/{name}.engine__actor__ActorParam.bgyml':byml2.dump({'Components':comp},e,v)}
    todo=[path(x) for x in comp.values()]; outside=[]
    while todo:
        k=todo.pop()
        if k in files: continue
        if k in own: files[k]=own[k]
        elif k in p: files[k]=bytes(p[k])
        else: outside.append(k); continue
        if k.endswith('.bgyml'): todo+=[path(x) for x in strings(byml2.load(files[k])[0]) if '/' in x and '.' in x]
    rel=f'Pack/Actor/{name}.pack.zs'; data=gamefs.sarc_build(files)
    fs.compress(data,rel,os.path.join(OUT,rel),like=f'Pack/Actor/{src}.pack.zs')
    assert subprocess.run(['zstd','-dqc','-D',fs.dict_for(rel),os.path.join(OUT,rel)],capture_output=True,check=True).stdout==data
    r=copy.deepcopy(base[src]); r['__RowId']=name
    for k in row or (): r.pop(k,None)
    if like: r['InstanceHeapSize']=240000   # (no graph, no bodies: under the creature's 427,952, well over the lantern's 88,328)
    arow[name]=r
    g=copy.deepcopy(gbase[src]); g['__RowId']=name
    for k in ('IsAppearWithGlassTruth','MainRigidBodyLayer','DefaultAffiliation','IsRespawn','IsShortCreateRadiusInHeavy','MaxLife'): g.pop(k,None)   # (the cutscene lantern is seen through the Lens of Truth only)
    grow[name]=g
    print(name,len(files),'files',sorted(files)); print('   by the game itself:',outside); print('   row',r); print('   row',g)
base={r['__RowId']:r for r in byml2.load(fs.read('RSDB','ActorInfo.Product.111.rstbl.byml.zs'))[0]}
gbase={r['__RowId']:r for r in byml2.load(fs.read('RSDB','GameActorInfo.Product.111.rstbl.byml.zs'))[0]}
make('Bryblee_PoeLantern','Npc_Equipment_018',('ActorLogicNodeRef','ELinkRef','EventMemberRef','LODRef','ModelBindRef','ModelInfoRef','PreActorSettingRef','SystemSetting','XLinkRef'),
     row=('AnimationResources','SLinkUserName'))
make('Bryblee_LeeverSand','Enemy_Leever',('ActorLogicNodeRef','ELinkRef','EventMemberRef','LODRef','ModelBindRef','ModelInfoRef','PreActorSettingRef','SystemSetting','XLinkRef'),
     row=('AnimationResources','SLinkUserName','ActorName'),like='Npc_Equipment_018')
def quiet(mod,name):   # the mod's own stand-in, its effect link out
    p=gamefs.sarc(read_mod(f'Pack/Actor/{mod}.pack.zs')); k=f'Actor/{mod}.engine__actor__ActorParam.bgyml'; y,e,v=byml2.load(p[k])
    ref=y['Components'].pop('ELinkRef'); files={a:bytes(b) for a,b in p.items() if a not in (k,ref.lstrip('?'))}
    files[f'Actor/{name}.engine__actor__ActorParam.bgyml']=byml2.dump(y,e,v)
    rel=f'Pack/Actor/{name}.pack.zs'; data=gamefs.sarc_build(files); fs.compress(data,rel,os.path.join(OUT,rel),like='Pack/Actor/'+mod.split('_BrybleeForm')[0]+'.pack.zs')
    assert subprocess.run(['zstd','-dqc','-D',fs.dict_for(rel),os.path.join(OUT,rel)],capture_output=True,check=True).stdout==data
    r=copy.deepcopy(arow[mod]); r['__RowId']=name; print(name,'without',r.pop('ELinkUserName',None),len(files),'files',r); arow[name]=r
    g=copy.deepcopy(grow[mod]); g['__RowId']=name; grow[name]=g
quiet('Enemy_Leever_BrybleeForm','Enemy_Leever_BrybleeFormQ')
def flame(p,comp):
    S='Dodongo_Bullet_Fire'; N='Bryblee_SlugFlame'; own={}
    def ed(k,f,new):
        y,e,v=byml2.load(p[k]); f(y); own[new]=byml2.dump(y,e,v)
    R=0.4; lo,hi=0.2,1.5; h=hi-lo; vol=math.pi*R*R*h+4/3*math.pi*R**3
    def shape(y):
        a=y['AutoCalc']; a['Center']={'X':0.0,'Y':(lo+hi)/2,'Z':0.0}; a['Max']={'X':R,'Y':hi+R,'Z':R}; a['Min']={'X':-R,'Y':lo-R,'Z':-R}
        a['Tensor']={'X':(h+2*R)**2/12+R*R/4,'Y':R*R/2,'Z':(h+2*R)**2/12+R*R/4}; a['Volume']=vol
        c=y['Capsule'][0]; c['CenterA']={'X':0.0,'Y':hi,'Z':0.0}; c['CenterB']={'X':0.0,'Y':lo,'Z':0.0}; c['Radius']=R; c.pop('OffsetRotation',None)
        y['Capsule']=[dict(sorted(c.items()))]
    ed(f'Phive/ShapeParam/{S}_Chemical.phive__ShapeParam.bgyml',shape,f'Phive/ShapeParam/{N}.phive__ShapeParam.bgyml')
    def ctl(y): y['ShapeNamePathAry'][0]['FilePath']=f'Work/Phive/ShapeParam/{N}.phive__ShapeParam.gyml'
    ed(f'Phive/ControllerSetParam/{S}.phive__ControllerSetParam.bgyml',ctl,f'Phive/ControllerSetParam/{N}.phive__ControllerSetParam.bgyml')
    def phy(y): y['ControllerSetPath']=f'Work/Phive/ControllerSetParam/{N}.phive__ControllerSetParam.gyml'
    ed(f'Component/Physics/{S}.engine__component__PhysicsParam.bgyml',phy,f'Component/Physics/{N}.engine__component__PhysicsParam.bgyml')
    comp['PhysicsRef']=f'?Component/Physics/{N}.engine__component__PhysicsParam.bgyml'
    return own
make('Bryblee_SlugFlame','Dodongo_Bullet_Fire',('ActorLogicNodeRef','ActorPositionCalculatorRef','AffiliationRef','ChemicalRef','DeathRef','EventMemberRef','LODRef','ModelBindRef',
     'PhysicsRef','PreActorSettingRef','SystemSetting','WorldInfoRef'),flame)
fs.compress(byml2.dump(sorted(arow.values(),key=lambda x:x['__RowId']),aie,aiv),AI,os.path.join(OUT,AI),like=AI)
fs.compress(byml2.dump(sorted(grow.values(),key=lambda x:x['__RowId']),gaie,gaiv),GAI,os.path.join(OUT,GAI),like=GAI)
print('rows:',len(arow),len(grow))
