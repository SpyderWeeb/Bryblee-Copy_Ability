// Bryblee v0.7.9: the ZR transform as a puppet, its moves taken from the real creatures.
//
// The 3.0 build swapped Link's own model for the Soul's body as the game built him (native hooks). A 4.x script mod
// cannot rewrite the model the game loads, so Link (and his gear) is hidden and a stand-in of the creature follows him:
// Enemy_<Soul>_BrybleeForm (tools/gen_forms.py: the game's cutscene stand-in, whose behaviour only plays its command,
// Wait, with the creature's model, animation graph and animations), moved to Link every frame and turned the way he
// moves. Its animations are the states the real creature's own behaviour plays, in the order and for the lengths it
// plays them (the "Study a real enemy's animations" setting logged them: Stalfos and Lizalfos, v0.4.2).
//
// Playing a state: by `actors.play`, and only the states Longshot's play takes on the stand-in (each form's `accepted`).
// v0.5.0 also tried the rest through the stand-in's own behaviour (its slot emptied, a rule playing the state in place
// of the Wait it would ask for), but the stand-in asks for nothing once emptied: those states never played and the
// creature froze in its last pose (idle, walk, run, the air and half the attacks). v0.5.1 uses accepted states only.
//
// Controls (transformed): Y attacks as Link's sword does (Link Sword Log, 2026-12-13: CutS1 to CutS5): a press starts
// the creature's first attack; one press from an attack's start to CHAIN_GRACE frames after its last hit chains the
// next, which cuts in once that hit is done (the attack's recovery skipped); more presses are dropped; the combo ends
// after the creature's last attack or when no press came in time, and the next press starts it again, ZR fires the creature's ranged attack (Phantom Ganon), B turns back. X jumps and A sprints or rolls
// (Link's own moves: the creature follows, a creature that does not jump keeps X from the game), ZL targets and raises
// the shield (Link's own: the creature faces the target and guards while he stands), L/R open Quick Select. ZR
// transforms; taking the mask off or choosing another item turns back too.

import {
  animated, animation, clearAnimRate, damaged, clearAnimationRules, list, play, remove, setAnimRate, setAnimVar,
  setAnimationRules, setPosition, setRotation, setVisible, spawn, stopAnimation,
} from "longshot/actors";
import camera from "longshot/camera";
import { flags } from "longshot/game";
import { world } from "longshot/gfx";
import { pad } from "longshot/input";
import log from "longshot/log";
import { ray } from "longshot/world";
import { clearSpeedRate, resetAirPeak, setSpeedRate } from "longshot/player";
import settings from "longshot/settings";

type Role = "idle" | "walk" | "run" | "turn" | "air" | "jump" | "guard";
type Step = [string, number];                       // a state and how many frames it plays
// An attack: its states with their lengths (the game's own clip lengths: Enemy_<creature>_Animation.anim.bfres), the
// frames its weapon sweeps; `segments`: each sweep a swing of the combo of its own, the attack stopping after a sweep no
// press came for (the Stalfos's three cuts); `lunge`: Link (and the creature on him) carried `distance` metres straight
// ahead through those frames, fast at first and easing to a stop, short of a wall in the way (a charge)
// `alt`: the creature's height above Link through the attack, [frame, metres] points eased between (a flier's dive)
type Attack = { steps: Step[]; hits: [number, number][]; segments?: boolean;
                lunge?: { from: number; to: number; distance: number }; alt?: [number, number][] };
// A ranged attack: its states, the frame the shot leaves, and from `chargeFrom` (when given) the ball held overhead,
// growing, until then (`hold`: metres up and ahead of the creature's feet)
type Ranged = { steps: Step[]; fireAt: number; range: number; power: number; speed: number;
                chargeFrom?: number; hold?: { up: number; ahead: number }; alt?: [number, number][] };
type Form = {
  puppets: string[];                                 // stand-ins, best first
  mirrored?: string;                                 // the stand-in with its weapons in the other hands
  accepted: string[];                                // the states Longshot's play takes on the stand-in (probed, v0.4)
  roles: Record<Role, string[]>;                     // states by role, best first
  rates?: Partial<Record<Role, number>>;             // a slot speed for a role that borrows another's state
  attacks: Attack[];                                 // Y: each press the next
  hurt?: Step;                                       // played when Link (under the creature) is hit
  idleCycle?: Step[];                                // standing, without its real idle: these in turn, cross-faded
  extra?: string[];                                  // states a Longshot with the name check opened plays too
  fullAttacks?: Attack[];                            // the creature's own attacks, used when its extra states play
  ranged?: Ranged;                                   // ZR
  fullRanged?: Ranged;                               // ZR with its extra states
  reach: number; radius: number; power: number;      // the weapon's sweep: its centre in front, its width; quarter hearts
  jumps: boolean;                                    // the creature has a jump of its own (X)
  view?: number;                                     // the camera's field of view scaled while in this form (wider: more of a tall creature)
  rangedLift?: number;                               // metres the creature rises through its ranged attack (and comes down after)
  guardHold?: number;                                // its guard state held still (speed 0) this many frames in, while ZL is held
  // A flier: drawn `lift` metres up, and over a gap Link is held at the height he left the ground from for up to `gap`
  // metres across (he lands on what he reaches; past that he falls); its lunges go on over gaps
  float?: { lift: number; gap: number };
};

