#include <stdint.h>
#include <string.h>
typedef uint8_t u8; typedef uint32_t u32;
static u32 rb(const u8*b,int at,int n){u32 v=0;for(int i=0;i<n;i++)v|=(u32)((b[(at+i)>>3]>>((at+i)&7))&1)<<i;return v;}
/* levels: kind 0 bits,1 trit,2 quint ; bits */
static const struct{int lv;u8 k,b;}Q[]={{2,0,1},{3,1,0},{4,0,2},{5,2,0},{6,1,1},{8,0,3},{10,2,1},{12,1,2},{16,0,4},{20,2,2},{24,1,3},{32,0,5},{40,2,3},{48,1,4},{64,0,6},{80,2,4},{96,1,5},{128,0,7},{160,2,5},{192,1,6},{256,0,8}};
static int isebits(int n,int q){int r=n*Q[q].b;if(Q[q].k==1)r+=(8*n+4)/5;if(Q[q].k==2)r+=(7*n+2)/3;return r;}
static void trits(u32 T,int*t){int C;
#define B(i) ((T>>(i))&1)
 if(((T>>2)&7)==7){C=(((T>>5)&7)<<2)|(T&3);t[4]=t[3]=2;}else{C=T&31;if(((T>>5)&3)==3){t[4]=2;t[3]=B(7);}else{t[4]=B(7);t[3]=(T>>5)&3;}}
 if((C&3)==3){t[2]=2;t[1]=(C>>4)&1;int c3=(C>>3)&1,c2=(C>>2)&1;t[0]=(c3<<1)|(c2&~c3&1);}
 else if(((C>>2)&3)==3){t[2]=2;t[1]=2;t[0]=C&3;}
 else{t[2]=(C>>4)&1;t[1]=(C>>2)&3;int c1=(C>>1)&1,c0=C&1;t[0]=(c1<<1)|(c0&~c1&1);}
#undef B
}
static void quints(u32 q,int*t){
 if(((q>>1)&3)==3&&((q>>5)&3)==0){int q0=q&1,q3=(q>>3)&1,q4=(q>>4)&1;t[2]=(q0<<2)|((q4&~q0&1)<<1)|(q3&~q0&1);t[1]=t[0]=4;return;}
 int C;if(((q>>1)&3)==3){t[2]=4;C=(((q>>3)&3)<<3)|((~(q>>5)&3)<<1)|(q&1);}else{t[2]=(q>>5)&3;C=q&31;}
 if((C&7)==5){t[1]=4;t[0]=(C>>3)&3;}else{t[1]=(C>>3)&3;t[0]=C&7;}
}
static void ise(const u8*b,int at,int n,int q,int*D,int*M){int k=Q[q].k,m=Q[q].b;
 if(!k){for(int i=0;i<n;i++){M[i]=rb(b,at,m);at+=m;D[i]=0;}return;}
 int per=k==1?5:3,end=at+isebits(n,q);
 static const int tb[5]={2,2,1,2,1},qb[3]={3,2,2};
 for(int i=0;i<n;i+=per){u32 T=0;int s=0;int mm[5]={0};for(int j=0;j<per;j++){int l=k==1?tb[j]:qb[j];
   for(int z=0;z<m;z++){if(at<end)mm[j]|=rb(b,at,1)<<z;at++;}
   for(int z=0;z<l;z++){if(at<end)T|=rb(b,at,1)<<s;at++;s++;}}
  int t[5];if(k==1)trits(T,t);else quints(T,t);
  for(int j=0;j<per&&i+j<n;j++){D[i+j]=t[j];M[i+j]=mm[j];}}
}
static int ucol(int q,int d,int m){int k=Q[q].k,n=Q[q].b;if(!k){int v=0,s=8;while(s>0){s-=n;v|=s>=0?m<<s:m>>-s;}return v&255;}
 int A=(m&1)?0x1ff:0,x=m>>1,Bv=0,C=0;
 int b=x&1,cb=x&3,dcb=x&7,edcb=x&15,f=x&31;
 if(k==1)switch(n){case 1:C=204;break;case 2:C=93;Bv=b*0x116;break;case 3:C=44;Bv=(cb<<7)|(cb<<2)|cb;break;case 4:C=22;Bv=(dcb<<6)|dcb;break;case 5:C=11;Bv=(edcb<<5)|(edcb>>2);break;case 6:C=5;Bv=(f<<4)|(f>>4);break;}
 else switch(n){case 1:C=113;break;case 2:C=54;Bv=b*0x10c;break;case 3:C=26;Bv=(cb<<7)|(cb<<1)|(cb>>1);break;case 4:C=13;Bv=(dcb<<6)|(dcb>>1);break;case 5:C=6;Bv=(edcb<<5)|(edcb>>3);break;}
 int T=d*C+Bv;T^=A;return (A&0x80)|(T>>2);}
