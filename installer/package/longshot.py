"""Longshot for Bryblee. The official Longshot refuses about half of each creature's animations (it reads its list of
them wrongly), so the creatures need a Longshot with Bryblee's changes. This makes one, only when the player says yes:

- Longshot's own builder does it, by its command for that (from-source), out of the source in longshot-source/source.tar.gz;
- it is a version of its own, in a folder of its own: the player's Longshot, its launcher and the saves are not touched;
- it is not an official Longshot, and the player is told so first (WARNING)."""
import glob,hashlib,json,mmap,os,shutil,signal,subprocess,sys,threading
from gamefiles import BuildError
HERE=getattr(sys,'_MEIPASS',None) or os.path.dirname(os.path.abspath(__file__)); SOURCE=os.path.join(HERE,'longshot-source','source.tar.gz')
WIN=os.name=='nt'; PROGRAM='Longshot.exe' if WIN else 'Longshot'; MARK='bryblee-longshot.json'; NOTE='bryblee-longshot.json'; PLAY='Play Bryblee'
REFUSES=b'animation set has no state named'   # (what the official one answers for a name it did not find; gone with the change)
NEWEST=b'items.usableDimmed'   # (in a program with the newest of Bryblee's changes: patch 0009, v1.0.9)
FREE=6<<30   # (on the folder's drive, and as much again for the builder's cache)
OFFICIAL='The official Longshot can\'t play about half of each creature\'s animations: several creatures would not move at all.'
OLDER='Your Longshot was made for an older Bryblee. This one also greys out the Souls that are too big for a place, and lights the ones for the water.'
WARNING='''{why}

This installer can make a second copy of Longshot, with Bryblee's changes in it.

  -  Your own Longshot, its launcher and your saves stay as they are.
  -  It is NOT an official Longshot. Nobody of Longshot's team has checked these changes. Say yes only if you trust whoever gave you this installer, and don't report this copy's problems to them.
  -  Longshot's own builder makes it on this PC, from the source code in this installer. For that it downloads about 350 MB (Rust and build tools, from the places Longshot itself uses).
  -  It needs about 12 GB free, and takes from 5 minutes to half an hour.
  -  It stays as it is: nothing updates it, and it does not look for updates of Bryblee.

It goes in this folder:
{where}

Make it now?'''
def warning(game): return WARNING.format(why=OLDER if needs(game)=='older' else OFFICIAL,where=folder(game))
def about(): return json.load(open(os.path.join(HERE,'longshot-source','source.json')))
def program_of(game):
    for d in (game,os.path.dirname(game)):
        for n in ('longshot-game.exe','longshot-game'):
            if os.path.isfile(os.path.join(d,n)): return os.path.join(d,n)
_seen={}
def needs(game):
    """Does this game refuse the animations (True), or was its Longshot made for an older Bryblee ('older')? None when it can't be told (no program there)."""
    if os.environ.get('BRYBLEE_BUILDER'): return True   # (the maker's test: offered whatever the game is)
    p=program_of(game)
    if not p or not os.path.getsize(p): return None
    s=os.stat(p); k=(p,s.st_size,s.st_mtime_ns)
    if k not in _seen:
        with open(p,'rb') as f, mmap.mmap(f.fileno(),0,access=mmap.ACCESS_READ) as m: _seen[k]=True if m.find(REFUSES)>=0 else False if m.find(NEWEST)>=0 else 'older'
    return _seen[k]
def ups(d,n=6):
    d=os.path.abspath(d)
    for _ in range(n):
        yield d
        if os.path.dirname(d)==d: return
        d=os.path.dirname(d)
def builders(game,data=()):
    """The Longshot programs of the player's, the chosen game's own first (a version folder has its builds in it)."""
    o=[os.environ['BRYBLEE_BUILDER']] if os.environ.get('BRYBLEE_BUILDER') else []
    o+=[os.path.join(d,PROGRAM) for d in ups(game)]
    for v in [d for d in ups(game) if os.path.basename(d).lower()=='versions']+[os.path.join(d,'versions') for d in data]: o+=sorted(glob.glob(os.path.join(glob.escape(v),'*',PROGRAM)),key=os.path.getmtime,reverse=True)
    return [p for p in dict.fromkeys(o) if os.path.isfile(p) and not os.path.exists(os.path.join(os.path.dirname(p),MARK))]
