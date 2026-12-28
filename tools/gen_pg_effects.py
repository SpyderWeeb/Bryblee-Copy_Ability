"""Bryblee v0.9.5 (v0.9.10: the ball runs the real ball's every-frame tree): Phantom Ganon's aura and energy ball, the game's own effects.
The boss's effect link (ELink2, user Enemy_DungeonBoss_PhantomGanon) plays his barrier aura (key バリア: the stage-1 barrier
auras, the miasma aura 邪気オーラ and four lights) while the blackboard value Ganondorf_Common_CurrentDarknessAuraType is 2
(1: Miasma_Start, the aura's ignition); his AI sets it, and the form's stand-in has none. So:
- Enemy_PhantomGanon_BrybleeForm gets a blackboard of its own: the template's table and one with that value, 2 from the
  start (Bryblee_PhantomGanonAura), so its effect link shows the aura while it stands;
- Bryblee_PhantomGanonBall, a new actor: the cutscene stand-in (Enemy_Dinolfos_Haribote: no behaviour of its own, dummy
  physics) with the boss's ball's model (Enemy_BulletShadow), effect and sound links (DungeonBossPhantomGanon_Bullet_LightBall)
  and its blackboard table (DungeonBossGanondrof_Bullet_LightBall_IsDark true from the start: its dark ball and trail).
  The mod moves it as its picture was moved. Rows in ActorInfo / GameActorInfo: the template's, the ball's model fields.
usage: gen_pg_effects.py <game romfs> <mod romfs (read)> <out romfs>"""
import os,sys,copy,subprocess
T,MOD,OUT=sys.argv[1:4]
sys.path[:0]=[os.path.expanduser(os.path.dirname(os.path.abspath(__file__))+'/../../from-3.0/work/Souls-staging/tools')]
import gamefs,byml2
fs=gamefs.RomFS(T)
TEMPLATE='Enemy_Dinolfos_Haribote'
FORM='Enemy_PhantomGanon_BrybleeForm'; BALL='Bryblee_PhantomGanonBall'
BULLET='DungeonBossPhantomGanon_Bullet_LightBall'; BULLET_PARENT='DungeonBossGanondrof_Bullet_LightBall'
AURA_KEY='Ganondorf_Common_CurrentDarknessAuraType'; AURA_ON=2
def wk(pack): return 'Work/'+pack[:-len('.bgyml')]+'.gyml'
def read_mod(rel):
    return subprocess.run(['zstd','-dqc','-D',fs.dict_for(rel),os.path.join(MOD,rel)],capture_output=True,check=True).stdout
def write(rel,data,like):
    out=os.path.join(OUT,rel); fs.compress(data,rel,out,like=like)
    back=subprocess.run(['zstd','-dqc','-D',fs.dict_for(rel),out],capture_output=True,check=True).stdout
    assert back==data, rel
    print(rel,len(data),'->',os.path.getsize(out),'bytes')
tpl=gamefs.sarc(fs.read('Pack','Actor',TEMPLATE+'.pack.zs'))
TPL_BBI='Component/Blackboard/BlackboardInfo/Enemy_Haribote_Template.engine__component__BlackboardInfo.bgyml'
TPL_BBT='Component/Blackboard/BlackboardParamTable/Enemy_Haribote_Template.engine__component__BlackboardParamTable.bgyml'
bbi,bie,biv=byml2.load(tpl[TPL_BBI]); bbt,bte,btv=byml2.load(tpl[TPL_BBT])
assert bbi=={'BlackboardParamTables':[wk(TPL_BBT)]}, bbi

# ---- the form: its aura ----
rel=f'Pack/Actor/{FORM}.pack.zs'
files=dict(gamefs.sarc(read_mod(rel)))
ak=f'Actor/{FORM}.engine__actor__ActorParam.bgyml'; ap,ae,av=byml2.load(files[ak])
aura_t=f'Component/Blackboard/BlackboardParamTable/Bryblee_PhantomGanonAura.engine__component__BlackboardParamTable.bgyml'
files[aura_t]=byml2.dump({'BlackboardParamS32Array':[{'BBKey':AURA_KEY,'InitVal':AURA_ON,'IsInstanceParam':False,'IsRecord':False,
                                                      'IsSafeParamForExternalTools':True}]},bte,btv)
info=f'Component/Blackboard/BlackboardInfo/{FORM}.engine__component__BlackboardInfo.bgyml'
files[info]=byml2.dump({'BlackboardParamTables':[wk(TPL_BBT),wk(aura_t)]},bie,biv)
assert TPL_BBT in files
ap=copy.deepcopy(ap); ap['Components']['BlackboardRef']='?'+info
files[ak]=byml2.dump(ap,ae,av)
write(rel,gamefs.sarc_build(files),f'Pack/Actor/{TEMPLATE}.pack.zs')