static int uwt(int q,int d,int m){int k=Q[q].k,n=Q[q].b,v;if(!k){v=0;int s=6;while(s>0){s-=n;v|=s>=0?m<<s:m>>-s;}v&=63;}
 else if(n==0){static const int t3[3]={0,32,63},t5[5]={0,16,32,47,63};v=k==1?t3[d]:t5[d];}
 else{int A=(m&1)?0x7f:0,x=m>>1,Bv=0,C=0;if(k==1){if(n==1)C=50;if(n==2){C=23;Bv=(x&1)*0x45;}if(n==3){C=11;Bv=((x&3)<<5)|(x&3);}}else{if(n==1)C=28;if(n==2){C=13;Bv=(x&1)*0x42;}}
  int T=d*C+Bv;T^=A;v=(A&0x20)|(T>>2);}
 return v>32?v+1:v;}
static u32 h52(u32 p){p^=p>>15;p-=p<<17;p+=p<<7;p+=p<<4;p^=p>>5;p+=p<<16;p^=p>>7;p^=p>>3;p^=p<<6;p^=p>>17;return p;}
static int part(int seed,int x,int y,int n,int small){if(small){x<<=1;y<<=1;}seed+=(n-1)*1024;u32 r=h52(seed);
 int s[12];s[0]=r&15;s[1]=(r>>4)&15;s[2]=(r>>8)&15;s[3]=(r>>12)&15;s[4]=(r>>16)&15;s[5]=(r>>20)&15;s[6]=(r>>24)&15;s[7]=(r>>28)&15;s[8]=(r>>18)&15;s[9]=(r>>22)&15;s[10]=(r>>26)&15;s[11]=((r>>30)|(r<<2))&15;
 for(int i=0;i<12;i++)s[i]*=s[i];int a,b;if(seed&1){a=(seed&2)?4:5;b=n==3?6:5;}else{a=n==3?6:5;b=(seed&2)?4:5;}
 int sh3=(seed&0x10)?a:b;for(int i=0;i<8;i++)s[i]>>=(i&1)?b:a;for(int i=8;i<12;i++)s[i]>>=sh3;
 int A=s[0]*x+s[1]*y+(r>>14),Bb=s[2]*x+s[3]*y+(r>>10),C=s[4]*x+s[5]*y+(r>>6),Dd=s[6]*x+s[7]*y+(r>>2);A&=63;Bb&=63;C&=63;Dd&=63;if(n<4)Dd=0;if(n<3)C=0;
 if(A>=Bb&&A>=C&&A>=Dd)return 0;if(Bb>=C&&Bb>=Dd)return 1;if(C>=Dd)return 2;return 3;}
