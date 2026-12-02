# ruff: noqa
# Reference code from a helper VM: compact one-off style, VM-specific paths. Not linted on purpose.
import struct
class Flow:
    def __init__(s,b):
        s.b=b; u=lambda o,f='<I':struct.unpack_from(f,b,o)[0]; s.u=u
        assert b[:6]==b'BFEVFL'
        fc_arr=u(0x28,'<Q'); s.fc_ptr=u(fc_arr,'<Q'); o=s.fc_ptr
        assert b[o:o+4]==b'EVFL'
        s.o=o
        s.na,s.nact,s.nq,s.nev,s.nep=[u(o+0x10+2*i,'<H') for i in range(5)]
        s.name=s.str(u(o+0x20,'<Q')); s.actors_o=u(o+0x28,'<Q'); s.events_o=u(o+0x30,'<Q'); s.epdic_o=u(o+0x38,'<Q'); s.eps_o=u(o+0x40,'<Q')
    def str(s,p):
        if not p: return None
        n=struct.unpack_from('<H',s.b,p)[0]; return s.b[p+2:p+2+n].decode()
    def actor(s,i):
        o=s.actors_o+0x38*i; u=s.u
        name=s.str(u(o,'<Q')); sec=s.str(u(o+8,'<Q')); arg=s.str(u(o+0x10,'<Q'))
        ac_o=u(o+0x18,'<Q'); q_o=u(o+0x20,'<Q'); nac,nq=u(o+0x30,'<H'),u(o+0x32,'<H')
        acts=[s.str(u(ac_o+8*k,'<Q')) for k in range(nac)]; qs=[s.str(u(q_o+8*k,'<Q')) for k in range(nq)]
        return dict(name=name,sec=sec,arg=arg,actions=acts,queries=qs,params=u(o+0x28,'<Q'),ep=u(o+0x34,'<H'),off=o)
    def container(s,o,depth=0):
        try: return s._container(o,depth)
        except Exception as ex: return '<err>'
    def _container(s,o,depth=0):
        if not o: return None
        b=s.b;u=s.u
        # container header: u8 type? we treat as a dictionary of items
        cnt=u(o+2,'<H'); dic=u(o+8,'<Q'); d=o+0x10
        names=s.dic_names(dic) if dic else []
        out={}
        for i in range(cnt):
            io=d+0x10*i; t=b[io]; c=u(io+2,'<H'); nm=names[i] if i<len(names) else '#%d'%i
            out[nm]=s.item(io,t,c)
        return out
    def dic_names(s,o):
        b=s.b; n=struct.unpack_from('<I',b,o+4)[0]; r=[]
        for i in range(n+1):
            e=o+8+16*i; p=struct.unpack_from('<Q',b,e+8)[0]; r.append(s.str(p) if p else '')
        return r[1:]
    def item(s,io,t,c):
        b=s.b;u=s.u;v=io+8
        if t==0: return ('arg',s.str(u(v,'<Q')))
        if t==1: return s.container(u(v,'<Q'))
        if t==2: return u(v,'<i')
        if t==3: return bool(u(v,'<I'))
        if t==4: return struct.unpack_from('<f',b,v)[0]
        if t==5: return s.str(u(v,'<Q'))
        if t==7: p=u(v,'<Q'); return [struct.unpack_from('<i',b,p+4*k)[0] for k in range(c)]
        if t==8: p=u(v,'<Q'); return [bool(b[p+k]) for k in range(c)]
        if t==9: p=u(v,'<Q'); return [struct.unpack_from('<f',b,p+4*k)[0] for k in range(c)]
        if t==10: p=u(v,'<Q'); return [s.str(u(p+8*k,'<Q')) for k in range(c)]
        if t==12: return ('actor',s.str(u(v,'<Q')),s.str(u(v+8,'<Q')))
        return ('t%d'%t,c)
    def event(s,i):
        o=s.events_o+0x30*i; u=s.u; b=s.b
        d=dict(i=i,name=s.str(u(o,'<Q')),type=b[o+8],off=o)
        t=d['type']; a=u(o+0xa,'<H'); c=u(o+0xc,'<H'); e=u(o+0xe,'<H')
        if t==0: d.update(next=a,actor=c,action=e,params=s.container(u(o+0x10,'<Q')),paramoff=u(o+0x10,'<Q'))
        elif t==1:
            ncase=a; co=u(o+0x18,'<Q'); d.update(actor=c,query=e,params=s.container(u(o+0x10,'<Q')),paramoff=u(o+0x10,'<Q'),cases=[(u(co+8*k,'<i'),u(co+8*k+4,'<H')) for k in range(ncase)],caseoff=co)
        elif t==2:
            fo=u(o+0x10,'<Q'); d.update(forks=[u(fo+2*k,'<H') for k in range(a)],join=c)
        elif t==3: d.update(next=a)
        elif t==4: d.update(next=a,flow=s.str(u(o+0x18,'<Q')),entry=s.str(u(o+0x20,'<Q')),params=s.container(u(o+0x10,'<Q')))
        return d
    def entry(s,i):
        o=s.eps_o+0x20*i; u=s.u
        n=u(o+0x18,'<H'); so=u(o,'<Q')
        return dict(i=i,subs=[u(so+2*k,'<H') for k in range(n)],main=u(o+0x1c,'<H'),off=o)
    def entry_names(s): return s.dic_names(s.epdic_o)
    def dump(s,only=None):
        acts=[s.actor(i) for i in range(s.na)]
        print('flow',s.name,'actors',s.na,'actions',s.nact,'queries',s.nq,'events',s.nev,'entries',s.nep)
        for i,a in enumerate(acts): print(' actor',i,a['name'],a['sec'],a['arg'],a['actions'],a['queries'])
        names=s.entry_names()
        for i in range(s.nep):
            e=s.entry(i); print(' entry',i,names[i] if i<len(names) else '?','main',e['main'],e['subs'])
        for i in range(s.nev):
            if only and i not in only: continue
            e=s.event(i);
            t=(['ACT','SW','FORK','JOIN','SUB']+['T5','T6','T7','T8'])[e['type']] if e['type']<9 else 'T?'
            x=''
            if e['type']==0: a=acts[e['actor']]; x=f"{a['name']}.{a['actions'][e['action']]} next={e['next']}"
            if e['type']==1: a=acts[e['actor']]; x=f"{a['name']}.{a['queries'][e['query']]} cases={e['cases']}"
            if e['type']==2: x=f"forks={e['forks']} join={e['join']}"
            if e['type']==3: x=f"next={e['next']}"
            if e['type']==4: x=f"{e['flow']}:{e['entry']} next={e['next']}"
            if e['type']>4: x='raw='+s.b[e['off']+8:e['off']+0x30].hex()
            print(f" ev{i} {e['name']} {t} {x} {e.get('params') or ''}")
