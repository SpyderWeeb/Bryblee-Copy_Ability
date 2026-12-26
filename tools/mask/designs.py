CY=.07
GOLD=('#f7d98a','#a8742c',.3,1.)
def rim(m,loop,r,i): ring_tube(m,loop,r,i)
def hang(h,m,name,ctrl,n,locks,hold,kind='',wave=0.,ph=0.):
    p=along(ctrl,n,wave,ph); hold=(list(hold)+[0]*(n+1))[:n+1]; ids=h.chain(name,p,kind=kind,hold=hold)
    for off,w,rect,kw in locks: lock(m,p,ids,off,w,rect,**kw)
    return p
def overhead(root,xb,drop,R=.176):
    """From the mask's edge back over the head, then down the back."""
    O=V([0,.085,-.015]); r=root-O; R0=np.linalg.norm(r); a=unit(r); b=unit(V([xb,.02,-1.])); u=unit(V([a[0]*.75+xb*.35,1.05,-.12])); l=[root]
    for t in (.25,.5,.75,1): l.append(O+unit((1-t)**2*a+2*t*(1-t)*u+t*t*b)*lerp(R0,R,min(1,t*2.2)))
    e=l[-1]; return l+[e+V([xb*.012,-.10,-.004]),e+V([xb*.022,-.21,.004]),e+V([xb*.03,-drop,.016])]
