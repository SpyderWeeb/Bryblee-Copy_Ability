# ruff: noqa
# Reference code from a helper VM: compact one-off style, VM-specific paths. Not linted on purpose.
import sys,os,struct,shutil,subprocess,hashlib,re
sys.path.insert(0,'/tmp/m'); sys.path.insert(0,'/tmp/z')
from msbt2 import *
M=os.environ['HOME']+'/mnt'; OV=M+'/SP2.2A-Bryblee-Mask-Proof'; BK=OV+'/_backup_before_names'
src=open('/tmp/z/zora.py').read(); ns={'struct':struct}; exec(src[src.index('# ---- SARC'):src.index("for p in (T_PACK,T_RSDB,T_RST): shutil.copy(BK")],ns)
sarc,build_sarc=ns['sarc'],ns['build']
def atomic(path,data):
    tmp=os.path.join(os.path.dirname(path),'.tmp_'+os.path.basename(path)); open(tmp,'wb').write(data); os.replace(tmp,path)
def zd(path,dic=None):
    return subprocess.run(['zstd','-dqc']+(['-D',dic] if dic else [])+[path],check=True,capture_output=True).stdout
def zc(data,dic=None):
    open('/tmp/z/_in','wb').write(data)
    subprocess.run(['zstd','-qf','--no-check']+(['-D',dic] if dic else [])+['/tmp/z/_in','-o','/tmp/z/_out'],check=True); return open('/tmp/z/_out','rb').read()
NEW={'Name':b'Bryblee Mask\x00','Caption':b'Wearing it will transform you.\x00',
 'GetCaption':b'Wearing it will transform you.\x00','GetMessage':b'You got the Bryblee Mask!\x00',
 'ShopCaption':b'A mask that transforms\nwhoever wears it.\x00'}
TD=M+'/build--SP2.2A-Bryblee-Mask-Proof-Build/data/texts'
for lang in ('usen','euen'):
    p=f'{TD}/{lang}.product.110.sarc.zs'
    raw=zd(f'{BK}/{lang}.product.110.sarc.zs','/tmp/w/zs.zsdic')      # always start from the original
    files=sarc(raw); assert build_sarc(files)==raw
    mem='ActorMsg/PouchContent.msbt'; e,hdr,secs=parse(files[mem]); d={t:x for t,x in secs}
    L=labels(e,d[b'LBL1']); S=txt_list(e,d[b'TXT2'])
    for k,v in NEW.items(): S[L['Armor_Child_Mask_Zora_'+k]]=v
    for s in secs:
        if s[0]==b'TXT2': s[1]=txt_build(e,S)
    files[mem]=build(e,hdr,secs)
    new=zc(build_sarc(files),'/tmp/w/zs.zsdic'); atomic(p,new); print(lang,'text written',len(new))
for sub,suf in (('Icon',''),('IconSh','_Sh')):
    zp=f'{M}/UI/Tex/{sub}/Armor_Child_Mask_Zora{suf}.bntx.zs'; ap=f'{OV}/romfs/UI/Tex/{sub}/Armor_Child_Mask_Amiibo2{suf}.bntx.zs'
    Z=zd(f'{BK}/Armor_Child_Mask_Zora{suf}.bntx.zs'); A=zd(ap)
    rz=Z.rfind(b'_RLT'); ra=A.rfind(b'_RLT'); assert len(Z)==len(A) and rz==ra and Z[0xff0:0x1000]==A[0xff0:0x1000], (len(Z),len(A),rz,ra)
    new=zc(Z[:0x1000]+A[0x1000:rz]+Z[rz:]); atomic(zp,new); atomic(f'{OV}/romfs/UI/Tex/{sub}/Armor_Child_Mask_Zora{suf}.bntx.zs',new)
    print(sub,'icon written',len(new),'RLT at',hex(rz))
