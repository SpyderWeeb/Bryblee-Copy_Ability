"""Bryblee v0.9.7: the forms' own sounds, as WAV files the mod plays (longshot/audio: playOn the stand-in).
The game's sound links do not sound on the stand-ins, so the mod plays the creature's sounds at its own moments (steps,
swings, voices, jumps, landings, hits, blocks). Each is the game's own asset (Sound/Resource/<archive>.bars.zs: a
prefetch wave, its whole in Sound/Resource/Stream/<asset>.bwav; a short one whole in the archive), DSP-ADPCM decoded to
16-bit PCM, written as sounds/<Soul>/<group>_<n>.wav. Game-derived: not committed (.gitignore), made again by this.
usage: gen_form_sounds.py <game romfs> <out mod folder> [<another out mod folder> ...]"""
import os,sys,struct,wave
T=sys.argv[1]; OUTS=sys.argv[2:]
sys.path[:0]=[os.path.expanduser('~/mnt/LongShot3.0/New_Ivan_Build/work/Souls-staging/tools')]
import gamefs
fs=gamefs.RomFS(T)
STREAM=os.path.join(T,'Sound','Resource','Stream')
stream_by={f[:-5].replace(' ',''):f for f in os.listdir(STREAM) if f.endswith('.bwav')}
# group -> its archive and assets (variants played in turn at random)
SOUNDS={
 'Stalfos':{
  'step':('Enemy_Stalfos',['SE_Enemy_Stalfos_FootStep00','SE_Enemy_Stalfos_FootStep01','SE_Enemy_Stalfos_FootStep02','SE_Enemy_Stalfos_FootStep03']),
  'rattle':('Enemy_Stalfos',['SE_Enemy_Stalfos_Move00','SE_Enemy_Stalfos_Move01','SE_Enemy_Stalfos_Move02']),
  'swing':('Enemy_Stalfos',['SE_Enemy_Stalfos_Swing00','SE_Enemy_Stalfos_Swing01','SE_Enemy_Stalfos_Swing02']),
  'swingbig':('Enemy_Stalfos',['SE_Enemy_Stalfos_SwingBig00']),
  'attack':('Enemy_Stalfos',['SE_Enemy_Stalfos_AttackVoice00','SE_Enemy_Stalfos_AttackVoice01','SE_Enemy_Stalfos_AttackVoice02']),
  'leapvoice':('Enemy_Stalfos',['SE_Enemy_Stalfos_JumpAttackVoice00','SE_Enemy_Stalfos_JumpAttackVoice01']),
  'jump':('Enemy_Stalfos',['SE_Enemy_Stalfos_Jump00','SE_Enemy_Stalfos_Jump01','SE_Enemy_Stalfos_Jump02']),
  'hop':('Enemy_Stalfos',['SE_Enemy_Stalfos_JumpFlip00','SE_Enemy_Stalfos_JumpFlip01']),
  'land':('Enemy_Stalfos',['SE_Enemy_Stalfos_FootStepLand00','SE_Enemy_Stalfos_FootStepLand01']),
  'slam':('Enemy_Stalfos',['SE_Enemy_Stalfos_SwordGroundHit00']),
  'guard':('Enemy_Stalfos',['SE_Enemy_Stalfos_GuardVoice00','SE_Enemy_Stalfos_GuardVoice01']),
  'hurt':('Enemy_Stalfos',['SE_Enemy_Stalfos_DamageVoice00','SE_Enemy_Stalfos_DamageVoice01']),
  'appear':('Enemy_Stalfos',['SE_Enemy_Stalfos_AppearLaugh00','SE_Enemy_Stalfos_AppearLaugh01','SE_Enemy_Stalfos_AppearLaugh02']),
 },
 'Lizalfos':{
  'step':('Enemy_Lizalfos',['FootStep00','FootStep01','FootStep02']),
  'run':('Enemy_Lizalfos',['Run00','Run01','Run02']),
  'rattle':('Enemy_Lizalfos',['ChainNoise00','ChainNoise01','ChainNoise02']),
  'swing':('Enemy_Lizalfos',['Attack00']),
  'attack':('Enemy_Lizalfos',['AttackVoice00','AttackVoice01','AttackVoice02']),
  'leapvoice':('Enemy_Lizalfos',['PreAttackVoice00','PreAttackVoice01','PreAttackVoice02']),
  'leap':('Enemy_Lizalfos',['AttackJump00']),
  'jump':('Enemy_Lizalfos',['JumpVoice00','JumpVoice01','JumpVoice02']),
  'hop':('Enemy_Lizalfos',['StepJump00']),
  'land':('Enemy_Lizalfos',['Land00','Land01','Land02']),
  'guard':('Enemy_Lizalfos',['RepelledVoice00','RepelledVoice01']),
  'hurt':('Enemy_Lizalfos',['DamageVoice00','DamageVoice01']),
  'appear':('Enemy_Lizalfos',['SE_Enemy_Lizalfos_AppearVoice00','SE_Enemy_Lizalfos_AppearVoice01','SE_Enemy_Lizalfos_AppearVoice02']),
 },
 'PhantomGanon':{
  'fly':('Enemy_DungeonBoss_PhantomGanon',['SE_Enemy_DungeonBoss_PhantomGanon_FlyLoop00']),
  'swing':('Enemy_DungeonBoss_PhantomGanon',['SE_Enemy_DungeonBoss_PhantomGanon_AttackLight00','SE_Enemy_DungeonBoss_PhantomGanon_AttackLight01']),
  'attack':('Enemy_DungeonBoss_PhantomGanon',['SE_Enemy_DungeonBoss_PhantomGanon_ChargeAttackVoice00','SE_Enemy_DungeonBoss_PhantomGanon_ChargeAttackVoice01']),
  'charge':('Enemy_DungeonBoss_PhantomGanon',['SE_Enemy_DungeonBoss_PhantomGanon_PreChargeAttack00']),
  'chargevoice':('Enemy_DungeonBoss_PhantomGanon',['SE_Enemy_DungeonBoss_PhantomGanon_ChargeVoice00','SE_Enemy_DungeonBoss_PhantomGanon_ChargeVoice01']),
  'dash':('Enemy_DungeonBoss_PhantomGanon',['SE_Enemy_DungeonBoss_PhantomGanon_ChargeAttack00']),
  'dashend':('Enemy_DungeonBoss_PhantomGanon',['SE_Enemy_DungeonBoss_PhantomGanon_ChargeAttack_End00']),
  'ballstart':('Enemy_DungeonBoss_PhantomGanon',['SE_Enemy_DungeonBoss_PhantomGanon_PreBasicAttack00','SE_Enemy_DungeonBoss_PhantomGanon_PreBasicAttack02']),
  'ballcharge':('DungeonBossPhantomGanon_Bullet_LightBall',['SE_Enemy_PhantomGanondrofBulletLightBall_Charge00']),
  'throwvoice':('Enemy_DungeonBoss_PhantomGanon',['SE_Enemy_DungeonBoss_PhantomGanon_BasicAttackVoice00','SE_Enemy_DungeonBoss_PhantomGanon_BasicAttackVoice01']),
  'shoot':('DungeonBossPhantomGanon_Bullet_LightBall',['SE_Enemy_PhantomGanonBulletLightBall_Shoot00']),
  'ballloop':('DungeonBossGanondrof_Bullet_LightBall',['SE_DungeonBossGanondrof_Bullet_LightBall_Dark00']),
  'burst':('DungeonBossPhantomGanon_Bullet_LightBall',['SE_Enemy_PhantomGanonBulletLightBall_Vanish00']),
  'guard':('Enemy_DungeonBoss_PhantomGanon',['SE_Enemy_DungeonBoss_PhantomGanon_ParryVoice00','SE_Enemy_DungeonBoss_PhantomGanon_ParryVoice01']),
  'hurt':('Enemy_DungeonBoss_PhantomGanon',['SE_Enemy_DungeonBoss_PhantomGanon_Damage00','SE_Enemy_DungeonBoss_PhantomGanon_Damage01']),
  'appear':('Enemy_DungeonBoss_PhantomGanon',['SE_Enemy_DungeonBoss_PhantomGanon_LaughVoice00','SE_Enemy_DungeonBoss_PhantomGanon_LaughVoice01','SE_Enemy_DungeonBoss_PhantomGanon_LaughVoice02']),
 },
}
u16=lambda b,o: struct.unpack_from('<H',b,o)[0]; u32=lambda b,o: struct.unpack_from('<I',b,o)[0]
def archive_assets(arc):
    b=fs.read('Sound','Resource',arc+'.bars.zs'); n=len(b); cnt=u32(b,0xc); pairs=0x10+4*cnt
    offs=[(u32(b,pairs+8*i),u32(b,pairs+8*i+4)) for i in range(cnt)]
    allo=sorted(set(o for p in offs for o in p if o!=0xffffffff))+[n]; out={}
    for amta,bwav in offs:
        if bwav==0xffffffff: continue
        blk=b[amta:allo[allo.index(amta)+1]]; best=b''; run=b''
        for c in blk[4:]+b'\0':
            ch=bytes([c])
            if ch.isalnum() or ch in b'_-.': run+=ch
            else:
                if len(run)>=4: best=run
                run=b''
        nxt=allo[allo.index(bwav)+1]
        out[best.decode('latin1')]=b[bwav:nxt]
    return out
