"""Bryblee v0.10.23: a stand-in given its creature's own cloth (Ganon's mane, cape and skirt: Phive cloth, simulated).
The stand-ins' physics is the template's dummy (no cloth), so a creature whose hair or cape is a simulation mesh had it
held stiff in its bind pose (Ganon's mane stood up as he walked). Here, for each form below: a controller set of its own
on the dummy's (its body and target sensor kept) with the creature's cloth entries (Cloth, ClothAdvandecOption,
ClothList, ClothReaction), the creature's ClothParam and ClothReaction files, a physics component naming that set, and
the stand-in's ActorParam naming that component. The cloth resource (Phive/Cloth/<creature>.Nin_Ounce_NVN2.bphcl) is the
game's, by path.
usage: form_cloth.py <game romfs> <mod romfs> <out romfs> [soul...]   (write to a scratch folder, then copy the packs in)"""
import os,sys,subprocess
sys.path[:0]=[os.path.expanduser(os.path.dirname(os.path.abspath(__file__))+'/../../from-3.0/work/Souls-staging/tools'),os.path.expanduser('~')]
import gamefs,byml2,byml5
T,MOD,OUT=sys.argv[1:4]
fs=gamefs.RomFS(T)
FORMS={'Ganon':'Enemy_DungeonBoss_Ganon',
       'Ganondorf':'Enemy_DungeonBoss_Ganondorf',
       'Volvagia':'Enemy_DungeonBoss_Volvagia'}   # (v0.14.0: brows and whiskers. Not Bongo Bongo: drawn at a third of his size, his
       # spikes' cloth is made for the full one)   # (v0.10.26: his cape, its shoulder and waist pieces, his hair)
ONLY=sys.argv[4:]   # (souls to do; all if none)
KEYS=('Cloth','ClothAdvandecOption','ClothList','ClothReaction')
def bg(work): return work[len('Work/'):-len('.gyml')]+'.bgyml'
def wk(pack): return 'Work/'+pack[:-len('.bgyml')]+'.gyml'
def rp(root,rel):
    r=subprocess.run(['zstd','-dqc','-D',fs.dicts['pack.zsdic'],os.path.join(root,rel)],capture_output=True,check=True); return dict(gamefs.sarc(r.stdout))
for soul,creature in FORMS.items():
    if ONLY and soul not in ONLY: continue
    name=f'Enemy_{soul}_BrybleeForm'; rel=f'Pack/Actor/{name}.pack.zs'
    files=rp(MOD,rel); src=dict(gamefs.sarc(fs.read('Pack','Actor',creature+'.pack.zs')))
    ccs=byml5.load(src[f'Phive/ControllerSetParam/{creature}.phive__ControllerSetParam.bgyml'])
    dk='Phive/ControllerSetParam/Enemy_Dummy.phive__ControllerSetParam.bgyml'
    _,e,v=byml2.load(files[dk])
    cs={'$parent':wk(dk)}
    for k in KEYS: cs[k]=ccs[k]
    for ent in ccs['Cloth']+ccs['ClothReaction']:
        if ent['FilePath']: files[bg(ent['FilePath'])]=src[bg(ent['FilePath'])]
    csk=f'Phive/ControllerSetParam/{name}.phive__ControllerSetParam.bgyml'
    files[csk]=byml2.dump(cs,e,v)
    back=byml2.load(files[csk])[0]; assert all(back[k]==cs[k] for k in cs), 'round trip'
    pk='Component/Physics/Enemy_Dummy.engine__component__PhysicsParam.bgyml'
    pp,pe,pv=byml2.load(files[pk]); pp=dict(pp); pp['ControllerSetPath']=wk(csk)
    npk=f'Component/Physics/{name}.engine__component__PhysicsParam.bgyml'; files[npk]=byml2.dump(pp,pe,pv)
    ak=f'Actor/{name}.engine__actor__ActorParam.bgyml'
    ap,ae,av=byml2.load(files[ak]); ap['Components']['PhysicsRef']='?'+npk; files[ak]=byml2.dump(ap,ae,av)
    data=gamefs.sarc_build(files)
    out=os.path.join(OUT,rel); fs.compress(data,rel,out,like='Pack/Actor/Enemy_Dinolfos_Haribote.pack.zs')
    chk=rp(OUT,rel); assert sorted(chk)==sorted(files) and all(chk[x]==files[x] for x in files)
    print(name,': cloth',[c['Name'] for c in cs['ClothList']],len(cs['ClothAdvandecOption']),'meshes;',os.path.getsize(out),'bytes')
