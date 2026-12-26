"""Makes the package again after the mod has changed, in one go, and proves it:
index of the game -> recipe -> sounds list -> the mod's own files -> a build from the game -> every file compared with the
mod's -> the list of fingerprints the installer checks. The mod's folder and the game's are only read.

    python author/remake.py --game <untouched romfs folder> --mod <mod source folder> --work <scratch folder> --longshot <Longshot checkout>"""
import argparse,os,shutil,subprocess,sys
HERE=os.path.dirname(os.path.abspath(__file__)); PKG=next(p for p in (os.path.join(HERE,'..','package'),os.path.join(HERE,'..','pkg')) if os.path.isdir(p))
p=argparse.ArgumentParser(); p.add_argument('--game',required=True); p.add_argument('--mod',required=True); p.add_argument('--work',required=True); p.add_argument('--longshot',required=True,help='the Longshot checkout: only read'); a=p.parse_args(); os.environ['PYTHONUTF8']='1'; sys.stdout.reconfigure(errors='replace')
j=os.path.join; W=os.path.abspath(a.work); R=j(PKG,'recipe'); os.makedirs(W,exist_ok=True); os.makedirs(R,exist_ok=True)
def run(name,*args,must=()):
    print('\n--',name,flush=True); r=subprocess.run([sys.executable,'-B',name if os.path.isabs(name) else j(HERE,name),*args],stdout=subprocess.PIPE,encoding='utf-8',errors='replace'); print(r.stdout,end='',flush=True)
    if r.returncode: sys.exit(f'{name} stopped')
    return r.stdout
if not os.path.exists(j(W,'index.pkl')): run('index_game.py',a.game,j(W,'index.pkl'))
run('make_recipe.py',a.game,j(a.mod,'romfs'),j(W,'index.pkl'),j(W,'romfs.json')); shutil.copyfile(j(W,'romfs.json'),j(R,'romfs.json')); shutil.copyfile(j(W,'own.bin'),j(R,'own.bin'))
run('make_sounds.py',a.game,j(a.mod,'tools','gen_form_sounds.py'),j(a.mod,'src','transform.ts'),j(R,'sounds.json'))
run('make_package.py',a.mod,PKG)
run('make_longshot.py',a.longshot,j(a.mod,'longshot-patches'),PKG,W)
if os.path.exists(j(R,'expected.json')): os.remove(j(R,'expected.json'))
run(os.path.abspath(j(PKG,'builder','build.py')),'--game',a.game,'--out',j(W,'built'),'--fast','--unchecked')
o=run('compare.py',a.game,j(W,'built'),a.mod)
known=('RSDB/ActorInfo.','RSDB/GameActorInfo.','RSDB/PouchActorInfo.','System/Resource/ResourceSizeTable.','UI/Pouch/PouchTable/')   # (they lose the rows of what is left out: check_refs.py shows which)
bad=[l for l in o.splitlines() if l.startswith('only built') or 'UNEXPLAINED' in l or l.startswith('different:') and not l.split()[2].startswith(known)]
if bad: sys.exit('Not the mod\'s files:\n'+'\n'.join(bad))
o=run('check_refs.py',a.game,j(W,'built'),a.mod)
if 'left out: {}' not in o: sys.exit('Something kept names something left out (above).')
run('make_expected.py',a.game,j(W,'built'),PKG); print('\nThe package is ready:',os.path.abspath(PKG))
