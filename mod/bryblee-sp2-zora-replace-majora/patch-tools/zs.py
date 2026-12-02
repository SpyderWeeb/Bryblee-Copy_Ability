# ruff: noqa
# Reference code from a helper VM: compact one-off style, VM-specific paths. Not linted on purpose.
import sys,struct,os,subprocess; sys.path.insert(0,'/tmp/ev')
from evfl import Flow
D=os.path.expanduser('~/mnt/Event/EventFlow')
def load(fn): return subprocess.run(['zstd','-dc','-D','/tmp/w/zs.zsdic',D+'/'+fn+'.bfevfl.zs'],capture_output=True).stdout
def items(f,e):
    b=f.b;o=e['paramoff']
    if not o or o+0x10>len(b): return {}
    try: struct.unpack_from('<I',b,struct.unpack_from('<Q',b,o+8)[0]+4)
    except Exception: return {}
    n=struct.unpack_from('<H',b,o+2)[0]
    names=f.dic_names(struct.unpack_from('<Q',b,o+8)[0]); r={}
    for k in range(n):
        p=struct.unpack_from('<Q',b,o+0x10+8*k)[0]; t=struct.unpack_from('<H',b,p)[0]; v=struct.unpack_from('<Q',b,p+0x10)[0]
        r[names[k]]=(f.str(v) if t==5 and v else struct.unpack_from('<i',b,p+0x10)[0])
    return r
def desc(f,acts,i):
    e=f.event(i)
    if e['type']==0:
        a=acts[e['actor']]; return f"{a['name']}.{a['actions'][e['action']]} {items(f,e).get('MessageId','')}"
    return ['','SW','FORK','JOIN','SUB'][e['type']]+(' '+e['flow']+':'+e['entry'] if e['type']==4 else '')
if __name__=='__main__':
  for fn in sys.argv[1:]:
    raw=load(fn); f=Flow(raw); acts=[f.actor(i) for i in range(f.na)]
    print('==',fn)
    for i in range(f.nev):
        e=f.event(i)
        if e['type']!=1: continue
        a=acts[e['actor']]
        if a['queries'][e['query']]!='EventQueryPlayerIsEquipArmor': continue
        p=items(f,e)
        if p.get('ArmorName')!='Armor_Child_Mask_Zora': continue
        print(i,p,e['cases'])
        for v,t in e['cases']: print('   case',v,'->',t,desc(f,acts,t) if t<f.nev else 'END')
