# ruff: noqa
# Reference code from a helper VM: compact one-off style, VM-specific paths. Not linted on purpose.
import struct
def parse(b):
    assert b[:8]==b'MsgStdBn'
    e='<' if b[8:10]==b'\xff\xfe' else '>'
    n=struct.unpack(e+'H',b[14:16])[0]; off=0x20; secs=[]
    for _ in range(n):
        tag=b[off:off+4]; size=struct.unpack(e+'I',b[off+4:off+8])[0]
        secs.append([tag,b[off+16:off+16+size]]); off+=16+((size+15)//16)*16
    return e,b[:0x20],secs
def build(e,hdr,secs):
    out=bytearray()
    for tag,data in secs:
        out+=tag+struct.pack(e+'I',len(data))+bytes(8)+data
        while len(out)%16: out.append(0xAB)
    h=bytearray(hdr); struct.pack_into(e+'I',h,0x12,0x20+len(out))
    return bytes(h)+bytes(out)
def txt_list(e,txt):
    n=struct.unpack(e+'I',txt[:4])[0]; offs=list(struct.unpack(e+'%dI'%n,txt[4:4+4*n]))+[len(txt)]
    return [txt[offs[i]:offs[i+1]] for i in range(n)]
def txt_build(e,strs):
    n=len(strs); off=4+4*n; offs=[]
    for s in strs: offs.append(off); off+=len(s)
    return struct.pack(e+'I',n)+struct.pack(e+'%dI'%n,*offs)+b''.join(strs)
def labels(e,lbl):
    n=struct.unpack(e+'I',lbl[:4])[0]; out={}
    for i in range(n):
        cnt,off=struct.unpack(e+'II',lbl[4+8*i:12+8*i]); p=off
        for _ in range(cnt):
            l=lbl[p]; out[lbl[p+1:p+1+l].decode()]=struct.unpack(e+'I',lbl[p+1+l:p+5+l])[0]; p+=5+l
    return out
