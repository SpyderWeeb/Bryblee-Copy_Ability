# BYML v7 read/write (big or little endian) with 64-bit values and binary kept exactly.
import struct
class U64(int): pass
class I64(int): pass
class F64(float): pass
class UInt(int): pass
class Bin(bytes): pass
class Hash32: pass
T_STR,T_BIN,T_ARR,T_DICT,T_BOOL,T_INT,T_FLT,T_UINT,T_I64,T_U64,T_F64,T_NULL=0xa0,0xa1,0xc0,0xc1,0xd0,0xd1,0xd2,0xd3,0xd4,0xd5,0xd6,0xff
def load(b):
    e='<' if b[:2]==b'YB' else '>'
    u16=lambda o: struct.unpack_from(e+'H',b,o)[0]; u32=lambda o: struct.unpack_from(e+'I',b,o)[0]
    def u24(o): x=b[o:o+3]; return int.from_bytes(x,'little' if e=='<' else 'big')
    def tab(o):
        if not o: return []
        n=u24(o+1); return [b[o+u32(o+4+4*i):b.index(b'\0',o+u32(o+4+4*i))].decode('utf-8') for i in range(n)]
    ver=u16(2); keys=tab(u32(4)); strs=tab(u32(8))
    def val(t,v):
        if t==T_STR: return strs[v]
        if t==T_BOOL: return bool(v)
        if t==T_INT: return struct.unpack(e+'i',struct.pack(e+'I',v))[0]
        if t==T_FLT: return struct.unpack(e+'f',struct.pack(e+'I',v))[0]
        if t==T_UINT: return UInt(v)
        if t==T_U64: return U64(struct.unpack_from(e+'Q',b,v)[0])
        if t==T_I64: return I64(struct.unpack_from(e+'q',b,v)[0])
        if t==T_F64: return F64(struct.unpack_from(e+'d',b,v)[0])
        if t==T_BIN: n=u32(v); return Bin(b[v+4:v+4+n])
        if t==T_NULL: return None
        if t in (T_ARR,T_DICT): return node(v)
        raise ValueError('type %x'%t)
    def node(o):
        t=b[o]; n=u24(o+1)
        if t==T_ARR:
            ty=b[o+4:o+4+n]; base=o+4+((n+3)&~3); return [val(ty[i],u32(base+4*i)) for i in range(n)]
        if t==T_DICT:
            d={}
            for i in range(n):
                p=o+4+8*i; k=u24(p) if e=='<' else int.from_bytes(b[p:p+3],'big'); d[keys[k]]=val(b[p+3],u32(p+4))
            return d
        raise ValueError('node %x at %x'%(t,o))
    return node(u32(12)), e, ver
