"""Bryblee v0.9.21: the icons a resting Soul's tile shows (items.setUsableIcon, Longshot patch 0004).
Item_M034d9bfb_Grey<id>: until tools/grey_souls.py has made the Soul's own icon grey, the game's empty bottle
(Item_Bottle), renamed; its shadow is the Soul's own (_Sh), renamed (the same jar's outline). Also unpacks, for
grey_souls.py on Windows, each Soul's icon and the game's zstd dictionary into work/grey/ (game files: never committed).
usage: rest_icons.py <tree romfs (dictionaries, Item_Bottle)> <mod romfs> <profile romfs> <id>[,<id>...]"""
import os,sys,subprocess
T,MOD,PROF,IDS=sys.argv[1],sys.argv[2],sys.argv[3],sys.argv[4].split(',')
sys.path[:0]=[os.path.expanduser(os.path.dirname(os.path.abspath(__file__))+'/../../from-3.0/work/Souls-staging/tools'),next((p for p in map(os.path.expanduser,('~/mnt/reference/OoT-Character-Select/tools',os.path.dirname(os.path.abspath(__file__))+'/../../from-3.0/reference/OoT-Character-Select/tools')) if os.path.isdir(p)),'')]
import gamefs,bntxwrite
fs=gamefs.RomFS(T)
WORD='M034d9bfb'
def unz(rel,root): return subprocess.run(['zstd','-dqc','-D',fs.dict_for(rel),os.path.join(root,rel)],capture_output=True,check=True).stdout
def renamed(data,new):
    p=bntxwrite.Parsed(data); old=p.textures[0]['name']
    assert len(p.textures)==1 and p.file_name==old,(p.file_name,old)
    p.strings=[new if x==old else x for x in p.strings]; p.file_name=new; p.textures[0]['name']=new
    out=bntxwrite.build(p); q=bntxwrite.Parsed(out)
    assert q.file_name==new and [t['name'] for t in q.textures]==[new] and q.textures[0]['data']==p.textures[0]['data'],new
    return out
work=os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),'work','grey')
os.makedirs(work,exist_ok=True)
bottle=unz('UI/Tex/Icon/Item_Bottle.bntx.zs',T)
for i in IDS:
    soul=f'Item_{WORD}_Soul{i}'; grey=f'Item_{WORD}_Grey{i}'
    for sub,suf,data in (('Icon','',bottle),('IconSh','_Sh',unz(f'UI/Tex/IconSh/{soul}_Sh.bntx.zs',MOD))):
        rel=f'UI/Tex/{sub}/{grey}{suf}.bntx.zs'
        like='UI/Tex/Icon/Item_Bottle.bntx.zs' if sub=='Icon' else 'UI/Tex/IconSh/Item_Bottle_Milk_Sh.bntx.zs'   # (a game file: its dictionary)
        out=renamed(data,grey+suf)
        # (made in a scratch folder, then copied whole: the mod's folders allow no deletes, and compress leaves its
        # temporary files beside its output)
        tmp=os.path.join(os.path.expanduser('~/restic'),rel); fs.compress(out,rel,tmp,like=like)
        assert subprocess.run(['zstd','-dqc','-D',fs.dict_for(rel),tmp],capture_output=True,check=True).stdout==out
        for root in (MOD,PROF):
            os.makedirs(os.path.dirname(os.path.join(root,rel)),exist_ok=True)
            open(os.path.join(root,rel),'wb').write(open(tmp,'rb').read())
        print('icon:',rel)
    # (for grey_souls.py: the Soul's own icon and shadow, unpacked)
    for sub,suf in (('Icon',''),('IconSh','_Sh')):
        open(os.path.join(work,f'{soul}{suf}.bntx'),'wb').write(unz(f'UI/Tex/{sub}/{soul}{suf}.bntx.zs',MOD))
open(os.path.join(work,'zs.zsdic'),'wb').write(open(fs.dict_for('x.bntx.zs'),'rb').read())
print('work:',sorted(os.listdir(work)))
