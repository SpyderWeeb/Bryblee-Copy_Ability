"""Installs Bryblee: finds Longshot's game and profile, makes the mod's files from the player's own game, checks them,
and puts the mod in the profile's mods folder. Started with no arguments it opens its window (window.py); everything can
be given on the command line instead:

    install.py --game <game folder> --profile <profile folder> --yes
    install.py --check --profile <profile folder>        are the installed files whole?
    install.py --uninstall --profile <profile folder>    takes the mod out (saves are left alone)
    install.py --longshot --game .. --profile .. --yes   also makes the Longshot with Bryblee's changes (longshot.py says what)

It never goes online and never looks for another version of itself: what is in this package is what it installs.

What it touches: <profile>/mods/bryblee (only one it made itself) and <profile>/bryblee-save-backups (and, when the player says so, a Bryblee of another making is moved to
<profile>/bryblee-set-aside). Only when the player says yes, longshot.py makes a changed Longshot in a folder of its own
(<profile>/bryblee-longshot.json says where), and Longshot's own builder downloads what that needs. Nothing else is written."""
import argparse,glob,hashlib,json,multiprocessing,os,re,shutil,subprocess,sys,time
HERE=getattr(sys,'_MEIPASS',None) or os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,os.path.join(HERE,'builder'))
import build as B, gamefiles as g, longshot as L
from gamefiles import BuildError
ID='spyderweeb/bryblee'
class Foreign(BuildError):
    """A Bryblee is there that this program did not install: `where`."""
    def __init__(self,where): self.where=where; super().__init__(f'There is a Bryblee here that this program did not install: {where}\nIt was left as it is. Move it out of the mods folder first if you want this one.')
def data_folders():
    e=os.environ.get; here=os.path.dirname(os.path.abspath(sys.executable if getattr(sys,'frozen',False) else __file__)); o=[]
    if e('LOCALAPPDATA'): o.append(os.path.join(e('LOCALAPPDATA'),'Longshot','data'))
    o.append(os.path.expanduser('~/.local/share/longshot'))
    for d in (here,os.path.dirname(here)): o+=[os.path.join(d,'Longshot','data'),os.path.join(d,'data')]
    return [d for d in dict.fromkeys(o) if os.path.isdir(d)]
def index_of(f):
    """The game folder to read, from what the player named: a build, a version's folder, a dump's folder or romfs."""
    for d in (f,os.path.join(f,'data')):
        if os.path.exists(os.path.join(d,g.INDEX)): return d
    if os.path.exists(os.path.join(f,'Pack','ZsDic.pack.zs')) or os.path.exists(os.path.join(f,'romfs','Pack','ZsDic.pack.zs')): return f
    l=[x for p in ('builds/*/','builds/*/data/') for x in glob.glob(os.path.join(glob.escape(f),p,g.INDEX))]
    return os.path.dirname(max(l,key=os.path.getmtime)) if l else None
def games():
    l=[x for d in data_folders() for p in ('versions/*/builds/*/','versions/*/builds/*/data/') for x in glob.glob(os.path.join(glob.escape(d),p,g.INDEX))]
    return [d for d in (os.path.dirname(x) for x in sorted(l,key=os.path.getmtime,reverse=True)) if not too_old(d)]
def is_profile(p): return os.path.isfile(os.path.join(p,'profile.json')) or os.path.isdir(os.path.join(p,'saves'))
def profiles():
    l=[os.environ['LONGSHOT_PROFILE']] if os.environ.get('LONGSHOT_PROFILE') else []
    for d in data_folders(): l+=sorted(glob.glob(os.path.join(glob.escape(d),'profiles','*')))
    return [p for p in dict.fromkeys(l) if is_profile(p)]
def name_of(p):
    try: n=json.load(open(os.path.join(p,'profile.json'),encoding='utf-8-sig')).get('name')
    except (OSError,ValueError,AttributeError): n=None
    return f'{n}  ({p})' if n else p
# ---- finding the folders for the player ----------------------------------------------------------------------------------
SKIP={'windows','program files','program files (x86)','programdata','$recycle.bin','system volume information','recovery','perflogs','node_modules','.git','romfs','exefs','cache','modcache','work','appdata','__pycache__','save-backups','diagnostics','proc','sys','dev'}
def is_game(d):
    """A game folder Longshot built (not the builder's scratch): its index, with the game's image or program by it."""
    if not os.path.isfile(os.path.join(d,g.INDEX)): return False
    up=os.path.dirname(d); return any(os.path.exists(x) for x in (os.path.join(d,'image.bin'),*(os.path.join(q,n) for q in (d,up) for n in ('longshot-game.exe','longshot-game'))))