export const FORMS: Record<string, Form> = {
  Stalfos: {   // (the real one: Wait, Walk to close in, Run, QuickTurn, Brake_L/R; its slash, its three cuts, its leap)
    puppets: ["Enemy_Stalfos_BrybleeForm", "Enemy_Stalfos_Haribote"],
    mirrored: "Enemy_Stalfos_BrybleeFormL",
    accepted: ["NoGuardWait", "Walk", "Jump_Ed", "Jump", "WeaponAttack", "WeaponTripleAttackChance", "GuardShock",
               "GuardShockQuick", "BackStep_Ed", "BigDamageBack", "DictionaryPose1", "DictionaryPose2", "JumpAttack_St",
               "QuickTurn", "Sleep", "Stun_Lp"],
    // (Wait, Run, JumpAttack_Lp, JumpAttack, BackStep and WeaponAttackChance are not taken: never used)
    // (with the name check opened, D:\LongShot4.0\Longshot game/crates/api/src/services/animations.rs: its own idle,
    // run, slash and whole leap)
    extra: ["Wait", "Run", "WeaponAttackChance", "JumpAttack_Lp", "JumpAttack", "BackStep"],
    roles: { idle: ["Wait", "NoGuardWait"], walk: ["Walk"], run: ["Run", "Walk"], turn: ["QuickTurn"],
             air: ["Jump_Ed"], jump: ["JumpAttack_St"], guard: ["GuardShock", "GuardShockQuick"] },
    guardHold: 8,   // (GuardShock: the shield braced, held)
    rates: { run: 1.5 },   // (a borrowed state's speed: its Walk, faster, when Run does not play)
    // (its real idle, Wait, is not a state Longshot's play takes: a standing creature moves between these instead)
    idleCycle: [["NoGuardWait", 150], ["DictionaryPose1", 100], ["NoGuardWait", 150], ["DictionaryPose2", 100]],
    attacks: [
      { steps: [["WeaponAttack", 90]], hits: [[30, 56]] },
      { steps: [["WeaponTripleAttackChance", 254]], hits: [[50, 72], [110, 132], [170, 196]] },
      { steps: [["JumpAttack_St", 25], ["Jump_Ed", 30], ["BackStep_Ed", 18]], hits: [[22, 44]] },
    ],
    // (the slash, the three cuts each a press of their own, the leap: five swings, as Link's five cuts. Lengths: the
    // clips, Attack 48 + Attack_Ed 56; Attack_1 46 + Attack_2 96 + Attack_3 55 + Attack_3_Ed 57; Attack_Jump_St 25,
    // Attack_Jump 24, Attack_Jump_Ed 55, Step_B 23, Step_B_Ed 18)
    fullAttacks: [
      { steps: [["WeaponAttackChance", 104]], hits: [[38, 62]] },
      { steps: [["WeaponTripleAttackChance", 254]], hits: [[50, 72], [110, 132], [170, 196]], segments: true },
      { steps: [["JumpAttack_St", 25], ["JumpAttack_Lp", 24], ["JumpAttack", 55], ["BackStep", 23], ["BackStep_Ed", 18]],
        hits: [[49, 71]] },
    ],
    hurt: ["BigDamageBack", 40],
    reach: 1.7, radius: 1.7, power: 4, jumps: true,
  },
  Lizalfos: {   // (the real one: Wait, Uproar_Wait and Uproar between fights, Walk, SideWalk, QuickWaitTurn; its slash, its leap)
    puppets: ["Enemy_Lizalfos_BrybleeForm", "Enemy_Dinolfos_Haribote"],
    accepted: ["WaitBeforeEscapeRun", "WaitBeforeProvoke", "Run", "CliffJump_Ed", "ReturnJump_St", "PreAttackJump",
               "JumpWeaponAttack", "AttackJump", "QuickWaitTurn", "Appear", "DamageWhileAttacking", "Repelled",
               "SideWalk", "Turn", "Uproar"],
    // (Wait, Uproar_Wait, Walk and WeaponAttack are not taken: never used)
    extra: ["Wait", "Uproar_Wait", "Walk", "WeaponAttack"],
    roles: { idle: ["Wait", "WaitBeforeProvoke"], walk: ["Walk", "Run"], run: ["Run"], turn: ["QuickWaitTurn"],
             air: ["AttackJump", "ReturnJump_St"], jump: ["PreAttackJump", "AttackJump"],
             guard: ["Uproar_Wait", "WaitBeforeProvoke"] },
    rates: { walk: 0.6 },   // (a borrowed state's speed: its Run, slower, when Walk does not play)
    // (its real idle, Wait, is not a state Longshot's play takes: a standing creature moves between these instead,
    // with its taunt now and then)
    idleCycle: [["WaitBeforeProvoke", 120], ["WaitBeforeEscapeRun", 120], ["WaitBeforeProvoke", 120], ["Uproar", 110]],
    attacks: [
      { steps: [["JumpWeaponAttack", 33]], hits: [[3, 20]] },   // (the leap's landing swing, standing)
      { steps: [["PreAttackJump", 10], ["AttackJump", 50], ["JumpWeaponAttack", 33]], hits: [[62, 80]] },
    ],
    // (its slash, then its leap. Lengths: the clips, WeaponAttack 58; PreAttackJump 10, AttackJump_St 50,
    // JumpWeaponAttack 33: v0.6.1's 80 and 67 held the last pose past the clip's end, the stall after an attack)
    fullAttacks: [
      { steps: [["WeaponAttack", 58]], hits: [[26, 48]] },
      { steps: [["PreAttackJump", 10], ["AttackJump", 50], ["JumpWeaponAttack", 33]], hits: [[62, 80]] },
    ],
    hurt: ["Repelled", 40],
    reach: 1.6, radius: 1.5, power: 4, jumps: true,
  },
  PhantomGanon: {
    puppets: ["Enemy_PhantomGanon_BrybleeForm", "Enemy_GhostPicturePerformer_PhantomGanon"],
    accepted: ["Wait", "SpearAttack_Hit", "SpearAttack_Turn", "SpearAttack_End", "BasicAttack", "BasicAttack_Start",
               "Parry_Ready", "Parry", "Appear", "Parry02", "PhaseChange", "RideJumpAttack_Start", "StrongParry", "Turn_Ride"],
    // (AS/Enemy_DungeonBoss_PhantomGanon.root.asb: his spear charge is SpearAttack_Ready > SpearAttack > SpearAttack_End,
    // clips Attack_Spear_Ready_St 60, Attack_Spear_St 27 + Attack_Spear_Lp 20 a loop, Attack_Spear_Ed 102; he flies: Fly)
    extra: ["SpearAttack_Ready", "SpearAttack", "Fly", "Fly_F"],
    roles: { idle: ["Wait"], walk: ["Fly_F", "Fly", "Wait"], run: ["Fly_F", "Fly", "Wait"], turn: ["Wait"], air: ["Wait"],
             jump: [], guard: ["Parry_Ready", "Parry"] },
    guardHold: 20,   // (Parry_Ready: the spear raised across him, held)
    attacks: [   // (stock Longshot: what its list has)
      { steps: [["SpearAttack_Hit", 60]], hits: [[18, 34]] },
      { steps: [["SpearAttack_Turn", 70]], hits: [[20, 40]] },
    ],
    // His spear charge as the study saw it in his room (2026-12-14, two charges alike): SpearAttack_Ready 110 hovering
    // 4.4 m up, SpearAttack 91 diving to 0.3 m over its first 45 frames while it flies about 15 m, SpearAttack_Turn
    // 52 low, SpearAttack_Return 99 rising back to 4.4 m (he flies back 22 m: here he rises where the charge ended),
    // SpearAttack_End 135 (cut at 60, coming down). Hits while he is low.
    fullAttacks: [
      { steps: [["SpearAttack_Ready", 110], ["SpearAttack", 91], ["SpearAttack_Turn", 52], ["SpearAttack_Return", 99],
                ["SpearAttack_End", 60]],
        hits: [[135, 250]],
        lunge: { from: 110, to: 201, distance: 15 },
        alt: [[0, 0.8], [40, 4.4], [110, 4.4], [155, 0.3], [253, 0.3], [352, 4.4], [372, 4.4], [412, 0.8]] },
    ],
    // His whole energy ball (asb BasicAttack_Start > BasicAttack_Loop > BasicAttack_Shoot; clips Attack_Light_St 30,
    // Attack_Light_Lp_St 60 then Attack_Light_Lp, Attack_Light_Ed 105): the arm raised, the ball growing overhead
    // through the loop, then thrown (v0.6.3 played BasicAttack_Start 18 and BasicAttack 52, the ball made at the throw)
    // (the study: BasicAttack_Start 30, BasicAttack_Loop 60, BasicAttack_Shoot 105, hovering still 4.6 m up)
    fullRanged: { steps: [["BasicAttack_Start", 30], ["BasicAttack_Loop", 60], ["BasicAttack_Shoot", 105]],
                  chargeFrom: 30, fireAt: 104, hold: { up: 2.9, ahead: 0.4 }, range: 15, power: 6, speed: 18,
                  alt: [[0, 0.8], [30, 4.6], [165, 4.6], [195, 0.8]] },
    float: { lift: 0.8, gap: 8 },   // (he cannot jump: he floats; the real one flies 4.2 to 4.7 m up)
    view: 1.35,
    ranged: { steps: [["BasicAttack_Start", 18], ["BasicAttack", 52]], fireAt: 24, range: 15, power: 6, speed: 18 },
    reach: 2.2, radius: 2.0, power: 8, jumps: false,
  },
};

let puppetKey: string | null = null;   // the stand-in, once made
let form: string | null = null;        // the Soul whose form Link is in
let busy = false;                      // a spawn is under way
let role: Role | null = null;          // the role now playing (null during an attack)
let hidden: string[] = [];             // keys of Link's gear we hid
let frame = 0;
let yaw = 0;                           // the way the creature faces
let lastZR = false, lastY = false, lastB = false;
let airFrames = 0;                     // frames Link has been off the ground (a slope or a step flickers it)
let guardFrames = 0;
let holdUntilUp = false;               // B and Y kept from the game after turning back, until they are let go
// the attack under way: which, its frame, its step
let atk: { a: Attack; n: number; step: number; stepAt: number; ranged: boolean; base?: { x: number; y: number; z: number };
           lunge?: { dir: { x: number; z: number }; max: number; done: number; pos: { x: number; y: number; z: number };
                     ground: number | null; noGround: boolean; stopped: string | null } } | null = null;
let attackIndex = 0;
let queued = false;                    // a Y press in the attack's combo window: the next attack follows it
let comboStep = 0;                     // attacks in the combo so far
let lastAttackEnd = -1000;             // the frame the last attack ended
// (Link's cuts: the hit 3-5 frames in, the next cut 20-33 frames in when pressed for, a press up to about 25 frames in
// still chains, one 30 frames in starts CutS1 again; presses during a cut past the first are dropped)
const CHAIN_GRACE = 20;                // frames after an attack's last hit a press still chains the next
const CANCEL_AFTER = 4;                // frames after its last hit the chained attack cuts in
// The frame the sweep under way (a segmented attack's) or its last ends: where its combo window is counted from
function segEnd(a: Attack, n: number) {
  if (a.segments) for (const h of a.hits) if (n < h[1] + CANCEL_AFTER) return h[1];
  return lastHitEnd(a);
}
// The frame its last hit ends (an attack without hits: two thirds through)
const lastHitEnd = (a: Attack) => (a.hits.length ? Math.max(...a.hits.map((h) => h[1]))
  : Math.round(a.steps.reduce((t, s) => t + s[1], 0) * 2 / 3));
