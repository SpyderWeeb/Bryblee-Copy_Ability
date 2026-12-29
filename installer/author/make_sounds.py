"""recipe/sounds.json: each sound file of the mod and the game's wave it is. Names only.
usage: make_sounds.py <game romfs> <tools/gen_form_sounds.py> <src/transform.ts> <out>"""
import sys,os,re,json,types
HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,next(p for p in (os.path.join(HERE,'..','package','builder'),os.path.join(HERE,'..','pkg','builder')) if os.path.isdir(p)))
import gamefiles
GAME,GEN,SRC,OUT=sys.argv[1:5]; s=open(GEN,encoding='utf-8').read(); s=s[:s.index('\ntotal=0')]; k=s.index('ONLY') if 'ONLY' in s else None
class RomFS:
    def __init__(self,r): self.g=gamefiles.Game(r)
    def read(self,*p): return self.g.read('/'.join(p))
shim=types.ModuleType('gamefs'); shim.RomFS=RomFS; sys.modules['gamefs']=shim
sys.argv=['gen',GAME,'/tmp/none']; ns={'__name__':'gen','__file__':os.path.abspath(GEN)}; exec(compile(s,GEN,'exec'),ns)
tail=open(GEN,encoding='utf-8').read(); e=tail[tail.index('def expand(soul):'):]; exec(compile(e[:e.index('\nfor soul in')],GEN,'exec'),ns)
t=open(SRC,encoding='utf-8').read(); i=t.index('const SFX'); body=t[i:t.index('\n};',i)]; used={m[1]:dict((a,int(b)) for a,b in re.findall(r'(\w+): (\d+)',m[2])) for m in re.finditer(r'(\w+): \{([^{}]*)\}',body)}
rows=[]; unused=[]
for soul in list(ns['SOUNDS'])+list(ns['PATTERNS']):
    cache={}
    for group,(arc,names) in ns['expand'](soul).items():
        if arc not in cache: cache[arc]=ns['archive_assets'](arc)
        i=0
        for n in names:
            w=cache[arc].get(n)
            if w is None: print('none',arc,n); continue
            st=None
            if ns['u16'](w,0xc):
                by=ns['stream_by']; long=arc.replace('Enemy_','SE_Enemy_')+'_'+n
                key=n if n in by else long if long in by else None
                if key is None:
                    c=[k for k in by if k.endswith(n)]
                    if len(c)!=1: print('skipped',soul,group,n); continue
                    key=c[0]
                st=by[key]
            row=[f'{soul}/{group}_{i}.wav']+([None,st] if st else [arc,n]); (rows if i<used.get(soul,{}).get(group,0) else unused).append(row); i+=1
for s_,g_ in used.items():
    for k,n in g_.items():
        have=sum(r[0].startswith(f'{s_}/{k}_') and r[0][len(s_)+len(k)+2:-4].isdigit() for r in rows)
        if have!=n: print('src wants',s_,k,n,'has',have)
json.dump(rows,open(OUT,'w'),indent=0); print(len(rows),'sounds; not used by the mod:',len(unused),sorted({r[0].split('/')[0] for r in unused}))