def dump(root,e='>',ver=7,dedup=True):
    keys=set(); strs=set()
    def walk(x):
        if isinstance(x,dict):
            for k,v in x.items(): keys.add(k); walk(v)
        elif isinstance(x,list):
            for v in x: walk(v)
        elif isinstance(x,str): strs.add(x)
    walk(root); keys=sorted(keys,key=lambda s:s.encode()); strs=sorted(strs,key=lambda s:s.encode())
    ki={k:i for i,k in enumerate(keys)}; si={s:i for i,s in enumerate(strs)}
    out=bytearray(16)
    def p32(v): return struct.pack(e+'I',v)
    def p24(v): return v.to_bytes(3,'little' if e=='<' else 'big')
    def align(n=4):
        while len(out)%n: out.append(0)
    def table(lst):
        if not lst: return 0
        align(); start=len(out); n=len(lst)
        out.extend(bytes([0xc2])+p24(n)); offs_pos=len(out); out.extend(b'\0'*4*(n+1))
        for i,s in enumerate(lst):
            out[offs_pos+4*i:offs_pos+4*i+4]=p32(len(out)-start); out.extend(s.encode()+b'\0')
        out[offs_pos+4*n:offs_pos+4*n+4]=p32(len(out)-start); return start
    ko=table(keys); so=table(strs)
    def typ(v):
        if isinstance(v,bool): return T_BOOL
        if isinstance(v,U64): return T_U64
        if isinstance(v,I64): return T_I64
        if isinstance(v,F64): return T_F64
        if isinstance(v,UInt): return T_UINT
        if isinstance(v,int): return T_INT
        if isinstance(v,float): return T_FLT
        if isinstance(v,Bin): return T_BIN
        if isinstance(v,str): return T_STR
        if isinstance(v,list): return T_ARR
        if isinstance(v,dict): return T_DICT
        if v is None: return T_NULL
        raise TypeError(type(v))
    def inline(v,t):
        if t==T_STR: return si[v]
        if t==T_BOOL: return int(v)
        if t==T_INT: return struct.unpack(e+'I',struct.pack(e+'i',v))[0]
        if t==T_FLT: return struct.unpack(e+'I',struct.pack(e+'f',v))[0]
        if t==T_UINT: return int(v)
        if t==T_NULL: return 0
        return None
    cache={}
    def key(v):
        if isinstance(v,dict): return ('d',tuple((k,type(x).__name__,key(x)) for k,x in v.items()))
        if isinstance(v,list): return ('l',tuple((type(x).__name__,key(x)) for x in v))
        return (type(v).__name__,v)
    def write(x):  # returns offset of container
        if dedup:
            kk=key(x)
            if kk in cache: return cache[kk]
        align(); start=len(out)
        if dedup: cache[kk]=start
        if isinstance(x,list):
            items=x; ty=[typ(v) for v in items]
            out.extend(bytes([T_ARR])+p24(len(items))+bytes(ty)); align(); slots=len(out); out.extend(b'\0'*4*len(items))
            pairs=[(slots+4*i,v,t) for i,(v,t) in enumerate(zip(items,ty))]
        else:
            items=sorted(x.items(),key=lambda kv:ki[kv[0]])
            out.extend(bytes([T_DICT])+p24(len(items))); slots=len(out)
            pairs=[]
            for i,(k,v) in enumerate(items):
                t=typ(v); out.extend(p24(ki[k])+bytes([t])+b'\0\0\0\0'); pairs.append((slots+8*i+4,v,t))
        for pos,v,t in pairs:
            iv=inline(v,t)
            if iv is None:
                if t in (T_ARR,T_DICT): off=write(v)
                elif t in (T_U64,T_I64,T_F64):
                    kk=('v',t,v)
                    if dedup and kk in cache: off=cache[kk]
                    else:
                        align(4); off=len(out); cache[kk]=off
                        out.extend(struct.pack(e+{T_U64:'Q',T_I64:'q',T_F64:'d'}[t],v))
                elif t==T_BIN: align(4); off=len(out); out.extend(p32(len(v))+bytes(v))
                iv=off
            out[pos:pos+4]=p32(iv)
        return start
    if dedup:  # Nintendo layout: every 64-bit leaf first, in depth-first order, then containers
        def leaves(x):
            items=x.values() if isinstance(x,dict) else x
            if isinstance(x,dict): items=[v for k,v in sorted(x.items(),key=lambda kv:ki[kv[0]])]
            for v in items:
                t=typ(v)
                if t in (T_U64,T_I64,T_F64):
                    kk=('v',t,v)
                    if kk not in cache:
                        align(4); cache[kk]=len(out); out.extend(struct.pack(e+{T_U64:'Q',T_I64:'q',T_F64:'d'}[t],v))
                elif t in (T_ARR,T_DICT): leaves(v)
        leaves(root)
    root_off=write(root)
    hdr=(b'YB' if e=='<' else b'BY')+struct.pack(e+'H',ver)+p32(ko)+p32(so)+p32(root_off)
    out[0:16]=hdr; return bytes(out)