let fullPlay = false;                  // the form's extra states play (Longshot's name check opened)
let detected = false;                  // whether that was asked yet for this stand-in
let idleIndex = 0, idleAt = 0;         // the idle cycle's step and when it started
const hitKeys = new Set<string>();
type Shot = { ball: any; target: any; from: any; to: any; travelled: number; length: number; frames: number };
let shot: Shot | null = null;
let charge: { ball: any; size: number } | null = null;   // the ball held while it grows
const rangedOf = (f: Form) => (fullPlay && f.fullRanged ? f.fullRanged : f.ranged);
// The held ball's offset from the creature (it follows the creature: the game moves it, no lag); a billboard stands on
// its point, so half its height lower puts its middle at the hand
function holdOffset(r: Ranged, size: number) {
  const fw = forward(), h = r.hold ?? { up: 2.0, ahead: 1.2 };
  return { x: fw.x * h.ahead, y: h.up - size / 2, z: fw.z * h.ahead };
}
function dropCharge() { if (charge) { try { charge.ball?.release(); } catch (e) { /* */ } charge = null; } }
let showing = "";                                 // the state asked for now
let shownAt = 0;                                  // the frame it was asked for
let hurtPending = false;                          // Link was hit while transformed
let pending: { n: string; blend: number; rate?: number } | null = null;   // a state to start again next frame

const linkInfo = () => list({ type: "Player", limit: 1 })[0] ?? null;
let zlTarget: string | null = null;   // the enemy ZL holds the creature on
function pickTarget(link: any) {
  if (!link?.position) return null;
  const fw = forward();
  let best: any = null, bestScore = Infinity;
  for (const a of list({ near: { position: link.position, within: 15 }, nearest: true, limit: 16 })) {
    if (!isEnemy(a)) continue;
    const dx = a.position.x - link.position.x, dz = a.position.z - link.position.z, d = Math.hypot(dx, dz);
    const ahead = d > 0.1 ? (dx * fw.x + dz * fw.z) / d : 1;   // (1 straight ahead, -1 behind)
    const score = d * (2 - ahead);                              // (near and in front first)
    if (score < bestScore) { best = a; bestScore = score; }
  }
  return best;
}
// Where the creature stands: on Link, or on a lunge's own point while one is under way, lifted through a ranged attack
function hover(): number {
  const f = form ? FORMS[form] : null;
  if (!f || !atk) return 0;
  const alt = atk.ranged ? rangedOf(f)?.alt : atk.a.alt;
  if (!alt?.length) return 0;
  const n = atk.n, ease = (x: number) => x * x * (3 - 2 * x);
  if (n <= alt[0][0]) return alt[0][1];
  for (let i = 1; i < alt.length; i++) {
    const [f0, h0] = alt[i - 1], [f1, h1] = alt[i];
    if (n <= f1) return h0 + (h1 - h0) * ease((n - f0) / Math.max(1, f1 - f0));
  }
  return alt[alt.length - 1][1];
}
// An attack that moves the creature's body (a lunge, a flier's height) carries Link's own body with it: the game's
// enemies aim at Link and only Link can be hit (a stand-in has no body of its own to hit), so his body goes where the
// creature's is, in the air too. (v0.6.9 lifted only the stand-in: enemies hit Link's body on the ground beneath it.)
function carried(): boolean {
  if (!atk || !form) return false;
  return !!atk.lunge || !!(atk.ranged ? rangedOf(FORMS[form])?.alt : atk.a.alt)?.length;
}
let carryUntil = 0;
// A flier off the ground: it glides on, its own point moved each frame (Link's snapshot is a frame behind a write: v0.7.2
// put him at it and pinned him at the edge he left): at the level it left the ground from, on the way it was going
// (its step a frame before it left, or a lunge's), for the form's `gap` metres (or two seconds still), then sinking
// 0.05 m a frame; a ray below it each frame (answered a frame later) lands it where ground is just under it, a ray
// ahead stops its glide at a wall. Never fall damage while it floats (its fall is measured from where it lands).
let glide: { x: number; y: number; z: number; vx: number; vz: number; run: number; still: number; afterAttack: boolean } | null = null;
let floatHeld = false, floorBelow: number | null = null, wallAhead = false;
let lastStep = { x: 0, z: 0 }, lastAt: any = null, lastLevel: number | null = null, wasCarried = false;
let floatLogs = 0;
function floatTick(link: any) {
  floatHeld = false;
  const fl = form ? FORMS[form].float : undefined;
  if (!fl || !link.position) { glide = null; lastAt = null; return; }
  if (carried()) {   // (a carried attack places Link: a glide starts where it ends, if that is over a gap)
    const g = atk!.lunge && atk!.a.lunge && atk!.n >= atk!.a.lunge.from ? atk!.lunge.pos : atk!.base;
    if (g) lastLevel = g.y;
    glide = null; lastAt = null; wasCarried = true;
    return;
  }
  const at = link.position;
  const here = glide ?? at;
  try {
    void ray({ x: here.x, y: here.y + 0.3, z: here.z }, { x: here.x, y: here.y - 8, z: here.z },
             { characters: false, ignore: puppetKey ?? undefined }).then((h: any) => { floorBelow = h?.hit ? h.position.y : null; }).catch(() => { /* */ });
  } catch (e) { /* */ }
  if (!glide) {
    const grounded = link.onGround !== false;
    if (grounded) {
      wasCarried = false;
      if (lastAt) lastStep = { x: at.x - lastAt.x, z: at.z - lastAt.z };
      lastAt = { x: at.x, z: at.z }; lastLevel = at.y;
      return;
    }
    if ((link.velocity?.y ?? 0) > 0.5 && !wasCarried) return;   // (rising: not his own float)
    let st: string | null = null;
    try { st = animation(link.actor)?.[0]?.name ?? null; } catch (e) { /* */ }
    if (st && CLIMB.test(st)) return;                              // (climbing: the climb guard's, not a float)
    // just off the ground (or a carried attack ended off it): the glide begins at the level he left
    const level = lastLevel ?? at.y;
    glide = { x: at.x, y: level, z: at.z, vx: wasCarried ? 0 : lastStep.x, vz: wasCarried ? 0 : lastStep.z, run: 0, still: 0, afterAttack: wasCarried };
    wasCarried = false; wallAhead = false;
    if (floatLogs++ < 20) log.info(`bryblee: form ${form}: floating off the ground at ${level.toFixed(1)} m`);
  }
  const G = glide;
  // landing: ground just under it
  if (floorBelow !== null && G.y - floorBelow < 0.35) {
    glide = null; lastAt = null; lastLevel = floorBelow;
    if (floatLogs++ < 20) log.info(`bryblee: form ${form}: landed after floating ${G.run.toFixed(1)} m`);
    floatHeld = true;   // (this frame too: no fall damage on landing)
    return;
  }
  // a wall ahead stops the glide
  const sp = Math.hypot(G.vx, G.vz);
  if (sp > 0.001 && !wallAhead) {
    try {
      void ray({ x: G.x, y: G.y + 0.8, z: G.z }, { x: G.x + G.vx / sp * 0.6, y: G.y + 0.8, z: G.z + G.vz / sp * 0.6 },
               { characters: false, ignore: puppetKey ?? undefined }).then((h: any) => {
        if (h?.hit && !((h.normal?.y ?? 0) > 0.6) && glide === G) { wallAhead = true; G.vx = 0; G.vz = 0; }
      }).catch(() => { /* */ });
    } catch (e) { /* */ }
  }
  G.x += G.vx; G.z += G.vz;
  G.run += sp; if (sp < 0.02) G.still++;
  if (G.afterAttack) G.y -= 0.12;                              // (after an attack ends over a gap: down at once)
  else if (G.run >= fl.gap || G.still > 30) G.y -= 0.08;     // (past its float: it sinks, safely)
  floatHeld = true;
  try { setPosition(link.actor, { x: G.x, y: G.y, z: G.z }); } catch (e) { /* */ }
}
// No climbing as a creature: Link's own climbs (his graph's ClimbSt, ClimbWait, ClimbMove, ClimbJump, CliffHold...,
// Ladder..., SwimHangClimb, SwimToClimb) are seen in his body slot and undone: he is put back where he stood on the
// ground a third of a second before, a step back from the wall
const CLIMB = /^(Climb|Cliff|Ladder)|HangClimb|ToClimb/;
const groundTrail: { f: number; x: number; y: number; z: number }[] = [];   // (where Link stood, the last second)
let climbLogs = 0;
let letGoAt = -100;
// While Link is in a climb (and a few frames after) he and the creature are held where he last stood on the ground,
// the frame before the climb began: the creature never goes up the wall, it stops at it
let climbHold: { x: number; y: number; z: number } | null = null, climbHoldUntil = 0;
// Never reaching a wall: a ray at waist height along the way Link moves, 1 m ahead, each frame (answered a frame
// later); while he moves toward a wall it finds (a surface not a floor), the left stick is kept from the game (the
// controller filter), so he stops short of it and no climb, no ledge grab and no climb prompt ever begins. Stick away
// from it and he moves on. (v0.7.4 let a climb begin and ended it: Link's climb prompt and a twitch up the wall showed)
// Never reaching a wall: the stick's way in the world (its angle from the camera's facing; which way its x turns is
// learned from how Link moves while he is free), a ray at waist height 1.2 m along it each frame (answered a frame
// later), and while a wall is within 1 m that way the controller filter takes from the stick the part that pushes into
// the wall: he stops short of it, turns and slides along it freely, and no climb, ledge grab or prompt begins.
// (v0.7.5/0.7.6 cast along his movement and kept the whole stick: stopped, he cast nothing, crept on and climbed.)
let camYaw = 0, stickSign = 1, signErr = [0, 0];
let wall: { nx: number; nz: number; dist: number; f: number } | null = null;
let wallLogs = 0;
const rad = (d: number) => d * Math.PI / 180;
function angDiff(a: number, b: number) { return Math.abs(((a - b + 540) % 360) - 180); }
// The world way (unit x, z) a stick (sx, sy) points, for this camera and sign
function stickWorld(sx: number, sy: number, sign = stickSign) {
  const a = camYaw + Math.atan2(sign * sx, sy) * 180 / Math.PI;
  return { x: Math.sin(rad(a)), z: Math.cos(rad(a)) };
}
function wallWatch(link: any) {
  try {
    const c = camera.state();
    if (c?.position && c?.target) camYaw = Math.atan2(c.target.x - c.position.x, c.target.z - c.position.z) * 180 / Math.PI;
  } catch (e) { /* */ }
  const s = pad.state(), sx = s.left?.x ?? 0, sy = s.left?.y ?? 0, mag = Math.hypot(sx, sy);
  const v = link.velocity, sp = v ? Math.hypot(v.x, v.z) : 0, at = link.position;
  // learning the stick's sign while Link moves freely where it points
  if (mag > 0.5 && sp > 1 && !wall && !glide && !carried() && link.onGround !== false) {
    const vy = Math.atan2(v.x, v.z) * 180 / Math.PI;
    for (const [i, sign] of [[0, 1], [1, -1]] as const) {
      const w = stickWorld(sx, sy, sign);
      signErr[i] = signErr[i] * 0.95 + angDiff(Math.atan2(w.x, w.z) * 180 / Math.PI, vy) * 0.05;
    }
    stickSign = signErr[0] <= signErr[1] ? 1 : -1;
  }
  if (wall && frame - wall.f > 3) wall = null;
  if (!at || mag < 0.2 || glide || carried()) return;
  const w = stickWorld(sx, sy);
  try {
    void ray({ x: at.x, y: at.y + 0.6, z: at.z }, { x: at.x + w.x * 1.2, y: at.y + 0.6, z: at.z + w.z * 1.2 },
             { characters: false, water: false, ignore: puppetKey ?? undefined }).then((h: any) => {
      if (!h?.hit || (h.normal?.y ?? 0) > 0.5 || h.distance > 1.0) return;
      const nl = Math.hypot(h.normal?.x ?? 0, h.normal?.z ?? 0);
      const n = nl > 0.01 ? { x: h.normal.x / nl, z: h.normal.z / nl } : { x: -w.x, z: -w.z };
      if (!wall && wallLogs++ < 20) log.info(`bryblee: form ${form}: a wall ${h.distance.toFixed(2)} m ahead (${h.kind ?? "?"}): the stick kept from it`);
      wall = { nx: n.x, nz: n.z, dist: h.distance, f: frame };
    }).catch(() => { /* */ });
  } catch (e) { /* */ }
}
// The filter's part: the stick's push into the wall taken out (its way along the wall kept)
function stickOffWall(d: any) {
  if (!form || !wall || frame - wall.f > 3 || !d.left) return;
  const sx = d.left.x, sy = d.left.y, mag = Math.hypot(sx, sy);
  if (mag < 0.05) return;
  const w = stickWorld(sx, sy), into = -(w.x * wall.nx + w.z * wall.nz);
  if (into <= 0) return;   // (away from it, or along it)
  const wx = (w.x + wall.nx * into) * mag, wz = (w.z + wall.nz * into) * mag, m2 = Math.hypot(wx, wz);
  if (m2 < 0.05) { d.left.x = 0; d.left.y = 0; return; }
  const a = Math.atan2(wx, wz) * 180 / Math.PI - camYaw;   // (back to the stick: the angle from the camera's facing)
  d.left.x = stickSign * Math.sin(rad(a)) * m2;
  d.left.y = Math.cos(rad(a)) * m2;
}
// Where the creature's body is: on Link, or while carried on the attack's own point (a lunge's, else where it began)
// at the attack's height above the ground there
function bodyAt(link: any) {
  if (carried()) {
    const g = atk!.lunge && atk!.a.lunge && atk!.n >= atk!.a.lunge.from ? atk!.lunge.pos : atk!.base;
    if (g) return { x: g.x, y: g.y + hover(), z: g.z };
  }
  if (glide) return { x: glide.x, y: glide.y, z: glide.z };
  if (climbHold && frame <= climbHoldUntil) return { ...climbHold };
  return link?.position ?? null;
}
const puppetInfo = () => (puppetKey ? list({ key: puppetKey, limit: 1 })[0] ?? null : null);
export const transformed = () => form !== null;