# ---- the ball ----
src=gamefs.sarc(fs.read('Pack','Actor',BULLET+'.pack.zs'))
child=byml2.load(src[f'Actor/{BULLET}.engine__actor__ActorParam.bgyml'])[0]['Components']
parent=byml2.load(src[f'Actor/{BULLET_PARENT}.engine__actor__ActorParam.bgyml'])[0]['Components']
tk=f'Actor/{TEMPLATE}.engine__actor__ActorParam.bgyml'; tp,te,tv=byml2.load(tpl[tk])
files={k:v for k,v in tpl.items() if k!=tk}
comps={}
for ref in ('ModelInfoRef','ELinkRef','SLinkRef','ASRef','AnimationRef'):
    v=child.get(ref) or parent.get(ref)
    if v is None: continue
    comps[ref]=v; path=v.lstrip('?')
    if path.endswith('.bgyml'):
        assert path in src, path
        files[path]=src[path]
btab=f'Component/Blackboard/BlackboardParamTable/{BULLET_PARENT}.engine__component__BlackboardParamTable.bgyml'
dark=[e for e in byml2.load(src[btab])[0]['BlackboardParamBoolArray'] if e['BBKey']==f'{BULLET_PARENT}_IsDark']
assert dark and dark[0]['InitVal'] is True, dark
# (v0.9.9) its effect link's switches as whole numbers: the aura's (an s32) shows from the blackboard, the ball's
# (bools) did not, in v0.9.5 to v0.9.8. The copy has no behaviour reading them, so their type is free: the bools its
# effect link reads become s32 of the same names and starting values (IsDark 1), in a table of its own
# (v0.9.10) as numbers (v0.9.9) they did not show either: the table as the game has it again, bools, which the real
# ball's every-frame tree (below) sets
files[btab]=src[btab]
# its behaviour: the stand-in's own (plays what it is told) and, after each frame's, the real ball's PostCalcAI, which
# sets its switches (IsDark, IsLight) and its travel ratios every frame from its flight's state (QueryShootableGetState,
# IsIgnoreNotExistsError: the copy has no flight component, ShootableRef, the one that deletes a ball no one fired).
# The real ball's effect link answers those sets; the copy's starting values alone showed nothing (v0.9.5 to v0.9.9)
POST='AI/DungeonBossGanondrof_Bullet_LightBall_PostCalcAI.root.ainb'
files[POST]=src[POST]
tai='AI/AIInfo/Enemy_Haribote_Template.engine__actor__AIInfo.bgyml'
ai_,aie_,aiv_=byml2.load(tpl[tai])
assert ai_=={'RootAIRef':'Work/AI/Root/Enemy_Haribote_Template.root.ain'}, ai_
ainfo=f'AI/AIInfo/{BALL}.engine__actor__AIInfo.bgyml'
files[ainfo]=byml2.dump({'RootAIRef':ai_['RootAIRef'],'PostCalcAIRef':'Work/AI/Root/DungeonBossGanondrof_Bullet_LightBall_PostCalcAI.root.ain'},aie_,aiv_)
comps['AIInfoRef']='?'+ainfo
print(BALL,': its trees: the stand-in\'s and the real ball\'s PostCalcAI')
binfo=f'Component/Blackboard/BlackboardInfo/{BALL}.engine__component__BlackboardInfo.bgyml'
files[binfo]=byml2.dump({'BlackboardParamTables':[wk(TPL_BBT),wk(btab)]},bie,biv)
comps['BlackboardRef']='?'+binfo
p=copy.deepcopy(tp); p['Components']=comps
files[f'Actor/{BALL}.engine__actor__ActorParam.bgyml']=byml2.dump(p,te,tv)
write(f'Pack/Actor/{BALL}.pack.zs',gamefs.sarc_build(files),f'Pack/Actor/{TEMPLATE}.pack.zs')
print(BALL,':',', '.join(f'{k}={v}' for k,v in comps.items()))

# ---- its rows ----
AI='RSDB/ActorInfo.Product.111.rstbl.byml.zs'; GAI='RSDB/GameActorInfo.Product.111.rstbl.byml.zs'
ai,aie,aiv=byml2.load(read_mod(AI)); gai,gaie,gaiv=byml2.load(read_mod(GAI))
arow={r['__RowId']:r for r in ai}; grow={r['__RowId']:r for r in gai}
assert FORM in arow   # (the ball's rows made again when they are there: this can run again)
r=copy.deepcopy(arow[TEMPLATE]); body=arow[BULLET]; r['__RowId']=BALL
for k in ('AnimationResources','FmdbName','ModelProjectName','ModelAabbMin','ModelAabbMax','ELinkUserName','SLinkUserName',
          'ModelVariationFmabName','ModelVariationFmabFrame','ApplyScaleType'):
    if k in body: r[k]=copy.deepcopy(body[k])
    elif k in r and k in ('ELinkUserName','SLinkUserName'): del r[k]
for k in ('InstanceHeapSize','PreActorRenderInfoHeapSize'):
    if k in body and k in r: r[k]=type(r[k])(max(int(r[k]),int(body[k])))
if 'ActorName' in r: r['ActorName']=BALL
g=copy.deepcopy(grow[TEMPLATE]); g['__RowId']=BALL
arow[BALL]=r; grow[BALL]=g
ai=sorted(arow.values(),key=lambda x:x['__RowId']); gai=sorted(grow.values(),key=lambda x:x['__RowId'])
write(AI,byml2.dump(ai,aie,aiv),AI); write(GAI,byml2.dump(gai,gaie,gaiv),GAI)
print('rows:',len(ai),len(gai),'; the ball row:',{k:r[k] for k in ('FmdbName','ELinkUserName','SLinkUserName') if k in r})
