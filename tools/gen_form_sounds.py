"""Bryblee v0.9.7: the forms' own sounds, as WAV files the mod plays (longshot/audio: playOn the stand-in).
The game's sound links do not sound on the stand-ins, so the mod plays the creature's sounds at its own moments (steps,
swings, voices, jumps, landings, hits, blocks). Each is the game's own asset (Sound/Resource/<archive>.bars.zs: a
prefetch wave, its whole in Sound/Resource/Stream/<asset>.bwav; a short one whole in the archive), DSP-ADPCM decoded to
16-bit PCM, written as sounds/<Soul>/<group>_<n>.wav. Game-derived: not committed (.gitignore), made again by this.
usage: gen_form_sounds.py <game romfs> <out mod folder> [<another out mod folder> ...]"""
import os,sys,struct,wave
T=sys.argv[1]; OUTS=sys.argv[2:]
sys.path[:0]=[os.path.expanduser(os.path.dirname(os.path.abspath(__file__))+'/../../from-3.0/work/Souls-staging/tools')]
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
# (v0.10.0) The new forms' groups by pattern: (archive, a regex searched in the asset's name, at most this many), the
# assets matched in name order; a group nothing matches is left out (logged). The counts made are printed as the
# SFX lines for src/transform.ts
import re
PATTERNS={
 'Moblin':{'step':('Enemy_Moblin',r'FootStep\d',3),'rattle':('Enemy_Moblin',r'Armor\d',3),'swing':('Enemy_Moblin',r'AttackSt\d',1),
   'attack':('Enemy_Moblin',r'NormalVoice\d',4),'land':('Enemy_Moblin',r'RagdollLand\d',2),'guard':('Enemy_Moblin',r'StunVoice\d',1),
   'hurt':('Enemy_Moblin',r'StunVoice\d|AttackEndVoice\d',2),'appear':('Enemy_Moblin',r'FindVoice\d|DiscoverVoice\d',3)},
 'GreatMoblin':{'step':('Enemy_Moblin_Club',r'FootStep\d',3),'rattle':('Enemy_Moblin_Club',r'Moblin_Armor\d',3),
   'swing':('Enemy_Moblin_Club',r'Club_Swing\d',1),'slam':('Enemy_MoblinClub_ShockWave',r'ShockWave\d',1),
   'attack':('Enemy_Moblin_Club',r'Club_NormalVoice\d',4),'land':('Enemy_Moblin_Club',r'Moblin_RagdollLand\d',2),
   'hurt':('Enemy_Moblin_Club',r'Moblin_StunVoice\d',1),'appear':('Enemy_Moblin_Club',r'DemoGrowl|DemoLaugh',2)},
 'Dinolfos':{'step':('Enemy_Dinolfos',r'(^|_)FootStep\d',3),'rattle':('Enemy_Dinolfos',r'ArmorNoise\d',3),'swing':('Enemy_Dinolfos',r'_Swing\d',3),
   'attack':('Enemy_Dinolfos',r'_AttackVoice\d',3),'leapvoice':('Enemy_Dinolfos',r'JumpAttackVoice\d',2),'leap':('Enemy_Dinolfos',r'_JumpAttack\d',1),
   'slam':('Enemy_Dinolfos',r'JumpAttackLand\d',1),'jump':('Enemy_Dinolfos',r'JumpVoice\d',3),'hop':('Enemy_Dinolfos',r'BackStep\d',3),
   'land':('Enemy_Dinolfos',r'(^|_)Land\d',3),'guard':('Enemy_Dinolfos',r'RepelledVoice\d',2),'hurt':('Enemy_Dinolfos',r'DamageSmall\d',2),
   'appear':('Enemy_Dinolfos',r'AppearVoice\d',3)},
 'SkullKid':{'step':('Enemy_SkullKid',r'Npc_SkullKid_FootStep\d',4),'attack':('Enemy_SkullKid',r'_AttackVoice\d',3),
   'hop':('Enemy_SkullKid',r'DodgeVoice\d',3),'jump':('Enemy_SkullKid',r'_Dodge\d',2),'land':('Enemy_SkullKid',r'LandVoice\d',2),
   'hurt':('Enemy_SkullKid',r'_DamageVoice\d',3),'appear':('Enemy_SkullKid',r'NoticeVoice\d',3)},
 'Wolfos':{'step':('Enemy_Wolfos',r'FootStepS_\d',3),'run':('Enemy_Wolfos',r'FootStepL_\d',3),'rattle':('Enemy_Wolfos',r'Breath_\d',4),
   'swing':('Enemy_Wolfos',r'^(?!.*White).*AttackWhoosh\d',3),'attack':('Enemy_Wolfos',r'Voice_Attack\d',4),'jump':('Enemy_Wolfos',r'Voice_Jump\d',3),
   'hop':('Enemy_Wolfos',r'BackFlip$',1),'land':('Enemy_Wolfos',r'FootStepLand_\d',2),'guard':('Enemy_Wolfos',r'GuardShock_\d',3),
   'hurt':('Enemy_Wolfos',r'Voice_Damage\d',2),'appear':('Enemy_Wolfos',r'Voice_Intimidate\d|Voice_Appear\d',3)},
 'DarkLink':{'step':('Enemy_MiddleBoss_DarkLink',r'FootStep_Walk_Stone\d',4),'run':('Enemy_MiddleBoss_DarkLink',r'FootStep_Run_Stone\d',4),
   'swing':('Enemy_MiddleBoss_DarkLink',r'AttackSwing',1),'attack':('Enemy_MiddleBoss_DarkLink',r'Voice_SwordAttack_[SM]_\d',4),
   'leapvoice':('Enemy_MiddleBoss_DarkLink',r'Voice_JumpAttack_\d',2),'slam':('Enemy_MiddleBoss_DarkLink',r'JumpAttackGroundHit_\d',2),
   'hop':('Enemy_MiddleBoss_DarkLink',r'Voice_BackFlip_\d|Voice_SideStep_\d',4),'land':('Enemy_MiddleBoss_DarkLink',r'FootStep_Land_Stone\d',2),
   'guard':('Enemy_MiddleBoss_DarkLink',r'DarkLink_Guard\d',3),'hurt':('Enemy_MiddleBoss_DarkLink',r'Voice_Damage_[SM]_\d',3),
   'appear':('Enemy_MiddleBoss_DarkLink',r'Voice_ReturnToWait_\d',3)},
 'GerudoThief':{'step':('Enemy_MiddleBoss_GerudoThief',r'FootStep\d',4),'swing':('Enemy_MiddleBoss_GerudoThief',r'DoubleAttack(First|Second)\d',2),
   'attack':('Enemy_MiddleBoss_GerudoThief',r'(First|Second)?AttackVoice\d',4),'hop':('Enemy_MiddleBoss_GerudoThief',r'Flip\d|FlipVoice\d',3),
   'jump':('Enemy_MiddleBoss_GerudoThief',r'JumpVoice\d',2),'land':('Enemy_MiddleBoss_GerudoThief',r'Down\d',1),
   'guard':('Enemy_MiddleBoss_GerudoThief',r'GuardVoice\d',2),'hurt':('Enemy_MiddleBoss_GerudoThief',r'DamageVoice\d',3),
   'appear':('Enemy_MiddleBoss_GerudoThief',r'BattleStart\d',1)},
 'IronKnuckle':{'step':('Enemy_IronKnuckle',r'Foot_ArmorOn\d',3),'rattle':('Enemy_IronKnuckle',r'Armor_Cmn\d',4),
   'swing':('Enemy_IronKnuckle',r'WeaponAttack_Swing\d|WeaponDoubleAttack_Swing\d',2),'swingbig':('Enemy_IronKnuckle',r'WeaponAttackBack_Swing\d',1),
   'attack':('Enemy_IronKnuckle',r'_AttackVoice\d|PreWeapon\w*Voice\d',4),'hurt':('Enemy_IronKnuckle',r'DamageVoice\d',2),
   'guard':('Enemy_IronKnuckle',r'Chain\d',2),'appear':('Enemy_IronKnuckle',r'StandUpVoice\d',1)},
 'Kotake':{'fly':('Enemy_DungeonBoss_Kotake',r'FlyLoop\d',1),'attack':('Enemy_DungeonBoss_Kotake',r'BeamAttackStart\d',1),
   'swing':('Enemy_DungeonBoss_Kotake',r'ChargeStartMove\d',1),'hurt':('Enemy_DungeonBoss_Kotake',r'BarrierBreak\d',1),
   'appear':('Enemy_DungeonBoss_Kotake',r'Kotake_Appear\d|Provoke\d',2)},
 'Koume':{'fly':('Enemy_DungeonBoss_Koume',r'FlyLoop\d',1),'attack':('Enemy_DungeonBoss_Koume',r'BeamAttackStart\d',1),
   'swing':('Enemy_DungeonBoss_Koume',r'ChargeStartMove\d',1),'hurt':('Enemy_DungeonBoss_Koume',r'BarrierBreak\d',1),
   'appear':('Enemy_DungeonBoss_Koume',r'Koume_Appear\d|Provoke\d',2)},
 'Twinrova':{'fly':('Enemy_DungeonBoss_Twinrova',r'Fly_C_00',1),'attack':('Enemy_DungeonBoss_Twinrova',r'Attack_(Fire|Ice)\d',2),
   'swing':('Enemy_DungeonBoss_Twinrova',r'Feint_(Fire|Ice)\d',2),'charge':('Enemy_DungeonBoss_Twinrova',r'PreRushAttack\d',1),
   'dash':('Enemy_DungeonBoss_Twinrova',r'RushAttack_Start\d',1),'guard':('Enemy_DungeonBoss_Twinrova',r'BarrierGuardBeam\d',1),
   'hurt':('Enemy_DungeonBoss_Twinrova',r'_Down\d',1),'appear':('Enemy_DungeonBoss_Twinrova',r'Kotake_Appear\d',1)},
 'Ganondorf':{'fly':('Enemy_DungeonBoss_Ganondorf',r'FlyLoop\d',1),'attack':('Enemy_DungeonBoss_Ganondorf',r'SpecialAttack\d',1),
   'swing':('Enemy_DungeonBoss_Ganondorf',r'SpecialAttack_Hiit\d',1),'ballstart':('Enemy_DungeonBoss_Ganondorf',r'LightBallCharge\d',1),
   'guard':('Enemy_DungeonBoss_Ganondorf',r'StrongParryReady\d',1),'hurt':('Enemy_DungeonBoss_Ganondorf',r'_Damage\d',2),
   'appear':('Enemy_DungeonBoss_Ganondorf',r'AuraSparkLoop\d',1)},
 'Ganon':{'step':('Enemy_DungeonBoss_Ganon',r'FootStepp\d',4),'swing':('Enemy_DungeonBoss_Ganon',r'LeftWeaponAttack\d',3),
   'attack':('Enemy_DungeonBoss_Ganon',r'(Left|Right)WeaponAttackVoice\d',4),'leapvoice':('Enemy_DungeonBoss_Ganon',r'JumpAttac\w*Voice\w*\d',2),
   'slam':('Enemy_DungeonBoss_Ganon',r'JumpAttack_Land\d',1),'jump':('Enemy_DungeonBoss_Ganon',r'_JumpVoice\d',2),
   'rattle':('Enemy_DungeonBoss_Ganon',r'TailMove\d',1),'hurt':('Enemy_DungeonBoss_Ganon',r'TailReaction\d',3),
   'appear':('Enemy_DungeonBoss_Ganon',r'RoarVoice\d',2)},
 'Stalchild':{'step':('Enemy_Stalchild',r'Stulchild_Walk\d',4),'rattle':('Enemy_Stalchild',r'Stulchild_Shake\d',3),
   'swing':('Enemy_Stalchild',r'Stulchild_Attack\d',2),'attack':('Enemy_Stalchild',r'Stulchild_Voice_Attack\d',4),
   'land':('Enemy_Stalchild',r'Stulchild_BoneLand\d',2),'guard':('Enemy_Stalchild',r'Stulchild_Guard\d',2),
   'hurt':('Enemy_Stalchild',r'Stulchild_Voice_Damage\d',3),'appear':('Enemy_Stalchild',r'Stulchild_Voice_Appear\d',3)},
 'KingDodongo':{'step':('Enemy_DungeonBoss_Dodongo',r'FootStep\d',4),'attack':('Enemy_DungeonBoss_Dodongo',r'InhaleVoice\d',1),
   'swing':('Enemy_DungeonBoss_Dodongo',r'FireShot\d',1),'charge':('Enemy_DungeonBoss_Dodongo',r'RollingVoice\d',1),
   'dash':('Enemy_DungeonBoss_Dodongo',r'RollingStart\d',1),'dashend':('Enemy_DungeonBoss_Dodongo',r'WallHit\d',2),
   'hurt':('Enemy_DungeonBoss_Dodongo',r'DamageVoice\d',2),'appear':('Enemy_DungeonBoss_Dodongo',r'DownEndVoice\d',1)},
 'Dodongo':{'step':('Enemy_Dodongo',r'FootStep_[LR]\d',4),'rattle':('Enemy_Dodongo',r'WalkVoice\d',3),'swing':('Enemy_Dodongo',r'SpinAttack_Woosh\d',1),
   'attack':('Enemy_Dodongo',r'AttackVoice\d|SpinAttackVoice\d',3),'hurt':('Enemy_Dodongo',r'DamageVoice\d',3),
   'appear':('Enemy_Dodongo',r'DiscoverVoice\d',2)},
 'Tektite':{'step':('Enemy_Tektite_Red',r'Foot_Land\d',3),'attack':('Enemy_Tektite_Red',r'_AttackVoice\d',3),'swing':('Enemy_Tektite_Red',r'_Attack\d',1),
   'jump':('Enemy_Tektite_Red',r'_Jump\d',3),'hop':('Enemy_Tektite_Red',r'Roll\d',2),'land':('Enemy_Tektite_Red',r'Land_SmallJump_Stone\d',3),
   'hurt':('Enemy_Tektite_Red',r'DamageVoice\d',3),'appear':('Enemy_Tektite_Red',r'NoticeVoice\d',3),
   # (v0.16.0: the blue one's on water, the game's own: skating, a stroke, a leap's landing)
   'skate':('Enemy_Tektite_Red',r'WaterFloatMove\d',1),'stroke':('Enemy_Tektite_Red',r'Turn_Water\d',3),'splash':('Enemy_Tektite_Red',r'AttackLand_Water\d',2)},
 # (v0.12.0: group 2)
 'Keese':{'step':('Keese',r'(^|_)Flap\d',3),'attack':('Keese',r'AttackVoice\d',3),'dash':('Keese',r'AttackRotate\d',1),
   'hurt':('Keese',r'FaintVoice\d',2),'appear':('Keese',r'WalkVoice\d',3)},
 'GohmaLarva':{'step':('Enemy_Gohma_Larva',r'Walk_[LR]\d',4),'run':('Enemy_Gohma_Larva',r'Run_[LR]\d',4),
   'attack':('Enemy_Gohma_Larva',r'Attack_Hit_AnticipationVoice\d',3),'jump':('Enemy_Gohma_Larva',r'Attack_Hit_Anticipation\d',1),
   'land':('Enemy_Gohma_Larva',r'(^|_)Land\d',3),'hurt':('Enemy_Gohma_Larva',r'DamageVoice\d',3),'appear':('Enemy_Gohma_Larva',r'SpawnVoice\d',3)},
 'BabyDodongo':{'step':('Enemy_BabyDodongo',r'WalkBite\d',4),'attack':('Enemy_BabyDodongo',r'AttackVoice\d',3),
   'jump':('Enemy_BabyDodongo',r'(^|_)Jump\d',3),'land':('Enemy_BabyDodongo',r'(^|_)Land\d',3),'hurt':('Enemy_BabyDodongo',r'AttackFailVoice\d',2),
   'burrow':('Enemy_BabyDodongo',r'Dive_Soil\d',2),'emerge':('Enemy_BabyDodongo',r'Appear_Soil\d',2),'appear':('Enemy_BabyDodongo',r'Appear_Soil\d',1)},
 'TorchSlug':{'step':('Enemy_TorchSlug',r'(^|_)Walk\d',3),'run':('Enemy_TorchSlug',r'RunAway\d',3),'attack':('Enemy_TorchSlug',r'VoiceRushStart\d',2),
   'jump':('Enemy_TorchSlug',r'AttackRushJump\d',1),'land':('Enemy_TorchSlug',r'(^|_)Land\d',3),'hurt':('Enemy_TorchSlug',r'VoiceDamage\d',2),
   'appear':('Enemy_TorchSlug',r'VoiceIgnite\d',1)},
 'Freezard':{'step':('Enemy_Freezard',r'RumbleShort\d',3),'attack':('Enemy_Freezard',r'RunVoice\d',1),'dash':('Enemy_Freezard',r'RunStart\d',1),
   'breath':('Enemy_Freezard',r'(^|_)BreathAttackStart\d',1),'breathloop':('Enemy_Freezard',r'(^|_)BreathAttack\d',1),
   'hurt':('Enemy_Freezard',r'DamageVoice\d',3),'appear':('Enemy_Freezard',r'(^|_)Appear\d',1)},
 'Floormaster':{'step':('Enemy_Floormaster',r'Foot\d',4),'attack':('Enemy_Floormaster',r'AttackStart\d',1),'dash':('Enemy_Floormaster',r'AttackLoop\d',1),
   'hurt':('Enemy_Floormaster',r'Wallmaster_DamageVoice\d',1),'appear':('Enemy_Floormaster',r'AppearGround\d',1)},
 'Guay':{'step':('Enemy_Guay',r'(^|_)Flap\d',4),'attack':('Enemy_Guay',r'Voice_Chase',1),'dash':('Enemy_Guay',r'(^|_)Attack$',1),
   'hurt':('Enemy_Guay',r'Voice_AttackGuard\d',2),'appear':('Enemy_Guay',r'Voice_Wait\d',3)},
 'Poe':{'attack':('Enemy_Poe',r'PreAttack_Voice_\d',1),'charge':('Enemy_Poe',r'(^|_)PreAttack_\d',1),'dash':('Enemy_Poe',r'(^|_)Attack_Weapon_\d',1),
   'rattle':('Enemy_Poe',r'Lantern_Weak_\d',3),'step':('Enemy_Poe',r'Lantern_Mid_\d',3),'vanish':('Enemy_Poe',r'(^|_)Disappear_Voice_\d',2),
   'return':('Enemy_Poe',r'(^|_)Appear_\d',1),'hurt':('Enemy_Poe',r'(^|_)Damage_Voice_\d',3),'appear':('Enemy_Poe',r'Surprised_Voice_\d',2)},
 'Biri':{'step':('Enemy_Biri',r'(^|_)Walk\d',4),'attack':('Enemy_Biri',r'SparkStart\d',1),'swing':('Enemy_Biri',r'AttackSpark\d',1),
   'hurt':('Enemy_Biri',r'GuardReaction\d',3),'appear':('Enemy_Biri',r'FaintVoice\d',2)},
 'Peahat':{'fly':('Enemy_Peahat',r'(^|_)FlyAir$',1),'attack':('Enemy_Peahat',r'(^|_)FlyNear$',1),'swing':('Enemy_Peahat',r'(^|_)FlyHit$',1),
   'throwvoice':('Enemy_Peahat',r'SpawnLarva\d',3),'hurt':('Enemy_Peahat',r'(^|_)Damage$',1),'appear':('Enemy_Peahat',r'TakeOff\d',2)},
 'Leever':{'fly':('Enemy_Leever',r'(^|_)RotateLoop\d',1),'attack':('Enemy_Leever',r'AttackStart\d',1),'burrow':('Enemy_Leever',r'(^|_)Disappear\d',2),
   'emerge':('Enemy_Leever',r'(^|_)Appear\d',3),'hurt':('Enemy_Leever',r'DamageVoice\d',3),'appear':('Enemy_Leever',r'(^|_)Appear\d',1)},
 'Stinger':{'attack':('Enemy_Stinger',r'PreAttackVoice\d',3),'dash':('Enemy_Stinger',r'AttackAsaault\d',1),'swing':('Enemy_Stinger',r'AttackFlip\d',1),
   'burrow':('Enemy_Stinger',r'(^|_)Dig\d',3),'emerge':('Enemy_Stinger',r'TakeOff\d',3),'hurt':('Enemy_Stinger',r'DamageVoice\d',3),
   'appear':('Enemy_Stinger',r'NoticeVoice\d',3)},
 # (v0.14.0: group 3)
 'Gohma':{'step':('Enemy_DungeonBoss_Gohma',r'Walk_[LR]_Soil\d',6),'rattle':('Enemy_DungeonBoss_Gohma',r'WalkShell\d',4),
   'attack':('Enemy_DungeonBoss_Gohma',r'PreAttack_Voice\d',1),'charge':('Enemy_DungeonBoss_Gohma',r'(^|_)PreAttack\d',1),
   'swingbig':('Enemy_DungeonBoss_Gohma',r'(^|_)Attack\d',1),'pull':('Enemy_DungeonBoss_Gohma',r'AttackEndPull\d',1),
   'layvoice':('Enemy_DungeonBoss_Gohma',r'PreSpawnVoice\d',3),'lay':('Enemy_DungeonBoss_Gohma',r'(^|_)PreSpawn\d',3),
   'spawn':('Enemy_DungeonBoss_Gohma',r'(^|_)Spawn\d',1),'eggland':('Enemy_Gohma_Egg',r'Egg_Land\d|(^|_)Land\d',3),
   'hatch':('Enemy_Gohma_Egg',r'(^|_)Disappear\d',3),'hurt':('Enemy_DungeonBoss_Gohma',r'(^|_)DamageVoice\d',3),
   'guard':('Enemy_DungeonBoss_Gohma',r'GuardShock\d',2),'appear':('Enemy_DungeonBoss_Gohma',r'LockOnWait_Voice\d',3)},
 'Volvagia':{'fly':('Enemy_DungeonBoss_Volvagia',r'AirMove\d',1),'rattle':('Enemy_DungeonBoss_Volvagia',r'FlyVoice\d',3),
   'attack':('Enemy_DungeonBoss_Volvagia',r'PreFallAttackVoice\d',2),'dash':('Enemy_DungeonBoss_Volvagia',r'AirDive\d',1),
   'breath':('Enemy_DungeonBoss_Volvagia',r'HoverFireAttackSt\d',1),'breathloop':('DungeonBossVolvagia_FireBreath',r'FireAttackLoop\d',1),
   'hurt':('Enemy_DungeonBoss_Volvagia',r'(^|_)DamageVoice\d',2),'appear':('Enemy_DungeonBoss_Volvagia',r'AppearVoice\d',3)},
}
ONLY=os.environ.get('BRYBLEE_ONLY','').split(',') if os.environ.get('BRYBLEE_ONLY') else None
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
total=0; made=0; counts={}
def expand(soul):
    if soul in SOUNDS: return {g:(a,n) for g,(a,n) in SOUNDS[soul].items()}
    out={}
    for g,(a,rx,mx) in PATTERNS[soul].items():
        keys=sorted(k for k in archive_assets(a) if re.search(rx,k))[:mx]
        if keys: out[g]=(a,keys)
        else: print(f'{soul}: {g}: nothing in {a} matches {rx}')
    return out
