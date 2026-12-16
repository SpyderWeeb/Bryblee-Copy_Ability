"""Bryblee v0.9.0: each transform stand-in (Enemy_<Soul>_BrybleeForm) carries its creature's own weapon, so the game
itself makes its hits: the AS events of the creature's own graph (AtCollision, AnimationEvent/AsNode/<graph>.baev) turn
the weapon's sensors on at the game's frames, and a hit is a real blow (the enemy's flinch, knockback, its guard, hit
effects and sounds; v0.8 hit by script, which the game takes as internal damage: no reaction).

What is added to each pack (the creature's own files, or copies with Bryblee_ names where a value changes):
- its physics: a controller set on the template's dummy one (body, target sensor) with the creature's attack sensor
  unit (RigidBodyControllerSensorParam <creature>_Atk: Punch_R on Weapon_R...), its attack sensors on Link's layer
  (LayerSensor PlayerAttack, copies Bryblee_<Soul>_Atk_*), their shapes, and the contact collection Link's attacks use
  (PlayerAttackReceipt);
- its attack data: a parameter table with a copy of its AttackParam whose ForceOverwriteAffiliation is the player's
  (145979025, Player's DefaultAffiliation), so its blows are the player side's; the actor itself stays enemy-affiliated,
  so enemies leave it alone and go for Link's body;
- its sword trail (SwordBlurRef) and its XLink (hit effects and sounds).
usage: form_weapons.py <tree romfs (game files, dictionaries)> <mod romfs> [<another romfs to write the same packs to>]
Write to a working copy of the romfs outside the mod's folder, then copy the two packs into romfs/ (and the profile's):
gamefs.compress writes .raw and .tmp files beside its output and deletes them, which a connected folder refuses."""
import os,sys,copy,subprocess
T,MOD=sys.argv[1:3]; ALSO=sys.argv[3:]
sys.path[:0]=[os.path.expanduser('~/mnt/LongShot3.0/New_Ivan_Build/work/Souls-staging/tools')]
import gamefs,byml2
fs=gamefs.RomFS(T)
TEMPLATE='Enemy_Dinolfos_Haribote'
PLAYER_AFFILIATION=145979025
FORMS={'Stalfos':'Enemy_Stalfos','Lizalfos':'Enemy_Lizalfos'}   # (Phantom Ganon: his spear and ball later)
def bg(work):   # "Work/X.gyml" -> pack file "X.bgyml"
    return work[len('Work/'):-len('.gyml')]+'.bgyml'
def wk(pack):   # pack file "X.bgyml" -> "Work/X.gyml"
    return 'Work/'+pack[:-len('.bgyml')]+'.gyml'
def ref(pack): return '?'+pack
def read_pack(root,rel):
    r=subprocess.run(['zstd','-dqc','-D',fs.dicts['pack.zsdic'],os.path.join(root,rel)],capture_output=True,check=True)
    return gamefs.sarc(r.stdout)