def built_by(d):
    """The Longshot that built a game folder, as (major, minor); None when its record does not say."""
    for q in (d,os.path.dirname(d)):
        try: v=json.load(open(os.path.join(q,'longshot_build.json'),encoding='utf-8-sig')).get('builder')
        except (OSError,ValueError,AttributeError): continue
        m=re.match(r'v?(\d+)\.(\d+)',str(v)); return (int(m[1]),int(m[2])) if m else None
def too_old(d): v=built_by(d); return v is not None and v[0]<4
def is_real_profile(d): return os.path.isfile(os.path.join(d,'profile.json')) and any(os.path.isdir(os.path.join(d,x)) for x in ('saves','settings','mods'))
def walk(tops,deep,seconds=25,stop=lambda:False,found=lambda kind,d:None):
    """Looks through folders, the nearest first, for games and profiles. -> (games, profiles)"""
    end=time.monotonic()+seconds; now=[os.path.abspath(t) for t in tops]; G_,P_=[],[]
    for level in range(deep+1):
        nxt=[]
        for d in now:
            if stop() or time.monotonic()>end: return G_,P_
            if is_game(d):
                if not too_old(d): G_.append(d); found('game',d)
                continue
            if is_real_profile(d): P_.append(d); found('profile',d); continue
            try:
                with os.scandir(d) as it: nxt+=[e.path for e in it if e.name.lower() not in SKIP and e.is_dir(follow_symlinks=False) and not (hasattr(e,'is_junction') and e.is_junction())]
            except OSError: pass
        now=nxt
    return G_,P_
def drives():
    if os.name!='nt': return [os.path.expanduser('~')]
    import ctypes
    k=ctypes.windll.kernel32; bits=k.GetLogicalDrives(); return [f'{chr(65+i)}:\\' for i in range(26) if bits>>i&1 and k.GetDriveTypeW(f'{chr(65+i)}:\\')==3]   # (3: a drive of the PC's own)
def near(chosen,what):
    """The games ('game') or profiles ('profile') that a folder the player chose can mean: itself, in it, or just above it."""
    chosen=os.path.abspath(chosen); up=[chosen]
    while len(up)<4 and os.path.dirname(up[-1])!=up[-1]: up.append(os.path.dirname(up[-1]))
    if what=='game':
        d=index_of(chosen)
        if d: return [d]
        l=walk([chosen],6,10)[0]
        return l or [x for x in up[1:] if os.path.exists(os.path.join(x,g.INDEX))][:1]
    if os.path.isfile(os.path.join(chosen,'profile.json')): return [chosen]
    l=walk([chosen],6,10)[1]
    if l: return l
    l=[x for x in up if is_real_profile(x)][:1]
    return l or ([chosen] if is_profile(chosen) else [])
def new_profile(d):
    """An empty folder made into a profile (Longshot fills in the rest at the first start)."""
    if os.listdir(d): raise BuildError(f'{d} is not empty.')
    os.makedirs(os.path.join(d,'saves')); os.makedirs(os.path.join(d,'mods')); json.dump({'v':1,'name':os.path.basename(d) or 'Bryblee'},open(os.path.join(d,'profile.json'),'w'))
def game_name(d):
    """What to call a game folder: Longshot's version if the launcher keeps it, else the folder's own name."""
    p=d.replace('\\','/').rstrip('/').split('/')
    if p[-1]=='data': p.pop()
    if len(p)>3 and p[-2]=='builds': n=p[-3]+('' if p[-1]=='default' else f' ({p[-1][:12]})')
    else: n=p[-1]
    return n,os.path.dirname(d) if os.path.basename(d)=='data' else d
def try_game(d):
    """Is it whole, and the right version? Raises with what to do."""
    if too_old(d): raise BuildError('This game was built by Longshot %d.%d. Bryblee needs Longshot 4: get Longshot 4, start the game once, then choose that one.'%built_by(d))
    G=g.Game(d)
    try: B.check_game(G,B.load('expected.json')['game'])
    finally: G.z.close(); getattr(G.src,'f',None) and G.src.f.close()
def state(profile):
    """What of Bryblee the profile has: None, 'ours' (put there by this program), or 'other'."""
    mods=os.path.join(profile,'mods'); mod=os.path.join(mods,'bryblee'); x=others(mods) if os.path.isdir(mods) else []
    return 'other' if x else None if not os.path.exists(mod) else 'ours' if ours(mod) else 'other'
def set_aside(profile,where):
    d=os.path.join(profile,'bryblee-set-aside',time.strftime('%Y-%m-%d_%H-%M-%S')); os.makedirs(d); t=os.path.join(d,os.path.basename(where)); os.replace(where,t); return t
