"""What the tables lost, and does anything that is kept name something that is left out?
usage: check_refs.py <game romfs> <built folder> <mod folder>"""
import sys,os,re; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,next(p for p in (os.path.join(HERE,'..','package','builder'),os.path.join(HERE,'..','pkg','builder')) if os.path.isdir(p)))
import gamefiles as g,byml,changes as c
G=g.Game(sys.argv[1]); A,B=sys.argv[2:4]; rd=lambda p:G.z.unpack(open(p,'rb').read()) if p.endswith('.zs') else open(p,'rb').read()
gone=set()
for t in ('ActorInfo','GameActorInfo','PouchActorInfo'):
    f=f'romfs/RSDB/{t}.Product.111.rstbl.byml.zs'; a,b,o=({x['__RowId']:x for x in byml.load(q)[0]} for q in (rd(f'{A}/{f}'),rd(f'{B}/{f}'),G.read(f[6:])))
    d=set(b)-set(a); gone|=d; back=[k for k in a if not c.same(a[k],b[k])]
    print(t,'rows',len(o),'->',len(a),'(mod',len(b),')'); print('   left out:',sorted(d)); print('   not as in the mod:',back,'as in the game:',[k in o and c.same(o[k],a[k]) for k in back]); assert not set(a)-set(b) and not set(o)-set(a)
f='romfs/UI/Pouch/PouchTable/PouchTable.game__ui__PouchTable.bgyml'; print('PouchTable steps back to the mod\'s:',c.steps(byml.load(rd(f'{A}/{f}'))[0],byml.load(rd(f'{B}/{f}'))[0]))
f='romfs/System/Resource/ResourceSizeTable.Product.111.Nin_Ounce_NVN2.rsizetable.zs'; a,b,o=(g.rstbl_load(q)['crc'] for q in (rd(f'{A}/{f}'),rd(f'{B}/{f}'),G.read(f[6:]))); print('sizes: game',len(o),'built',len(a),'mod',len(b),'raised in built',sum(o.get(h,s)!=s for h,s in a.items()))
names=set()
for d,_,fs in os.walk(B+'/romfs'):
    for x in fs:
        r=os.path.relpath(os.path.join(d,x),B+'/romfs').replace(os.sep,'/')
        if not os.path.exists(f'{A}/romfs/{r}') and not G.has(r): names.add(x.split('.')[0])
names|=gone; print(len(names),'names left out'); pat=re.compile(rb'(?<![A-Za-z0-9_])('+b'|'.join(re.escape(n.encode()) for n in sorted(names,key=len,reverse=True) if n!='Bryblee_')+rb')(?![A-Za-z0-9])')
hits={}
for d,_,fs in os.walk(A+'/romfs'):
    for x in fs:
        r=os.path.relpath(os.path.join(d,x),A+'/romfs').replace(os.sep,'/'); b=rd(os.path.join(d,x)); parts=g.sarc(b).items() if b[:4]==b'SARC' else [('',b)]
        for k,q in parts:
            for m in set(pat.findall(bytes(q)))|set(pat.findall(k.encode())): hits.setdefault(m.decode(),[]).append(r+'|'+k)
for d,_,fs in os.walk(B+'/src'):
    for x in fs:
        for m in set(pat.findall(open(os.path.join(d,x),'rb').read())): hits.setdefault(m.decode(),[]).append('src/'+x)
print('kept things that name something left out:',{k:(len(v),v[:3]) for k,v in hits.items()})