// Link's own Y (his sword) and B kept from the game while he is a creature (and X for one that does not jump). The
// filter is on only while he is one (and until the B and Y that turned him back are let go): any filter on the pad
// stands between the game and the controller (a frame late, the game reading the draft), and v0.3 to v0.6.5 kept it on
// all the time, Link's own ZL lock-on and sword included.
// (v0.7.8, off by default since v0.7.9: the mask was not the cause. ZL was kept from the game by Longshot's host while
// a usable item (a Soul) is selected, host/pad_mods.c; the local Longshot change reserves ZR only.)
// The game's own lock-on does not take while the Bryblee mask (the Zora mask's slot, its game files the Zora mask's
// but the model) is worn: plain Link with it on gets LockOnWait and Navi never locks (run 2026-12-14 17:52), as every
// form did. While Link is a creature the mask is lowered in the game's own state (PlayerStatus.IsActiveHeadArmor 0:
// the creature hides him and it anyway) and put back on when he turns back; meanwhile the form counts it as worn.
// D-pad up while transformed takes it off for good (and turns him back), as before.
const MASK_ON_FLAG = "PlayerStatus.IsActiveHeadArmor";
let maskLowered = false;
export const maskHeldByForm = () => maskLowered;
function lowerMask() {
  if (maskLowered || !settings.get("maskOffInForm")) return;
  try {
    if (flags.get(MASK_ON_FLAG) !== 1) return;
    const ok = flags.set(MASK_ON_FLAG, 0);
    maskLowered = !!ok;
    log.info(`bryblee: the mask lowered while transformed (for the game's lock-on): ${ok ? "done" : "refused"}`);
  } catch (e) { log.warn(`bryblee: the mask cannot be lowered: ${e}`); }
}
function raiseMask(putBack: boolean) {
  if (!maskLowered) return;
  maskLowered = false;
  if (!putBack) return;
  try { const ok = flags.set(MASK_ON_FLAG, 1); log.info(`bryblee: the mask put back on: ${ok ? "done" : "refused"}`); }
  catch (e) { log.warn(`bryblee: the mask cannot be put back on: ${e}`); }
}
let lastUp = false;
let padSub: any = null;
function padHold(on: boolean) {
  if (on && !padSub) {
    try {
      padSub = pad.intercept((d: any) => {
        if (!form && !holdUntilUp) return;
        d.buttons.y = false;
        // (a let-go: B held for the game by the filter itself, 8 frames; v0.7.5's press() never reached the game: Link
        // hung on the vines with the Let Go prompt up)
        d.buttons.b = !!form && frame - letGoAt <= 8;
        stickOffWall(d);   // (a wall ahead: no stick into it)
        if (form && !FORMS[form].jumps) d.buttons.x = false;
      });
    } catch (e) { log.warn(`bryblee: Link's buttons cannot be kept from the game while transformed: ${e}`); }
  } else if (!on && padSub) {
    try { padSub.off(); } catch (e) { /* */ }
    padSub = null;
  }
}

