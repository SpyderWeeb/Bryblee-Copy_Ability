// Bryblee v0.5.1: the ZR transform as a puppet, its moves taken from the real creatures.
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
// Controls (transformed): Y attacks (each press the creature's next attack, each played through; a press during one
// queues the next), ZR fires the creature's ranged attack (Phantom Ganon), B turns back. X jumps and A sprints or rolls
// (Link's own moves: the creature follows, a creature that does not jump keeps X from the game), ZL targets and raises
// the shield (Link's own: the creature faces the target and guards while he stands), L/R open Quick Select. ZR
// transforms; taking the mask off or choosing another item turns back too.

import {
  animated, animation, clearAnimRate, damaged, clearAnimationRules, list, play, remove, setAnimRate, setAnimVar,
  setAnimationRules, setPosition, setRotation, setVisible, spawn, stopAnimation,
} from "longshot/actors";
import { world } from "longshot/gfx";
import { pad } from "longshot/input";
import log from "longshot/log";
import { clearSpeedRate, setSpeedRate } from "longshot/player";
import settings from "longshot/settings";

type Role = "idle" | "walk" | "run" | "turn" | "air" | "jump" | "guard";
type Step = [string, number];                       // a state and how many frames it plays
type Attack = { steps: Step[]; hits: [number, number][] };   // the frames (from its start) its weapon sweeps
type Form = {
  puppets: string[];                                 // stand-ins, best first
  mirrored?: string;                                 // the stand-in with its weapons in the other hands
  accepted: string[];                                // the states Longshot's play takes on the stand-in (probed, v0.4)
  roles: Record<Role, string[]>;                     // states by role, best first
  rates?: Partial<Record<Role, number>>;             // a slot speed for a role that borrows another's state
  attacks: Attack[];                                 // Y: each press the next
  hurt?: Step;                                       // played when Link (under the creature) is hit
  ranged?: { steps: Step[]; fireAt: number; range: number; power: number; speed: number };   // ZR
  reach: number; radius: number; power: number;      // the weapon's sweep: its centre in front, its width; quarter hearts
  jumps: boolean;                                    // the creature has a jump of its own (X)
};

