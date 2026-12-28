"""Bryblee v0.14.0: byml2's reader for the files that also hold hash-keyed maps (node 0x20: u32 key and value pairs, then the
values' types), such as a creature's ControllerSetParam. load(bytes) -> the data, a map's keys as whole numbers. Read only."""
import os,re
for d in (os.path.dirname(os.path.abspath(__file__))+'/../../from-3.0/work/Souls-staging/tools',):
    p=os.path.join(os.path.expanduser('~'),d,'byml2.py')
    if os.path.exists(p): break
s=open(p).read()
s=s.replace("if t in (T_ARR,T_DICT): return node(v)","if t in (T_ARR,T_DICT,0x20): return node(v)")
s=s.replace("        raise ValueError('node %x at %x'%(t,o))","""        if t==0x20: return {u32(o+4+8*i):val(b[o+4+8*n+i],u32(o+8+8*i)) for i in range(n)}
        raise ValueError('node %x at %x'%(t,o))""")
assert '0x20: return {' in s; ns={}; exec(compile(s,p,'exec'),ns)
def load(b): return ns['load'](b)[0]
