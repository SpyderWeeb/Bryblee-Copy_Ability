"""Bryblee v0.10.4 (v0.10.9: and Ganondorf's shockwave): Twinrova's fire and ice balls, the game's own look, for the form's ZR.
Bryblee_TwinrovaFire and Bryblee_TwinrovaIce: each the cutscene stand-in (Enemy_Dinolfos_Haribote: no behaviour of its
own, dummy physics) with the boss's bullet's model, animation graph, effect and sound links (Twinrova_Bullet_FireBullet,
Twinrova_Bullet_IceBullet: its ice one is the fire one's child with its own links). The mod moves it and asks its effect
link's keys (actors.emitEffect, longshot-patches/0003): the ball's look (魔法弾, "magic bullet") as it flies and the
impact (インパクト) where it lands. Rows in ActorInfo / GameActorInfo: the template's, with the bullet's model fields.
usage: gen_twinrova_balls.py <game romfs> <mod romfs (its RSDB tables, read)> <out romfs>"""
import os,sys,copy,subprocess
T,MOD,OUT=sys.argv[1:4]
sys.path[:0]=[os.path.expanduser(os.path.dirname(os.path.abspath(__file__))+'/../../from-3.0/work/Souls-staging/tools')]
import gamefs,byml2
fs=gamefs.RomFS(T)
TEMPLATE='Enemy_Dinolfos_Haribote'
BALLS={'Bryblee_TwinrovaFire':'Twinrova_Bullet_FireBullet','Bryblee_TwinrovaIce':'Twinrova_Bullet_IceBullet',
       # (v0.10.9: Ganondorf's ground pound's thunder shockwave, the same way: ThunderShockWave_Shoot_Effect asked where he lands)
       'Bryblee_GanondorfShockwave':'Ganondorf_Bullet_Thunder_Shockwave',
       # (v0.10.10: Ganondorf's thrown ball: the balls' shadow model with HIS effect and sound links, so his own red light
       # ball charge (光球チャージ) can be asked on it as it flies, and his ball's hit (光球ヒット) where it lands)
       'Bryblee_GanondorfBall':('Enemy_DungeonBoss_Ganondorf',('ELinkRef','SLinkRef')),
       # (v0.10.20: King Dodongo's fireball (火炎弾): the strong fire bullet's effect and sound links (Shoot_FX as it flies,
       # Break where it lands) on the balls' shadow model (it has none of its own))
       'Bryblee_KingDodongoFire':'DungeonBossDodongo_Bullet_StrongFire',
       # (v0.14.1: Volvagia's own breath: in her fight it is DungeonBossVolvagia_FireBreath, shot from her mouth, its fire
       # (Flamethrower_Air) a trail behind it. v0.14.2: v0.14.1's had no animation graph, and the game would not make it (91
       # times asked). Now Twinrova's fire ball whole, which it makes every time, with that actor's effect link in place of
       # its own (LINK))
       'Bryblee_VolvagiaFire':'Twinrova_Bullet_FireBullet'}
LINK={'Bryblee_VolvagiaFire':'DungeonBossVolvagia_FireBreath'}
def bg(work): return work[len('Work/'):-len('.gyml')]+'.bgyml'
def read_mod(rel):
    root=OUT if os.path.exists(os.path.join(OUT,rel)) else MOD
    return subprocess.run(['zstd','-dqc','-D',fs.dict_for(rel),os.path.join(root,rel)],capture_output=True,check=True).stdout
def write(rel,data,like):
    out=os.path.join(OUT,rel); fs.compress(data,rel,out,like=like)
    back=subprocess.run(['zstd','-dqc','-D',fs.dict_for(rel),out],capture_output=True,check=True).stdout
    assert back==data, rel
    print(rel,len(data),'->',os.path.getsize(out),'bytes')
def chain(src,actor):   # its components with its $parent's (the nearest wins)
    k=f'Actor/{actor}.engine__actor__ActorParam.bgyml'; out={}
    while k and k in src:
        y=byml2.load(src[k])[0]
        for n,v in y.get('Components',{}).items(): out.setdefault(n,v)
        k=bg(y['$parent']) if y.get('$parent') else None
    return out