def running():
    if os.name!='nt': return False
    try: t=subprocess.run(['tasklist','/FO','CSV','/NH'],capture_output=True,text=True,errors='replace',timeout=20,stdin=subprocess.DEVNULL,creationflags=0x08000000).stdout.lower()
    except (OSError,subprocess.SubprocessError): return False
    return '"longshot-game.exe"' in t
def others(mods):
    """Folders or packages in mods/ that hold this mod and were not put there by this program."""
    o=[]
    for d,subs,fs in os.walk(mods):
        if d[len(mods):].count(os.sep)>=2: subs[:]=[]
        if 'mod.toml' in fs:
            subs[:]=[]
            t=open(os.path.join(d,'mod.toml'),encoding='utf-8',errors='replace').read()
            if re.search(r'^\s*id\s*=\s*["\']'+re.escape(ID)+r'["\']',t,re.M) and not os.path.exists(os.path.join(d,B.MARK)): o.append(d)
    return o
def ours(d): return os.path.isfile(os.path.join(d,B.MARK))
def check(mod,say=print):
    if not ours(mod): raise BuildError(f'Bryblee was not installed here by this program ({mod}).')
    m=json.load(open(os.path.join(mod,B.MARK))); bad=[]
    for rel,h in m['packed'].items():
        p=os.path.join(mod,*rel.split('/'))
        if not os.path.isfile(p) or hashlib.sha256(open(p,'rb').read()).hexdigest()!=h: bad.append(rel)
    say('Bryblee: '+(f'all {len(m["packed"])} files are whole.' if not bad else f'{len(bad)} files are missing or changed (first: {bad[0]}). Install again to put them right.'))
    return not bad
def backup(profile,say=print):
    s=os.path.join(profile,'saves')
    if not os.path.isdir(s) or not any(fs for _,_,fs in os.walk(s)): return None
    d=os.path.join(profile,'bryblee-save-backups',time.strftime('%Y-%m-%d_%H-%M-%S')); shutil.copytree(s,d)
    n=lambda r:sorted((os.path.relpath(os.path.join(a,f),r),os.path.getsize(os.path.join(a,f))) for a,_,fs in os.walk(r) for f in fs)
    if n(s)!=n(d): raise BuildError('The copy of your saves came out different: is the game running? Close it and try again.')
    say(f'Your saves are copied to {d}'); return d
def install(game,profile,say=print,**kw):
    named=game; game=index_of(game)
    if not game: raise BuildError(f'{named}: no game files found here. Name the game folder Longshot built (it has {g.INDEX} in it).')
    if not is_profile(profile): raise BuildError(f'{profile} is not a Longshot profile (no profile.json and no saves folder in it).')
    if too_old(game): try_game(game)
    if running(): raise BuildError('The game is running. Close it and start this again.')
    mods=os.path.join(profile,'mods'); mod=os.path.join(mods,'bryblee'); new=os.path.join(profile,'bryblee-new'); prev=os.path.join(profile,'bryblee-previous')
    x=others(mods) if os.path.isdir(mods) else []
    if not x and os.path.exists(mod) and not ours(mod): x=[mod]
    if x: raise Foreign(x[0])
    if shutil.disk_usage(profile).free<400<<20: raise BuildError('Less than 400 MB free on the drive of your profile.')
    backup(profile,say)
    B.build(game,new,say,**kw)
    m=json.load(open(os.path.join(new,B.MARK))); m['packed']={os.path.relpath(os.path.join(d,f),new).replace(os.sep,'/'):hashlib.sha256(open(os.path.join(d,f),'rb').read()).hexdigest() for d,_,fs in os.walk(new) for f in fs if f!=B.MARK}
    json.dump(m,open(os.path.join(new,B.MARK),'w'),indent=0)
    os.makedirs(mods,exist_ok=True)
    if os.path.exists(mod):
        if os.path.exists(prev) and ours(prev): shutil.rmtree(prev)
        os.replace(mod,prev)
    try: os.replace(new,mod)
    except OSError:
        if os.path.exists(prev) and not os.path.exists(mod): os.replace(prev,mod)
        raise
    if check(mod,say) and os.path.exists(prev) and ours(prev): shutil.rmtree(prev,ignore_errors=True)   # (the copy it took the place of, kept until this one is seen to be whole)
    return mod
def longshot(game,profile,**k):
    """The changed Longshot, once the player said yes."""
    if running(): raise BuildError('The game is running. Close it and start this again.')
    return L.make(game,profile,data=data_folders(),**k)