# ---- 1. Glimmerwing: a calm sleeping face of lilac pearl, four dragonfly wings, long straight hair
def glimmerwing():
    m,h=Mesh(),Hair(); W,D,Hh=.150,.172,.215
    low=lambda a:CY-.178+.115*np.abs(a)**1.7; top=lambda a:CY+.158-.020*np.exp(-(a/.13)**2)-.045*np.abs(a)**2.5
    def rel(X,Y):
        d=.026*G(X,.12)*ss(-.33,-.20,Y)*(1-ss(-.02,.34,Y))*(1-.45*ss(-.2,.2,Y))+.007*G(X,.2)*G(Y+.24,.06)
        for s in (-1,1): d=d-.013*G(X-s*.40,.20)*G(Y-.02,.13)+.009*G(X-s*.40,.17)*G(Y+.005,.055)+.008*G(X-s*.42,.26)*G(Y-.23,.07)+.007*G(X-s*.52,.22)*G(Y+.28,.16)
        return d+.009*G(X,.20)*G(Y+.455,.045)+.008*G(X,.16)*G(Y+.545,.045)-.004*G(X,.2)*G(Y+.50,.02)+.006*G(X,.2)*G(Y+.74,.1)
    P,loop=shell(m,W,D,Hh,CY,low,top,rel); rim(m,loop,.0062,0)
    gem(m,V([0,CY+.107,.150]),.017,.024,.012,1); ring_tube(m,V([(np.sin(a)*.021,CY+.107+.028*np.cos(a)+(.006 if np.cos(a)>.9 else 0),.149) for a in np.linspace(0,2*np.pi,25)[:-1]]),.0028,0)
    for s in (-1,1):   # (wings at the temples, one pair up and back, one pair out and down)
        b=V([s*.142,CY+.075,.045])
        blade(m,lambda t:(.006*(1-t)+.030*np.sin(np.pi*t**.8)**.8,.006*(1-t)+.040*np.sin(np.pi*t**.65)**.9),catmull(V([b,b+V([s*.075,.075,-.02]),b+V([s*.135,.165,-.065]),b+V([s*.165,.265,-.125])]),17),V([s*.35,-.2,1]),lambda t,e:-.012*e*e*np.sin(np.pi*t),flip=s<0,nt=21)
        blade(m,lambda t:(.005*(1-t)+.026*np.sin(np.pi*t**.7)**.9,.005*(1-t)+.024*np.sin(np.pi*t**.75)**.9),catmull(V([b-V([0,.022,0]),b+V([s*.085,.005,-.02]),b+V([s*.155,-.01,-.06]),b+V([s*.21,-.045,-.115])]),17),V([s*.35,.1,1]),lambda t,e:-.009*e*e*np.sin(np.pi*t),flip=s<0,nt=21)
        ball(m,b+V([0,-.008,.004]),V([.013,.02,.013]),0)
    k=lambda **q:q
    L=lambda s,wd=1:[((0,.004),.036*wd,HAIR,k(curl=.35*s)),((-.024,-.003),.029*wd,HAIR2,k(end=.94,curl=.45*s,phase=1.)),((.024,-.002),.030*wd,HAIR,k(end=.97,curl=.4*s,phase=3.)),((.006*s,.014),.016*wd,HAIR2,k(end=.88,curl=.6*s,phase=2.))]
    # (over the crown, then parted: down both sides of Link's cap, which fills the place behind his head)
    WAY={.14:[(.048,.283,.070),(.082,.292,-.035),(.132,.240,-.125),(.162,.130,-.180),(.166,.000,-.190),(.152,-.130,-.186),(.136,-.285,-.176)],
         .42:[(.118,.264,.050),(.153,.246,-.040),(.178,.170,-.108),(.184,.060,-.138),(.178,-.070,-.146),(.164,-.200,-.142),(.150,-.330,-.136)],
         .70:[(.163,.214,.034),(.186,.160,-.026),(.193,.070,-.058),(.189,-.040,-.076),(.180,-.160,-.082),(.166,-.290,-.078)]}
    for i,a in enumerate((-.70,-.42,-.14,.14,.42,.70)):
        s=np.sign(a); y=float(top(V(a)))-.002; q=np.sqrt(max(.04,1-((y-CY)/Hh)**2)); th=np.radians(80)*a; root=(W*q*np.sin(th),y,D*q*np.cos(th)-.010)
        hang(h,m,'BCDEFG'[i],[root]+[(s*x,y_,z) for x,y_,z in WAY[abs(a)]],8,L(s),(1,1,.70,.50,.24,.07,.02),'long',.013,i*1.3)
    for s in (-1,1): hang(h,m,'A' if s<0 else 'H',[(s*.142,CY+.105,.052),(s*.168,CY+.050,.050),(s*.176,CY-.050,.052),(s*.168,CY-.155,.066),(s*.160,CY-.270,.078),(s*.150,CY-.385,.070)],7,L(s,.82),(1,1,.10,.04,.015),'side',.012,s)
    img,rg,mt=canvas(); s,X,Y=face_xy(CY); c=np.ones(X.shape+(3,))*hexc('#cdbdf0'); c=over(c,hexc('#8f78d8'),ss(.02,.17,Y-CY)*.75); c=over(c,hexc('#efe6ff'),G(X,.05)*G(Y-CY-.0,.10)*.7)
    for q in (-1,1):
        x=X*q; c=over(c,hexc('#e39ad6'),G(x-.082,.034)*G(Y-CY+.055,.028)*.65); c=over(c,hexc('#5b3fae'),G(x-.060,.040)*G(Y-CY-.022,.020)*.85)
        c=over(c,hexc('#2c1a63'),line(x,Y-CY,bez((.024,.002),(.062,-.022),(.106,.014)),.0030)); 
        for e in ((.088,-.004,.105,-.016),(.098,.004,.118,-.004),(.076,-.010,.088,-.024)): c=over(c,hexc('#2c1a63'),line(x,Y-CY,[e[:2],e[2:]],.0017))
        c=over(c,hexc('#ffe9b0'),line(x,Y-CY,bez((.020,.066),(.060,.082),(.112,.050)),.0022)); c=over(c,hexc('#ffe9b0'),line(x,Y-CY,bez((.112,.050),(.128,.030),(.118,.008)),.0017))
        for k_,yy in enumerate((-.034,-.049,-.064)): c=over(c,hexc('#ffe9b0'),1-ss(.0022-.0004*k_,.0032-.0004*k_,np.hypot(x-.100+.004*k_,Y-CY-yy)))
    lip=np.maximum(almond(X,Y,(0,CY-.099),.034,.0085,0,1.4)[0],almond(X,Y,(0,CY-.111),.026,.0095,0,1.7)[0]); c=over(c,hexc('#9a4fb8'),lip*.9); c=over(c,hexc('#4a2380'),line(np.abs(X),Y-CY,bez((0,-.1055),(.018,-.1035),(.034,-.098)),.0013)); img[s]=c*(.965+.07*noise(X.shape,(20,20),3))[...,None]; rg[s]=.34
    paint_hair(img,rg,HAIR,['#2a1160','#4b22a0','#6d3fd0','#9a6cf0','#cfa8ff'],11); paint_hair(img,rg,HAIR2,['#22104f','#3c1a86','#5a2fc0','#8456e6','#b98cff'],21)
    s,u,v=region(WING); c=np.ones(u.shape+(3,))*hexc('#bfe6f5'); c=over(c,hexc('#8f7be0'),(1-ss(.0,.45,v))); c=over(c,hexc('#f3d7ff'),ss(.55,1,v)*.8); c=over(c,hexc('#ffffff'),noise(u.shape,(7,9),5)*.25)
    ve=np.zeros(u.shape)
    for q in (.5,.3,.7,.14,.86): ve=np.maximum(ve,1-ss(.006,.014,np.abs(u-(.5+(q-.5)*(1.05-.18*v)))))
    w=noise(u.shape,(9,9),8); ve=np.maximum(ve,(1-ss(.03,.085,np.abs(((v*17+w*2.2+(u*9).astype(int)*.37)%1)-.5)))*ss(.12,.3,v)*.75); ve=np.maximum(ve,ss(.455,.485,np.abs(u-.5))); c=over(c,hexc('#4a2f9c'),ve*.9); img[s]=c; rg[s]=.22
    swatches(img,rg,mt,[GOLD,('#ffd0ff','#7a1fd6',.08,0),('#5a4590','#3a2b68',.7,0),('#ffffff','#cdbdf0',.4,0)]+[('#888888','#444444',.6,0)]*12); mt[region(WING)[0]]=.15
    glb('glimmerwing',m,h,img,rg,mt,{'title':'Glimmerwing'})