static int cl(int v){return v<0?0:v>255?255:v;}
static void bts(int*a,int*b){*b>>=1;*b|=*a&0x80;*a>>=1;*a&=0x3f;if(*a&0x20)*a-=0x40;}
static void bc(int*o,int r,int g,int b,int a){o[0]=(r+b)>>1;o[1]=(g+b)>>1;o[2]=b;o[3]=a;}
static void st(int*o,int r,int g,int b,int a){o[0]=r;o[1]=g;o[2]=b;o[3]=a;}
static int ends(int m,int*v,int*e0,int*e1){
 switch(m){case 0:st(e0,v[0],v[0],v[0],255);st(e1,v[1],v[1],v[1],255);break;
 case 1:{int l=(v[0]>>2)|(v[1]&0xc0),h=l+(v[1]&0x3f);if(h>255)h=255;st(e0,l,l,l,255);st(e1,h,h,h,255);break;}
 case 4:st(e0,v[0],v[0],v[0],v[2]);st(e1,v[1],v[1],v[1],v[3]);break;
 case 5:bts(&v[1],&v[0]);bts(&v[3],&v[2]);st(e0,v[0],v[0],v[0],v[2]);{int h=v[0]+v[1];st(e1,h,h,h,v[2]+v[3]);}break;
 case 6:st(e0,(v[0]*v[3])>>8,(v[1]*v[3])>>8,(v[2]*v[3])>>8,255);st(e1,v[0],v[1],v[2],255);break;
 case 10:st(e0,(v[0]*v[3])>>8,(v[1]*v[3])>>8,(v[2]*v[3])>>8,v[4]);st(e1,v[0],v[1],v[2],v[5]);break;
 case 8:case 12:{int a0=m==12?v[6]:255,a1=m==12?v[7]:255;if(v[1]+v[3]+v[5]>=v[0]+v[2]+v[4]){st(e0,v[0],v[2],v[4],a0);st(e1,v[1],v[3],v[5],a1);}else{bc(e0,v[1],v[3],v[5],a1);bc(e1,v[0],v[2],v[4],a0);}break;}
 case 9:case 13:{bts(&v[1],&v[0]);bts(&v[3],&v[2]);bts(&v[5],&v[4]);int a0=255,a1=255;if(m==13){bts(&v[7],&v[6]);a0=v[6];a1=v[6]+v[7];}
  if(v[1]+v[3]+v[5]>=0){st(e0,v[0],v[2],v[4],a0);st(e1,v[0]+v[1],v[2]+v[3],v[4]+v[5],a1);}else{bc(e0,v[0]+v[1],v[2]+v[3],v[4]+v[5],a1);bc(e1,v[0],v[2],v[4],a0);}break;}
 default:return 0;}
 for(int i=0;i<4;i++){e0[i]=cl(e0[i]);e1[i]=cl(e1[i]);}return 1;}