def decode(w):
    assert w[:4]==b'BWAV' and u16(w,0xe)==1, 'one channel'
    c=0x10; codec=u16(w,c); rate=u32(w,c+4); n=u32(w,c+8)
    assert codec==1, codec
    coefs=struct.unpack_from('<16h',w,c+0x10); at=u32(w,c+0x34)
    out=bytearray(); h1=h2=0; data=w[at:]; got=0; i=0
    while got<n and i+8<=len(data):
        ps=data[i]; pred=ps>>4; scale=1<<(ps&15); c1=coefs[2*pred]; c2=coefs[2*pred+1]
        for k in range(14):
            if got>=n: break
            byte=data[i+1+k//2]; nib=(byte>>4) if k%2==0 else (byte&15)
            if nib>=8: nib-=16
            s=((nib*scale)<<11)+1024+c1*h1+c2*h2; s>>=11
            s=-32768 if s<-32768 else 32767 if s>32767 else s
            out+=struct.pack('<h',s); h2=h1; h1=s; got+=1
        i+=8
    return rate,bytes(out),got,n
total=0; made=0
for soul,groups in SOUNDS.items():
    cache={}
    for group,(arc,names) in groups.items():
        if arc not in cache: cache[arc]=archive_assets(arc)
        for i,name in enumerate(names):
            w=cache[arc].get(name)
            assert w is not None, (arc,name)
            if u16(w,0xc):   # (prefetch: the whole wave is streamed)
                key=name if name in stream_by else (arc.replace('Enemy_','SE_Enemy_')+'_'+name if (arc.replace('Enemy_','SE_Enemy_')+'_'+name) in stream_by else None)
                if key is None:
                    cand=[k for k in stream_by if k.endswith(name)]
                    assert len(cand)==1, (name,cand[:5])
                    key=cand[0]
                w=open(os.path.join(STREAM,stream_by[key]),'rb').read()
            rate,pcm,got,n=decode(w)
            assert got>0 and n-got<14, (name,got,n)   # (a loop's last frame may be short)
            for out in OUTS:
                d=os.path.join(out,'sounds',soul); os.makedirs(d,exist_ok=True)
                with wave.open(os.path.join(d,f'{group}_{i}.wav'),'wb') as f:
                    f.setnchannels(1); f.setsampwidth(2); f.setframerate(rate); f.writeframes(pcm)
            total+=len(pcm); made+=1
            print(f'{soul}/{group}_{i}: {name} ({got/rate:.2f} s)')
print(made,'sounds,',round(total/1e6,2),'MB of PCM in each folder')