player=gamefs.sarc(fs.read('Pack','Actor','Player_Child.pack.zs'))
for soul,creature in FORMS.items():
    name=f'Enemy_{soul}_BrybleeForm'
    rel=f'Pack/Actor/{name}.pack.zs'
    files=dict(read_pack(MOD,rel))
    src=gamefs.sarc(fs.read('Pack','Actor',creature+'.pack.zs'))
    ak=f'Actor/{name}.engine__actor__ActorParam.bgyml'
    ap,ae,av=byml2.load(files[ak])
    if 'GameParameterTableRef' in ap['Components'] and 'Bryblee' in ap['Components']['GameParameterTableRef']:
        print(name,': already carries its weapon'); continue
    cset,ce,cv=byml2.load(src[f'Phive/ControllerSetParam/{creature}.phive__ControllerSetParam.bgyml'])
    dummy,de,dv=byml2.load(files['Phive/ControllerSetParam/Enemy_Dummy.phive__ControllerSetParam.bgyml'])
    # its attack sensor unit, and the sensors and shapes it names
    atk_unit=next(e for e in cset['ControllerSensorNamePathAry'] if e['Name']=='Atk')
    units,_,_=byml2.load(src[bg(atk_unit['FilePath'])])
    unit_names={u['Name'] for u in units['RigidBodyControllerUnitAry']}
    sensors=[e for e in cset['RigidBodySensorNamePathAry'] if e['Name'] in unit_names]
    new_sensors=[]; shapes=[]
    shape_by={e['Name']:e for e in cset['ShapeNamePathAry']}
    for e in sensors:
        sp,se,sv=byml2.load(src[bg(e['FilePath'])])
        sp=copy.deepcopy(sp); sp['LayerSensor']='PlayerAttack'
        base=os.path.basename(bg(e['FilePath'])).replace(creature,f'Bryblee_{soul}')
        p=f'Phive/RigidBodySensorParam/{base}'; files[p]=byml2.dump(sp,se,sv)
        new_sensors.append({'FilePath':wk(p),'Name':e['Name']})
        sh=shape_by.get(sp.get('ShapeName'))
        if sh: shapes.append(sh); files[bg(sh['FilePath'])]=src[bg(sh['FilePath'])]
    files[bg(atk_unit['FilePath'])]=src[bg(atk_unit['FilePath'])]
    ccol='Phive/ContactCollectionSensorParam/PlayerAttackReceipt.phive__ContactCollectionSensorParam.bgyml'
    files[ccol]=player[ccol]
    # the controller set: the template's (its parent), the dummy's arrays with the weapon's added
    # (v0.9.3: parented on the dummy's, as the template's own physics is: the Dinolfos stand-in's carried the Dinolfos's
    # waist-chain cloth and bone modifier, a strand of it pinned where the form appeared, stretched as it moved away)
    cs={'$parent':'Work/Phive/ControllerSetParam/Enemy_Dummy.phive__ControllerSetParam.gyml'}
    cs['CColSensorNamePathAry']=copy.deepcopy(dummy['CColSensorNamePathAry'])+[{'FilePath':wk(ccol),'Name':'Atk'}]
    cs['ControllerSensorNamePathAry']=copy.deepcopy(dummy['ControllerSensorNamePathAry'])+[copy.deepcopy(atk_unit)]
    cs['RigidBodySensorNamePathAry']=copy.deepcopy(dummy['RigidBodySensorNamePathAry'])+new_sensors
    cs['ShapeNamePathAry']=copy.deepcopy(dummy['ShapeNamePathAry'])+copy.deepcopy(shapes)
    csp=f'Phive/ControllerSetParam/{name}.phive__ControllerSetParam.bgyml'; files[csp]=byml2.dump(cs,de,dv)
    phys,pe,pv=byml2.load(files['Component/Physics/Enemy_Dinolfos_Haribote.engine__component__PhysicsParam.bgyml'])
    phys=copy.deepcopy(phys); phys['ControllerSetPath']=wk(csp)
    pp=f'Component/Physics/{name}.engine__component__PhysicsParam.bgyml'; files[pp]=byml2.dump(phys,pe,pv)
    # its attack data, on the player's side
    apk=next(k for k in src if k.startswith('GameBalance/AttackParam/'))
    atk,te,tv=byml2.load(src[apk]); atk=copy.deepcopy(atk)
    for a in atk['AttackParams']: a['ForceOverwriteAffiliation']=PLAYER_AFFILIATION
    atp=f'GameBalance/AttackParam/Bryblee_{soul}.game__gamebalance__AttackParam.bgyml'; files[atp]=byml2.dump(atk,te,tv)
    tpl_table='GameParameter/GameParameterTable/Enemy_Haribote_Template.engine__actor__GameParameterTable.bgyml'
    gt,ge,gv=byml2.load(files[tpl_table])
    table={'$parent':wk(tpl_table),'Components':{'gamebalance_AttackParam':ref(atp)}}
    gtp=f'GameParameter/GameParameterTable/{name}.engine__actor__GameParameterTable.bgyml'; files[gtp]=byml2.dump(table,ge,gv)
    # the actor: these components
    comps=ap['Components']; cp=byml2.load(src[f'Actor/{creature}.engine__actor__ActorParam.bgyml'])[0]['Components']
    comps['PhysicsRef']=ref(pp); comps['GameParameterTableRef']=ref(gtp)
    for k in ('SwordBlurRef','XLinkRef'):
        if k in cp:
            comps[k]=cp[k]; p=cp[k].lstrip('?')
            if p in src: files[p]=src[p]
    files[ak]=byml2.dump(ap,ae,av)
    data=gamefs.sarc_build(files)
    for root in [MOD]+ALSO:
        fs.compress(data,rel,os.path.join(root,rel),like=f'Pack/Actor/{TEMPLATE}.pack.zs')
    print(name,': weapon',sorted(unit_names),'sensors',[s['Name'] for s in new_sensors],'shapes',[s['Name'] for s in shapes],
          'attack params',len(atk['AttackParams']),'->',len(files),'files')
