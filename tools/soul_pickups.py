"""Bryblee v0.11.2: the pickup of a Soul that has none (group 2): the bottle a beaten creature drops, Obj_Soul_<Id>, and the
item picking it up gives, Item_Soul_<Id> (with its pouch actor Pouch_Soul_<Id>), which drops.ts turns into the usable Soul.
Each is a copy of a group 1 Soul's that works in play (the Tektite's: already the bottled Poe, soul_bottles.py), renamed:
its three packs; its rows in RSDB ActorInfo, GameActorInfo and PouchActorInfo; its ownership entries in the GameDataList
(as usable_souls.py); its four texts in every language; its icons; its place in the pouch table. The pouch actor draws the
creature's own model. Nothing that exists is changed: entries are only added, and an Id that has a pickup is refused.
usage: soul_pickups.py <game romfs> <mod romfs> <out romfs> <Id>:<Actor>:<Name>[:one] [...]     (:one: a named creature, no "a" before it; then copy <out> into both romfs/)"""
import os,sys,copy,subprocess
T,MOD,OUT=sys.argv[1:4]; NEW=[a.split(':')[:3] for a in sys.argv[4:]]; ONE={a.split(':')[0] for a in sys.argv[4:] if a.endswith(':one')}
B=os.path.expanduser(os.path.dirname(os.path.abspath(__file__))+'/../../from-3.0/')
sys.path[:0]=[B+'work/Souls-staging/tools',B+'reference/OoT-Character-Select/tools']
import gamefs,byml2,bntxwrite
fs=gamefs.RomFS(T); FROM='Tektite'; FROM_MODEL='Enemy_Tektite_Red'; F=f'Soul_{FROM}'
def rd(rel,root=MOD):
    p=os.path.join(root,rel)
    return subprocess.run(['zstd','-dqc','-D',fs.dict_for(rel),p],capture_output=True,check=True).stdout if rel.endswith('.zs') else open(p,'rb').read()
GAME_LIKE={'Pack':'Pack/Actor/Obj_DekuNut.pack.zs','Icon':'UI/Tex/Icon/Item_Bottle.bntx.zs','IconSh':'UI/Tex/IconSh/Item_Bottle_Milk_Sh.bntx.zs'}
def put(rel,data,like=None):
    like=like or rel
    if not fs.exists(*like.split('/')): like=GAME_LIKE[like.split('/')[0] if like.startswith('Pack') else like.split('/')[2]]   # (v0.14.0: the untouched game as the tree: a file of its own packed the same way)
    fs.compress(data,rel,os.path.join(OUT,rel),like=like); assert rd(rel,OUT)==data,rel
def rename(x,mp):
    if isinstance(x,dict): return {k:rename(v,mp) for k,v in x.items()}
    if isinstance(x,list): return [rename(v,mp) for v in x]
    if isinstance(x,str) and not isinstance(x,byml2.Bin):
        y=x
        for a,b in mp: y=y.replace(a,b)
        return type(x)(y) if y!=x else x
    return x
def table(t): rel=f'RSDB/{t}.Product.111.rstbl.byml.zs'; return rel,*byml2.load(rd(rel))
tables={t:table(t) for t in ('ActorInfo','GameActorInfo','PouchActorInfo')}
rows={t:{r['__RowId']:r for r in v[1]} for t,v in tables.items()}
for i,actor,_ in NEW:
    for k in ('Obj','Item','Pouch'):
        assert f'{k}_Soul_{i}' not in rows['ActorInfo'] and not os.path.exists(os.path.join(MOD,f'Pack/Actor/{k}_Soul_{i}.pack.zs')),f'{k}_Soul_{i} exists already'
# packs and rows
for i,actor,_ in NEW:
    S=f'Soul_{i}'; body=rows['ActorInfo'][actor]; model=body['ModelProjectName']; anim=[a['ModelProjectName'] for a in body['AnimationResources']]
    for k in ('Obj','Item','Pouch'):
        rel=f'Pack/Actor/{k}_{F}.pack.zs'; files={}
        for n,b in gamefs.sarc(rd(rel)).items():
            if F.encode() in b or FROM.encode() in b:
                y,e,v=byml2.load(b); y=rename(y,[(F,S)])
                if '/ModelInfo/' in n and y.get('ModelProjectName')==FROM_MODEL: y['ModelProjectName']=model; y['FmdbName']=body['FmdbName']
                if '/AnimationParam/' in n: y['AnimationResources']=[r for r in y['AnimationResources'] if FROM not in r['ModelProjectName']]+([{'ModelProjectName':a} for a in anim] if k=='Pouch' else [])
                b=byml2.dump(y,e,v); assert FROM.encode() not in b,(n,'still names the copied Soul')
            files[n.replace(F,S)]=b
        assert not any(FROM in n for n in files)
        put(f'Pack/Actor/{k}_{S}.pack.zs',gamefs.sarc_build(files),rel)
        for t in tables:
            r=rename(copy.deepcopy(rows[t][f'{k}_{F}']),[(F,S)])
            if t=='ActorInfo' and k=='Pouch':
                r['ModelProjectName']=model; r['FmdbName']=body['FmdbName']
                r['AnimationResources']=[{'ModelProjectName':'Item_Common_Animation'}]+[{'ModelProjectName':a} for a in anim]
                for f in ('ModelAabbMin','ModelAabbMax'): r[f]=copy.deepcopy(body[f])
                for f in ('InstanceHeapSize','PreActorRenderInfoHeapSize'): r[f]=type(r[f])(max(int(r[f]),int(body[f])))
            assert FROM not in str(r); tables[t][1].append(r)
