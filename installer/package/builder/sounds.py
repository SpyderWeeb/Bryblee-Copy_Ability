"""The creatures' own sounds, taken from the player's game: each is one of the game's waves (in Sound/Resource/<archive>
.bars.zs, a long one whole in Sound/Resource/Stream), unpacked from DSP-ADPCM to a plain WAV file."""
import io,struct,wave,array
from gamefiles import BuildError
u16=lambda b,o:struct.unpack_from('<H',b,o)[0]; u32=lambda b,o:struct.unpack_from('<I',b,o)[0]
def decode(w,what):
    if w[:4]!=b'BWAV' or u16(w,0xe)!=1 or u16(w,0x10)!=1: raise BuildError(f'{what}: not a one-channel wave of the game\'s kind')
    rate,n=u32(w,0x14),u32(w,0x18); co=struct.unpack_from('<16h',w,0x20); data=w[u32(w,0x44):]; h1=h2=0; o=array.array('h'); add=o.append; nib=[x if x<8 else x-16 for x in range(16)]
    for i in range(0,len(data)-7,8):
        if len(o)>=n: break
        ps=data[i]; c1=co[2*(ps>>4)]; c2=co[2*(ps>>4)+1]; sc=(1<<(ps&15))<<11
        for b in data[i+1:i+8]:
            s=(nib[b>>4]*sc+1024+c1*h1+c2*h2)>>11; s=-32768 if s<-32768 else 32767 if s>32767 else s; add(s); h2=h1; h1=s
            s=(nib[b&15]*sc+1024+c1*h1+c2*h2)>>11; s=-32768 if s<-32768 else 32767 if s>32767 else s; add(s); h2=h1; h1=s
    del o[n:]
    if not len(o) or n-len(o)>=14: raise BuildError(f'{what}: cut short')
    import sys
    if sys.byteorder=='big': o.byteswap()
    f=io.BytesIO()
    with wave.open(f,'wb') as v: v.setnchannels(1); v.setsampwidth(2); v.setframerate(rate); v.writeframes(o.tobytes())
    return f.getvalue()
def archive(b):
    """The waves of one archive: {name: wave}."""
    n=len(b); cnt=u32(b,0xc); at=0x10+4*cnt; offs=[(u32(b,at+8*i),u32(b,at+8*i+4)) for i in range(cnt)]
    al=sorted({o for p in offs for o in p if o!=0xffffffff})+[n]; end=dict(zip(al,al[1:])); out={}
    import re
    for a,w in offs:
        if w==0xffffffff: continue
        names=re.findall(rb'[A-Za-z0-9_.\-]{4,}',b[a+4:end[a]])
        if names: out[names[-1].decode()]=b[w:end[w]]
    return out
