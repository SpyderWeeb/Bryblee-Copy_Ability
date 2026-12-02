# ruff: noqa
# Reference code from a helper VM: compact one-off style, VM-specific paths. Not linted on purpose.
import sys,os,struct,zlib,subprocess,shutil,hashlib
sys.path.insert(0,'/tmp/z')
src=open('/tmp/z/zora.py').read()
head=src.split("for p in (T_PACK,T_RSDB,T_RST): shutil")[0]
exec(head.replace("BK=OV+'/_backup_before_zora'; os.makedirs(BK,exist_ok=True)","BK=OV+'/_backup_before_zora2'; os.makedirs(BK,exist_ok=True)"))
# redefine helpers from zora.py (zd/zc/sarc/build) - exec'd in head already
EQ=M+'/Pack/Actor/Armor_Child_Mask_Zora.pack.zs'; O_EQ=OV+'/romfs/Pack/Actor/Armor_Child_Mask_Zora.pack.zs'
AI=M+'/RSDB/ActorInfo.Product.111.rstbl.byml.zs'; O_AI=OV+'/romfs/RSDB/ActorInfo.Product.111.rstbl.byml.zs'
for p in (EQ,AI,T_RST): shutil.copy(p,BK+'/'+os.path.basename(p))
raw=zd(EQ,DICT); files=sarc(raw); assert build(files)==raw
mem='Component/ModelInfo/Item_Mask_Zora.engine__component__ModelInfo.bgyml'
d=parse(files[mem]); nd={k:'Armor_Child_Mask_Amiibo2' for k in d}; print(d,'->',nd)
files[mem]=write(nd); newraw=build(files); newpack=zc(newraw,DICT)
rows=parse(zd(AI)); R={r['__RowId']:r for r in rows}
z=R['Armor_Child_Mask_Zora']; a=R['Armor_Child_Mask_Amiibo2']
for k in ('ModelProjectName','FmdbName','ModelAabbMin','ModelAabbMax'):
    print(k,z.get(k),'->',a.get(k)); z[k]=a[k]
newai=zc(write(rows)); assert parse(write(rows))==rows
rst=bytearray(zd(T_RST)); cc=struct.unpack('<I',rst[14:18])[0]
c=zlib.crc32(b'Pack/Actor/Armor_Child_Mask_Zora.pack'); hit=None
for i in range(cc):
    o=22+8*i
    if struct.unpack_from('<I',rst,o)[0]==c: hit=o
assert hit; old=struct.unpack_from('<I',rst,hit+4)[0]; new=max(old,len(newraw)+512); print('size',old,'->',new,len(newraw)); struct.pack_into('<I',rst,hit+4,new)
newrst=zc(bytes(rst))
for p,data in ((EQ,newpack),(O_EQ,newpack),(AI,newai),(O_AI,newai),(T_RST,newrst),(O_RST,newrst)):
    open(p,'wb').write(data); print(p.replace(M,''),hashlib.sha256(data).hexdigest()[:12],len(data))