# ---- 2. Duskmoth: a half mask cut like a moth, feathered feelers, one high mane through a gold ring
def duskmoth():
    m,h=Mesh(),Hair(); W,D,Hh=.150,.176,.215
    low=lambda a:CY-.030-.052*np.exp(-((np.abs(a)-.50)/.24)**2)+.010*np.exp(-(a/.10)**2)+.060*ss(.72,1,np.abs(a)); top=lambda a:CY+.108+.030*np.exp(-(a/.22)**2)+.070*np.exp(-((np.abs(a)-.80)/.16)**2)-.012*np.exp(-((np.abs(a)-.42)/.16)**2)
    def rel(X,Y):
        d=.020*G(X,.13)*ss(-.20,-.08,Y)*(1-ss(.1,.4,Y))
        for s in (-1,1): d=d-.012*G(X-s*.42,.22)*G(Y-.03,.13)+.011*(G(X-s*.44,.34)*G(Y-.24-.18*(np.abs(X)-.4),.06))+.008*G(X-s*.62,.18)*G(Y+.12,.12)
        return d+.010*G(X,.07)*G(Y-.42,.2)
    P,loop=shell(m,W,D,Hh,CY,low,top,rel,th=86); rim(m,loop,.0058,0); k=lambda **q:q
    gem(m,V([0,CY+.088,.172]),.015,.026,.013,1)
    for s in (-1,1):   # (feelers: a stem with a comb of barbs to each side)
        st=catmull(V([(s*.026,CY+.118,.150),(s*.052,CY+.190,.170),(s*.100,CY+.262,.165),(s*.172,CY+.305,.135)]),15); ring_tube(m,st,np.linspace(.0050,.0018,15),0,closed=False)
        T=unit(np.gradient(st,axis=0)); nn=V([s*.1,.2,1.]); 
        for q in range(3,15):
            sd=unit(np.cross(T[q],nn)); L=.040*np.sin(np.pi*((q-2)/13.5))**.7
            for e in (-1,1): tip=st[q]+(sd*e*.85+T[q]*.6)*L; blade(m,lambda t:(.0045*(1-t**2)+.0004,.0045*(1-t**2)+.0004),V([st[q],lerp(st[q],tip,.5)+T[q]*.003,tip]),nn,lambda t,e_:0*t,i=3,nt=4,nw=3,thick=.0012)
        b=V([s*.152,CY+.150,.020])   # (small wings that carry the mask's own points on)
        blade(m,lambda t:(.010*(1-t)+.036*np.sin(np.pi*t**.75)**.8,.008*(1-t)+.030*np.sin(np.pi*t**.7)**.9),catmull(V([b+V([-s*.012,-.055,.01]),b+V([s*.045,-.015,-.02]),b+V([s*.095,.04,-.06]),b+V([s*.13,.115,-.11])]),15),V([s*.5,-.1,1]),lambda t,e:-.012*e*e,flip=s<0,nt=19)
    # the mane: up out of a ring behind the crown, then over and down the back
    c=V([0,CY+.185,.020]); ax=unit(V([0,.85,-.55])); e1=V([1.,0,0]); e2=np.cross(ax,e1); ring_tube(m,V([c+(e1*np.cos(a)+e2*np.sin(a))*.045 for a in np.linspace(0,2*np.pi,25)[:-1]]),.0085,0); ball(m,c-ax*.018,V([.040,.022,.040]),2)
    blade(m,lambda t:(.052-.016*t,.052-.016*t),catmull(V([(0,CY+.105,.150),(0,CY+.150,.120),(0,CY+.176,.075),c+V([0,-.004,.035])]),13),V([0,1.,.5]),lambda t,e:-.012*e*e,i=2,thick=.004,nt=13)   # (a crest from the brow to the ring)
    for i,(x,z,x2) in enumerate(((0,-.3,0),(-.55,-.1,-.075),(.55,-.1,.075),(-.3,.55,-.036),(.3,.55,.036),(0,.75,.004))):
        o=c+e1*x*.036+e2*z*-.036; lift=.050+.030*(z>.3); g_=[o,o+V([x2*.25,lift,-.026]),o+V([x2*.8,lift+.012,-.092-.02*(z<.3)]),c+V([x2*1.6,-.020,-.186]),c+V([x2*1.9,-.140,-.214]),c+V([x2*2.0,-.270,-.206]),c+V([x2*1.8,-.400-.03*(i%2),-.180])]
        q_=1 if x>=0 else -1; hang(h,m,'MABCDE'[i],g_,8,[((0,0),.036,HAIR,k(root=.5,curl=.4*q_)),((-.022,.004),.029,HAIR2,k(root=.45,end=.95,curl=.5*q_,phase=1.)),((.022,.002),.029,HAIR,k(root=.45,end=.97,curl=.5*q_,phase=3.)),((0,.016),.017,HAIR2,k(end=.86,curl=.6*q_))],(1,1,.42,.26,.14,.05,.01),'mane',.012,i*1.1)
    for s in (-1,1): hang(h,m,'LR'[s>0],[(s*.148,CY+.030,.036),(s*.166,CY-.020,.040),(s*.166,CY-.110,.050),(s*.158,CY-.220,.062),(s*.150,CY-.330,.060)],7,[((0,0),.021,HAIR,k(curl=.8*s)),((.010*s,.006),.015,HAIR2,k(end=.9,curl=.8*s,phase=2.)),((-.008*s,.002),.014,HAIR,k(end=.8,curl=.8*s,phase=4.))],(1,1,.08,.03,.01),'side',.012,s)
    img,rg,mt=canvas(); s,X,Y=face_xy(CY); c=np.ones(X.shape+(3,))*hexc('#46246b'); c=over(c,hexc('#24123f'),ss(.02,.16,np.abs(X))*.7); c=over(c,hexc('#7b3fa6'),G(X,.045)*.6); y=Y-CY
    fz=noise(X.shape,(130,40),31); c=c*(.8+.4*fz)[...,None]
    for q in (-1,1):
        x=X*q
        for r_,co in ((.058,'#e9b8ff'),(.050,'#5a1f86'),(.040,'#ff9ad0'),(.032,'#2a0f47')): c=over(c,hexc(co),1-ss(r_-.0012,r_+.0012,np.hypot((x-.066)/1.12,(y-.012)/.82)))   # (a moth's eye spots, and in them the eyes)
        a,_,_=almond(x,y,(.066,.010),.034,.0130,.22,1.7); c=over(c,hexc('#120620'),a); a2,xx,yy=almond(x,y,(.068,.010),.026,.0088,.22,1.7); c=over(c,hexc('#8ff5ff'),a2); c=over(c,hexc('#ffffff'),a2*G(xx,.35)*G(yy,.5))
        for j in range(5): c=over(c,hexc('#e9b8ff'),line(x,y,bez((.030+.018*j,.070+.004*j),(.034+.022*j,.095),(.030+.028*j,.125+.008*j)),.0019))
        c=over(c,hexc('#ff9ad0'),line(x,y,bez((.012,-.006),(.050,-.052),(.112,-.030)),.0016))
    img[s]=c; rg[s]=.72
    paint_hair(img,rg,HAIR,['#3a0f5e','#6a1f9c','#9330c8','#c04fe0','#f08be8'],41); paint_hair(img,rg,HAIR2,['#2c0b4a','#521680','#7a26b4','#a23fd4','#d66cf0'],51)
    s,u,v=region(WING); c=np.ones(u.shape+(3,))*hexc('#5a2a86'); c=over(c,hexc('#2a1248'),1-ss(0,.4,v)); fz=noise(u.shape,(60,16),61); c=c*(.75+.5*fz)[...,None]
    for q in (.2,.4,.6,.8): c=over(c,hexc('#2a1248'),1-ss(.006,.013,np.abs(u-(.5+(q-.5)*(.5+.6*v)))))
    for r_,co in ((.20,'#e9b8ff'),(.165,'#5a1f86'),(.12,'#ff9ad0'),(.075,'#2a0f47'),(.035,'#8ff5ff')): c=over(c,hexc(co),1-ss(r_-.006,r_+.006,np.hypot((u-.5),(v-.58)*1.3)))
    c=over(c,hexc('#e9b8ff'),ss(.40,.44,np.abs(u-.5)+.03*np.sin(v*60))*.9); img[s]=c; rg[s]=.75
    swatches(img,rg,mt,[GOLD,('#d8ffff','#1f9ac4',.08,0),('#5a1f86','#2c0b4a',.55,0),('#f0c8ff','#a05ad0',.7,0)]+[('#888888','#444444',.6,0)]*12); glb('duskmoth',m,h,img,rg,mt,{'title':'Duskmoth'})
