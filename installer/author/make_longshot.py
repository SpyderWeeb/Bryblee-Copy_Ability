"""package/longshot-source/: the source of Longshot with Bryblee's changes, as Longshot's own builder takes it (its command
from-source: a git archive that names its commit), and source.json, which says what it is.
The checkout is only read: the commit is made in a clone of its own.
usage: make_longshot.py <Longshot checkout that has v4.3.1> <the mod's longshot-patches folder> <package folder> <scratch folder>"""
import sys,os,json,subprocess,shutil,glob,tarfile,hashlib
CHECKOUT,PATCHES,PKG,W=map(os.path.abspath,sys.argv[1:5]); ON='4.3.1'; BASE='d5018a967f6b31bc1f1663e3f2c43ec5efc2a961'   # (that version's own commit: a newer Longshot's builder may refuse older source)
def git(*a,at=None,**k): return subprocess.run(['git',*a],cwd=at,check=True,stdout=subprocess.PIPE,**k).stdout
C=os.path.join(W,'longshot-clone'); shutil.rmtree(C,ignore_errors=True); os.makedirs(W,exist_ok=True)
git('clone','-q','-n','--no-hardlinks','-c','core.autocrlf=false',CHECKOUT,C); git('checkout','-q',BASE,at=C)
l=sorted(glob.glob(os.path.join(PATCHES,ON,'000*.patch'))); assert len(l)==8,l
for p in l: git('apply','--index',p,at=C)
when=git('log','-1','--format=%cI',at=C).decode().strip(); e={**os.environ,**{f'GIT_{w}_{k}':v for w in ('AUTHOR','COMMITTER') for k,v in (('NAME','SpyderWeeb'),('EMAIL','323376538+SpyderWeeb@users.noreply.github.com'),('DATE',when))}}   # (the same files: the same commit)
git('commit','-q','--no-verify','-m',"Bryblee's changes to Longshot (0001 to 0008)\n\nOn Longshot v4.3.1 (d5018a96). GPL-3.0-or-later, as Longshot. Not an official Longshot.",at=C,env=e)
commit=git('rev-parse','HEAD',at=C).decode().strip(); out=os.path.join(PKG,'longshot-source'); os.makedirs(out,exist_ok=True); f=os.path.join(out,'source.tar.gz')
git('archive','--format=tar.gz','-9','--prefix=longshot/','-o',f,'HEAD',at=C)
# what Longshot's builder asks of an archive (builder/crates/build-tools/src/source.rs)
t=tarfile.open(f); names=set(); size=0
for m in t:
    if m.isdir(): continue
    assert m.isfile(),('not a file',m.name); r=m.name.split('/',1)[1]; assert r not in names and not any(x in ('','.','..') or ':' in x or '\\' in x for x in r.split('/')),m.name; names.add(r); size+=m.size
assert t.pax_headers['comment']==commit and size<2<<30 and os.path.getsize(f)<128<<20
for n in ('Cargo.toml','Cargo.lock','tools.lock','builder/crates/longshot-builder/Cargo.toml','LICENSE'): assert n in names,n
json.dump({'commit':commit,'base':BASE,'name':f'bryblee-{ON}','sha256':hashlib.sha256(open(f,'rb').read()).hexdigest()},open(os.path.join(out,'source.json'),'w'),indent=1)
shutil.rmtree(C); print(commit,len(names),'files,',size>>20,'MB; packed',os.path.getsize(f)>>20,'MB')