for t,(rel,d,e,v) in tables.items(): d.sort(key=lambda r:r['__RowId']); put(rel,byml2.dump(d,e,v))
# ownership (GameDataList), as usable_souls.py
GDL='GameData/GameDataList.Product.110.byml.zs'; g,ge,gv=byml2.load(rd(GDL)); D=g['Data']; mm3=gamefs.mm3
taken={int(x['Hash']) for sec in D.values() for x in sec if isinstance(x,dict) and 'Hash' in x}
by={s:{int(x['Hash']):x for x in D[s]} for s in ('Int','Struct','Bool')}
P,IG,U=(by['Struct'][h] for h in (0x3da094e3,0xade0ef78,0x41f3e410))
member=lambda st:[m for m in st['DefaultValue'] if int(m['Hash'])==mm3('Item_Boomerang')][0]
def add(sec,tmpl,name):
    h=mm3(name); assert h not in taken,name; taken.add(h); x=copy.deepcopy(tmpl); x['Hash']=type(x['Hash'])(h); D[sec].append(x); return x,h
for i,_,_ in NEW:
    it=f'Item_Soul_{i}'; _,h=add('Int',by['Int'][mm3('PouchData.Item_Boomerang.StockNum')],f'PouchData.{it}.StockNum')
    c,_=add('Struct',by['Struct'][mm3('PouchData.Item_Boomerang')],'PouchData.'+it); c['DefaultValue'][0]['Value']=type(c['DefaultValue'][0]['Value'])(h)
    for st,n in ((P,'PouchData.'),(IG,'IsGet.'),(U,'Struct684.')):
        if st is not P: add('Bool',by['Bool'][int(member(st)['Value'])],n+it)
        m=copy.deepcopy(st['DefaultValue'][0]); m['Hash']=type(m['Hash'])(mm3(it)); m['Value']=type(m['Value'])(mm3(n+it)); st['DefaultValue'].append(m)
sys.path.append(os.path.dirname(os.path.abspath(__file__))); import save_table; print('save table:',save_table.fix(g))   # (v0.13.4)
put(GDL,byml2.dump(g,ge,gv))
# texts
for lang in sorted(os.listdir(os.path.join(MOD,'Mals'))):
    rel='Mals/'+lang; arc=gamefs.sarc(rd(rel)); k='ActorMsg/PouchContent.msbt'; m=gamefs.msbt_raw(arc[k]); have=dict(m['msgs'])
    for i,_,name in NEW:
        for suf in ('_Name','_Caption','_GetMessage','_GetCaption'):
            assert f'Item_Soul_{i}{suf}' not in have
            m['msgs'].append((f'Item_Soul_{i}{suf}',have[f'Item_{F}{suf}'].replace(b'a '+FROM.encode() if i in ONE else b'\0\0none',name.encode()).replace(FROM.encode(),name.encode())))
    arc[k]=gamefs.msbt_build(m); put(rel,gamefs.sarc_build(arc))
# icons
for sub,suf in (('Icon',''),('IconSh','_Sh')):
    src=f'UI/Tex/{sub}/Item_{F}{suf}.bntx.zs'; d=rd(src)
    for i,_,_ in NEW:
        new=f'Item_Soul_{i}{suf}'; p=bntxwrite.Parsed(d); old=p.textures[0]['name']; p.strings=[new if x==old else x for x in p.strings]; p.file_name=new; p.textures[0]['name']=new
        out=bntxwrite.build(p); q=bntxwrite.Parsed(out); assert q.file_name==new and q.textures[0]['data']==p.textures[0]['data']; put(f'UI/Tex/{sub}/{new}.bntx.zs',out,src)
# the pouch table: beside the copied Soul
PT='UI/Pouch/PouchTable/PouchTable.game__ui__PouchTable.bgyml'; y,e,v=byml2.load(rd(PT))
for slot in y['ItemArray']:
    for a in [a for a in slot['Actor'] if a.get('ActorShort')==f'Item_{F}']:
        for i,_,_ in NEW: slot['Actor'].append(rename(copy.deepcopy(a),[(F,f'Soul_{i}')]))
os.makedirs(os.path.dirname(os.path.join(OUT,PT)),exist_ok=True); open(os.path.join(OUT,PT),'wb').write(byml2.dump(y,e,v))
print('pickups made:',', '.join(i for i,_,_ in NEW))
