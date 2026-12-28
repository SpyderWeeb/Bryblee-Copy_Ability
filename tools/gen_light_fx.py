"""Bryblee v0.12.0: effect-only actors, for an effect shown at a place (docs/adding-souls.md section 12).
Bryblee_<Name>Fx: the components the game's own effect actors have (Obj_InsideGanonCastle_Fire_A_01: no model, no body, no
animation), with a bullet's effect and sound links, made in play as a bullet is (its PreActorSetting ActorOnly). Its row
is the bullet's own (a heap of 54,096 bytes; the cutscene stand-in the first effect actors are made from asks for
390,608 each, and Ganondorf's pound makes seven at once: as adult Link the game gave all seven up). It has no body, so the
mod cannot move it: only for an effect that stays where it is made.
usage: gen_light_fx.py <game romfs> <mod romfs (its RSDB tables, read)> <out romfs>"""
import os,sys,copy,subprocess
T,MOD,OUT=sys.argv[1:4]
sys.path[:0]=[os.path.expanduser(os.path.dirname(os.path.abspath(__file__))+'/../../from-3.0/work/Souls-staging/tools')]
import gamefs,byml2
fs=gamefs.RomFS(T)
FX={'Bryblee_GanondorfShockwaveFx':'Ganondorf_Bullet_Thunder_Shockwave'}
KEEP=('ActorLogicNodeRef','ELinkRef','EventMemberRef','LODRef','ModelBindRef','PreActorSettingRef','ReactionRef','SLinkRef','SystemSetting','XLinkRef')
def read_mod(rel):
    root=OUT if os.path.exists(os.path.join(OUT,rel)) else MOD
    return subprocess.run(['zstd','-dqc','-D',fs.dict_for(rel),os.path.join(root,rel)],capture_output=True,check=True).stdout
AI='RSDB/ActorInfo.Product.111.rstbl.byml.zs'; GAI='RSDB/GameActorInfo.Product.111.rstbl.byml.zs'
ai,aie,aiv=byml2.load(read_mod(AI)); gai,gaie,gaiv=byml2.load(read_mod(GAI))
arow={r['__RowId']:r for r in ai}; grow={r['__RowId']:r for r in gai}
for name,bullet in FX.items():
    src=gamefs.sarc(fs.read('Pack','Actor',bullet+'.pack.zs')); k=f'Actor/{bullet}.engine__actor__ActorParam.bgyml'
    y,e,v=byml2.load(src[k]); assert not y.get('$parent'),bullet
    p=copy.deepcopy(y); p['Components']={a:b for a,b in y['Components'].items() if a in KEEP}
    files={f'Actor/{name}.engine__actor__ActorParam.bgyml':byml2.dump(p,e,v)}
    for a,b in p['Components'].items():
        if b.lstrip('?') in src: files[b.lstrip('?')]=src[b.lstrip('?')]
    rel=f'Pack/Actor/{name}.pack.zs'; data=gamefs.sarc_build(files)
    fs.compress(data,rel,os.path.join(OUT,rel),like=f'Pack/Actor/{bullet}.pack.zs')
    assert subprocess.run(['zstd','-dqc','-D',fs.dict_for(rel),os.path.join(OUT,rel)],capture_output=True,check=True).stdout==data
    r=copy.deepcopy(arow[bullet]); r['__RowId']=name; arow[name]=r
    g=copy.deepcopy(grow[bullet]); g['__RowId']=name; grow[name]=g
    print(name,':',', '.join(sorted(p['Components'])),'|',sorted(files),'| row',r,g)
fs.compress(byml2.dump(sorted(arow.values(),key=lambda x:x['__RowId']),aie,aiv),AI,os.path.join(OUT,AI),like=AI)
fs.compress(byml2.dump(sorted(grow.values(),key=lambda x:x['__RowId']),gaie,gaiv),GAI,os.path.join(OUT,GAI),like=GAI)
print('rows:',len(arow),len(grow))