def folder(game):
    """Where it goes: beside the player's Longshot folder, else in the user's own. (Anew in its own folder, for a game it built.)"""
    for d in ups(game):
        if ours(d): return d
    own=os.environ.get('LOCALAPPDATA') or os.path.expanduser('~/.local/share')
    for d in ups(game):
        if os.path.basename(d).lower()=='versions':
            d=os.path.dirname(d); d=os.path.dirname(d) if os.path.basename(d).lower()=='data' else d; own=os.path.dirname(d); break
    return os.path.join(own,'Bryblee-Longshot')
def ours(d):
    try: return bool(json.load(open(os.path.join(d,MARK),encoding='utf-8')).get('bryblee'))
    except (OSError,ValueError,AttributeError): return False
def whole(d):
    """Is this package's Longshot in the folder?"""
    try: return ours(d) and json.load(open(os.path.join(d,'source.json'),encoding='utf-8'))['commit']==about()['commit'] and os.path.isfile(os.path.join(d,PROGRAM))
    except (OSError,ValueError,KeyError): return False
def made(profile):
    """The folder of the one made for this profile, or None."""
    try: d=json.load(open(os.path.join(profile,NOTE),encoding='utf-8'))['folder']
    except (OSError,ValueError,KeyError,TypeError): return None
    return d if isinstance(d,str) and whole(d) else None
def clean():
    """The environment for a program of someone else's: nothing of this .exe's own."""
    e={k:v for k,v in os.environ.items() if not k.startswith(('_PYI','_MEI')) and k not in ('TCL_LIBRARY','TK_LIBRARY','PYTHONUTF8','BRYBLEE_BUILDER')}
    me=getattr(sys,'_MEIPASS',None)
    if me: e['PATH']=os.pathsep.join(p for p in e.get('PATH','').split(os.pathsep) if not os.path.normcase(p).startswith(os.path.normcase(me)))
    if WIN and me:
        import ctypes; ctypes.windll.kernel32.SetDllDirectoryW(None)
    return e
def room(d):
    cache=os.environ.get('LONGSHOT_CACHE') or os.environ.get('LOCALAPPDATA') or os.path.expanduser('~'); there=lambda p:next(x for x in ups(p,99) if os.path.isdir(x)); a,b=there(d),there(cache); same=os.stat(a).st_dev==os.stat(b).st_dev
    for p,n in ((a,FREE*(2 if same else 1)),(b,FREE)):
        if shutil.disk_usage(p).free<n: raise BuildError(f'Longshot for Bryblee needs {n>>30} GB free on the drive of {p}, and there is less.')
def make(game,profile,say=lambda t:None,tick=lambda part:None,stop=lambda:False,data=(),where=None):
    """The changed Longshot, made and checked. -> its folder. Asking the player first is the caller's."""
    d=os.path.abspath(where or folder(game)); s=about(); l=builders(game,data)
    if not l: raise BuildError('The Longshot launcher\'s own program (Longshot.exe) was not found near this game, and only it can make this. Install Longshot with its launcher, start the game once, and choose that game above.')
    if os.path.isdir(d) and os.listdir(d) and not ours(d): raise BuildError(f'{d} has something else in it. Move it away first.')
    if hashlib.sha256(open(SOURCE,'rb').read()).hexdigest()!=s['sha256']: raise BuildError('The source in this installer is damaged. Download the installer again.')
    if not whole(d):
        room(d); os.makedirs(d,exist_ok=True); json.dump({'bryblee':True,'commit':s['commit'],'note':'Longshot with Bryblee\'s changes, made by the Bryblee installer. Not an official Longshot.'},open(os.path.join(d,MARK),'w',encoding='utf-8'),indent=1)
        log=os.path.join(d,'making.log'); why=run([l[0],'from-source','--archive',SOURCE,'--commit',s['commit'],'--out',d,'--name',s['name'],'--output','json'],log,say,tick,stop)
        if why is not None or not whole(d):
            if stop(): raise BuildError('Stopped. Your own Longshot was not touched.')
            if why and 'too old to build' in why: raise BuildError(f'Your Longshot is newer than this Bryblee installer knows ({s["name"].split("-")[-1]}), and will not make the changed copy: {why}\n\nGet the newest Bryblee installer, then try again. Your own Longshot was not touched.')
            raise BuildError(f'Longshot for Bryblee could not be made: {why or "its folder is not whole."}\n\nBryblee itself is installed, and your own Longshot was not touched. All of what was said is in {log}')
    note=os.path.join(profile,NOTE); json.dump({'folder':d},open(note+'.new','w',encoding='utf-8')); os.replace(note+'.new',note); starter(d,profile); return d