static int block(const u8*b,int bw,int bh,u8*o){ /* o: bw*bh*4 */
 int n=bw*bh;for(int i=0;i<n;i++){o[4*i]=255;o[4*i+1]=0;o[4*i+2]=255;o[4*i+3]=255;}
 int mode=rb(b,0,11);
 if((mode&0x1ff)==0x1fc){for(int i=0;i<n;i++)for(int c=0;c<4;c++)o[4*i+c]=b[8+2*c+1];return 1;}
 int r,w,h,dual=(mode>>10)&1,hp=(mode>>9)&1,a=(mode>>5)&3,bb=(mode>>7)&3;
 if(mode&3){r=((mode>>4)&1)|((mode&3)<<1);switch((mode>>2)&3){case 0:w=bb+4;h=a+2;break;case 1:w=bb+8;h=a+2;break;case 2:w=a+2;h=bb+8;break;default:if(mode&0x100){w=(bb&1)+2;h=a+2;}else{w=a+2;h=(bb&1)+6;}}}
 else{r=((mode>>4)&1)|(((mode>>2)&3)<<1);switch(bb){case 0:w=12;h=a+2;break;case 1:w=a+2;h=12;break;case 2:w=a+6;h=((mode>>9)&3)+6;dual=hp=0;break;default:if(a==0){w=6;h=10;}else if(a==1){w=10;h=6;}else return 0;}}
 if(r<2||w>bw||h>bh)return 0;int wq=r-2+(hp?6:0);
 int nw=w*h*(dual?2:1),wb=isebits(nw,wq);if(nw>64||wb<24||wb>96)return 0;
 int np=rb(b,11,2)+1,cem[4],cs,ex=0;if(np==4&&dual)return 0;
 if(np==1){cem[0]=rb(b,13,4);cs=17;}else{int sel=rb(b,23,2);cs=29;if(!sel){for(int i=0;i<np;i++)cem[i]=rb(b,25,4);}else{ex=3*np-4;u32 v=rb(b,25,4)|(rb(b,128-wb-ex,ex)<<4);for(int i=0;i<np;i++){int c=(v>>i)&1,m=(v>>(np+2*i))&3;cem[i]=((sel-1+c)<<2)|m;}}}
 int pi=np>1?(int)rb(b,13,10):0,below=128-wb-ex,ccs=-1;if(dual){below-=2;ccs=rb(b,below,2);}
 int nc=0;for(int i=0;i<np;i++)nc+=((cem[i]>>2)+1)*2;if(nc>18)return 0;
 int av=below-cs,cq=-1;for(int q=20;q>=4;q--)if(isebits(nc,q)<=av){cq=q;break;}if(cq<0)return 0;
 int D[64],M[64],cv[18],wt[2][64];ise(b,cs,nc,cq,D,M);for(int i=0;i<nc;i++)cv[i]=ucol(cq,D[i],M[i]);
 u8 rv[16];for(int i=0;i<16;i++){u8 x=b[15-i];x=(x>>4)|(x<<4);x=((x>>2)&0x33)|((x&0x33)<<2);x=((x>>1)&0x55)|((x&0x55)<<1);rv[i]=x;}
 ise(rv,0,nw,wq,D,M);for(int i=0;i<nw;i++){int v=uwt(wq,D[i],M[i]);if(dual)wt[i&1][i>>1]=v;else wt[0][i]=v;}
 int e[4][2][4],at=0;for(int i=0;i<np;i++){int t[8];int k=((cem[i]>>2)+1)*2;for(int j=0;j<k;j++)t[j]=cv[at+j];at+=k;if(!ends(cem[i],t,e[i][0],e[i][1]))return 0;}
 int ds=(1024+bw/2)/(bw-1),dt=(1024+bh/2)/(bh-1);
 for(int y=0;y<bh;y++)for(int x=0;x<bw;x++){int gs=(ds*x*(w-1)+32)>>6,gt=(dt*y*(h-1)+32)>>6,js=gs>>4,fs=gs&15,jt=gt>>4,ft=gt&15,w11=(fs*ft+8)>>4,w10=ft-w11,w01=fs-w11,w00=16-fs-ft+w11,W[2]={0,0};
  for(int p=0;p<(dual?2:1);p++){int i0=js+jt*w;
#define G(i) ((i)<w*h?wt[p][i]:0)
   W[p]=(G(i0)*w00+G(i0+1)*w01+G(i0+w)*w10+G(i0+w+1)*w11+8)>>4;}
  int q=np>1?part(pi,x,y,np,n<31):0;u8*d=o+4*(y*bw+x);
  for(int c=0;c<4;c++){int z=W[(dual&&c==ccs)?1:0],c0=e[q][0][c]*257,c1=e[q][1][c]*257;d[c]=((c0*(64-z)+c1*z+32)>>6)>>8;}}
 return 1;}
int astc(const u8*in,int bx,int by,int bw,int bh,u8*out){int bad=0;u8 t[12*12*4];for(int j=0;j<by;j++)for(int i=0;i<bx;i++){if(!block(in+16*(j*bx+i),bw,bh,t))bad++;for(int y=0;y<bh;y++)memcpy(out+4*((size_t)(j*bh+y)*bx*bw+i*bw),t+4*y*bw,4*bw);}return bad;}
