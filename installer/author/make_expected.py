"""recipe/expected.json: what each made file must be, from a build already compared with the mod.
usage: make_expected.py <game> <built folder> <package folder>"""
import sys,os,json,re; PKG=sys.argv[3]; sys.path.insert(0,os.path.join(PKG,'builder'))
import gamefiles as g,hashlib
G=g.Game(sys.argv[1]); b=json.load(open(os.path.join(sys.argv[2],'bryblee-built.json')))['files']
KEYS=['RSDB/ActorInfo.Product.111.rstbl.byml.zs','RSDB/GameActorInfo.Product.111.rstbl.byml.zs','RSDB/PouchActorInfo.Product.111.rstbl.byml.zs','GameData/GameDataList.Product.110.byml.zs','System/Resource/ResourceSizeTable.Product.111.Nin_Ounce_NVN2.rsizetable.zs','UI/Pouch/PouchTable/PouchTable.game__ui__PouchTable.bgyml']
v=re.search(r'^version = "(.*?)"',open(os.path.join(PKG,'mod','mod.toml'),encoding='utf-8').read(),re.M)[1]
json.dump({'version':v,'game':{k:hashlib.sha256(G.read(k)).hexdigest() for k in KEYS},'files':b},open(os.path.join(PKG,'recipe','expected.json'),'w'),indent=0); print(v,len(b))
