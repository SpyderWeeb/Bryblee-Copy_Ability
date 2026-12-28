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
sys.path[:0]=[os.path.expanduser(os.path.dirname(os.path.abspath(__file__))+'/../../from-3.0/work/Souls-staging/tools')]
import gamefs,byml2
fs=gamefs.RomFS(T)
TEMPLATE='Enemy_Dinolfos_Haribote'
PLAYER_AFFILIATION=145979025
FORMS={'Stalfos':'Enemy_Stalfos','Lizalfos':'Enemy_Lizalfos',   # (Phantom Ganon: his spear and ball later)
       # (v0.10.0: the new forms; one whose graph has no attack sensor unit is skipped, logged, its hits by script)
       'Moblin':'Enemy_Moblin','GreatMoblin':'Enemy_Moblin_Club','Dinolfos':'Enemy_Dinolfos','SkullKid':'Enemy_SkullKid',
       'Wolfos':'Enemy_Wolfos','DarkLink':'Enemy_MiddleBoss_DarkLink','GerudoThief':'Enemy_MiddleBoss_GerudoThief',
       'IronKnuckle':'Enemy_IronKnuckle_Silver','Kotake':'Enemy_DungeonBoss_Kotake','Twinrova':'Enemy_DungeonBoss_Twinrova',
       'Ganondorf':'Enemy_DungeonBoss_Ganondorf','Ganon':'Enemy_DungeonBoss_Ganon','Stalchild':'Enemy_Stalchild',
       'KingDodongo':'Enemy_DungeonBoss_Dodongo','Dodongo':'Enemy_Dodongo','Tektite':'Enemy_Tektite_Red',
       # (v0.12.0, group 2: the ones whose graph has AtCollision events in their attack (tools/graph.py). The Keese, Freezard,
       # Biri, Peahat, Leever and Stinger have none: their real blow is their AI's, so here it is the script's)
       'GohmaLarva':'Enemy_Gohma_Larva','BabyDodongo':'Enemy_BabyDodongo','TorchSlug':'Enemy_TorchSlug',
       'Floormaster':'Enemy_Floormaster','Guay':'Enemy_Guay','Poe':'Enemy_Poe',
       'Gohma':'Enemy_DungeonBoss_Gohma'}   # (v0.14.0. Volvagia's and Bongo Bongo's blows are the script's)
ONLY=os.environ.get('BRYBLEE_ONLY','').split(',') if os.environ.get('BRYBLEE_ONLY') else None   # (v0.10.0: these Souls only)
def chain(src,creature):   # the actor's components with its $parent chain's (the nearest wins)
    k=f'Actor/{creature}.engine__actor__ActorParam.bgyml'; out={}
    while k and k in src:
        y=byml2.load(src[k])[0]
        for n,v in y.get('Components',{}).items(): out.setdefault(n,v)
        par=y.get('$parent'); k=bg(par) if par else None
    return out
def controller_set(src,creature):   # its controller set: its physics component's, else any of the pack's with an Atk unit
    c=chain(src,creature); keys=[]
    pr=c.get('PhysicsRef','').lstrip('?')
    if pr in src:
        cp=byml2.load(src[pr])[0].get('ControllerSetPath')
        if cp and bg(cp) in src: keys.append(bg(cp))
    keys+=[k for k in src if k.startswith('Phive/ControllerSetParam/')]
    for k in keys:
        y=byml2.load(src[k])
        if any(e['Name']=='Atk' for e in y[0].get('ControllerSensorNamePathAry',[])): return y
    raise LookupError('no controller set with an Atk sensor unit')
def bg(work):   # "Work/X.gyml" -> pack file "X.bgyml"
    return work[len('Work/'):-len('.gyml')]+'.bgyml'
def wk(pack):   # pack file "X.bgyml" -> "Work/X.gyml"
    return 'Work/'+pack[:-len('.bgyml')]+'.gyml'
def ref(pack): return '?'+pack
def read_pack(root,rel):
    r=subprocess.run(['zstd','-dqc','-D',fs.dicts['pack.zsdic'],os.path.join(root,rel)],capture_output=True,check=True)
    return gamefs.sarc(r.stdout)
