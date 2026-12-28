#include <math.h>
#include <stdint.h>
/* per triangle: screen xy z, uv, normal; colour buffer float rgba, z buffer */
void rast(int nt,const int*tr,const float*sp,const float*uv,const float*nr,int tw,int th,const uint8_t*tx,int aw,int ah,const uint8_t*ao,float cut,int two,int W,int H,float*zb,float*cb,const float*L,int nl,float amb,const float*mul,float emis){
 for(int t=0;t<nt;t++){const float*a=sp+3*tr[3*t],*b=sp+3*tr[3*t+1],*c=sp+3*tr[3*t+2];
  float ar=(b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1]);if(ar==0)continue;if(!two&&ar>0)continue;
  int x0=floorf(fminf(a[0],fminf(b[0],c[0]))),x1=ceilf(fmaxf(a[0],fmaxf(b[0],c[0]))),y0=floorf(fminf(a[1],fminf(b[1],c[1]))),y1=ceilf(fmaxf(a[1],fmaxf(b[1],c[1])));
  if(x0<0)x0=0;if(y0<0)y0=0;if(x1>=W)x1=W-1;if(y1>=H)y1=H-1;
  for(int y=y0;y<=y1;y++)for(int x=x0;x<=x1;x++){float px=x+.5f,py=y+.5f;float w0=((b[0]-px)*(c[1]-py)-(c[0]-px)*(b[1]-py))/ar,w1=((c[0]-px)*(a[1]-py)-(a[0]-px)*(c[1]-py))/ar,w2=1-w0-w1;if(w0<0||w1<0||w2<0)continue;
   float z=w0*a[2]+w1*b[2]+w2*c[2];int i=y*W+x;if(z<=zb[i])continue;
   const int*q=tr+3*t;float u=w0*uv[2*q[0]]+w1*uv[2*q[1]]+w2*uv[2*q[2]],v=w0*uv[2*q[0]+1]+w1*uv[2*q[1]+1]+w2*uv[2*q[2]+1];
   u-=floorf(u);v-=floorf(v);
   float fx=u*tw-.5f,fy=v*th-.5f;int ix=floorf(fx),iy=floorf(fy);fx-=ix;fy-=iy;float s[4];for(int k=0;k<4;k++){
#define T(X,Y) tx[4*(((Y)+th)%th*tw+((X)+tw)%tw)+k]
    s[k]=((T(ix,iy)*(1-fx)+T(ix+1,iy)*fx)*(1-fy)+(T(ix,iy+1)*(1-fx)+T(ix+1,iy+1)*fx)*fy)/255.f;}
   if(s[3]<cut)continue;float o=1;if(ao){int X=u*aw,Y=v*ah;if(X>=aw)X=aw-1;if(Y>=ah)Y=ah-1;o=ao[4*(Y*aw+X)]/255.f;}
   float n[3];for(int k=0;k<3;k++)n[k]=w0*nr[3*q[0]+k]+w1*nr[3*q[1]+k]+w2*nr[3*q[2]+k];float l=sqrtf(n[0]*n[0]+n[1]*n[1]+n[2]*n[2])+1e-9f;for(int k=0;k<3;k++)n[k]/=l;if(n[2]<0&&two){n[0]=-n[0];n[1]=-n[1];n[2]=-n[2];}
   float d=amb*(.75f+.25f*n[1])*o;for(int k=0;k<nl;k++){float e=n[0]*L[4*k]+n[1]*L[4*k+1]+n[2]*L[4*k+2];if(e>0)d+=e*L[4*k+3]*(.4f+.6f*o);}
   d=d*(1-emis)+emis;zb[i]=z;for(int k=0;k<3;k++){float lin=s[k]*s[k]*mul[k];cb[4*i+k]=lin*d;}cb[4*i+3]=1;}}
}
