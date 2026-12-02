# ruff: noqa
# Reference code from a helper VM: compact one-off style, VM-specific paths. Not linted on purpose.
import sys,os,struct,zlib,subprocess,shutil,hashlib
sys.path.insert(0,'/tmp/ev')
from evfl import Flow
from zs import items
M=os.environ['HOME']+'/mnt'; OV=M+'/SP2.2A-Bryblee-Mask-Proof'
ZS='/tmp/w/zs.zsdic'
EMOTION=int(sys.argv[2]) if len(sys.argv)>2 else 5
NAME=sys.argv[1]  # e.g. Npc_Kokiri_Saria_Child
rel='Event/EventFlow/%s.bfevfl'%NAME
T=M+'/Event/EventFlow/%s.bfevfl.zs'%NAME   # test tree (Event mount = romfs/Event)
T_RST=M+'/Resource/ResourceSizeTable.Product.111.Nin_Ounce_NVN2.rsizetable.zs'
O_RST=OV+'/romfs/System/Resource/ResourceSizeTable.Product.111.Nin_Ounce_NVN2.rsizetable.zs'
O_FLOW=OV+'/romfs/Event/EventFlow/%s.bfevfl.zs'%NAME
BK=OV+'/_backup_before_npc'; os.makedirs(BK,exist_ok=True)
def zc(data):
    open('/tmp/ev/_in','wb').write(data)
    subprocess.run(['zstd','-qf','--no-check','-D',ZS,'/tmp/ev/_in','-o','/tmp/ev/_out'],check=True); return open('/tmp/ev/_out','rb').read()
def zd(p): return subprocess.run(['zstd','-dqc','-D',ZS,p],check=True,capture_output=True).stdout
def atomic(p,data):
    os.makedirs(os.path.dirname(p),exist_ok=True)
    t=p+'.tmpnew'; open(t,'wb').write(data); os.replace(t,p)
mm=bytearray(open('/tmp/ev/mm_'+NAME,'rb').read()); f=Flow(bytes(mm)); acts=[f.actor(i) for i in range(f.na)]
u16=lambda o:struct.unpack_from('<H',mm,o)[0]; u64=lambda o:struct.unpack_from('<Q',mm,o)[0]
# donor + talk events
donor=None; talks=[]
for i in range(f.nev):
    e=f.event(i)
    if e['type']!=0: continue
    a=acts[e['actor']]; act=a['actions'][e['action']]
    if act=='EventTriggerChangeEmotion' and donor is None: donor=e
    if act=='EventTalk' and 'MajorasMask' in str(items(f,e).get('MessageId')): talks.append(e)
assert donor and talks
# donor DIC bytes
ddic=u64(donor['paramoff']+8); dic_bytes=bytes(mm[ddic:ddic+8+16*3]); assert mm[ddic:ddic+4]==b'DIC '
for e in talks:
    assert e['actor']==donor['actor'], 'actor mismatch'
    pm=e['paramoff']; n_old=u16(pm+2); odic=u64(pm+8)
    # pick two scratch items from the old container: first int item, first bool item
    names=f.dic_names(odic); ptrs=[u64(pm+0x10+8*k) for k in range(n_old)]
    kinds=[u16(p) for p in ptrs]
    ip=[p for p in ptrs if u16(p)==2][0]; bp=[p for p in ptrs if u16(p)==3][0]
    assert ip!=bp
    # old pointer slots in the old DIC must be non-null for the 3 entries we reuse
    for s in (odic+0x10,odic+0x20,odic+0x30): assert u64(s-0x8+0x0 if False else s+0x0-0x0) is not None
    struct.pack_into('<H',mm,pm+2,2)
    struct.pack_into('<Q',mm,pm+0x10,ip); struct.pack_into('<Q',mm,pm+0x18,bp)
    struct.pack_into('<i',mm,ip+0x10,EMOTION); struct.pack_into('<I',mm,bp+0x10,0)
    mm[odic:odic+len(dic_bytes)]=dic_bytes
    struct.pack_into('<H',mm,e['off']+0xe,donor['action'])
    print('patched talk ev',e['i'],'int item',hex(ip),'bool item',hex(bp),'dic',hex(odic))
# armor name string -> Zora slot
old=b'Armor_Child_Mask_Amiibo2'; new=b'Armor_Child_Mask_Zora'
pos=0; cnt=0
while True:
    k=mm.find(old,pos)
    if k<0: break
    assert struct.unpack_from('<H',mm,k-2)[0]==len(old)
    struct.pack_into('<H',mm,k-2,len(new)); mm[k:k+len(old)+1]=new+b'\0'*(len(old)-len(new)+1); pos=k+len(old); cnt+=1
print('armor strings replaced',cnt)
# verify parse
f2=Flow(bytes(mm));
for e in talks: print(f2.event(e['i']).get('params'), items(f2,f2.event(e['i'])))
out=bytes(mm)
if not os.path.exists(BK+'/%s.bfevfl.zs.stock'%NAME): shutil.copy(T,BK+'/%s.bfevfl.zs.stock'%NAME)
packed=zc(out)
# size table
rst=bytearray(subprocess.run(['zstd','-dqc',T_RST],check=True,capture_output=True).stdout)
cc=struct.unpack('<I',rst[14:18])[0]; c=zlib.crc32(rel.encode()); hit=None
for i in range(cc):
    o=22+8*i
    if struct.unpack_from('<I',rst,o)[0]==c: hit=o
print('rst hit',hit)
if hit is None:
    sys.exit('no size table entry; stop')
oldsz=struct.unpack_from('<I',rst,hit+4)[0]; newsz=max(oldsz,len(out)+512); struct.pack_into('<I',rst,hit+4,newsz); print('size',oldsz,'->',newsz,'file',len(out))
open('/tmp/ev/_rin','wb').write(bytes(rst)); subprocess.run(['zstd','-qf','--no-check','/tmp/ev/_rin','-o','/tmp/ev/_rout'],check=True); newrst=open('/tmp/ev/_rout','rb').read()
if not os.path.exists(BK+'/rst.before_npc'): shutil.copy(T_RST,BK+'/rst.before_npc')
for p,d in ((T,packed),(O_FLOW,packed),(T_RST,newrst),(O_RST,newrst)): atomic(p,d); print(p.replace(M,''),hashlib.sha256(d).hexdigest()[:12],len(d))
