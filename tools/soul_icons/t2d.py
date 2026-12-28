import ctypes as C,os,struct,io,numpy as np
from PIL import Image
L=C.CDLL('/tmp/astcd.so'); BAD=[0,0]
def decode_astc(d,w,h,bw,bh):
    o=C.create_string_buffer(w*h*4); b=L.astc(d,w//bw,h//bh,bw,bh,o); BAD[0]+=b; BAD[1]+=(w//bw)*(h//bh)
    return np.frombuffer(o.raw,np.uint8).reshape(-1,4)[:,[2,1,0,3]].tobytes()
def _dds(d,w,h,dx):
    hd=b'DDS '+struct.pack('<7I',124,0x81007,h,w,len(d),0,1)+b'\0'*44+struct.pack('<2I4s5I',32,4,b'DX10',0,0,0,0,0)+struct.pack('<5I',0x1000,0,0,0,0)+struct.pack('<5I',dx,3,0,1,0)
    im=Image.open(io.BytesIO(hd+d)); im.load()
    a=np.asarray(im.convert('RGBA') if im.mode!='L' else Image.merge('RGBA',(im,Image.new('L',im.size),Image.new('L',im.size),Image.new('L',im.size,255))))
    return a[:,:,[2,1,0,3]].tobytes()
decode_bc1=lambda d,w,h:_dds(d,w,h,71); decode_bc3=lambda d,w,h:_dds(d,w,h,77); decode_bc4=lambda d,w,h:_dds(d,w,h,80); decode_bc5=lambda d,w,h:_dds(d,w,h,83); decode_bc7=lambda d,w,h:_dds(d,w,h,98)
