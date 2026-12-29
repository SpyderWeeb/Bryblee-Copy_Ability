"""The step that makes the changed Longshot, with a made-up builder in the place of Longshot's own.
usage: test_longshot.py <longshot_romfs.idx of a real build> <scratch folder>     (Linux; the real builder is tried on Windows)"""
import sys,os,json,shutil,subprocess,hashlib,time
HERE=os.path.dirname(os.path.abspath(__file__)); PKG=os.path.abspath(next(p for p in (os.path.join(HERE,'..','package'),os.path.join(HERE,'..','pkg')) if os.path.isdir(p))); IDX,T=map(os.path.abspath,sys.argv[1:3]); sys.path[:0]=[PKG,os.path.join(PKG,'builder')]
BUILDER='''#!%s
import sys,os,json,time
a=sys.argv[1:]; g=lambda k:a[a.index(k)+1]; out=g('--out'); how=open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'how')).read()
say=lambda **e:print(json.dumps({'v':1,**e}),flush=True)
assert a[0]=='from-source' and g('--output')=='json' and os.path.getsize(g('--archive'))>1<<20 and not [k for k in os.environ if k.startswith('_PYI')]
if how=='old': print('usage',file=sys.stderr); sys.exit(2)
for i,s in enumerate(('source','rust','source_tools','crates','builder','source','pack','builder')):
    say(type='stage',stage=s,text='Step '+s); say(type='progress',stage=s,fraction=1,overall=(.02,.08,.12,.2,.7,.02,.9,1)[i]); print('not json')
    if how=='slow': time.sleep(60)
    if how=='fails' and s=='crates': say(type='error',code='x',text='The crates could not be got.'); sys.exit(1)
if how=='lies': sys.exit(0)
open(out+'/Longshot','w').write('new'); json.dump({'commit':g('--commit'),'version':g('--name')},open(out+'/source.json','w')); say(type='done')
'''%sys.executable
def world(T,how='works',refuses=True):
    shutil.rmtree(T,ignore_errors=True); v=T+'/Games/Longshot/data/versions/4.1.0'; g=v+'/builds/default'; p=T+'/Games/Longshot/data/profiles/default'; os.makedirs(g); os.makedirs(p+'/saves/save'); os.makedirs(p+'/mods'); open(p+'/saves/save/a','w').write('save'); open(p+'/profile.json','w').write('{"v":1,"name":"Ana"}')
    shutil.copy(IDX,g+'/longshot_romfs.idx'); open(g+'/image.bin','w').close(); open(g+'/longshot-game.exe','wb').write(b'x'*5000+(b'the actor\'s animation set has no state named ' if refuses else b'' if refuses is None else b'items.usableDimmed')+b'y'*5000); open(g+'/longshot_build.json','w').write('{"builder":"v4.1.0"}'); open(v+'/Longshot','w').write(BUILDER); os.chmod(v+'/Longshot',0o755); open(v+'/how','w').write(how); return v,g,p
