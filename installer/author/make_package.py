"""Fills the package's mod/ folder (the mod's own code, settings and pictures) from the mod's source folder.
usage: make_package.py <mod source folder> <package folder>"""
import sys,os,re,shutil,subprocess
SRC,PKG=sys.argv[1:3]; M=os.path.join(PKG,'mod'); HERE=os.path.dirname(os.path.abspath(__file__))
put=lambda f,d:shutil.copyfile(f,os.path.join(d,os.path.basename(f)))   # (contents only: no read-only marks carried over)
if os.path.exists(M): shutil.rmtree(M)
os.makedirs(os.path.join(M,'assets'))
shutil.copytree(os.path.join(SRC,'src'),os.path.join(M,'src'),copy_function=shutil.copyfile); shutil.copytree(os.path.join(SRC,'patches'),os.path.join(M,'patches'),copy_function=shutil.copyfile); put(os.path.join(SRC,'tsconfig.json'),M)
for f in os.listdir(os.path.join(SRC,'assets')):
    if f.startswith('pgball_'): put(os.path.join(SRC,'assets',f),os.path.join(M,'assets'))   # (tools/make_ball_art.py: the mod's own)
subprocess.run([sys.executable,os.path.join(HERE,'make_pictures.py'),os.path.join(M,'assets')],check=True)
t=open(os.path.join(SRC,'mod.toml'),encoding='utf-8').read(); head,rest=t.split('\nid = ',1); rest='id = '+rest
def sub(a,b):
    global rest
    assert rest.count(a)==1,a; rest=rest.replace(a,b)
sub('saves = "shared"','# (a save folder of the mod\'s own: the player\'s own saves are never opened by it)\nsaves = "separate"')
open(os.path.join(M,'mod.toml'),'w',encoding='utf-8',newline='\n').write('# Bryblee for Longshot 4.x. Its game files (romfs/, sounds/) are made on the player\'s PC, from the player\'s own game.\n'+rest)
print(re.search(r'version = "(.*?)"',rest)[1])