// What the stand-in played (the first 80 of each form, for the log): its Wait asks, and what the rules made of them
let playsLogged = 0;
animated.on((e: any) => {
  if (!puppetKey || e.key !== puppetKey || playsLogged >= 80) return;
  playsLogged++;
  log.info(`bryblee: form ${form}: slot ${e.slot} ${e.name} (${e.result})`);
});

// ---- playing a state ----------------------------------------------------------------------------------------------
const warned = new Set<string>();
// With Longshot's name check opened every state of the graph plays (a name the game does not find does nothing): only
// the stock Longshot is held to its list. (v0.6.6 held the opened one to `accepted` and `extra` too, and skipped
// Phantom Ganon's BasicAttack_Loop and BasicAttack_Shoot: the energy ball's charge and throw.)
function playable(n: string) {
  return fullPlay || FORMS[form!].accepted.includes(n);
}
const attacksOf = (f: Form) => (fullPlay && f.fullAttacks ? f.fullAttacks : f.attacks);
const idleCycleOn = (f: Form) => !!f.idleCycle?.length && !playable(f.roles.idle[0]);
// The stand-in's own plays of its body slot are kept out (should it ask for any)
function cancelOwn() { if (puppetKey) setAnimationRules([{ key: puppetKey, slot: 0, cancel: true }]); }
// `restart`: when the slot already plays `n`, the game's play does nothing (v0.5.1: a Lizalfos slash, JumpWeaponAttack,
// right after its leap, which ends in it, was lost), so the slot is emptied now and `n` played next frame
function show(p: any, n: string, blend = 6, rate?: number, restart = false) {
  if (restart) {
    let now: string | null = null;
    try { now = animation(p.actor)?.[0]?.name ?? null; } catch (e) { /* */ }
    if (now === n) { stopAnimation(p.actor, 0, { blend: 0 }); pending = { n, blend, rate }; showing = n; shownAt = frame; return; }
  }
  if (!playable(n)) {   // (a state outside the list never plays on a stand-in: skipped, so the last one keeps going)
    if (!warned.has(`${form}:${n}`)) { warned.add(`${form}:${n}`); log.warn(`bryblee: form ${form}: ${n} is not a state Longshot plays on the stand-in: skipped`); }
    return;
  }
  try { play(p.actor, 0, n, { blend }); } catch (e) { log.warn(`bryblee: form ${form}: ${n}: ${e}`); }
  if (rate) setAnimRate(p.actor, 0, rate); else clearAnimRate(p.actor, { slot: 0 });
  showing = n; shownAt = frame;
}
function showRole(p: any, r: Role) {
  const f = FORMS[form!];
  if (r === "idle" && idleCycleOn(f)) {
    idleIndex = 0; idleAt = frame;
    show(p, f.idleCycle![0][0], 10, undefined, true);
    role = r;
    return;
  }
  const n = f.roles[r].find((x) => playable(x));
  if (n) show(p, n, r === "jump" ? 2 : 6, n !== f.roles[r][0] ? f.rates?.[r] : undefined);   // (a borrowed state's speed)
  role = r;
}
// A state that does not loop ends, and the stand-in's own behaviour plays nothing after it (it would hold its last
// pose): every 10 frames the body slot is read, and when it is empty or holds another state the role's state plays again.
let slotLogs = 0;
function keepAlive(p: any, r: Role) {
  let now: string | null = null;
  try { now = animation(p.actor)?.[0]?.name ?? null; } catch (e) { return; }
  if (slotLogs < 16 && frame % 60 === 0) { slotLogs++; log.info(`bryblee: form ${form}: ${r}: slot 0 reads ${now ?? "empty"} (shown ${showing})`); }
  if (now !== showing) showRole(p, r);
}

// ---- Link and the stand-in ----------------------------------------------------------------------------------------
function setLinkShown(link: any, shown: boolean) {
  setVisible(link.actor, shown);
  if (!shown) {
    // (his sword, shield and worn mask are actors of their own, bound to him: hide the ones on him)
    hidden = [];
    for (const a of list({ near: { position: link.position, within: 1.5 }, limit: 32 }))
      if (/^(Weapon_|Armor_)/.test(a.file) && setVisible(a.actor, false)) hidden.push(a.key);
  } else {
    for (const key of hidden) { const a = list({ key, limit: 1 })[0]; if (a) setVisible(a.actor, true); }
    hidden = [];
  }
}

async function start(soul: string) {
  const f = FORMS[soul];
  const link = linkInfo();
  if (!f || !link || !link.position || busy) return;
  busy = true;
  try {
    yaw = link.rotation?.yaw ?? 0;
    const types = settings.get("mirrorWeapons") && f.mirrored ? [f.mirrored, ...f.puppets] : f.puppets;
    for (const type of types) {
      const key = await spawn({ type, position: link.position, rotation: { yaw } });
      if (!key) { log.warn(`bryblee: form ${soul}: the game made no ${type}`); continue; }
      const p = list({ key, limit: 1 })[0];
      const now = linkInfo();
      if (!p || !now) { remove(key); continue; }
      puppetKey = key; form = soul; playsLogged = 0; role = null; atk = null; queued = false; comboStep = 0;
      cancelOwn();
      if (!settings.get("showLink")) setLinkShown(now, false);
      fullPlay = false; detected = false;   // (asked once its animation controller is up: tick)
      groundTrail.length = 0; climbLogs = 0; climbHold = null; glide = null; lastAt = null; lastLevel = null; wasCarried = false;
      if (FORMS[soul].view) { try { camera.setFovScale(FORMS[soul].view!); } catch (e) { log.warn(`bryblee: the view cannot be widened: ${e}`); } }
      if (!settings.get("zlNoFilter")) padHold(true);
      lowerMask();   // (test: with "ZL test: no controller filter" on, none)
      log.info(`bryblee: transformed into ${soul} (${type}, key ${key})`);
      return;
    }
    log.warn(`bryblee: form ${soul}: no stand-in could be made`);
  } finally {
    busy = false;
  }
}

export function end(why: string) {
  if (!form) return;
  raiseMask(why !== "the mask came off" && why !== "D-pad up");
  if (puppetKey) remove(puppetKey);
  if (shot) { try { shot.ball?.release(); } catch (e) { /* */ } shot = null; }
  dropCharge();
  clearAnimationRules();
  try { clearSpeedRate(); } catch (e) { /* */ }
  if (FORMS[form].view) { try { camera.setFovScale(1); } catch (e) { /* */ } }
  const link = linkInfo();
  if (link) setLinkShown(link, true);
  log.info(`bryblee: back to Link (${why})`);
  holdUntilUp = true;   // (the B that turned him back, or a Y still held, must not reach the game)
  form = null; puppetKey = null; role = null; atk = null; queued = false; comboStep = 0; pending = null; fullPlay = false; detected = false;
}

// ---- hits ---------------------------------------------------------------------------------------------------------
function forward() { return { x: Math.sin(yaw * Math.PI / 180), z: Math.cos(yaw * Math.PI / 180) }; }
// A target: anything with health left but Link, the stand-in, characters and Link's gear (v0.5.0 counted only actor
// files named Enemy_*, and its swings never found the Deku Baba in front of them)
function isEnemy(a: any) {
  if (!a.position || a.key === puppetKey || (a.life ?? 0) <= 0) return false;
  if (/^Land_/.test(a.file || "") || /^Land_/.test(a.type || "")) return false;   // (cuttable plants: not targets)
  // (a Deku Baba leaves an Enemy_Dekubaba_DekuStickDrop of type Default with 100 life: not a creature, never hit)
  if (a.type === "Default" || /Drop$/.test(a.file || "")) return false;
  if (/Enemy/.test(a.type || "") || /^Enemy_/.test(a.file || "")) return true;
  return !/^(Player|Npc)/.test(a.type || "") && !/^(Player|Npc|Armor_|Weapon_|Obj_)/.test(a.file || "");
}
// What is near a swing, logged for the first attacks: each actor's type, file, life and distance, and whether it is a target
let scans = 0;
function scan(at: any) {
  if (scans >= 15 || !at) return;
  scans++;
  const near = list({ near: { position: at, within: 5 }, nearest: true, limit: 8 })
    .filter((a: any) => a.key !== puppetKey && a.type !== "Player" && a.position);
  const say = near.map((a: any) => `${a.type || "?"}/${a.file || "?"} life ${a.life ?? "-"} ` +
    `${Math.hypot(a.position.x - at.x, a.position.z - at.z).toFixed(1)}m${isEnemy(a) ? " (target)" : ""}`);
  log.info(`bryblee: form ${form}: near the attack: ${say.join(", ") || "nothing within 5 m"}`);
}
// What the hits did (the game's own count): each actor hit while Link is a creature, and Link's own hits (his flinch)
let hitLogs = 0;
damaged.on((e: any) => {
  if (study?.key && (e.sourceKey === study.key || e.ownerKey === study.key || e.key === study.key)) {
    log.info(`bryblee: study ${study.type}: frame ${frame} ${e.key === study.key ? `it took ${e.amount}` : `it hit ${e.type || e.file} for ${e.amount}`} ` +
             `(${e.damageType ?? "no type"}, by ${e.sourceType ?? "?"})`);
  }
  if (!form) return;
  if (e.type === "Player") { hurtPending = true; return; }
  if (hitLogs++ < 30) log.info(`bryblee: form ${form}: ${e.type || e.file} took ${e.amount} (life left ${e.life}, from ${e.sourceKind ?? "a script"})`);
});

