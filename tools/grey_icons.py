"""Bryblee v0.14.0: a Soul's grey icon (its tile while it rests) made from its own icon, here, with no Windows step: each of
its ASTC blocks' colours turned grey in place (astc.py, beside this), its shadow copied. The same names
as rest_icons.py and grey_souls.py make.
usage: grey_icons.py <game romfs (dictionaries)> <mod romfs> <out romfs> <id>[,<id>...]"""
import os,sys,subprocess
T,MOD,OUT,IDS=sys.argv[1],sys.argv[2],sys.argv[3],sys.argv[4].split(',')
B=os.path.expanduser(os.path.dirname(os.path.abspath(__file__))+'/../../from-3.0/'); sys.path[:0]=[B+'work/Souls-staging/tools',B+'reference/OoT-Character-Select/tools']
import gamefs,bntxwrite,astc
fs=gamefs.RomFS(T); W='M034d9bfb'
for i in IDS:
    for sub,suf,like in (('Icon','','UI/Tex/Icon/Item_Bottle.bntx.zs'),('IconSh','_Sh','UI/Tex/IconSh/Item_Bottle_Milk_Sh.bntx.zs')):
        src=f'UI/Tex/{sub}/Item_{W}_Soul{i}{suf}.bntx.zs'; new=f'Item_{W}_Grey{i}{suf}'; rel=f'UI/Tex/{sub}/{new}.bntx.zs'
        d=subprocess.run(['zstd','-dqc','-D',fs.dict_for(src),os.path.join(MOD,src)],capture_output=True,check=True).stdout
        p=bntxwrite.Parsed(d); t=p.textures[0]; old=t['name']; p.strings=[new if x==old else x for x in p.strings]; p.file_name=new; t['name']=new
        if not suf: t['data']=astc.recolour(bytes(t['data']),astc.grey)
        out=bntxwrite.build(p); q=bntxwrite.Parsed(out); assert q.file_name==new and bytes(q.textures[0]['data'])==bytes(t['data']) and len(out)==len(bntxwrite.build(p))
        fs.compress(out,rel,os.path.join(OUT,rel),like=like); print('icon:',rel,len(t['data']))
