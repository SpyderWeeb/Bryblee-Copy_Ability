"""Bryblee v0.15.0: the game files of Bryblee's own mask, Glimmerwing, in the Zora mask's slot. What the mask before it added
(another mod's model, as an amiibo mask) is taken out: its rows, its place in the pouch table; the Zora mask's rows are the
game's own again but for the space and memory its moving hair needs; its texts are the Bryblee Mask's, English in every
language, as the Souls'. The model, textures and icons are make_mask.py's.
usage: mask_files.py <game romfs> <mod romfs> <out romfs>"""
import os,sys,copy,subprocess
T,MOD,OUT=sys.argv[1:4]; B=os.path.expanduser(os.path.dirname(os.path.abspath(__file__))+'/../../from-3.0/'); sys.path[:0]=[B+'work/Souls-staging/tools',B+'reference/OoT-Character-Select/tools']
import gamefs,byml2
fs=gamefs.RomFS(T)
def rd(rel,root):
    p=os.path.join(root,rel); return subprocess.run(['zstd','-dqc','-D',fs.dict_for(rel),p],capture_output=True,check=True).stdout if rel.endswith('.zs') else open(p,'rb').read()
def put(rel,data): fs.compress(data,rel,os.path.join(OUT,rel),like=rel); assert rd(rel,OUT)==data,rel
OLD='Mask_Amiibo2'
for t in ('ActorInfo','GameActorInfo','PouchActorInfo'):
    rel=f'RSDB/{t}.Product.111.rstbl.byml.zs'; d,e,v=byml2.load(rd(rel,MOD)); game={r['__RowId']:r for r in byml2.load(rd(rel,T))[0]}; n=len(d)
    d=[copy.deepcopy(game[r['__RowId']]) if r['__RowId'].endswith('Mask_Zora') else r for r in d if not r['__RowId'].endswith(OLD)]
    if t=='ActorInfo':
        for r in d:
            if not r['__RowId'].endswith('Mask_Zora'): continue
            worn=r['__RowId'].startswith('Armor_'); w=.8 if worn else .45   # (worn: as far as the hair swings)
            for k in 'XYZ': r['ModelAabbMax'][k]=w; r['ModelAabbMin'][k]=-w
            if worn: r['InstanceHeapSize']=type(r['InstanceHeapSize'])(90000); r['PreActorRenderInfoHeapSize']=type(r['PreActorRenderInfoHeapSize'])(26000)   # (62 more bones; as the game's own worn pieces of that many: 49,336 to 117,648 and 16,936 to 73,424)
    assert OLD not in str(d); put(rel,byml2.dump(d,e,v)); print(t,n,'->',len(d))
PT='UI/Pouch/PouchTable/PouchTable.game__ui__PouchTable.bgyml'; y,e,v=byml2.load(rd(PT,MOD)); n=0
for s in y['EquipmentArray']: k=len(s['Actor']); s['Actor']=[a for a in s['Actor'] if not a.get('ActorShort','').endswith(OLD)]; n+=k-len(s['Actor'])
assert n<=1 and OLD not in str(y) and 'Armor_Child_Mask_Zora' in str(y['EquipmentArray']); assert y['EquipmentArray']==byml2.load(rd(PT,T))[0]['EquipmentArray']
p=os.path.join(OUT,PT); os.makedirs(os.path.dirname(p),exist_ok=True); open(p,'wb').write(byml2.dump(y,e,v))
TEXT={'Name':b'Bryblee Mask','Caption':b'A sleeping fairy\'s face with living\npurple hair. Choose a Soul and\npress ZR to take its form.','GetMessage':b'You got the Bryblee Mask!',
      'GetCaption':b'Wear it, choose the Soul of an enemy\nand press ZR to become that enemy!\nPress B to turn back into Link.','ShopCaption':b'A sleeping fairy\'s face with living hair.\nIt wakes for whoever carries a Soul.'}
for lang in sorted(os.listdir(os.path.join(MOD,'Mals'))):
    rel='Mals/'+lang; arc=gamefs.sarc(rd(rel,MOD)); k='ActorMsg/PouchContent.msbt'; m=gamefs.msbt_raw(arc[k]); n=0
    for i,(a,b) in enumerate(m['msgs']):
        if a.startswith('Armor_Child_Mask_Zora_'): m['msgs'][i]=(a,TEXT[a[22:]]+b'\0'); n+=1
    assert n==5,(lang,n); arc[k]=gamefs.msbt_build(m); put(rel,gamefs.sarc_build(arc))
print('texts in',lang[:4],'and the rest')