// Through a sweep's frames, each enemy whose body is within the weapon's reach in front of the creature takes one hit
function swingHits(p: any, link: any) {
  const f = FORMS[form!];
  const at = p.position ?? link.position, fw = forward();
  if (!at) return;
  const c = { x: at.x + fw.x * f.reach, y: at.y, z: at.z + fw.z * f.reach };
  for (const a of list({ near: { position: c, within: f.radius + 1.2 }, limit: 16 })) {
    if (!isEnemy(a) || hitKeys.has(a.key)) continue;
    const dy = a.position.y - at.y;
    if (dy < -1.5 || dy > 3) continue;
    hitKeys.add(a.key);
    if (a.actor.damage(f.power, link.actor)) log.info(`bryblee: form ${form}: the swing hit ${a.file || a.type}`);
    else log.info(`bryblee: form ${form}: the swing reached ${a.file || a.type}, but the game refused the hit`);
  }
}

// The ranged attack: the creature's energy ball (assets/energyball.png drawn in the world) flown from in front of it
// to the nearest enemy in front within range (or straight ahead), hitting it on arrival
function fire(p: any, link: any) {
  const r = rangedOf(FORMS[form!])!;
  const at = bodyAt(link), fw = forward();
  if (!at || shot) { dropCharge(); return; }
  const h = r.hold ?? { up: 2.0, ahead: 1.2 };
  const from = { x: at.x + fw.x * h.ahead, y: at.y + h.up - 0.8, z: at.z + fw.z * h.ahead };
  // the target: the one ZL holds, else the nearest enemy in front within range
  let target: any = zlTarget ? list({ key: zlTarget, limit: 1 })[0] ?? null : null;
  if (target && !isEnemy(target)) target = null;
  if (!target) for (const a of list({ near: { position: at, within: r.range }, nearest: true, limit: 16 })) {
    if (!isEnemy(a)) continue;
    const dx = a.position.x - at.x, dz = a.position.z - at.z, d = Math.hypot(dx, dz);
    if (d > 0.5 && (dx * fw.x + dz * fw.z) / d < 0.7) continue;
    target = a; break;
  }
  // Thrown down from his height, as in his fight: at a target, straight down at it (its middle); with none, ahead and
  // down at 45 degrees to the ground at Link's feet height (as far ahead as it is high), where it bursts
  const ground = atk?.base?.y ?? at.y - hover(), drop = Math.max(1, from.y - ground);
  const to = target ? { x: target.position.x, y: target.position.y + 0.5, z: target.position.z }
                    : { x: from.x + fw.x * drop, y: ground, z: from.z + fw.z * drop };
  // (the held ball follows the creature by offsets: it is let go and the thrown one drawn where it was, in the world)
  dropCharge();
  let ball: any = null;
  try { ball = world.billboard(from, { image: "assets/energyball.png", size: 1.6 }); }
  catch (e) { log.warn(`bryblee: form ${form}: the energy ball cannot be drawn: ${e}`); }
  shot = { ball, target, from, to, travelled: 0, length: Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z), frames: 0 };
}
function flyShot(link: any) {
  if (!shot) return;
  const r = form ? rangedOf(FORMS[form]) : undefined;
  const s = shot;
  s.frames++;
  s.travelled += (r?.speed ?? 18) / 60;
  const t = Math.min(1, s.travelled / Math.max(0.1, s.length));
  try { s.ball?.moveTo({ x: s.from.x + (s.to.x - s.from.x) * t, y: s.from.y + (s.to.y - s.from.y) * t, z: s.from.z + (s.to.z - s.from.z) * t }); } catch (e) { s.ball = null; }
  if (t >= 1 || s.frames > 180) {
    if (s.target && s.target.actor.alive() && r && s.target.actor.damage(r.power, link.actor))
      log.info(`bryblee: form ${form}: the shot hit ${s.target.file || s.target.type}`);
    // its burst where it lands: each enemy within 2 m of it takes the hit too (once)
    if (r) for (const a of list({ near: { position: s.to, within: 2 }, limit: 8 })) {
      if (!isEnemy(a) || a.key === s.target?.key) continue;
      if (a.actor.damage(r.power, link.actor)) log.info(`bryblee: form ${form}: the shot's burst hit ${a.file || a.type}`);
    }
    try { s.ball?.release(); } catch (e) { /* */ }
    shot = null;
  }
}