tpl=gamefs.sarc(fs.read('Pack','Actor',TEMPLATE+'.pack.zs'))
tk=f'Actor/{TEMPLATE}.engine__actor__ActorParam.bgyml'; tp,te,tv=byml2.load(tpl[tk])
AI='RSDB/ActorInfo.Product.111.rstbl.byml.zs'; GAI='RSDB/GameActorInfo.Product.111.rstbl.byml.zs'
ai,aie,aiv=byml2.load(read_mod(AI)); gai,gaie,gaiv=byml2.load(read_mod(GAI))
arow={r['__RowId']:r for r in ai}; grow={r['__RowId']:r for r in gai}
for name,bullet in BALLS.items():
    refs=('ModelInfoRef','ELinkRef','SLinkRef','ASRef','AnimationRef','ASInfoRef')
    if isinstance(bullet,tuple): bullet,refs=bullet   # (only these of its components)
    src=gamefs.sarc(fs.read('Pack','Actor',bullet+'.pack.zs'))
    c=chain(src,bullet)
    files={k:v for k,v in tpl.items() if k!=tk}
    comps={}
    for ref in refs:
        v=c.get(ref)
        if not v: continue
        comps[ref]=v; path=v.lstrip('?')
        if path.endswith('.bgyml'):
            assert path in src, path
            files[path]=src[path]
    if name in LINK:
        o=gamefs.sarc(fs.read('Pack','Actor',LINK[name]+'.pack.zs')); files.pop(comps['ELinkRef'].lstrip('?'),None)
        comps['ELinkRef']=chain(o,LINK[name])['ELinkRef']; files[comps['ELinkRef'].lstrip('?')]=o[comps['ELinkRef'].lstrip('?')]
    model_from=bullet
    if 'ModelInfoRef' not in comps:   # (v0.10.9: a bullet with no model of its own (the shockwave): the balls' shadow model, Enemy_BulletShadow, so the template's Dinolfos never shows)
        msrc=gamefs.sarc(fs.read('Pack','Actor','Twinrova_Bullet_FireBullet.pack.zs'))
        v=chain(msrc,'Twinrova_Bullet_FireBullet')['ModelInfoRef']; comps['ModelInfoRef']=v; files[v.lstrip('?')]=msrc[v.lstrip('?')]
        model_from='Twinrova_Bullet_FireBullet'
    # (v0.10.33: Twinrova's balls with the game's default model bind, as her own bullets have, so actors.attach can hold
    # one on her hand bone while she aims)
    if name in ('Bryblee_TwinrovaFire','Bryblee_TwinrovaIce','Bryblee_VolvagiaFire'):
        comps['ModelBindRef']='?Component/ModelBindParam/Default.engine__component__ModelBindParam.bgyml'
    p=copy.deepcopy(tp); p['Components']=comps
    files[f'Actor/{name}.engine__actor__ActorParam.bgyml']=byml2.dump(p,te,tv)
    write(f'Pack/Actor/{name}.pack.zs',gamefs.sarc_build(files),f'Pack/Actor/{TEMPLATE}.pack.zs')
    print(name,':',', '.join(f'{k}={v}' for k,v in comps.items()))
    r=copy.deepcopy(arow[TEMPLATE]); body=arow[bullet]; r['__RowId']=name
    mbody=arow[model_from]
    for k in ('AnimationResources','FmdbName','ModelProjectName','ModelAabbMin','ModelAabbMax','ELinkUserName','SLinkUserName',
              'ModelVariationFmabName','ModelVariationFmabFrame','ApplyScaleType'):
        src_row=body if k in ('ELinkUserName','SLinkUserName') else mbody
        if k in src_row: r[k]=copy.deepcopy(src_row[k])
        elif k in r and k in ('ELinkUserName','SLinkUserName'): del r[k]
    for k in ('InstanceHeapSize','PreActorRenderInfoHeapSize'):
        if k in body and k in r: r[k]=type(r[k])(max(int(r[k]),int(body[k])))
    if name in LINK: r['ELinkUserName']=arow[LINK[name]]['ELinkUserName']
    if 'ActorName' in r: r['ActorName']=name
    g=copy.deepcopy(grow[TEMPLATE]); g['__RowId']=name
    arow[name]=r; grow[name]=g
    print(name,'row:',{k:r.get(k) for k in ('FmdbName','ModelProjectName','ELinkUserName','SLinkUserName')})
ai=sorted(arow.values(),key=lambda x:x['__RowId']); gai=sorted(grow.values(),key=lambda x:x['__RowId'])
write(AI,byml2.dump(ai,aie,aiv),AI); write(GAI,byml2.dump(gai,gaie,gaiv),GAI)
print('rows:',len(ai),len(gai))
