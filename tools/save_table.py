"""Bryblee v0.13.4: the sizes the game keeps of its save table, put right after entries are added to GameDataList.
A save file (progress.sav, option.sav, caption.sav, account.sav) begins with 32 bytes, then a table: 8 bytes for each saved
entry (its hash, its value or where its data is) and 8 for each of the 33 kinds' marks, and one pair more for the 64-bit keys.
Its data begins at MetaData.SaveDataOffsetPos, a number the list itself gives, and the game reads the table up to there.
Add an entry and leave that number, and the table runs into the data: the last entries of the table are not read again (the
map saved in, String64, was the first of those that crash the game), and the first arrays are overwritten.
usage: save_table.py <game romfs (dictionaries)> <mod romfs> <out romfs>     (writes GameData/GameDataList there)
fix(list) is called by usable_souls.py and soul_pickups.py before they write theirs."""
import os,sys,subprocess
GDL='GameData/GameDataList.Product.110.byml.zs'
NO_PAIR=('Bool64bitKey','Struct','BoolExp')   # (kinds with no 8-byte pair of their own)
def sizes(g):
    m=g['MetaData']; files=[0]*len(m['SaveDataOffsetPos']); every=0
    for kind,entries in g['Data'].items():
        if kind in NO_PAIR or not isinstance(entries,list): continue
        for e in entries:
            every+=1; i=int(e.get('SaveFileIndex',-1))
            if i>=0: files[i]+=1
    return [40+8*(n+33) for n in files],40+8*(every+33)
def fix(g):
    m=g['MetaData']; pos,every=sizes(g); changed=[]
    for i,n in enumerate(pos):
        old=m['SaveDataOffsetPos'][i]; grow=n-int(old)
        assert grow>=0,('smaller than the game had it',i,int(old),n)
        if grow:
            m['SaveDataOffsetPos'][i]=type(old)(n); s=m['SaveDataSize'][i]; m['SaveDataSize'][i]=type(s)(int(s)+grow); changed.append((i,int(old),n))
    grow=every-int(m['AllDataSaveOffset']); assert grow>=0
    if grow:
        for k in ('AllDataSaveOffset','AllDataSaveSize'): m[k]=type(m[k])(int(m[k])+grow)
        changed.append(('all',every-grow,every))
    return changed
if __name__=='__main__':
    T,MOD,OUT=sys.argv[1:4]
    sys.path[:0]=[os.path.expanduser(os.path.dirname(os.path.abspath(__file__))+'/../../from-3.0/work/Souls-staging/tools')]
    import gamefs,byml2
    fs=gamefs.RomFS(T)
    def rd(root): return subprocess.run(['zstd','-dqc','-D',fs.dict_for(GDL),os.path.join(root,GDL)],capture_output=True,check=True).stdout
    raw=rd(MOD); g,e,v=byml2.load(raw); assert byml2.load(byml2.dump(g,e,v))[0]==g
    print('changed',fix(g)); os.makedirs(os.path.join(OUT,'GameData'),exist_ok=True)
    fs.compress(byml2.dump(g,e,v),GDL,os.path.join(OUT,GDL),like=GDL)
    h=byml2.load(rd(OUT))[0]; assert h==g and fix(h)==[]; print(h['MetaData'])