def uninstall(profile,say=print):
    mod=os.path.join(profile,'mods','bryblee')
    if not os.path.exists(mod): raise BuildError('Bryblee is not in this profile.')
    if not ours(mod): raise BuildError(f'{mod} was not installed by this program: it was left as it is.')
    if running(): raise BuildError('The game is running. Close it and start this again.')
    shutil.rmtree(mod)
    for d in ('bryblee-previous','bryblee-new'):
        if ours(os.path.join(profile,d)): shutil.rmtree(os.path.join(profile,d))
    L.remove(profile)
    say('Bryblee is taken out. Your saves, and the copies of them in bryblee-save-backups, are left.')
def choose(title,l,ask,ok,show=str):
    print('\n'+title)
    for i,x in enumerate(l,1): print(f'  {i}. {show(x)}')
    while True:
        a=ask(f'{"Number, or a" if l else "A"} folder{" (Enter: 1)" if l else ""}: ').strip().strip('"')
        if not a and l: return l[0]
        if a.isdigit() and 1<=int(a)<=len(l): return l[int(a)-1]
        a=os.path.expanduser(a)
        if a and os.path.isdir(a) and ok(a): return os.path.abspath(a)
        print('  Not one: '+(a or 'nothing given'))
def console():
    """The .exe has no console of its own: a command line's answers go to the one it was typed in."""
    if os.name!='nt' or sys.stdout is not None: return
    import ctypes
    if ctypes.windll.kernel32.AttachConsole(-1): sys.stdout=sys.stderr=open('CONOUT$','w',errors='replace',buffering=1); sys.stdin=open('CONIN$')
def start():
    if sys.argv[1:]==['--selftest']:
        import window
        try: return window.selftest()
        except BaseException: window.note(); return 1
    if len(sys.argv)<2:
        try: import window
        except ImportError as x: print(f'(No window here: {x})')
        else: return window.main()
    console(); return main()
def main(argv=None):
    p=argparse.ArgumentParser(description='Installs the Bryblee mod for Longshot.'); p.add_argument('--game'); p.add_argument('--profile'); p.add_argument('--check',action='store_true'); p.add_argument('--uninstall',action='store_true'); p.add_argument('--longshot',action='store_true',help='also make the changed Longshot (without it, --yes makes none)'); p.add_argument('--yes',action='store_true',help='ask nothing'); a=p.parse_args(argv)
    for f in (sys.stdout,sys.stderr):
        try: f.reconfigure(errors='replace')
        except (AttributeError,ValueError): pass
    asked=not a.yes; end=lambda: input('\nPress Enter to close.') if asked and not (argv or sys.argv[1:]) else None
    try:
        print(f'Bryblee {B.load("expected.json")["version"]} for Longshot\n'+'-'*30)
        def pick(given,l,title,ok,show=str):
            if given: return os.path.abspath(given)
            if a.yes:
                if len(l)!=1: raise BuildError(f'{len(l)} found: name one. ({title})')
                return l[0]
            return choose(title,l,input,ok,show)
        profile=pick(a.profile,profiles(),'Which Longshot profile should get the mod?',is_profile,name_of)
        if a.check: return 0 if check(os.path.join(profile,'mods','bryblee')) else 1
        if a.uninstall:
            if asked and input(f'Take Bryblee out of {name_of(profile)}? (y/n) ').strip().lower()[:1]!='y': return 0
            uninstall(profile); return 0
        game=pick(a.game,games(),'Which game that Longshot built should it be made from?',index_of)
        print(f'\nProfile: {name_of(profile)}\nGame:    {game}')
        if asked and input('Install? (y/n) ').strip().lower()[:1]!='y': print('Nothing was changed.'); return 0
        install(game,profile); start='Then start the game.'
        if L.needs(game) and not L.made(profile):
            print('\n'+L.warning(game))
            if a.longshot or asked and input('(y/n) ').strip().lower()[:1]=='y':
                d=longshot(game,profile,say=lambda t:print('  '+t,flush=True)); start=f'Then start the game with "{L.PLAY}" ({d}).'
            else: start='Then start the game. '+('Your Longshot is left as it is: too-big Souls are not greyed out as they should be.' if L.needs(game)=='older' else 'Without Longshot for Bryblee many creatures will not move as they should: run this again to make it.')
        print('\nInstalled. In the Longshot launcher: Mods, choose Bryblee, Enable. '+start+'\nThe mod plays in a save folder of its own: your own saves do not show while it is on, and are not changed.'); return 0
    except BuildError as x: print(f'\nNot done: {x}'); return 1
    except KeyboardInterrupt: print('\nStopped. Nothing of the installed mod was changed.'); return 1
    except OSError as x: print(f'\nNot done: {x}'); return 1
    finally: end()
if __name__=='__main__':
    multiprocessing.freeze_support(); sys.exit(start())