player=gamefs.sarc(fs.read('Pack','Actor','Player_Child.pack.zs'))
def make(soul,creature):
    name=f'Enemy_{soul}_BrybleeForm'
    rel=f'Pack/Actor/{name}.pack.zs'
    if not os.path.exists(os.path.join(MOD,rel)): print(name,': no stand-in pack in',MOD); return
    files=dict(read_pack(MOD,rel))
    src=gamefs.sarc(fs.read('Pack','Actor',creature+'.pack.zs'))
    ak=f'Actor/{name}.engine__actor__ActorParam.bgyml'
    ap,ae,av=byml2.load(files[ak])
    if 'GameParameterTableRef' in ap['Components'] and 'Bryblee' in ap['Components']['GameParameterTableRef']:
        print(name,': already carries its weapon'); return
    cset,ce,cv=controller_set(src,creature)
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
        if sh and sh not in shapes: shapes.append(sh); files[bg(sh['FilePath'])]=src[bg(sh['FilePath'])]
    # (v0.10.1: the shapes the unit names itself (the Great Moblin's club, AtkHammer; the Tektite's legs): a missing one,
    # and the game gives the stand-in up)
    for u in units['RigidBodyControllerUnitAry']:
        sh=shape_by.get(u.get('ShapeName'))
        if sh and sh not in shapes: shapes.append(sh); files[bg(sh['FilePath'])]=src[bg(sh['FilePath'])]
    files[bg(atk_unit['FilePath'])]=src[bg(atk_unit['FilePath'])]
    ccol='Phive/ContactCollectionSensorParam/PlayerAttackReceipt.phive__ContactCollectionSensorParam.bgyml'
    files[ccol]=player[ccol]
    # the controller set: the template's (its parent), the dummy's arrays with the weapon's added
    # (v0.9.3: parented on the dummy's, as the template's own physics is: the Dinolfos stand-in's carried the Dinolfos's
    # waist-chain cloth and bone modifier, a strand of it pinned where the form appeared, stretched as it moved away)
    cs={'$parent':'Work/Phive/ControllerSetParam/Enemy_Dummy.phive__ControllerSetParam.gyml'}
    # (v0.10.1: one contact collection for each name the unit uses: the Stalchild's is "Attack", not "Atk")
    ccnames=sorted({u.get('ContactCollectionName') or 'Atk' for u in units['RigidBodyControllerUnitAry']}|{'Atk'})
    cs['CColSensorNamePathAry']=copy.deepcopy(dummy['CColSensorNamePathAry'])+[{'FilePath':wk(ccol),'Name':n} for n in ccnames]
    cs['ControllerSensorNamePathAry']=copy.deepcopy(dummy['ControllerSensorNamePathAry'])+[copy.deepcopy(atk_unit)]
    cs['RigidBodySensorNamePathAry']=copy.deepcopy(dummy['RigidBodySensorNamePathAry'])+new_sensors
    cs['ShapeNamePathAry']=copy.deepcopy(dummy['ShapeNamePathAry'])+copy.deepcopy(shapes)
    csp=f'Phive/ControllerSetParam/{name}.phive__ControllerSetParam.bgyml'; files[csp]=byml2.dump(cs,de,dv)
    phys,pe,pv=byml2.load(files['Component/Physics/Enemy_Dinolfos_Haribote.engine__component__PhysicsParam.bgyml'])
    phys=copy.deepcopy(phys); phys['ControllerSetPath']=wk(csp)
    pp=f'Component/Physics/{name}.engine__component__PhysicsParam.bgyml'; files[pp]=byml2.dump(phys,pe,pv)
    # its attack data, on the player's side
    # (v0.12.0: its own file first: the Guay's pack holds the Keese's too)
    apk=next(iter(sorted((k for k in src if k.startswith('GameBalance/AttackParam/')),key=lambda k:os.path.basename(k).split('.')[0]!=creature)),None)
    if not apk: raise LookupError('no AttackParam in its pack')
    atk,te,tv=byml2.load(src[apk]); atk=copy.deepcopy(atk)
    for a in atk['AttackParams']: a['ForceOverwriteAffiliation']=PLAYER_AFFILIATION
    atp=f'GameBalance/AttackParam/Bryblee_{soul}.game__gamebalance__AttackParam.bgyml'; files[atp]=byml2.dump(atk,te,tv)
    tpl_table='GameParameter/GameParameterTable/Enemy_Haribote_Template.engine__actor__GameParameterTable.bgyml'
    gt,ge,gv=byml2.load(files[tpl_table])
    table={'$parent':wk(tpl_table),'Components':{'gamebalance_AttackParam':ref(atp)}}
    gtp=f'GameParameter/GameParameterTable/{name}.engine__actor__GameParameterTable.bgyml'; files[gtp]=byml2.dump(table,ge,gv)
    # the actor: these components
    comps=ap['Components']; cp=chain(src,creature)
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
for soul,creature in FORMS.items():
    if ONLY and soul not in ONLY: continue
    try: make(soul,creature)
    except Exception as e: print(f'Enemy_{soul}_BrybleeForm : no game weapon ({type(e).__name__}: {e})')
