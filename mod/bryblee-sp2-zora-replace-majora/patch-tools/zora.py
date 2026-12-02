# ruff: noqa
# Reference code from a helper VM: compact one-off style, VM-specific paths. Not linted on purpose.
import sys,os,struct,zlib,subprocess,shutil,hashlib
sys.path.insert(0,'/tmp/z')
from byml import parse,write
M=os.environ['HOME']+'/mnt'
DICT='/tmp/w/pack.zsdic'
OV=M+'/SP2.2A-Bryblee-Mask-Proof'
BK=OV+'/_backup_before_zora'; os.makedirs(BK,exist_ok=True)
T_PACK=M+'/Pack/Actor/Item_Mask_Zora.pack.zs'
T_RSDB=M+'/RSDB/PouchActorInfo.Product.111.rstbl.byml.zs'
T_RST=M+'/Resource/ResourceSizeTable.Product.111.Nin_Ounce_NVN2.rsizetable.zs'
O_PACK=OV+'/romfs/Pack/Actor/Item_Mask_Zora.pack.zs'
O_RSDB=OV+'/romfs/RSDB/PouchActorInfo.Product.111.rstbl.byml.zs'
O_RST=OV+'/romfs/System/Resource/ResourceSizeTable.Product.111.Nin_Ounce_NVN2.rsizetable.zs'

def zd(path,dic=None):
    cmd=['zstd','-dqc']+(['-D',dic] if dic else [])+[path]
    return subprocess.run(cmd,check=True,capture_output=True).stdout
def zc(data,dic=None):
    open('/tmp/z/_in','wb').write(data)
    cmd=['zstd','-qf','--no-check']+(['-D',dic] if dic else [])+['/tmp/z/_in','-o','/tmp/z/_out']
    subprocess.run(cmd,check=True); return open('/tmp/z/_out','rb').read()
# ---- SARC
def sarc(b):
    hs=struct.unpack('<H',b[4:6])[0]; dataoff=struct.unpack('<I',b[12:16])[0]
    cnt=struct.unpack('<H',b[hs+6:hs+8])[0]; nodes=hs+12; snt=nodes+16*cnt+8; out={}
    for i in range(cnt):
        h,attr,s,en=struct.unpack('<IIII',b[nodes+16*i:nodes+16*i+16]); no=(attr&0xFFFF)*4
        out[b[snt+no:b.index(0,snt+no)].decode()]=b[dataoff+s:dataoff+en]
    return out
def hh(n):
    x=0
    for c in n.encode(): x=(x*0x65+c)&0xFFFFFFFF
    return x
def build(files):
    names=sorted(files,key=hh); sfnt=bytearray(); offs=[]
    for n in names:
        offs.append(len(sfnt)); sfnt+=n.encode()+b'\0'
        while len(sfnt)%4: sfnt.append(0)
    cnt=len(names); data_off=0x14+12+16*cnt+8+len(sfnt)
    while data_off%8: data_off+=1
    data=bytearray(); nodes=[]
    for i,n in enumerate(names):
        while len(data)%8: data.append(0)
        s=len(data); data+=files[n]; nodes.append((hh(n),0x01000000|(offs[i]//4),s,len(data)))
    total=data_off+len(data)
    out=bytearray(b'SARC'+struct.pack('<H',0x14)+b'\xff\xfe'+struct.pack('<II',total,data_off)+struct.pack('<HH',0x100,0))
    out+=b'SFAT'+struct.pack('<HHI',12,cnt,0x65)
    for nd in nodes: out+=struct.pack('<IIII',*nd)
    out+=b'SFNT'+struct.pack('<HH',8,0)+sfnt
    while len(out)<data_off: out.append(0)
    out+=data
    return bytes(out)
for p in (T_PACK,T_RSDB,T_RST): shutil.copy(BK+'/'+os.path.basename(p),p)
raw=zd(T_PACK,DICT); files=sarc(raw)
assert build(files)==raw, 'SARC rebuild is not byte-identical'
mem='GameParameter/PlayerEquipmentActor/Item_Mask_Zora.game__actor__PlayerEquipmentActor.bgyml'
d=parse(files[mem]); print('before',d)
def rn(o):
    if isinstance(o,dict): return {k:rn(v) for k,v in o.items()}
    if isinstance(o,list): return [rn(x) for x in o]
    if isinstance(o,str): return o.replace('Armor_Child_Mask_Zora','Armor_Child_Mask_Amiibo2')
    return o
nd=rn(d); print('after ',nd); assert nd!=d
files[mem]=write(nd)
newraw=build(files); assert sarc(newraw)[mem]==files[mem]
newpack=zc(newraw,DICT)
# ---- pouch table
rs=zd(T_RSDB); rows=parse(rs)
row=[r for r in rows if r['__RowId']=='Item_Mask_Zora']; assert len(row)==1
print('pouch before',row[0].get('ChildEquipment'))
row[0]['ChildEquipment']='Work/Actor/Armor_Child_Mask_Amiibo2.engine__actor__ActorParam.gyml'
newrs=write(rows); assert parse(newrs)==rows
newrsz=zc(newrs)
# ---- size table
rst=bytearray(zd(T_RST)); cc=struct.unpack('<I',rst[14:18])[0]
c=zlib.crc32(b'Pack/Actor/Item_Mask_Zora.pack'); hit=None
for i in range(cc):
    o=22+8*i
    if struct.unpack_from('<I',rst,o)[0]==c: hit=o
assert hit; old=struct.unpack_from('<I',rst,hit+4)[0]; new=max(old,len(newraw)+512)
print('size entry',old,'->',new,'(pack',len(newraw),')'); struct.pack_into('<I',rst,hit+4,new)
newrst=zc(bytes(rst))
for p,data in ((T_PACK,newpack),(O_PACK,newpack),(T_RSDB,newrsz),(O_RSDB,newrsz),(T_RST,newrst),(O_RST,newrst)):
    open(p,'wb').write(data); print(p.replace(M,''),hashlib.sha256(data).hexdigest()[:12],len(data))
