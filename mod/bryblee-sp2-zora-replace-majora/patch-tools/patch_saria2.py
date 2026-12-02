# ruff: noqa
# Reference code from a helper VM: compact one-off style, VM-specific paths. Not linted on purpose.
import sys,os,struct,zlib,subprocess,shutil,hashlib
sys.path.insert(0,'/tmp/ev')
from evfl import Flow
from zs import items
M=os.environ['HOME']+'/mnt'; OV=M+'/SP2.2A-Bryblee-Mask-Proof'
ZS='/tmp/w/zs.zsdic'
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
ASNAME=os.environ.get('ASNAME','Stagger'); MSG=os.environ.get('MSG','EventFlowMsg/Npc_Hylia_054_Child:Near_05')
assert len(ASNAME)<=17
for e in talks:
    pm=e['paramoff']; n_old=u16(pm+2); odic=u64(pm+8)
    names=f.dic_names(odic); ptrs=[u64(pm+0x10+8*k) for k in range(n_old)]
    it=dict(zip(names,ptrs))
    mp=u64(it['MessageId']+0x10)           # string struct ptr -> points at u16 len
    old_len=u16(mp); region=((2+old_len+1)+7)//8*8
    nm=MSG.encode(); an=ASNAME.encode()
    need=(2+len(nm)+1)+(2+len(an)+1)
    assert need<=region, (need,region)
    buf=bytearray(region)
    struct.pack_into('<H',buf,0,len(nm)); buf[2:2+len(nm)]=nm
    o2=2+len(nm)+1; struct.pack_into('<H',buf,o2,len(an)); buf[o2+2:o2+2+len(an)]=an
    mm[mp:mp+region]=buf
    struct.pack_into('<Q',mm,it['MessageId']+0x10,mp)
    asp=u64(it['ASName']+0x10);
    struct.pack_into('<Q',mm,it['ASName']+0x10,mp+o2)
    print('talk ev',e['i'],'msg at',hex(mp),'asname at',hex(mp+o2))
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
