"""Bryblee v0.16.2: each Soul's controls in the game's own texts: the box of the "You got the ... Soul!" scene (_GetCaption)
and the description (_Caption) of the picked-up items, Item_Soul_<id>, from CONTROLS in src/souls.ts, in every language's file
(English, as the Souls' other texts). The usable Souls' own are made from the same lines by src/content.ts as the game starts.
Run it after soul_pickups.py (which copies the Tektite's texts to a new Soul).
usage: soul_texts.py <game romfs> <mod romfs> <src/souls.ts> <out romfs>"""
import os,sys,re,json,subprocess
T,MOD,SRC,OUT=sys.argv[1:5]; sys.path[:0]=[os.path.expanduser(os.path.dirname(os.path.abspath(__file__))+'/../../from-3.0/work/Souls-staging/tools')]
import gamefs
fs=gamefs.RomFS(T); LINES,WIDE=3,44   # (what the game's own texts there keep to)
def rd(rel,root): return subprocess.run(['zstd','-dqc','-D',fs.dict_for(rel),os.path.join(root,rel)],capture_output=True,check=True).stdout
s=open(SRC,encoding='utf-8').read(); s=s[s.index('export const CONTROLS'):]; s=s[:s.index('\n};')]
C={k:json.loads(v) for k,v in re.findall(r'^  (\w+): (\[.*\]),$',s,re.M)}
assert len(C)>=32 and all(len(v)<=LINES and all(len(l)<=WIDE for l in v) for v in C.values())
for lang in sorted(os.listdir(os.path.join(MOD,'Mals'))):
    rel='Mals/'+lang; arc=gamefs.sarc(rd(rel,MOD)); k='ActorMsg/PouchContent.msbt'; m=gamefs.msbt_raw(arc[k]); want={f'Item_Soul_{i}_{t}':i for i in C for t in ('Caption','GetCaption')}; n=0
    for i,(a,b) in enumerate(m['msgs']):
        if a in want: m['msgs'][i]=(a,'\n'.join(C[want[a]]).encode()+b'\0'); n+=1
    assert n==len(want),(lang,n,len(want)); arc[k]=gamefs.msbt_build(m); data=gamefs.sarc_build(arc)
    fs.compress(data,rel,os.path.join(OUT,rel),like=rel); assert rd(rel,OUT)==data
print(len(C),'Souls, the texts of',lang[:4],'and the rest')
