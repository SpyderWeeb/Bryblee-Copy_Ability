"""Bryblee v0.13.7: Bryblee_LightHit, the light arrow's blow inside Ganondorf's and Phantom Ganon's energy balls.
The Floormaster's stand-in (Enemy_Floormaster_BrybleeForm: one attack sensor, a ball 0.9 m round its middle, on as long as
its Attack_Loop plays), hidden, with no effect or sound links, its blow the light arrow's (NormalArrow's fourth AttackParam:
DamageType Arrow, its attribute, DamageElements Light, Weak) and its sensor as the arrow's (PlayerAttack, no mask of its own):
what a light arrow sets off in the game's own rules (the cores in Ganon's castle, eye and crystal switches) takes it as one.
Its middle at its point, so the mod moves the point with the ball.
usage: gen_light_hit.py <game romfs> <mod romfs (its RSDB tables and the Floormaster's stand-in, read)> <out romfs>"""
import os,sys,copy,subprocess
T,MOD,OUT=sys.argv[1:4]
sys.path[:0]=[os.path.expanduser(os.path.dirname(os.path.abspath(__file__))+'/../../from-3.0/work/Souls-staging/tools')]
import gamefs,byml2
fs=gamefs.RomFS(T); SRC='Enemy_Floormaster_BrybleeForm'; NAME='Bryblee_LightHit'
def raw(root,rel): return subprocess.run(['zstd','-dqc','-D',fs.dict_for(rel),os.path.join(root,rel)],capture_output=True,check=True).stdout
p={k:bytes(v) for k,v in gamefs.sarc(raw(MOD,f'Pack/Actor/{SRC}.pack.zs')).items()}
def edit(old,new,f):
    y,e,v=byml2.load(p.pop(old)); y=copy.deepcopy(y); f(y); p[new]=byml2.dump(y,e,v)
arrow=byml2.load(gamefs.sarc(fs.read('Pack','Actor','NormalArrow.pack.zs'))['GameBalance/AttackParam/NormalArrow.game__gamebalance__AttackParam.bgyml'])[0]['AttackParams']
LIGHT=gamefs.mm3('Light'); light=next(a for a in arrow if a['DamageElements']==[LIGHT]); assert light['AttackType']==gamefs.mm3('LightArrow')
work=lambda k:'Work/'+k[:-len('.bgyml')]+'.gyml'
ATK='GameBalance/AttackParam/Bryblee_Floormaster.game__gamebalance__AttackParam.bgyml'; ATK2='GameBalance/AttackParam/Bryblee_LightHit.game__gamebalance__AttackParam.bgyml'
def atk(y):
    for a in y['AttackParams']:
        for k in ('DamageAttributres','DamageElements','DamageIntensity','DamageType','KnockbackIntensity'): a[k]=copy.deepcopy(light[k])
    y['BaseAttackPower']=1
edit(ATK,ATK2,atk)
TAB=f'GameParameter/GameParameterTable/{SRC}.engine__actor__GameParameterTable.bgyml'; TAB2=TAB.replace(SRC,NAME)
edit(TAB,TAB2,lambda y:y['Components'].__setitem__('gamebalance_AttackParam','?'+ATK2))
SEN='Phive/RigidBodySensorParam/Bryblee_Floormaster_AtkBody.phive__RigidBodySensorParam.bgyml'; SEN2=SEN.replace('Bryblee_Floormaster_AtkBody',NAME)
edit(SEN,SEN2,lambda y:y.pop('EnableLayerHitMask'))
SHP='Phive/ShapeParam/Enemy_Floormaster_AtkBody.phive__ShapeParam.bgyml'; SHP2=SHP.replace('Enemy_Floormaster_AtkBody',NAME)
def shape(y):
    r=y['Sphere'][0]['Radius']; y['Sphere'][0]['OffsetTranslation']={'X':0.0,'Y':0.0,'Z':0.0}
    y['AutoCalc'].update(Center={'X':0.0,'Y':0.0,'Z':0.0},Max={'X':r,'Y':r,'Z':r},Min={'X':-r,'Y':-r,'Z':-r})
edit(SHP,SHP2,shape)
CS=f'Phive/ControllerSetParam/{SRC}.phive__ControllerSetParam.bgyml'; CS2=CS.replace(SRC,NAME)
def cset(y):
    n=0
    for l in ('RigidBodySensorNamePathAry','ShapeNamePathAry'):
        for e in y[l]:
            for a,b in ((SEN,SEN2),(SHP,SHP2)):
                if e['FilePath']==work(a): e['FilePath']=work(b); n+=1
    assert n==2,n
edit(CS,CS2,cset)
PH=f'Component/Physics/{SRC}.engine__component__PhysicsParam.bgyml'; PH2=PH.replace(SRC,NAME)
edit(PH,PH2,lambda y:y.__setitem__('ControllerSetPath',work(CS2)))
def actor(y):
    c=y['Components']; c['PhysicsRef']='?'+PH2; c['GameParameterTableRef']='?'+TAB2
    for k in ('ELinkRef','SLinkRef'): p.pop(c.pop(k).lstrip('?'),None)
AK=f'Actor/{SRC}.engine__actor__ActorParam.bgyml'; edit(AK,AK.replace(SRC,NAME),actor)
left=[k for k,v in p.items() if SRC.encode() in v]; assert not left,left
rel=f'Pack/Actor/{NAME}.pack.zs'; data=gamefs.sarc_build(p); fs.compress(data,rel,os.path.join(OUT,rel),like='Pack/Actor/Enemy_Floormaster.pack.zs')
assert raw(OUT,rel)==data
for R,drop in (('RSDB/ActorInfo.Product.111.rstbl.byml.zs',('ELinkUserName','SLinkUserName')),('RSDB/GameActorInfo.Product.111.rstbl.byml.zs',())):
    y,e,v=byml2.load(raw(MOD,R)); rows={r['__RowId']:r for r in y}; n=len(rows); r=copy.deepcopy(rows[SRC]); r['__RowId']=NAME
    for k in drop: r.pop(k,None)
    rows[NAME]=r; out=byml2.dump(sorted(rows.values(),key=lambda x:x['__RowId']),e,v); fs.compress(out,R,os.path.join(OUT,R),like=R); assert raw(OUT,R)==out
    back={x['__RowId']:x for x in byml2.load(raw(OUT,R))[0]}; assert {k:x for k,x in back.items() if k!=NAME}=={x['__RowId']:x for x in byml2.load(raw(MOD,R))[0] if x['__RowId']!=NAME}
    print(R,n,'->',len(back),r)
print(NAME,len(p),'files'); [print('  ',k,byml2.load(p[k])[0]) for k in (ATK2,SEN2,SHP2,CS2)]