// ---- attacks ------------------------------------------------------------------------------------------------------
function beginAttack(p: any, a: Attack, ranged: boolean) {
  atk = { a, n: 0, step: 0, stepAt: 0, ranged }; hitKeys.clear(); role = null;
  if (p.position) atk.base = { x: p.position.x, y: p.position.y, z: p.position.z };   // (the ground it began on)
  if (a.lunge && p.position) {
    // the way it goes, fixed now; a ray at 1.2 m along it (walls and objects, not creatures, not a floor or slope it
    // meets: v0.6.4 stopped short on rising ground) shortens it
    const dir = forward(), mine = atk, from = { x: p.position.x, y: p.position.y + 1.2, z: p.position.z };
    mine.lunge = { dir, max: a.lunge.distance, done: 0, pos: { x: p.position.x, y: p.position.y, z: p.position.z },
                   ground: null, noGround: false, stopped: null };
    const to = { x: from.x + dir.x * a.lunge.distance, y: from.y, z: from.z + dir.z * a.lunge.distance };
    try {
      void ray(from, to, { characters: false, water: false, ignore: puppetKey ?? undefined }).then((h: any) => {
        if (h?.hit && mine.lunge && !((h.normal?.y ?? 0) > 0.6)) { mine.lunge.max = Math.max(0, h.distance - 0.6);
          log.info(`bryblee: form ${form}: the lunge stops short at ${mine.lunge.max.toFixed(1)} m (${h.kind ?? "something"} in the way)`); }
      }).catch(() => { /* */ });
    } catch (e) { /* (no ray: the whole distance) */ }
  }
  if (a.hits.length || ranged) scan(p.position);
  show(p, a.steps[0][0], 3, undefined, true);
  try { setSpeedRate(0.25); } catch (e) { /* */ }   // (Link held nearly still: the creature attacks, or lunges, from there)
}
function attackTick(p: any, link: any): boolean {
  if (!atk) return false;
  const f = FORMS[form!], a = atk.a;
  // a segmented attack: after each sweep but its last, a press carries it on to the next sweep, else it stops there
  if (a.segments && !atk.ranged) {
    const i = a.hits.findIndex((h) => atk!.n === h[1] + CANCEL_AFTER);
    if (i >= 0 && i < a.hits.length - 1) {
      if (queued) queued = false;
      else return stopAttack(true);
    }
  }
  // a chained press: the next attack cuts in once this one's last hit is done
  if (queued && !atk.ranged && comboStep > 0 && atk.n >= lastHitEnd(a) + CANCEL_AFTER) {
    const list = attacksOf(f);
    queued = false;
    if (attackIndex < list.length) {
      beginAttack(p, list[attackIndex++], false);
      return true;
    }
  }
  // a lunge: Link moved along its way each frame (his controller sets his own speed every frame, so a velocity written
  // lasted no frame: v0.6.2 did not move him), eased out, from the lunge's own point (Link's snapshot is a frame behind
  // a write). Its height is the ground's: a ray down two steps ahead each frame (answered a frame later); a rise of
  // more than 0.6 m in a step, or no ground within 2.5 m below (a ledge), ends it there (v0.6.5 kept Link's height and
  // slid him into slopes and off the floor)
  const L = atk.lunge;
  if (a.lunge && L && !L.stopped && atk.n >= a.lunge.from && atk.n < a.lunge.to) {
    const t = (atk.n + 1 - a.lunge.from) / (a.lunge.to - a.lunge.from);
    const want = L.max * (1 - (1 - t) * (1 - t));   // (ease-out: fast, then slowing to a stop)
    const step = Math.max(0, want - L.done);
    const floats = !!FORMS[form!].float;
    const q = L.pos, gy = L.noGround && floats ? q.y : L.ground ?? q.y;   // (a flier goes on over a gap at its level)
    if (L.noGround && !floats) L.stopped = "a ledge";
    else if (gy - q.y > 0.6) L.stopped = "a rise too steep";
    else {
      L.done += step;
      q.x += L.dir.x * step; q.z += L.dir.z * step; q.y = gy;
      // (Link and the creature are put at the body's point each frame by tick)
      const ax = q.x + L.dir.x * step * 2, az = q.z + L.dir.z * step * 2;
      try {
        void ray({ x: ax, y: q.y + 1.5, z: az }, { x: ax, y: q.y - 2.5, z: az },
                 { characters: false, ignore: puppetKey ?? undefined }).then((h: any) => {
          if (!h || L.stopped) return;
          if (h.hit) { L.ground = h.position.y; L.noGround = false; } else L.noGround = true;
        }).catch(() => { /* */ });
      } catch (e) { /* (no ray: the height kept) */ }
    }
    if (L.stopped || atk.n + 1 === a.lunge.to) {
      log.info(`bryblee: form ${form}: lunged ${L.done.toFixed(1)} m${L.stopped ? ` (stopped at ${L.stopped})` : ""}`);
      L.stopped ??= "its end";
    }
  }
  // its steps in turn, each for its own length
  if (atk.n - atk.stepAt >= a.steps[atk.step][1]) {
    atk.step++; atk.stepAt = atk.n;
    if (atk.step < a.steps.length) show(p, a.steps[atk.step][0], 3, undefined, true);
  }
  if (atk.ranged) {
    const r = rangedOf(f)!;
    // the ball made in his raised hand and grown from a fifth of its size to the whole, kept there as he moves
    if (r.chargeFrom !== undefined && atk.n >= r.chargeFrom && atk.n < r.fireAt) {
      const grow = 0.2 + 0.8 * (atk.n - r.chargeFrom) / Math.max(1, r.fireAt - r.chargeFrom);
      const off = holdOffset(r, 1.6 * grow);
      if (!charge) {
        try {
          const ball = world.billboard(off, { image: "assets/energyball.png", size: 1.6 });
          ball.follow(p.actor);
          charge = { ball, size: grow };
        } catch (e) { log.warn(`bryblee: form ${form}: the energy ball cannot be drawn: ${e}`); charge = { ball: null, size: grow }; }
      }
      try { charge.ball?.setScale(grow); charge.ball?.moveTo(off); } catch (e) { /* */ }
    }
    if (atk.n === r.fireAt) fire(p, link);
  }
  for (const [h0, h1] of a.hits) {
    if (atk.n === h0) hitKeys.clear();
    if (atk.n >= h0 && atk.n < h1) swingHits(p, link);
  }
  atk.n++;
  if (atk.step >= a.steps.length) return stopAttack(false);
  return true;
}
// The attack over (played through, or `early`: stopped after a sweep, its rest cut): the combo with it
function stopAttack(early: boolean): boolean {
  atk = null;
  dropCharge();
  lastAttackEnd = frame;
  queued = false; comboStep = 0;
  role = null;   // (the role's state played again: from a cut attack, cross-faded)
  if (early) log.info(`bryblee: form ${form}: the combo stopped after a swing (no press)`);
  try { clearSpeedRate(); } catch (e) { /* */ }
  return false;
}

