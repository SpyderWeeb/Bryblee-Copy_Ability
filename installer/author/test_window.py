"""The installer's window, worked as a player would, on a made-up PC. Needs a screen (Xvfb will do) and tkinter.
usage: test_window.py <longshot_romfs.idx of a real build> <scratch folder> [<folder for pictures>]"""
import sys,os,json,shutil,time,hashlib
HERE=os.path.dirname(os.path.abspath(__file__)); PKG=next(p for p in (os.path.join(HERE,'..','package'),os.path.join(HERE,'..','pkg')) if os.path.isdir(p)); IDX,T=map(os.path.abspath,sys.argv[1:3]); PICS=sys.argv[3] if len(sys.argv)>3 else None; sys.path.insert(0,os.path.abspath(PKG))
if __name__=='__main__':
    shutil.rmtree(T,ignore_errors=True); H=T+'/pc'; g1=H+'/Games/My Longshot/build/clean/data'; p1=H+'/Games/My Longshot/profile'
    os.makedirs(g1); shutil.copy(IDX,g1+'/longshot_romfs.idx'); open(g1+'/image.bin','w').close(); os.makedirs(p1+'/saves/save/u'); open(p1+'/saves/save/u/a.sav','w').write('save'); open(p1+'/profile.json','w').write('{"v":1,"name":"Ana"}'); old=H+'/Games/Old Longshot/build/three'; os.makedirs(old+'/data'); shutil.copy(IDX,old+'/data/longshot_romfs.idx'); open(old+'/data/image.bin','w').close(); open(old+'/longshot_build.json','w').write('{"builder":"v3.2.0-165-g28cb22b9"}'); open(os.path.dirname(g1)+'/longshot_build.json','w').write('{"builder":"v4.1.0-1-g0c8e4125"}'); os.makedirs(H+'/Documents/x'); os.makedirs(H+'/Empty'); os.makedirs(H+'/Pictures')
    for k in ('LONGSHOT_PROFILE','LOCALAPPDATA'): os.environ.pop(k,None)
    os.environ['HOME']=H
    import tkinter as tk,install as I,window as W
    asked=[]; answers=[]
    def box(kind):
        def f(title,text='',**k): asked.append((kind,title,text)); return answers.pop(0) if kind=='askyesno' else 'ok'
        return f
    for k in ('askyesno','showinfo','showwarning','showerror'): setattr(W.messagebox,k,box(k))
    pick=[]; W.filedialog.askdirectory=lambda **k:pick.pop(0)
    I.data_folders=lambda real=I.data_folders:[d for d in real() if d.startswith(T)]
    n=0; nup=os.environ.get('BRYBLEE_NUP','')
    def ok(what,c,more=''):
        global n; n+=1; print(('ok   ' if c else 'FAIL ')+what,flush=True)
        if not c: print('   status:',w.status['text'],'| game:',w.game.line['text'],'| profile:',w.profile.line['text'],'| asked:',asked[-3:],more); os._exit(1)
    def until(c,s=60):
        e=time.time()+s
        while time.time()<e:
            root.update(); time.sleep(0.01)
            if c(): root.update(); return True
        return False
    def shot(name):
        if PICS: from PIL import ImageGrab; root.update(); time.sleep(.1); root.update(); x,y=root.winfo_rootx(),root.winfo_rooty(); ImageGrab.grab(bbox=(x,y,x+root.winfo_width(),y+root.winfo_height()),xdisplay=os.environ['DISPLAY']).save(f'{PICS}/{name}.png')
    snap=lambda p:{os.path.relpath(os.path.join(d,f),p):hashlib.sha256(open(os.path.join(d,f),'rb').read()).hexdigest() for d,_,fs in os.walk(p) for f in fs}
    state=lambda b:str(b['state'])
    root=tk.Tk(); w=W.Window(root); on=lambda b:state(b)=='normal'; mod=p1+'/mods/bryblee'
    ok('opens, Install not to be pressed yet',not on(w.go)); shot('1-searching')
    ok('finds the game and the profile by itself',until(lambda:w.game.good and w.profile.good) and w.game.value()==os.path.normpath(g1) and w.profile.value()==os.path.normpath(p1)); until(lambda:not w.searching); ok('a game of Longshot 3 is not listed',len(w.game.items)==1,w.game.items); ok('Install can be pressed; Check and Remove not',on(w.go) and not on(w.check_b) and not on(w.remove_b)); shot('2-ready')
    pick[:]=[H+'/Documents']; w.game.browse(); ok('Browse: a folder with no game is said so, the one before kept',until(lambda:asked and asked[-1][1]=='Not found here') and until(lambda:w.game.good)); 
    pick[:]=[H+'/Games']; w.profile.browse(); ok('Browse: a folder far above the profile will do',until(lambda:w.profile.good,10) and w.profile.value()==os.path.normpath(p1) and len(w.profile.items)==1)
    pick[:]=[p1+'/saves']; w.profile.browse(); ok('Browse: a folder in the profile will do',until(lambda:w.profile.good,10) and len(w.profile.items)==1)
    pick[:]=['']; w.game.browse(); ok('Browse: cancelled, nothing changes',w.game.good is not None)
    before=snap(p1); w.install(); ok('while it works the buttons are off',not on(w.go) and not on(w.game.button)); until(lambda:float(w.bar['value'])>300); shot('3-working')
    answers[:]=[True]; w.close(); ok('stopped half way: nothing installed',until(lambda:not w.busy) and not os.path.exists(mod) and 'Stopped' in w.status['text'] and {k:v for k,v in snap(p1).items() if 'bryblee-save-backups' not in k}==before and not [x for x in os.listdir(p1) if 'new' in x],os.listdir(p1))
    w.install(); ok('installs',until(lambda:not w.busy,120) and asked[-1][1]=='Bryblee is installed' and I.check(mod,lambda *a:None)); until(lambda:w.profile.good); shot('4-installed')
    ok('then Check and Remove can be pressed',on(w.check_b) and on(w.remove_b)); w.check(); ok('Check: whole',until(lambda:not w.busy) and 'are whole' in w.status['text'])
    f=mod+'/src/main.ts'; open(f,'a').write('x'); w.check(); ok('Check: a changed file is found',until(lambda:not w.busy) and 'missing or changed' in w.status['text'])
    answers[:]=[False]; w.remove(); ok('Remove: No leaves it',os.path.exists(mod)); answers[:]=[True]; w.remove(); ok('Remove: gone, saves left',until(lambda:not w.busy) and until(lambda:w.profile.good) and not os.path.exists(mod) and os.path.exists(p1+'/saves/save/u/a.sav') and not on(w.remove_b))
    os.makedirs(mod+'/src'); open(mod+'/mod.toml','w').write('id = "spyderweeb/bryblee"\n'); s=snap(mod); w.profile.look(); until(lambda:w.profile.good); answers[:]=[False]; w.install(); ok('a hand-made Bryblee: asked, No leaves it',until(lambda:not w.busy) and asked[-1][1].startswith('There is already') and snap(mod)==s)
    answers[:]=[True]; w.install(); until(lambda:w.busy); ok('Yes: set aside whole, this one installed',until(lambda:not w.busy and os.path.exists(mod+'/bryblee-built.json'),120) and snap(p1+'/bryblee-set-aside/'+os.listdir(p1+'/bryblee-set-aside')[0]+'/bryblee')==s)
    pick[:]=[H+'/Empty']; answers[:]=[True]; w.profile.browse(); ok('an empty folder: a new profile made in it',until(lambda:w.profile.good and w.profile.value().endswith('Empty')) and os.path.isdir(H+'/Empty/saves') and len(w.profile.items)==2)
    pick[:]=[old]; w.game.browse(); ok('a game of Longshot 3 chosen by hand: said why not, Install off',until(lambda:'built by Longshot 3.2' in w.game.line['text']) and not on(w.go)); w.game.box.current(0); w.game.look(); until(lambda:w.game.good)
    os.environ['BRYBLEE_NUP']='/moved/away.nup'; w.game.look(); ok('the game\'s package moved: said, Install off',until(lambda:'not where Longshot was built' in w.game.line['text']) and not on(w.go)); shot('5-moved')
    # the changed Longshot (test_longshot.py's made-up builder)
    import test_longshot as TL; os.environ['BRYBLEE_NUP']=nup; v,g,p=TL.world(T+'/w'); I.L.room=lambda d:None; d=I.L.folder(g); w.game.add([g],choose=True); w.profile.add([p],choose=True); until(lambda:w.game.good and w.profile.good); ok('an official Longshot: said, its button off until Bryblee is in',w.own_l['text'].startswith('Needed') and not on(w.own_b),w.own_l['text']); shot('6-needed')
    answers[:]=[False]; w.install(); ok('installed, then asked; No: none made',until(lambda:not w.busy and asked[-1][1]=='Make a changed Longshot?',120) and until(lambda:w.profile.good) and not os.path.exists(d) and 'NOT an official' in asked[-1][2] and d in asked[-1][2] and on(w.own_b) and 'will not move' in w.status['text'],w.own_l['text']); shot('7-no')
    mk=p+'/mods/bryblee/bryblee-built.json'; m=json.load(open(mk)); m['version']='0.13.9'; json.dump(m,open(mk,'w')); w.profile.look(); until(lambda:w.profile.good); ok('one of another number there: nothing compared, nothing said of it',w.go['text']!='Update' and '0.13.9' not in w.own_l['text']+w.profile.line['text']+w.status['text'] and on(w.go) and on(w.own_b),w.own_l['text'])
    answers[:]=[False]; w.install(); ok('Install puts this one in its place',until(lambda:not w.busy and asked[-1][1]=='Make a changed Longshot?',120) and until(lambda:w.profile.good) and json.load(open(mk))['version']==w.ver and on(w.own_b),w.go['text'])
    open(v+'/how','w').write('slow'); answers[:]=[True]; w.longshot(); ok('Yes: it says what it does',until(lambda:'Step source' in w.status['text'],20) and not on(w.go)); shot('8-making'); answers[:]=[True]; w.close(); ok('stopped by its Close: said, the window stays',until(lambda:not w.busy,10) and w.status['text'].startswith('Stopped. Bryblee is installed') and on(w.own_b),w.status['text'])
    open(v+'/how','w').write('fails'); answers[:]=[True]; w.longshot(); ok('a builder that fails: its reason',until(lambda:not w.busy) and asked[-1][1]=='Longshot for Bryblee was not made' and 'crates could not be got' in asked[-1][2]); asked.pop()
    open(v+'/how','w').write('works'); answers[:]=[True]; w.longshot(); ok('made: how to start is said',until(lambda:not w.busy) and asked[-1][1]=='Bryblee is installed' and 'Play Bryblee' in asked[-1][2] and I.L.made(p)==d and not on(w.own_b) and w.own_l['text'].startswith('Made')); shot('9-made')
    answers[:]=[True]; w.remove(); ok('Remove takes both, and says so',d in asked[-1][2] and until(lambda:not w.busy) and not os.path.exists(d) and os.path.exists(p+'/saves/save/a'))
    ok('no error nobody foresaw',not [a for a in asked if a[0]=='showerror'],asked); w.close(); print(n,'checks passed',flush=True); shutil.rmtree(T); os._exit(0)