export const FORMS: Record<string, Form> = {
  Stalfos: {   // (the real one: Wait, Walk to close in, Run, QuickTurn, Brake_L/R; its slash, its three cuts, its leap)
    puppets: ["Enemy_Stalfos_BrybleeForm", "Enemy_Stalfos_Haribote"],
    mirrored: "Enemy_Stalfos_BrybleeFormL",
    accepted: ["NoGuardWait", "Walk", "Jump_Ed", "Jump", "WeaponAttack", "WeaponTripleAttackChance", "GuardShock",
               "GuardShockQuick", "BackStep_Ed", "BigDamageBack", "DictionaryPose1", "DictionaryPose2", "JumpAttack_St",
               "QuickTurn", "Sleep", "Stun_Lp"],
    // (Wait, Run, JumpAttack_Lp, JumpAttack, BackStep and WeaponAttackChance are not taken: never used)
    roles: { idle: ["NoGuardWait"], walk: ["Walk"], run: ["Walk"], turn: ["QuickTurn"],
             air: ["Jump_Ed"], jump: ["JumpAttack_St"], guard: ["GuardShock", "GuardShockQuick"] },
    rates: { run: 1.5 },   // (its Walk, faster, for running)
    attacks: [
      { steps: [["WeaponAttack", 90]], hits: [[30, 56]] },
      { steps: [["WeaponTripleAttackChance", 254]], hits: [[50, 72], [110, 132], [170, 196]] },
      { steps: [["JumpAttack_St", 25], ["Jump_Ed", 30], ["BackStep_Ed", 18]], hits: [[22, 44]] },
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
    roles: { idle: ["WaitBeforeProvoke", "WaitBeforeEscapeRun"], walk: ["Run"], run: ["Run"], turn: ["QuickWaitTurn"],
             air: ["AttackJump", "ReturnJump_St"], jump: ["PreAttackJump", "AttackJump"], guard: ["WaitBeforeProvoke"] },
    rates: { walk: 0.6 },   // (its Run, slower, for walking)
    attacks: [
      { steps: [["JumpWeaponAttack", 67]], hits: [[3, 25]] },   // (the leap's landing swing, standing)
      { steps: [["PreAttackJump", 11], ["AttackJump", 50], ["JumpWeaponAttack", 67]], hits: [[64, 86]] },
    ],
    hurt: ["Repelled", 40],
    reach: 1.6, radius: 1.5, power: 4, jumps: true,
  },
  PhantomGanon: {
    puppets: ["Enemy_PhantomGanon_BrybleeForm", "Enemy_GhostPicturePerformer_PhantomGanon"],
    accepted: ["Wait", "SpearAttack_Hit", "SpearAttack_Turn", "SpearAttack_End", "BasicAttack", "BasicAttack_Start",
               "Parry_Ready", "Parry", "Appear", "Parry02", "PhaseChange", "RideJumpAttack_Start", "StrongParry", "Turn_Ride"],
    roles: { idle: ["Wait"], walk: ["Wait"], run: ["Wait"], turn: ["Wait"], air: ["Wait"], jump: [],
             guard: ["Parry_Ready", "Parry"] },
    attacks: [
      { steps: [["SpearAttack_Hit", 60]], hits: [[18, 34]] },
      { steps: [["SpearAttack_Turn", 70]], hits: [[20, 40]] },
    ],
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
let atk: { a: Attack; n: number; step: number; stepAt: number; ranged: boolean } | null = null;
let attackIndex = 0;
let queued = false;
const hitKeys = new Set<string>();
type Shot = { ball: any; target: any; from: any; to: any; travelled: number; length: number; frames: number };
let shot: Shot | null = null;
let showing = "";                                 // the state asked for now
let shownAt = 0;                                  // the frame it was asked for
let hurtPending = false;                          // Link was hit while transformed

const linkInfo = () => list({ type: "Player", limit: 1 })[0] ?? null;
const puppetInfo = () => (puppetKey ? list({ key: puppetKey, limit: 1 })[0] ?? null : null);
export const transformed = () => form !== null;

// Link's own Y (his sword) and B kept from the game while he is a creature (and X for one that does not jump)
try {
  pad.intercept((d: any) => {
    if (!form && !holdUntilUp) return;
    d.buttons.y = false;
    d.buttons.b = false;
    if (form && !FORMS[form].jumps) d.buttons.x = false;
  });
} catch (e) {
  log.warn(`bryblee: Link's buttons cannot be kept from the game while transformed: ${e}`);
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
function playable(n: string) { return FORMS[form!].accepted.includes(n); }
// The stand-in's own plays of its body slot are kept out (should it ask for any)
function cancelOwn() { if (puppetKey) setAnimationRules([{ key: puppetKey, slot: 0, cancel: true }]); }
function show(p: any, n: string, blend = 6, rate?: number) {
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
  const n = f.roles[r].find((x) => playable(x));
  if (n) show(p, n, r === "jump" ? 2 : 6, f.rates?.[r]);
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
      puppetKey = key; form = soul; playsLogged = 0; role = null; atk = null; queued = false;
      cancelOwn();
      setLinkShown(now, false);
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
  if (puppetKey) remove(puppetKey);
  if (shot) { try { shot.ball?.release(); } catch (e) { /* */ } shot = null; }
  clearAnimationRules();
  try { clearSpeedRate(); } catch (e) { /* */ }
  const link = linkInfo();
  if (link) setLinkShown(link, true);
  log.info(`bryblee: back to Link (${why})`);
  holdUntilUp = true;   // (the B that turned him back, or a Y still held, must not reach the game)
  form = null; puppetKey = null; role = null; atk = null; queued = false;
}

// ---- hits ---------------------------------------------------------------------------------------------------------
function forward() { return { x: Math.sin(yaw * Math.PI / 180), z: Math.cos(yaw * Math.PI / 180) }; }
// A target: anything with health left but Link, the stand-in, characters and Link's gear (v0.5.0 counted only actor
// files named Enemy_*, and its swings never found the Deku Baba in front of them)
function isEnemy(a: any) {
  if (!a.position || a.key === puppetKey || (a.life ?? 0) <= 0) return false;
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
  const r = FORMS[form!].ranged!;
  const at = p.position ?? link.position, fw = forward();
  if (!at || shot) return;
  const from = { x: at.x + fw.x * 1.2, y: at.y + 2.0, z: at.z + fw.z * 1.2 };
  let target: any = null;
  for (const a of list({ near: { position: at, within: r.range }, nearest: true, limit: 16 })) {
    if (!isEnemy(a)) continue;
    const dx = a.position.x - at.x, dz = a.position.z - at.z, d = Math.hypot(dx, dz);
    if (d > 0.5 && (dx * fw.x + dz * fw.z) / d < 0.7) continue;
    target = a; break;
  }
  const to = target ? { x: target.position.x, y: target.position.y + 1, z: target.position.z }
                    : { x: from.x + fw.x * r.range, y: from.y, z: from.z + fw.z * r.range };
  let ball: any = null;
  try { ball = world.billboard(from, { image: "assets/energyball.png", size: 1.6 }); }
  catch (e) { log.warn(`bryblee: form ${form}: the energy ball cannot be drawn: ${e}`); }
  shot = { ball, target, from, to, travelled: 0, length: Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z), frames: 0 };
}
function flyShot(link: any) {
  if (!shot) return;
  const r = form ? FORMS[form].ranged : undefined;
  const s = shot;
  s.frames++;
  s.travelled += (r?.speed ?? 18) / 60;
  const t = Math.min(1, s.travelled / Math.max(0.1, s.length));
  try { s.ball?.moveTo({ x: s.from.x + (s.to.x - s.from.x) * t, y: s.from.y + (s.to.y - s.from.y) * t, z: s.from.z + (s.to.z - s.from.z) * t }); } catch (e) { s.ball = null; }
  if (t >= 1 || s.frames > 180) {
    if (s.target && s.target.actor.alive() && r && s.target.actor.damage(r.power, link.actor))
      log.info(`bryblee: form ${form}: the shot hit ${s.target.file || s.target.type}`);
    try { s.ball?.release(); } catch (e) { /* */ }
    shot = null;
  }
}

// ---- attacks ------------------------------------------------------------------------------------------------------
function beginAttack(p: any, a: Attack, ranged: boolean) {
  atk = { a, n: 0, step: 0, stepAt: 0, ranged }; hitKeys.clear(); role = null;
  if (a.hits.length || ranged) scan(p.position);
  show(p, a.steps[0][0], 3);
  try { setSpeedRate(0.25); } catch (e) { /* */ }   // (Link held nearly still: the creature attacks in place)
}
function attackTick(p: any, link: any): boolean {
  if (!atk) return false;
  const f = FORMS[form!], a = atk.a;
  // its steps in turn, each for its own length
  if (atk.n - atk.stepAt >= a.steps[atk.step][1]) {
    atk.step++; atk.stepAt = atk.n;
    if (atk.step < a.steps.length) show(p, a.steps[atk.step][0], 3);
  }
  if (atk.ranged && atk.n === f.ranged!.fireAt) fire(p, link);
  for (const [h0, h1] of a.hits) {
    if (atk.n === h0) hitKeys.clear();
    if (atk.n >= h0 && atk.n < h1) swingHits(p, link);
  }
  atk.n++;
  if (atk.step >= a.steps.length) {
    atk = null;
    if (queued) { queued = false; beginAttack(p, f.attacks[attackIndex++ % f.attacks.length], false); return true; }
    try { clearSpeedRate(); } catch (e) { /* */ }
    return false;
  }
  return true;
}

// ---- once a frame, in play ----------------------------------------------------------------------------------------
// `maskWorn`: the Bryblee mask is on; `chosen`: the Soul chosen in Quick Select, or null.
export function tick(maskWorn: boolean, chosen: string | null) {
  frame++;
  const b = pad.state().buttons;
  const zr = b.zr && !lastZR, yPress = b.y && !lastY, bPress = b.b && !lastB;
  lastZR = b.zr; lastY = b.y; lastB = b.b;
  if (holdUntilUp && !b.y && !b.b) holdUntilUp = false;

  if (!form) {
    if (zr && maskWorn && chosen && FORMS[chosen]) void start(chosen);
    return;
  }
  if (!maskWorn) return end("the mask came off");
  if (chosen !== form) return end(chosen ? `${chosen} chosen` : "no Soul chosen");
  if (bPress) return end("B");

  const p = puppetInfo();
  const link = linkInfo();
  if (!p) return end("the stand-in is gone");
  if (!link || !link.position) return;
  if (frame % 30 === 0) {   // (the game may show him again, and draw an item he takes out)
    if (link.visible) setVisible(link.actor, false);
    for (const a of list({ near: { position: link.position, within: 1.5 }, limit: 32 }))
      if (/^(Weapon_|Armor_)/.test(a.file) && a.visible && setVisible(a.actor, false)) hidden.push(a.key);
  }

  // the way it faces: what Link targets while ZL is held (he faces it), else the way he moves, kept while he stands
  const v = link.velocity, speed = v ? Math.hypot(v.x, v.z) : 0;
  const before = yaw;
  if (b.zl && link.rotation) yaw = link.rotation.yaw;
  else if (v && speed > 0.3) yaw = Math.atan2(v.x, v.z) * 180 / Math.PI;
  setPosition(p.actor, link.position);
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
    if (f.hurt && !(atk && atk.ranged)) { atk = null; queued = false; beginAttack(p, { steps: [f.hurt], hits: [] }, false); }
  }

  // attacks: Y the next of the creature's attacks (a press during one queues the next), ZR its ranged attack
  if (yPress && atk && !atk.ranged) queued = true;
  if (!atk) {
    if (yPress) beginAttack(p, f.attacks[attackIndex++ % f.attacks.length], false);
    else if (zr && f.ranged && !shot) beginAttack(p, { steps: f.ranged.steps, hits: [] }, true);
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
  else if (frame % 20 === 0 && (want === "guard") ) showRole(p, want);   // (its guard plays once: asked again)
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
let study: { key: string; until: number; lines: number; type: string } | null = null;
animated.on((e: any) => {
  if (!study || e.key !== study.key || study.lines >= 400) return;
  study.lines++;
  log.info(`bryblee: study ${study.type}: frame ${frame} slot ${e.slot} ${e.name} blend ${e.blend} rate ${e.rate} flags ${e.flags}`);
});
export async function studyTick(which: string | null) {
  if (study) {
    if (!study.key) return;   // (its spawn is still under way)
    if (frame > study.until || !list({ key: study.key, limit: 1 })[0]) {
      log.info(`bryblee: study ${study.type}: done (${study.lines} plays logged)`);
      remove(study.key); study = null;
    }
    return;
  }
  if (!which || form) return;
  const link = linkInfo();
  if (!link?.position) return;
  const yawL = link.rotation?.yaw ?? 0, fx = Math.sin(yawL * Math.PI / 180), fz = Math.cos(yawL * Math.PI / 180);
  study = { key: "", until: frame + 60 * 60, lines: 0, type: which };
  const key = await spawn({ type: which, position: { x: link.position.x + fx * 6, y: link.position.y, z: link.position.z + fz * 6 },
                            rotation: { yaw: yawL + 180 } });
  if (!key) { log.warn(`bryblee: study: the game made no ${which}`); study = null; return; }
  study.key = key; study.until = frame + 60 * 60;
  log.info(`bryblee: study ${which}: made in front of Link (key ${key}); its plays are logged for a minute`);
}