# ---- 3. Bellcap: an impish face under a bellflower, long ears, two bunches of curls
def bellcap():
    m,h=Mesh(),Hair(); W,D,Hh=.158,.170,.205
    low=lambda a:CY-.150+.095*np.abs(a)**2.0; top=lambda a:CY+.135-.030*np.abs(a)**2.4
    def rel(X,Y):
        d=.024*G(X,.13)*G(Y+.17,.10)+.008*G(X,.10)*ss(-.2,0,Y)*(1-ss(.1,.3,Y))
        for s in (-1,1): d=d-.009*G(X-s*.40,.22)*G(Y-.05,.17)+.016*G(X-s*.56,.20)*G(Y+.27,.14)+.007*G(X-s*.42,.22)*G(Y-.32,.06)
        return d-.006*G(X,.42)*G(Y+.44-.35*X*X,.045)+.006*G(X,.2)*G(Y+.56,.06)+.007*G(X,.2)*G(Y+.70,.08)
    P,loop=shell(m,W,D,Hh,CY,low,top,rel); rim(m,loop,.0065,4); k=lambda **q:q
    for s in (-1,1):   # (ears)
        b=V([s*.150,CY+.010,.030]); blade(m,lambda t:(.020*(1-t**1.6)**.8+.0006,.026*(1-t**1.6)**.8+.0006),catmull(V([b,b+V([s*.055,.022,-.015]),b+V([s*.105,.055,-.045]),b+V([s*.150,.100,-.085])]),13),V([s*.45,0,1]),lambda t,e:.014*e*e*(1-t),i=5,thick=.006,nt=15); ring_tube(m,V([b+V([s*(.045+.006*np.cos(a)),-.012+.013*np.sin(a),.006]) for a in np.linspace(0,2*np.pi,13)[:-1]]),.0022,0); ball(m,b+V([s*.045,-.034,.006]),V([.008,.011,.008]),1,9,7)
    # the bellflower: seven petals turned up round the crown, a stem that curls
    c=V([0,CY+.122,.046]); up=unit(V([0,1,.22]))
    for i in range(7):
        a=2*np.pi*i/7+np.pi/2; o=V([np.cos(a),0,np.sin(a)]); q=c+o*V([.095,1,.085]); blade(m,lambda t:(.043*np.sin(np.pi*(.16+.84*t)**.75)**.75+.0006,.043*np.sin(np.pi*(.16+.84*t)**.75)**.75+.0006),catmull(V([c+o*.020+up*.085,c+o*.066+up*.066,q+up*.020+o*.012,q+o*.052+up*-.012]),13),up+o*.8,lambda t,e:-.015*e*e*(1-.4*t),thick=.0035,nt=15)
    ball(m,c+up*.078,V([.034,.022,.034]),4); st=catmull(V([c+up*.085,c+up*.125+V([.006,0,-.01]),c+up*.150+V([.034,0,-.03]),c+up*.128+V([.058,0,-.034]),c+up*.112+V([.040,0,-.03])]),17); ring_tube(m,st,np.linspace(.010,.0035,17),4,closed=False,sides=7)
    for s in (-1,1):   # (a knot at each side, three curling chains out of it)
        o=V([s*.158,CY+.092,.004]); ball(m,o,V([.032,.032,.032]),6); ring_tube(m,V([o+V([s*.020,-.012,0])+(V([.5*s,1,0])/1.118*np.cos(a)+V([0,0,1.])*np.sin(a))*.031 for a in np.linspace(0,2*np.pi,19)[:-1]]),.0060,0)
        for i,(q,zz,ln) in enumerate(((1.,.020,.40),(1.25,-.012,.43),(.72,-.046,.37))): r_=o+V([s*.018,-.006,zz*.6]); hang(h,m,('L' if s>0 else 'R')+'ABC'[i],[r_,r_+V([s*.040*q,.012,zz*.5]),r_+V([s*.066*q,-.050,zz*1.0]),r_+V([s*.074*q,-.150,zz*1.3]),r_+V([s*.066*q,-.270,zz*1.3]),r_+V([s*.050*q,-ln,zz])],8,[((0,0),.029,HAIR,k(curl=1.35*s,phase=i*2.)),((0,0),.024,HAIR2,k(curl=1.35*s,phase=i*2.+2.1,end=.95)),((0,0),.021,HAIR,k(curl=1.35*s,phase=i*2.+4.2,end=.89))],(1,1,.22,.08,.03,.01),'curl',.014,i*2.)
    for s in (-1,1): hang(h,m,'F' if s<0 else 'G',[(s*.105,CY+.112,.118),(s*.140,CY+.082,.106),(s*.163,CY+.025,.090),(s*.168,CY-.045,.082),(s*.160,CY-.120,.084)],6,[((0,.004),.022,HAIR,k(curl=.5*s)),((.010*s,.006),.016,HAIR2,k(end=.9,curl=.5*s,phase=2.))],(1,1,.35,.14,.05,.02),'side')
    img,rg,mt=canvas(); s,X,Y=face_xy(CY); y=Y-CY; c=np.ones(X.shape+(3,))*hexc('#a9d9d2'); c=over(c,hexc('#5f9fb0'),ss(.06,.15,np.abs(X))*.7); c=over(c,hexc('#7fc0c4'),ss(.05,.13,y)*.6); c=over(c,hexc('#e4fff4'),G(X,.03)*G(y+.03,.05)*.7)
    for q in (-1,1):
        x=X*q; c=over(c,hexc('#e58fb8'),G(x-.092,.026)*G(y+.055,.020)*.8); a,_,_=almond(x,y,(.062,.012),.037,.027,.10,2.0); c=over(c,hexc('#2b1a4a'),a); a2,_,_=almond(x,y,(.062,.011),.032,.0225,.10,2.0); c=over(c,hexc('#fff4c8'),a2); r_=np.hypot(x-.056,y-.010); c=over(c,hexc('#7a35c8'),(1-ss(.0165,.0185,r_))*a2); c=over(c,hexc('#c98cff'),(1-ss(.0165,.0185,r_))*a2*ss(.0,.02,.012-y)*.8); c=over(c,hexc('#160828'),(1-ss(.0080,.0098,r_))*a2); c=over(c,hexc('#ffffff'),1-ss(.0034,.0046,np.hypot(x-.050-(.012 if q<0 else 0),y-.018)))
        c=over(c,hexc('#2b1a4a'),line(x,y,bez((.026,.058),(.062,.084),(.106,.058)),.0036)); c=over(c,hexc('#2b1a4a'),line(x,y,bez((.024,.006),(.056,.052),(.101,.018)),.0024))
        for fx,fy in ((.030,-.040),(.040,-.050),(.046,-.036),(.110,-.028),(.118,-.040)): c=over(c,hexc('#4f8f9c'),(1-ss(.0016,.0026,np.hypot(x-fx,y-fy)))*.9)
    c=over(c,hexc('#d977b4'),almond(X,Y,(0,CY-.098),.030,.0075,0,1.5)[0]*.55); c=over(c,hexc('#3a1240'),line(X,y,np.vstack([bez((-.058,-.066),(-.020,-.094),(.020,-.088)),bez((.020,-.088),(.052,-.080),(.074,-.050))]),.0027))   # (a crooked smile, one small tooth)
    c=over(c,hexc('#3a1240'),line(X,y,bez((.070,-.058),(.078,-.050),(.079,-.041)),.0017)); f_=ss(0,.0014,.0060-np.abs(X-.040))*ss(0,.0014,(y+.0935)-1.7*np.abs(X-.040))*ss(0,.0014,-.0815-y); c=over(c,hexc('#3a1240'),np.clip(ss(0,.0014,.0076-np.abs(X-.040))*ss(0,.0014,(y+.0965)-1.7*np.abs(X-.040))*ss(0,.0014,-.0800-y),0,1)); c=over(c,hexc('#fffbe8'),f_)
    for q in (-1,1): x=X*q; li=almond(x,y,(.062,.012),.037,.027,.10,2.0)[0]*ss(0,.002,y-(.0215+.10*(x-.062))); c=over(c,hexc('#6aa9b8'),li); c=over(c,hexc('#2b1a4a'),line(x,y,[(.026,.0179),(.098,.0251)],.0021))   # (heavy lids)
    img[s]=c*(.95+.1*noise(X.shape,(24,24),71))[...,None]; rg[s]=.5
    paint_hair(img,rg,HAIR,['#241a6e','#4a2bb0','#7a3fd8','#b060ee','#f0a0f0'],81); paint_hair(img,rg,HAIR2,['#1e1560','#3b2398','#6234c4','#9450e0','#d680f0'],91)
    s,u,v=region(WING); c=np.stack([np.interp(v,[0,.35,.75,1],[hexc(q)[j] for q in ('#6fb7d8','#5a6fd8','#7a4fd0','#e7b6ff')]) for j in range(3)],-1); c=over(c,hexc('#c9e4ff'),(1-ss(.012,.03,np.abs(u-.5)))*(1-ss(.6,.95,v))*.8)
    for q in (.22,.36,.64,.78): c=over(c,hexc('#3f3aa8'),(1-ss(.004,.012,np.abs(u-(.5+(q-.5)*(.5+.6*np.sin(np.pi*np.clip(v,0,1)*.7))))))*(1-ss(.7,.95,v))*.7)
    img[s]=c*(.9+.2*noise(u.shape,(40,10),95))[...,None]; rg[s]=.45
    swatches(img,rg,mt,[GOLD,('#fff0c0','#ff9a3c',.15,0),('#3f7f8c','#2f5f70',.7,0),('#ffffff','#a9d9d2',.5,0),('#8fd0a8','#2f7f78',.5,0),('#a9d9d2','#e58fb8',.5,0),('#7a3fd8','#241a6e',.42,0)]+[('#888888','#444444',.6,0)]*9); glb('bellcap',m,h,img,rg,mt,{'title':'Bellcap'})
