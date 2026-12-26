"""The installer against made-up profiles. usage: test_install.py <a game folder it can read> <scratch folder>"""
import sys,os,json,shutil,subprocess,hashlib
HERE=os.path.dirname(os.path.abspath(__file__)); PKG=next(p for p in (os.path.join(HERE,'..','package'),os.path.join(HERE,'..','pkg')) if os.path.exists(os.path.join(p,'install.py'))); GAME,T=sys.argv[1:3]
if os.path.exists(T): shutil.rmtree(T)
def prof(n):
    p=f'{T}/{n}'; os.makedirs(p+'/saves/save/u/slot_00'); os.makedirs(p+'/mods/other'); open(p+'/saves/save/u/slot_00/progress.sav','wb').write(b'save'*999); open(p+'/profile.json','w').write('{"v":1,"name":"Ana"}'); open(p+'/mods/other/mod.toml','w').write('id = "a/other"\n'); return p
def snap(p,skip=()): return {os.path.relpath(os.path.join(d,f),p):hashlib.sha256(open(os.path.join(d,f),'rb').read()).hexdigest() for d,_,fs in os.walk(p) for f in fs if not any(s in os.path.join(d,f) for s in skip)}
def run(*a,stdin=''): r=subprocess.run([sys.executable,'-B',os.path.join(PKG,'install.py'),*a],input=stdin,capture_output=True,text=True); return r.returncode,r.stdout+r.stderr
n=0
def ok(what,c,out=''):
    global n; n+=1; print(('ok   ' if c else 'FAIL ')+what); 
    if not c: print(out); sys.exit(1)
p=prof('a b (1)'); before=snap(p)
c,o=run('--game',GAME,'--profile',p,'--yes'); ok('installs',c==0 and 'files are whole' in o,o)
ok('nothing else of the profile changed',snap(p,('mods/bryblee','bryblee-save-backups'))==before)
b=os.listdir(p+'/bryblee-save-backups'); ok('saves copied',len(b)==1 and os.path.getsize(f'{p}/bryblee-save-backups/{b[0]}/save/u/slot_00/progress.sav')==3996)
c,o=run('--check','--profile',p); ok('check: whole',c==0,o)
f=p+'/mods/bryblee/romfs/RSDB/ActorInfo.Product.111.rstbl.byml.zs'; open(f,'ab').write(b'x'); c,o=run('--check','--profile',p); ok('check: finds a changed file',c==1 and 'ActorInfo' in o,o)
first=snap(p+'/mods/bryblee'); c,o=run('--game',GAME,'--profile',p,'--yes'); ok('installs over itself, no second copy left',c==0 and not os.path.exists(p+'/bryblee-previous') and len(snap(p+'/mods/bryblee'))==len(first) and run('--check','--profile',p)[0]==0,o)
c,o=run('--uninstall','--profile',p,'--yes'); ok('uninstalls, saves left',c==0 and snap(p,('bryblee-save-backups',))==before,o)
q=prof('dev'); os.makedirs(q+'/mods/bryblee/src'); open(q+'/mods/bryblee/mod.toml','w').write('id = "spyderweeb/bryblee"\n'); s=snap(q); c,o=run('--game',GAME,'--profile',q,'--yes'); ok('a Bryblee of another making is left alone',c==1 and snap(q)==s and 'did not install' in o,o)
c,o=run('--uninstall','--profile',q,'--yes'); ok('and not uninstalled',c==1 and snap(q)==s,o)
os.rename(q+'/mods/bryblee',q+'/mods/my-copy'); s=snap(q); c,o=run('--game',GAME,'--profile',q,'--yes'); ok('nor under another name',c==1 and snap(q)==s,o)
r=prof('c'); s=snap(r); c,o=run('--game',T,'--profile',r,'--yes'); ok('a folder with no game in it',c==1 and 'no game files' in o and snap(r,('bryblee-save-backups',))==s,o)
c,o=run('--game',GAME,'--profile',T,'--yes'); ok('a folder that is no profile',c==1 and 'not a Longshot profile' in o,o)
c,o=run('--game',GAME,stdin=f'nonsense\n{r}\ny\n'); ok('asked and answered',c==0 and 'Installed.' in o and os.path.exists(r+'/mods/bryblee/mod.toml'),o)
c,o=run('--game',GAME,'--profile',p,stdin='n\n'); ok('answered no: nothing changed','Nothing was changed' in o and not os.path.exists(p+'/mods/bryblee'),o)
# a game of another version: one table changed, the rest linked
if os.path.isdir(os.path.join(GAME,'Pack')):
    w=T+'/othergame'; os.makedirs(w)
    for d in os.listdir(GAME):
        if d!='UI': os.symlink(os.path.join(GAME,d),f'{w}/{d}')
    os.makedirs(w+'/UI/Pouch/PouchTable'); t='UI/Pouch/PouchTable/PouchTable.game__ui__PouchTable.bgyml'; x=bytearray(open(os.path.join(GAME,t),'rb').read()); x[-1]^=1; open(f'{w}/{t}','wb').write(x)
    s=snap(r,('bryblee-save-backups',)); c,o=run('--game',w,'--profile',r,'--yes'); ok('another version of the game is refused, the installed mod kept',c==1 and 'not the version' in o and snap(r,('bryblee-save-backups',))==s,o)
print(n,'checks passed'); shutil.rmtree(T)