for soul in list(SOUNDS)+list(PATTERNS):
    if ONLY and soul not in ONLY: continue
    groups=expand(soul); cache={}; counts[soul]={}
    for group,(arc,names) in groups.items():
        if arc not in cache: cache[arc]=archive_assets(arc)
        i=0
        for name in names:
            try:
                w=cache[arc].get(name)
                assert w is not None, (arc,name)
                if u16(w,0xc):   # (prefetch: the whole wave is streamed)
                    key=name if name in stream_by else (arc.replace('Enemy_','SE_Enemy_')+'_'+name if (arc.replace('Enemy_','SE_Enemy_')+'_'+name) in stream_by else None)
                    if key is None:
                        # (v0.14.0: a name read with bytes before it that look like letters: "ASE_Enemy...")
                        cand=[k for k in stream_by if k.endswith(name) or ('SE_' in name and k==name[name.index('SE_'):])]
                        assert len(cand)==1, (name,cand[:5])
                        key=cand[0]
                    w=open(os.path.join(STREAM,stream_by[key]),'rb').read()
                rate,pcm,got,n=decode(w)
                assert got>0 and n-got<14, (name,got,n)   # (a loop's last frame may be short)
            except AssertionError as e:
                if soul in SOUNDS: raise
                print(f'{soul}: {group}: {name} skipped ({e})'); continue
            for out in OUTS:
                d=os.path.join(out,'sounds',soul); os.makedirs(d,exist_ok=True)
                with wave.open(os.path.join(d,f'{group}_{i}.wav'),'wb') as f:
                    f.setnchannels(1); f.setsampwidth(2); f.setframerate(rate); f.writeframes(pcm)
            total+=len(pcm); made+=1; i+=1
        if i: counts[soul][group]=i
print('made',made,'sounds,',total//2,'samples')
for soul,c in counts.items(): print(f"  {soul}: {{ "+', '.join(f'{k}: {v}' for k,v in c.items())+' },')