snap=lambda p:{os.path.relpath(os.path.join(d,f),p):hashlib.sha256(open(os.path.join(d,f),'rb').read()).hexdigest() for d,_,fs in os.walk(p) for f in fs}
if __name__=='__main__':
    os.environ['HOME']=T+'/home'; [os.environ.pop(k,None) for k in ('LOCALAPPDATA','LONGSHOT_CACHE','LONGSHOT_PROFILE')]; import longshot as L; from gamefiles import BuildError
    room=L.room; L.room=lambda d:None; n=0
    def ok(what,c,more=''):
        global n; n+=1; print(('ok   ' if c else 'FAIL ')+what)
        if not c: print(more); sys.exit(1)
    def fails(how,word,**k):
        v,g,p=world(T,how); s=snap(T)
        try: L.make(g,p,**k); return False,'no error'
        except BuildError as x: return word in str(x) and L.made(p) is None and {a:b for a,b in snap(T).items() if 'Bryblee-Longshot' not in a}==s,str(x)
    v,g,p=world(T,refuses=False); ok('a Longshot with the changes needs none',L.needs(g) is False)
    v,g,p=world(T,refuses=None); ok('one made for an older Bryblee is told so',L.needs(g)=='older' and 'older Bryblee' in L.warning(g)); d=T+'/Games/Bryblee-Longshot'; os.makedirs(d+'/builds/default'); json.dump({'bryblee':True},open(d+'/'+L.MARK,'w')); ok('and is made anew in its own folder',L.folder(d+'/builds/default')==d)
    v,g,p=world(T); s=snap(T); ok('the official one needs it',L.needs(g) is True); d=L.folder(g); ok('it goes beside the player\'s Longshot',d==T+'/Games/Bryblee-Longshot',d)
    said=[]; bar=[]; r=L.make(g,p,say=said.append,tick=bar.append); ok('made, and known for this profile',r==d==L.made(p) and L.whole(d)); ok('its steps are said, its bar never goes back',said[0]=='Step source' and bar==sorted(bar) and bar[-1]==1,bar)
    new={a:b for a,b in snap(T).items() if 'Bryblee-Longshot' not in a}; ok('nothing else changed but the note in the profile',set(new)-set(s)=={'Games/Longshot/data/profiles/default/bryblee-longshot.json'} and all(new[k]==s[k] for k in s))
    t=open(d+'/play-bryblee.sh').read(); ok('its starter plays this profile',f'{d}/Longshot play --profile {p}' in t,t); ok('its own program is not taken for the player\'s',all('Bryblee' not in b for b in L.builders(g,[T+'/Games/Longshot/data'])))
    os.remove(v+'/how'); L.make(g,p); ok('asked again: there already, nothing built',True)
    json.dump({'commit':'0'*40},open(d+'/source.json','w')); ok('an older one is not this one',L.made(p) is None); open(v+'/how','w').write('works'); L.make(g,p); ok('and is made anew',L.made(p)==d)
    L.remove(p); ok('removed whole, the player\'s Longshot as it was',snap(T)=={**s})
    for how,word,what in (('fails','The crates could not be got.','the builder\'s own reason is passed on'),('old','too old','a Longshot too old for it is said so'),('lies','not whole','one that says done and made nothing')): c,o=fails(how,word); ok(what,c,o)
    t=time.time(); c,o=fails('slow','Stopped',stop=lambda:time.time()-t>1); ok('stopped by the player, at once',c and time.time()-t<8,o)
    v,g,p=world(T); os.makedirs(d); open(d+'/mine','w').write('x'); 
    try: L.make(g,p); ok('a folder with something else in it',False)
    except BuildError as x: ok('a folder with something else in it is left alone','something else' in str(x) and os.listdir(d)==['mine'])
    json.dump({'folder':d},open(p+'/bryblee-longshot.json','w')); L.remove(p); ok('nor removed',os.listdir(d)==['mine'])
    v,g,p=world(T); os.remove(v+'/Longshot')
    try: L.make(g,p); ok('no builder',False)
    except BuildError as x: ok('no Longshot.exe near the game: said',"launcher's own program" in str(x))
    L.room=room; L.FREE=1<<60; v,g,p=world(T)
    try: L.make(g,p); ok('no room',False)
    except BuildError as x: ok('no room on the drive: said, nothing made','GB free' in str(x) and not os.path.exists(d))
    # the command line, whole
    run=lambda *a,stdin='':(lambda r:(r.returncode,r.stdout+r.stderr))(subprocess.run([sys.executable,'-B','-c',f'import sys; sys.path[:0]=[{PKG!r}]; import install as I; I.L.room=lambda d:None; sys.exit(I.main(sys.argv[1:]))',*a],input=stdin,capture_output=True,text=True))
    v,g,p=world(T); c,o=run('--game',g,'--profile',p,'--yes'); ok('--yes alone installs the mod and makes no Longshot',c==0 and not os.path.exists(d) and 'many creatures will not move' in o,o)
    c,o=run('--game',g,'--profile',p,stdin='y\nn\n'); ok('asked, answered no: the mod alone',c==0 and 'NOT an official Longshot' in o and not os.path.exists(d),o)
    c,o=run('--game',g,'--profile',p,stdin='y\ny\n'); ok('answered yes: made',c==0 and L.made(p)==d and 'Play Bryblee' in o,o)
    c,o=run('--uninstall','--profile',p,'--yes'); ok('uninstalled: both gone, the saves left',c==0 and not os.path.exists(d) and os.path.exists(p+'/saves/save/a') and not os.path.exists(p+'/bryblee-longshot.json'),o)
    print(n,'checks passed'); shutil.rmtree(T)
