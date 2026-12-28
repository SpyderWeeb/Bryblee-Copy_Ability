"""Bryblee v0.13.4: saves made with an older Bryblee, put right (what was wrong: save_table.py).
In those saves the table's end is written too early, so the game does not read its last entries: in the newest ones the
map the save was made in (the game crashes as it loads), in all of them the chests, hearts and the like already taken.
The entries are in the file: this writes where the table really ends. The few arrays the table overwrote get their
starting values. Close the game first. Every save it changes is copied beside the saves' folder before.
usage: python repair_saves.py [saves folder] [--check]      (--check: only say what it finds)"""
import os,sys,struct,shutil,subprocess,datetime
HEAD=0x01020304; KINDS=33
# the arrays under the table: hash: (is it of bools, how many, the value each starts with)
ARRAYS={0x99be8c0b:(1,7,0),0x40772671:(1,1,0),0x6aaa1e9e:(1,5,0),0xffc11580:(1,1,0),0xb1e35188:(1,6,0),0xec52c09a:(1,1,1),
 0x4cf1ec50:(0,1,0),0xc64a20e2:(0,1,0),0x5ead6f00:(0,3,0),
 **{h:(0,2,-1) for h in (0x9d082041,0xc85c3c81,0x32d2e894,0x1e380063,0xa058ddd4,0xbf7950de,0xb27f9801,0x6a245fd8,0xa5815a92,
    0x3eee3ba4,0x9e398867,0x941f0a67,0xf8c21db6,0x113914c1,0x6d212526,0x9ec15f10,0x7d08d629)}}
MAP=0x1d6189da   # (the map the save was made in)
u32=lambda b,o:struct.unpack_from('<I',b,o)[0]
def table(b):
    """the marks of the 33 kinds, and where the table ends"""
    marks=[]; o=0x20
    while o+8<=len(b) and len(marks)<KINDS:
        if u32(b,o)==0 and u32(b,o+4)==len(marks): marks.append(o)
        o+=8
    if len(marks)<KINDS: return None,None
    return marks,marks[-1]+(16 if u32(b,marks[-1]+8) else 8)
def text(b,p): return bytes(b[p:b.index(0,p)]).decode('ascii','replace')
def repair(data):
    b=bytearray(data)
    if len(b)<0x100 or u32(b,0)!=HEAD: return None,'not a save of this game'
    marks,end=table(b)
    if end is None: return None,'its table is not whole: left alone'
    line=u32(b,8)
    if line>=end: return None,'fine'
    at={u32(b,o):o for o in range(0x20,end,8) if u32(b,o)}
    where=text(b,u32(b,at[MAP]+4)) if MAP in at else '?'; lost=at.get(MAP,0)>=line; reset=0
    for kind in (1,3):   # (BoolArray, IntArray)
        for o in range(marks[kind]+8,marks[kind+1],8):
            h,p=u32(b,o),u32(b,o+4)
            if line<=p<end and h in ARRAYS:
                bools,n,v=ARRAYS[h]
                while len(b)%8: b.append(0)
                struct.pack_into('<I',b,o+4,len(b)); reset+=1
                b+=struct.pack('<II',n,(1<<n)-1 if v else 0) if bools else struct.pack('<I%di'%n,n,*[v]*n)
    struct.pack_into('<I',b,8,end)
    return bytes(b),f'{where}: {(end-line)//8} entries were not read{", the map among them (it crashed)" if lost else ""}; {reset} arrays reset'
def main():
    a=[x for x in sys.argv[1:] if not x.startswith('--')]; check='--check' in sys.argv
    root=os.path.abspath(a[0] if a else r'D:\LongShot4.0\Bryblee-Complete\Profile\saves\save')
    if not os.path.isdir(root): sys.exit(f'No such folder: {root}')
    if os.name=='nt' and not check:
        t=subprocess.run(['tasklist','/FI','IMAGENAME eq longshot-game.exe'],capture_output=True,text=True).stdout
        if 'longshot-game' in t.lower(): sys.exit('Longshot is running: close it first. Nothing was changed.')
    keep=os.path.join(os.path.dirname(root),'bryblee-backup-'+datetime.datetime.now().strftime('%Y%m%d-%H%M%S')); done=0
    for d,_,files in sorted(os.walk(root)):
        if 'progress.sav' not in files: continue
        p=os.path.join(d,'progress.sav'); old=open(p,'rb').read(); new,why=repair(old); rel=os.path.relpath(p,root)
        print(f'{os.path.basename(d)}: {why}')
        if new is None or check: continue
        k=os.path.join(keep,rel); os.makedirs(os.path.dirname(k),exist_ok=True); shutil.copy2(p,k)
        assert open(k,'rb').read()==old,'the copy is not the same: stopped'
        when=os.stat(p); tmp=p+'.new'
        with open(tmp,'wb') as f: f.write(new)
        assert open(tmp,'rb').read()==new and repair(new)==(None,'fine')
        os.replace(tmp,p); os.utime(p,(when.st_atime,when.st_mtime)); done+=1   # (its time kept: the save list goes by it)
    print(f'{done} saves repaired; as they were: {keep}' if done else 'Nothing was changed.')
if __name__=='__main__': main()