// ---- once a frame, in play ----------------------------------------------------------------------------------------
// `maskWorn`: the Bryblee mask is on; `chosen`: the Soul chosen in Quick Select, or null.
export function tick(maskWorn: boolean, chosen: string | null) {
  frame++;
  const b = pad.state().buttons;
  const zr = b.zr && !lastZR, yPress = b.y && !lastY, bPress = b.b && !lastB;
  lastZR = b.zr; lastY = b.y; lastB = b.b;
  if (holdUntilUp && !b.y && !b.b) holdUntilUp = false;
  if (!form && !holdUntilUp && padSub) padHold(false);   // (the controller the game's own again)

  if (!form) {
    if (zr && maskWorn && chosen && FORMS[chosen]) void start(chosen);
    return;
  }
  const upNow = !!b.dpadUp, upPress = upNow && !lastUp;
  lastUp = upNow;
  if (maskLowered && upPress) return end("D-pad up");   // (the mask taken off for good: it is already off in the game)
  if (!maskWorn && !maskLowered) return end("the mask came off");
  if (chosen !== form) return end(chosen ? `${chosen} chosen` : "no Soul chosen");
  if (bPress && frame - letGoAt > 12) return end("B");

  const p = puppetInfo();
  const link = linkInfo();
  if (!p) return end("the stand-in is gone");
  if (!detected) {
    // Does this Longshot play states outside its list (its name check opened)? Asked once, with the form's first extra
    // state, when the stand-in's animation controller is up (a stock Longshot refuses the name: an ArgumentError)
    let ready = false;
    try { ready = !!animation(p.actor); } catch (e) { /* */ }
    if (ready) {
      detected = true;
      const ex = FORMS[form].extra;
      if (ex?.length) {
        try { play(p.actor, 0, ex[0], { blend: 0 }); fullPlay = true; } catch (e) { fullPlay = false; }
        log.info(`bryblee: form ${form}: ${fullPlay ? "its own states play (Longshot's name check is open)" :
          "only the states in Longshot's list play (stock Longshot: idle cycle and substitute attacks)"}`);
        role = null;   // (the role's state chosen again with this known)
      }
    }
  }
  if (pending) { const q = pending; pending = null; show(p, q.n, q.blend, q.rate); }
  if (!link || !link.position) return;
  if (frame % 30 === 0) {   // (the game may show him again, and draw an item he takes out)
    if (link.visible && !settings.get("showLink")) setVisible(link.actor, false);
    for (const a of list({ near: { position: link.position, within: 1.5 }, limit: 32 }))
      if (/^(Weapon_|Armor_)/.test(a.file) && a.visible && setVisible(a.actor, false)) hidden.push(a.key);
  }

  // the way it faces: what Link targets while ZL is held (he faces it), else the way he moves, kept while he stands
  const v = link.velocity, speed = v ? Math.hypot(v.x, v.z) : 0;
  const before = yaw;
  // ZL: the creature locks on itself (Link's own lock-on is not seen while he is hidden): the nearest enemy within 15 m,
  // the one in front first, kept while ZL is held and it lives; it faces it, walking or standing. No enemy: Link's facing.
  if (b.zl) {
    let t = zlTarget ? list({ key: zlTarget, limit: 1 })[0] : null;
    if (!t || !isEnemy(t)) { t = pickTarget(link); zlTarget = t?.key ?? null; if (t) log.info(`bryblee: form ${form}: ZL on ${t.file || t.type}`); }
    if (t && link.position) yaw = Math.atan2(t.position.x - link.position.x, t.position.z - link.position.z) * 180 / Math.PI;
    else if (link.rotation) yaw = link.rotation.yaw;
  } else {
    zlTarget = null;
    if (v && speed > 0.3 && !atk) yaw = Math.atan2(v.x, v.z) * 180 / Math.PI;   // (kept through an attack: a lunge's moves turned it)
  }
  wallWatch(link);
  // a climb undone (not in a carried attack, which places Link itself): the fallback, if one begins all the same
  if (!carried() && link.position) {
    let now: string | null = null;
    try { now = animation(link.actor)?.[0]?.name ?? null; } catch (e) { /* */ }
    if (now && CLIMB.test(now)) {
      // (moving him did not end a climb: v0.7.1 put him back 49 times while he climbed on, and put a floating or
      // lunging creature back where it began. He lets go himself: B, the game's let-go, let through and pressed;
      // meanwhile he is held at the foot of the wall, so the creature never climbs (v0.7.3 let it start up the wall))
      if (!glide) {
        if (!climbHold) { const g = groundTrail[0]; climbHold = g ? { x: g.x, y: g.y, z: g.z } : { ...link.position }; }
        climbHoldUntil = frame + 10;
        try { setPosition(link.actor, climbHold!); } catch (e) { /* */ }
      }
      glide = null;   // (no float fighting a climb: v0.7.5 floated a climbing Link, "landed after floating 0.0 m" over and over)
      if (frame - letGoAt > 16) {
        letGoAt = frame;
        if (climbLogs++ < 20) log.info(`bryblee: form ${form}: no climbing (${now}): let go`);
      }
    } else if (climbHold && frame <= climbHoldUntil) {
      try { setPosition(link.actor, climbHold); } catch (e) { /* */ }   // (settling at the foot of the wall)
    } else if (link.onGround !== false && !now?.startsWith("Fall")) {
      climbHold = null;
      groundTrail.unshift({ f: frame, x: link.position.x, y: link.position.y, z: link.position.z });
      if (groundTrail.length > 60) groundTrail.length = 60;
    }
  }
  floatTick(link);
  const body = bodyAt(link);
  if (carried() && body) {
    try { setPosition(link.actor, body); } catch (e) { /* */ }
    carryUntil = frame + 30;
  }
  if (frame <= carryUntil || floatHeld || climbHold) { try { resetAirPeak(); } catch (e) { /* */ } }   // (no fall damage from a carry's or float's height)
  if (body) {
    const lift = !carried() ? FORMS[form].float?.lift ?? 0 : 0;   // (a flier drawn floating; a carried attack sets its own height)
    // (test: with "ZL test" on, the creature is lifted 4 m while ZL is held, out of the line from Link to his target)
    const aside = settings.get("zlAside") && b.zl ? 4 : 0;
    setPosition(p.actor, lift || aside ? { x: body.x, y: body.y + lift + aside, z: body.z } : body);
  }
  setRotation(p.actor, { yaw, pitch: 0, roll: 0 });

  const f = FORMS[form];
  const grounded = link.onGround !== false;
  airFrames = grounded ? 0 : airFrames + 1;
  const rising = !grounded && (v?.y ?? 0) > 1.5;   // (X: Link's own jump, seen as he leaves the ground going up)
  guardFrames = b.zl && speed < 0.3 ? guardFrames + 1 : 0;
  flyShot(link);

  // Link hit: the creature's flinch (any melee attack under way stops)
  if (hurtPending) {
    hurtPending = false;
    if (f.hurt && !(atk && atk.ranged)) { atk = null; queued = false; comboStep = 0; beginAttack(p, { steps: [f.hurt], hits: [] }, false); }
  }

  // attacks: Y the next of the creature's attacks (a press during one queues the next), ZR its ranged attack
  // A press during an attack chains the next one when it comes before CHAIN_GRACE frames after the attack's last hit;
  // one press is kept, more are dropped, as Link's are: mashing Y gives the combo once, not a swing a press
  if (yPress && atk && !atk.ranged && comboStep > 0 && atk.n <= segEnd(atk.a, atk.n) + CHAIN_GRACE) queued = true;
  if (!atk) {
    if (yPress) {
      const list = attacksOf(f);
      attackIndex = 0;   // (a press with no attack under way starts the combo from its first attack, as Link's CutS1)
      comboStep = 1;
      beginAttack(p, list[attackIndex++], false);
    }
    else if (zr && rangedOf(f) && !shot) beginAttack(p, { steps: rangedOf(f)!.steps, hits: [] }, true);
  }
  if (attackTick(p, link)) return;

  let want: Role;
  if (f.jumps && (rising || (role === "jump" && !grounded))) want = "jump";
  else if (airFrames > 12 && (v?.y ?? 0) < -2) want = "air";   // (falling for real, not a slope's flicker)
  else if (guardFrames > 0) want = "guard";
  else if (speed < 0.3) {
    let turn = Math.abs(((yaw - before + 540) % 360) - 180);
    want = turn > 25 ? "turn" : "idle";
  } else want = speed < 3 ? "walk" : "run";
  if (want === "turn" && role === "idle") want = "idle";   // (a turn on the spot: the idle stays, the creature turns)
  if (want !== role) showRole(p, want);
  else if (want === "guard" && f.guardHold !== undefined && frame - shownAt === f.guardHold) {
    try { setAnimRate(p.actor, 0, 0); } catch (e) { /* */ }   // (the guard braced and held while ZL is)
  }
  else if (want === "guard" && f.guardHold === undefined && frame % 20 === 0) showRole(p, want);
  else if (want === "idle" && idleCycleOn(f)) {   // (the idle cycle: the next pose when this one's time is up)
    const c = f.idleCycle!;
    if (frame - idleAt >= c[idleIndex % c.length][1]) {
      idleIndex = (idleIndex + 1) % c.length; idleAt = frame;
      show(p, c[idleIndex][0], 15, undefined, true);
    }
  }
  else if (frame % 10 === 0 && frame - shownAt >= 10) keepAlive(p, want);   // (a state that ended: played again)
  // the locomotion blend's inputs: straight ahead at Link's speed
  if (frame % 5 === 0 && (want === "walk" || want === "run")) {
    setAnimVar(p.actor, "DirectionAngle", 0);
    setAnimVar(p.actor, "SideSpeed", 0);
    setAnimVar(p.actor, "ForwardSpeed", speed);
    setAnimVar(p.actor, "MoveSpeed", speed);
    setAnimVar(p.actor, "MoveSpeedRate", 1);
  }
}

// ---- study --------------------------------------------------------------------------------------------------------
// A real creature spawned in front of Link, its own animation plays logged, then taken away: what the forms are tuned from
let study: { key: string; until: number; lines: number; type: string; last?: any; made: boolean } | null = null;
animated.on((e: any) => {
  if (!study || e.key !== study.key || study.lines >= 1500) return;
  study.lines++;
  log.info(`bryblee: study ${study.type}: frame ${frame} slot ${e.slot} ${e.name} blend ${e.blend} rate ${e.rate} flags ${e.flags}`);
});
export async function studyTick(which: string | null) {
  if (study) {
    if (!study.key) return;   // (its spawn is still under way)
    const it = list({ key: study.key, limit: 1 })[0];
    if (frame > study.until || !it) {
      log.info(`bryblee: study ${study.type}: done (${study.lines} lines logged)`);
      if (study.made) remove(study.key);
      study = null;
      return;
    }
    // every 15 frames: how high it is above Link and how far it went (a charge's reach, a flier's height)
    if (frame % 15 === 0 && it.position && study.lines < 1500) {
      const l = linkInfo(), was = study.last;
      const moved = was ? Math.hypot(it.position.x - was.x, it.position.z - was.z) : 0;
      study.lines++; study.last = it.position;
      log.info(`bryblee: study ${study.type}: frame ${frame} above Link ${l?.position ? (it.position.y - l.position.y).toFixed(2) : "?"} m, ` +
               `moved ${moved.toFixed(2)} m in 15 frames, ${l?.position ? Math.hypot(it.position.x - l.position.x, it.position.z - l.position.z).toFixed(1) : "?"} m from Link, ` +
               `slot 0 ${(() => { try { return animation(it.actor)?.[0]?.name ?? "empty"; } catch (e) { return "?"; } })()}`);
    }
    return;
  }
  if (!which || form) return;
  const link = linkInfo();
  if (!link?.position) return;
  // one already there (the boss in his own room, fighting) is watched, not made: three minutes for a boss
  const minutes = /DungeonBoss/.test(which) ? 3 : 1;
  const there = list({ near: { position: link.position, within: 120 }, limit: 256 }).find((a: any) => a.file === which || a.type === which);
  if (there) {
    study = { key: there.key, until: frame + minutes * 60 * 60, lines: 0, type: which, made: false };
    log.info(`bryblee: study ${which}: the one here watched (key ${there.key}); its plays, height and moves are logged for ${minutes} minute(s)`);
    return;
  }
  const yawL = link.rotation?.yaw ?? 0, fx = Math.sin(yawL * Math.PI / 180), fz = Math.cos(yawL * Math.PI / 180);
  study = { key: "", until: frame + 60 * 60, lines: 0, type: which, made: true };
  const key = await spawn({ type: which, position: { x: link.position.x + fx * 6, y: link.position.y, z: link.position.z + fz * 6 },
                            rotation: { yaw: yawL + 180 } });
  if (!key) { log.warn(`bryblee: study: the game made no ${which}`); study = null; return; }
  study.key = key; study.until = frame + 60 * 60;
  log.info(`bryblee: study ${which}: made in front of Link (key ${key}); its plays are logged for a minute`);
}
