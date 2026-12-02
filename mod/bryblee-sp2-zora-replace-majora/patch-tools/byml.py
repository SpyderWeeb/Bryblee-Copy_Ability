# ruff: noqa
# Reference code from a helper VM: compact one-off style, VM-specific paths. Not linted on purpose.
import struct,sys
class S32(int): pass
class U32(int): pass
class F32(float): pass

def parse(b):
    assert b[:2]==b'YB'
    ver=struct.unpack('<H',b[2:4])[0]
    kt,st,root=struct.unpack('<III',b[4:16])
    def table(off):
        t=b[off]; n=int.from_bytes(b[off+1:off+4],'little')
        offs=struct.unpack('<%dI'%(n+1),b[off+4:off+4+4*(n+1)])
        return [b[off+offs[i]:b[off+offs[i]:].index(0)+off+offs[i]].decode() for i in range(n)]
    keys=table(kt) if kt else []
    strs=table(st) if st else []
    def val(t,v):
        if t==0xA0: return strs[v]
        if t in (0xC0,0xC1): return node(v)
        if t==0xD0: return bool(v)
        if t==0xD1: return S32(struct.unpack('<i',struct.pack('<I',v))[0])
        if t==0xD2: return F32(struct.unpack('<f',struct.pack('<I',v))[0])
        if t==0xD3: return U32(v)
        if t==0xD4: return struct.unpack('<q',b[v:v+8])[0]
        if t==0xD5: return struct.unpack('<Q',b[v:v+8])[0]
        if t==0xD6: return struct.unpack('<d',b[v:v+8])[0]
        if t==0xFF: return None
        return ('?%x'%t,v)
    def node(off):
        t=b[off]; n=int.from_bytes(b[off+1:off+4],'little')
        if t==0xC0:
            ts=b[off+4:off+4+n]; base=off+4+((n+3)//4)*4
            return [val(ts[i],struct.unpack('<I',b[base+4*i:base+4*i+4])[0]) for i in range(n)]
        if t==0xC1:
            d={}
            for i in range(n):
                o=off+4+8*i
                k=int.from_bytes(b[o:o+3],'little'); tt=b[o+3]; v=struct.unpack('<I',b[o+4:o+8])[0]
                d[keys[k]]=val(tt,v)
            return d
        raise Exception('root %x'%t)
    return node(root)

def write(root):
    keys=set(); strs=set()
    def walk(n):
        if isinstance(n,dict):
            for k,v in n.items(): keys.add(k); walk(v)
        elif isinstance(n,list):
            for v in n: walk(v)
        elif isinstance(n,str): strs.add(n)
    walk(root)
    K=sorted(keys); S=sorted(strs)
    ki={k:i for i,k in enumerate(K)}; si={s:i for i,s in enumerate(S)}
    def table(items):
        out=bytearray(); out+=bytes([0xC2])+len(items).to_bytes(3,'little')
        body=b''.join(x.encode()+b'\0' for x in items)
        off=4+4*(len(items)+1); offs=[]
        for x in items:
            offs.append(off); off+=len(x.encode())+1
        offs.append(off)
        out+=struct.pack('<%dI'%len(offs),*offs)+body
        while len(out)%4: out+=b'\0'
        return bytes(out)
    kt=table(K); st=table(S)
    buf=bytearray(b'YB'+struct.pack('<H',7)+struct.pack('<III',16,16+len(kt),16+len(kt)+len(st)))
    buf+=kt+st
    def tv(n):
        if isinstance(n,dict): return 0xC1
        if isinstance(n,list): return 0xC0
        if isinstance(n,str): return 0xA0
        if isinstance(n,bool): return 0xD0
        if isinstance(n,S32): return 0xD1
        if isinstance(n,F32): return 0xD2
        if isinstance(n,U32): return 0xD3
        if n is None: return 0xFF
        raise Exception(type(n))
    def emit(n):
        while len(buf)%4: buf.append(0)
        pos=len(buf)
        if isinstance(n,list):
            cnt=len(n); buf.extend(bytes([0xC0])+cnt.to_bytes(3,'little'))
            buf.extend(bytes(tv(x) for x in n))
            while len(buf)%4: buf.append(0)
            base=len(buf); buf.extend(bytes(4*cnt))
            for i,x in enumerate(n):
                struct.pack_into('<I',buf,base+4*i,scalar(x))
        else:
            items=sorted(n.items(),key=lambda kv:ki[kv[0]])
            cnt=len(items); buf.extend(bytes([0xC1])+cnt.to_bytes(3,'little'))
            base=len(buf); buf.extend(bytes(8*cnt))
            for i,(k,x) in enumerate(items):
                buf[base+8*i:base+8*i+3]=ki[k].to_bytes(3,'little'); buf[base+8*i+3]=tv(x)
                struct.pack_into('<I',buf,base+8*i+4,scalar(x))
        return pos
    def scalar(x):
        t=tv(x)
        if t in (0xC0,0xC1): return emit(x)
        if t==0xA0: return si[x]
        if t==0xD0: return int(x)
        if t==0xD1: return struct.unpack('<I',struct.pack('<i',x))[0]
        if t==0xD2: return struct.unpack('<I',struct.pack('<f',x))[0]
        if t==0xD3: return int(x)
        return 0
    r=emit(root)
    struct.pack_into('<I',buf,12,r)
    return bytes(buf)