def run(cmd,log,say,tick,stop):
    """Runs the builder and follows what it says (docs/dev/reference/build-events.md). -> None, or why it stopped."""
    k={'creationflags':0x08000000} if WIN else {'start_new_session':True}; error=None; over=threading.Event(); far=0.0
    with open(log,'w',encoding='utf-8',errors='replace') as f:
        f.write(' '.join(cmd)+'\n'); f.flush()
        try: p=subprocess.Popen(cmd,stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,stderr=f,env=clean(),cwd=os.path.dirname(cmd[0]),encoding='utf-8',errors='replace',**k)
        except OSError as x: return f'{cmd[0]} did not start ({x}).'
        def watch():   # (the builder's own programs end with it: its job object on Windows, its group here)
            while not over.wait(0.3):
                if stop():
                    try: p.kill() if WIN else os.killpg(p.pid,signal.SIGKILL)
                    except OSError: pass
                    return
        threading.Thread(target=watch,daemon=True).start()
        try:
            for line in p.stdout:
                f.write(line)
                try: e=json.loads(line)
                except ValueError: continue
                if not isinstance(e,dict): continue
                t=e.get('type')
                if t=='stage' and e.get('text'): say(str(e['text']))
                elif t=='progress' and isinstance(e.get('overall'),(int,float)): far=max(far,min(1,e['overall'])); tick(far)   # (the source's own builder starts its bar again)
                elif t=='error': error=str(e.get('text') or e.get('code') or 'it did not say why.')
            c=p.wait()
        finally: over.set()
    if c==2: return 'this Longshot is too old for it. Get Longshot 4.3.1 or later with its launcher, start the game once, then try again.'
    return None if c==0 else error or f'the builder ended with code {c}.'
def starter(d,profile):
    """How to start it: a file in its folder, and on Windows a shortcut on the desktop."""
    exe=os.path.join(d,PROGRAM)
    if not WIN:
        import shlex
        f=os.path.join(d,'play-bryblee.sh'); open(f,'w').write(f'#!/bin/sh\nexec {shlex.quote(exe)} play --profile {shlex.quote(os.path.abspath(profile))}\n'); os.chmod(f,0o755); return
    q=os.path.abspath(profile).replace('%','%%'); open(os.path.join(d,PLAY+'.bat'),'w',encoding='utf-8',newline='\r\n').write(f'@echo off\nchcp 65001 >nul\nstart "" "%~dp0{PROGRAM}" play --profile "{q}"\n')
    link('$l=$s.CreateShortcut($f); $l.TargetPath=$env:BRY_EXE; $l.Arguments=\'play --profile "\'+$env:BRY_PROFILE+\'"\'; $l.WorkingDirectory=$env:BRY_DIR; $l.Description=\'The game with Bryblee, in the Longshot made for it\'; $l.Save()',BRY_EXE=exe,BRY_PROFILE=os.path.abspath(profile),BRY_DIR=d)
def link(do,**e):
    try: subprocess.run(['powershell.exe','-NoProfile','-NonInteractive','-Command',"$s=New-Object -ComObject WScript.Shell; $f=Join-Path ([Environment]::GetFolderPath('Desktop')) '"+PLAY+".lnk'; "+do],env={**clean(),**e},stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,creationflags=0x08000000,timeout=60)
    except (OSError,subprocess.SubprocessError): pass   # (the file in the folder does the same)
def remove(profile):
    """Takes away the one made for this profile: only a folder this program made."""
    note=os.path.join(profile,NOTE)
    try: d=json.load(open(note,encoding='utf-8'))['folder']
    except (OSError,ValueError,KeyError,TypeError): return
    if isinstance(d,str) and ours(d):
        shutil.rmtree(d)
        if WIN: link('if ((Test-Path -LiteralPath $f) -and ($s.CreateShortcut($f).TargetPath -eq $env:BRY_EXE)) { Remove-Item -LiteralPath $f }',BRY_EXE=os.path.join(d,PROGRAM))
    os.remove(note)
