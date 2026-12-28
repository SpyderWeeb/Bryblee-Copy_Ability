"""Bryblee route 1: game files for the usable Souls (content items Item_M034d9bfb_Soul_<id>).
GameDataList: each item's pouch counter (PouchData.<item>.StockNum) and its three Struct members (PouchData, IsGet,
Struct684), copied from the Boomerang's as gen_items.py does for Item_Soul_<id> (Longshot's api-guide: ownership and
quantity). Icons: the Soul's own icon files with their one texture renamed to the new item's name (bntxwrite).
usage: usable_souls.py <tree romfs (for the zstd dictionaries)> <Souls overlay romfs (out-souls24b: the GameDataList and the Soul icons)> <out romfs> <id>[,<id>...]"""
import os,sys,copy
T,MOD,OUT,IDS=sys.argv[1],sys.argv[2],sys.argv[3],sys.argv[4].split(',')
sys.path[:0]=[os.path.expanduser(os.path.dirname(os.path.abspath(__file__))+'/../../from-3.0/work/Souls-staging/tools'),next((p for p in map(os.path.expanduser,('~/mnt/reference/OoT-Character-Select/tools',os.path.dirname(os.path.abspath(__file__))+'/../../from-3.0/reference/OoT-Character-Select/tools')) if os.path.isdir(p)),'')]
import gamefs,byml2,subprocess,bntxwrite
fs=gamefs.RomFS(T)
WORD='M034d9bfb'   # FNV-1a 32 of "spyderweeb/bryblee"
def name(i): return f'Item_{WORD}_Soul{i}'
def read_mod(rel):
    r=subprocess.run(['zstd','-dqc','-D',fs.dict_for(rel),os.path.join(MOD,rel)],capture_output=True,check=True); return r.stdout
GDL='GameData/GameDataList.Product.110.byml.zs'
g,ge,gv=byml2.load(read_mod(GDL)); D=g['Data']
ints=D['Int']; S_=D['Struct']; B_=D['Bool']
taken={int(x['Hash']) for sec in D.values() for x in sec if isinstance(x,dict) and 'Hash' in x}
tmpl_int=[x for x in ints if int(x['Hash'])==gamefs.mm3('PouchData.Item_Boomerang.StockNum')][0]
def struct(h): return [x for x in S_ if int(x['Hash'])==h][0]
def member(st,item): return [m for m in st['DefaultValue'] if int(m['Hash'])==gamefs.mm3(item)][0]
P,IG,U=struct(0x3da094e3),struct(0xade0ef78),struct(0x41f3e410)
child_t=struct(gamefs.mm3('PouchData.Item_Boomerang'))
bool_by={int(x['Hash']):x for x in B_}
for i in IDS:
    it=name(i)
    assert gamefs.mm3(it) not in {int(m['Hash']) for m in P['DefaultValue']}, 'already a pouch item: '+it
    h=gamefs.mm3(f'PouchData.{it}.StockNum'); assert h not in taken; taken.add(h)
    e=copy.deepcopy(tmpl_int); e['Hash']=type(e['Hash'])(h); ints.append(e)
    c=copy.deepcopy(child_t); c['Hash']=type(c['Hash'])(gamefs.mm3('PouchData.'+it))
    c['DefaultValue'][0]['Value']=type(c['DefaultValue'][0]['Value'])(h)
    assert int(c['Hash']) not in taken; taken.add(int(c['Hash'])); S_.append(c)
    def add_member(st,value_name,bool_tmpl=None):
        m=copy.deepcopy(st['DefaultValue'][0]); m['Hash']=type(m['Hash'])(gamefs.mm3(it)); m['Value']=type(m['Value'])(gamefs.mm3(value_name))
        st['DefaultValue'].append(m)
        if bool_tmpl is not None:
            hb=gamefs.mm3(value_name); assert hb not in taken, value_name; taken.add(hb)
            b=copy.deepcopy(bool_tmpl); b['Hash']=type(b['Hash'])(hb); B_.append(b)
    add_member(P,'PouchData.'+it)
    add_member(IG,'IsGet.'+it,bool_by[int(member(IG,'Item_Boomerang')['Value'])])
    add_member(U,'Struct684.'+it,bool_by[int(member(U,'Item_Boomerang')['Value'])])
    print('ownership:',it)
sys.path.append(os.path.dirname(os.path.abspath(__file__))); import save_table; print('save table:',save_table.fix(g))   # (v0.13.4)
fs.compress(byml2.dump(g,ge,gv),GDL,os.path.join(OUT,GDL),like=GDL)
# check: read back
g2,_,_=byml2.load(subprocess.run(['zstd','-dqc','-D',fs.dict_for(GDL),os.path.join(OUT,GDL)],capture_output=True,check=True).stdout)
P2=[x for x in g2['Data']['Struct'] if int(x['Hash'])==0x3da094e3][0]
assert all(gamefs.mm3(name(i)) in {int(m['Hash']) for m in P2['DefaultValue']} for i in IDS)
def icon_renamed(data,new):
    p=bntxwrite.Parsed(data); old=p.textures[0]['name']
    assert len(p.textures)==1 and p.file_name==old,(p.file_name,old)
    p.strings=[new if x==old else x for x in p.strings]; p.file_name=new; p.textures[0]['name']=new
    out=bntxwrite.build(p); q=bntxwrite.Parsed(out)
    assert q.file_name==new and [t['name'] for t in q.textures]==[new] and q.textures[0]['data']==p.textures[0]['data'],new
    return out
GAME_ICON={'Icon':'UI/Tex/Icon/Item_Bottle.bntx.zs','IconSh':'UI/Tex/IconSh/Item_Bottle_Milk_Sh.bntx.zs'}
for i in IDS:
    for sub,suf in (('Icon',''),('IconSh','_Sh')):
        src=f'UI/Tex/{sub}/Item_Soul_{i}{suf}.bntx.zs'; new=name(i)+suf
        fs.compress(icon_renamed(read_mod(src),new),src,os.path.join(OUT,f'UI/Tex/{sub}/{new}.bntx.zs'),like=src if fs.exists(*src.split('/')) else GAME_ICON[sub])   # (v0.12.0: a Soul not in the game tree)
        print('icon:',new)
