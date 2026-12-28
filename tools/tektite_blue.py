"""Bryblee v0.16.0: the blue Tektite's stand-in, Enemy_TektiteBlue_BrybleeForm: the Tektite's own (its weapon, damage and
sounds with it) with the game's blue Tektite's model and effects. The two share their bones, animations and moves in the game.
usage: tektite_blue.py <game romfs> <mod romfs> <out romfs>"""
import os,sys,copy,subprocess
T,MOD,OUT=sys.argv[1:4]; B=os.path.expanduser(os.path.dirname(os.path.abspath(__file__))+'/../../from-3.0/'); sys.path[:0]=[B+'work/Souls-staging/tools',os.path.dirname(os.path.abspath(__file__))]
import gamefs,byml2
fs=gamefs.RomFS(T); OLD,NEW='Enemy_Tektite_BrybleeForm','Enemy_TektiteBlue_BrybleeForm'
def rd(rel,root=MOD): return subprocess.run(['zstd','-dqc','-D',fs.dict_for(rel),os.path.join(root,rel)],capture_output=True,check=True).stdout
def put(rel,data,like=None): fs.compress(data,rel,os.path.join(OUT,rel),like=like or rel); assert rd(rel,OUT)==data,rel
def rename(x):
    if isinstance(x,dict): return {k:rename(v) for k,v in x.items()}
    if isinstance(x,list): return [rename(v) for v in x]
    if isinstance(x,str) and not isinstance(x,byml2.Bin) and OLD in x: return type(x)(x.replace(OLD,NEW))
    return x
blue=gamefs.sarc(rd('Pack/Actor/Enemy_Tektite_Blue.pack.zs',T)); src=gamefs.sarc(rd(f'Pack/Actor/{OLD}.pack.zs')); files={}
MI='Component/ModelInfo/Enemy_Tektite_%s.engine__component__ModelInfo.bgyml'; EL='Component/ELink/Enemy_Tektite_%s.engine__component__ELinkParam.bgyml'
for n,b in src.items():
    b=bytes(b)
    if n==MI%'Red': y,e,v=byml2.load(b); y={**y,'FmdbName':'Enemy_Tektite_Blue','ModelProjectName':'Enemy_Tektite_Blue'}; n=f'Component/ModelInfo/{NEW}.engine__component__ModelInfo.bgyml'; b=byml2.dump(y,e,v)
    elif n==EL%'Red': n=EL%'Blue'; b=bytes(blue[n])
    elif OLD.encode() in b:
        y,e,v=byml2.load(b); y=rename(y)
        if n.startswith('Actor/'): c=y['Components']; c['ModelInfoRef']=f'?Component/ModelInfo/{NEW}.engine__component__ModelInfo.bgyml'; c['ELinkRef']='?'+EL%'Blue'
        b=byml2.dump(y,e,v)
    files[n.replace(OLD,NEW)]=b
assert len(files)==len(src) and not any(OLD in n or OLD.encode() in b for n,b in files.items())
put(f'Pack/Actor/{NEW}.pack.zs',gamefs.sarc_build(files),'Pack/Actor/Enemy_Dinolfos_Haribote.pack.zs')
for t in ('ActorInfo','GameActorInfo'):
    rel=f'RSDB/{t}.Product.111.rstbl.byml.zs'; d,e,v=byml2.load(rd(rel)); R={r['__RowId']:r for r in d}; r=rename(copy.deepcopy(R[OLD])); r['__RowId']=NEW
    if t=='ActorInfo':
        g=R['Enemy_Tektite_Blue']
        for k in ('FmdbName','ModelProjectName','ELinkUserName','ModelAabbMin','ModelAabbMax'): r[k]=copy.deepcopy(g[k])
        for k in ('InstanceHeapSize','PreActorRenderInfoHeapSize'): r[k]=type(r[k])(max(int(r[k]),int(g[k])))
    d=[x for x in d if x['__RowId']!=NEW]+[r]; d.sort(key=lambda x:x['__RowId']); put(rel,byml2.dump(d,e,v)); print(t,len(d))
print(NEW,len(files),'files')
