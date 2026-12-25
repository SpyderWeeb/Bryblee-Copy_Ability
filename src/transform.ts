// Bryblee v0.10.44: the ZR transform as a puppet, its moves taken from the real creatures.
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
  animated, animation, clearAnimRate, damaged, clearAnimationRules, guarded, list, play, pose, remove, setAnimRate, setAnimVar,
  setAnimationRules, setPose, setPosition, setRotation, setVisible, spawn, stopAnimation, poseBone, clearPose,
} from "longshot/actors";
import * as actorsNs from "longshot/actors";
import audio from "longshot/audio";
import camera from "longshot/camera";
import { flags } from "longshot/game";
import { world } from "longshot/gfx";
import { pad } from "longshot/input";
import log from "longshot/log";
import { ray } from "longshot/world";
import { clearSpeedRate, kill, resetAirPeak, setSpeedRate } from "longshot/player";
import * as playerNs from "longshot/player";
import { setUsableCount } from "longshot/items";
import * as itemsNs from "longshot/items";
import { save } from "longshot/storage";
import { USABLE_SOULS, usableRef } from "./souls";
import settings from "longshot/settings";
import rules from "longshot/rules";
import { showActionPrompt } from "longshot/ui";

type Role = "idle" | "walk" | "run" | "turn" | "air" | "jump" | "guard" | "track";   // (track: turning on the spot, v0.8.3)
type Step = [string, number];                       // a state and how many frames it plays
// An attack: its states with their lengths (the game's own clip lengths: Enemy_<creature>_Animation.anim.bfres), the
// frames its weapon sweeps; `segments`: each sweep a swing of the combo of its own, the attack stopping after a sweep no
// press came for (the Stalfos's three cuts); `lunge`: Link (and the creature on him) carried `distance` metres straight
// ahead through those frames, fast at first and easing to a stop, short of a wall in the way (a charge)
// `alt`: the creature's height above Link through the attack, [frame, metres] points eased between (a flier's dive)
// `leap`: a jump attack as the real creature's: off the ground at `from`, down at `to`, `height` metres up at its middle
// (a parabola), at an even speed straight at its mark (the one ZL holds, else the nearest enemy ahead), landing `gap`
// metres short of it: `min` to `max` metres; with no mark, `none` metres ahead. Made into a lunge and alt as it begins
// (the clips are in place: their Root bone never moves; the real creature's AI moves the actor)
// `reaim`: its mark looked for again as it leaves the ground (after its crouch), the way and the distance set from there
// (v0.10.23) `behind`: it lands this far past its mark instead (over it), its facing held through the leap and turned
// to its mark as it lands, so the attack after it is from behind
type Leap = { from: number; to: number; height: number; gap: number; min: number; max: number; none: number; reaim?: boolean;
              behind?: number };
// A hop of its own for Link's side hop or back flip (ZL + A with the stick sideways or back, v0.9.2): `air` played as he
// leaves the ground (each step for its frames, the last held until he lands), `land` as he comes down; `angle` is
// DirectionAngle, which its graph's hop picks its side by (the Stalfos's BackStep: below -1 Step_L, -1 to 1 Step_B,
// above 1 Step_R; the Lizalfos's SideStepDodge: below 0 its SideStep, above 0 the same mirrored)
// (v0.10.14) `whole`: its air steps play through at their pace even after Link is down (a flip longer than his hop),
// then the landing (if any)
// (v0.10.18) `rate`: its pace, fixed (else paced to Link's last hop that way, 0.8 to 1.8)
type Hop = { air: Step[]; land?: Step; angle: number; whole?: boolean; rate?: number };
// (v0.10.9) `area`: this attack's own sweep, all round the creature (`radius` metres of its middle, `power` quarter
// hearts) in place of the form's reach in front: a ground pound. `fx`: effect-link keys asked on the stand-in at a frame
// (actors.emitEffect); `spawn`: an effect actor made at the creature's feet at a frame, its keys asked, kept `linger`
// frames (Ganondorf's thunder shockwave)
type FxAt = { at: number; keys: string[] };
// (v0.10.10) `ring`: more of the same actor in a circle round the first, `count` of them `radius` metres out, so the
// effect covers the ground the attack's `area` hurts
// (v0.10.19) `hidden`: a hidden copy of the creature holding `state`, where the creature is and turned with it each frame
// (`follow`), its keys asked `emitAt` frames after it is made (else at 3 and 40): an effect drawn on the creature's own
// bones (the Dodongo's flame from its mouth) with an actor of its own to end it: removed after `linger`, the effect goes
type SpawnAt = { at: number; actor: string; keys: string[]; linger: number; ring?: { count: number; radius: number };
                 hidden?: { state: string }; follow?: boolean; emitAt?: number[];
                 keyTimes?: [number, string[]][];   // (each entry: frames after it is made, the keys asked then)
                 ahead?: number; up?: number };     // (v0.10.21: made this far ahead of the creature and up from its feet)
type Attack = { steps: Step[]; hits: [number, number][]; segments?: boolean;
                aimLoop?: { from: number; to: number };   // (v0.10.35: while ZR is held and it aims, frame `to` goes back to `from`)
                mp?: number;   // (v0.10.41: magic it takes as it begins, and again each time `aimLoop` goes round)
                // (v0.10.19) its hits' reach in place of the form's (a breath: further ahead, wider, weaker); the creature
                // turned `degrees` from frame `from` to `to`, eased (a spin its clips make in place: the real one's AI
                // turns the actor)
                reachOver?: { reach: number; radius: number; power: number }; spin?: { from: number; to: number; degrees: number };
                // (v0.10.19) a state played on another slot with each step (a graph split in two: the Dodongo's AS[Upper])
                side?: { slot: number; steps: string[] };
                // (v0.10.26) `scriptHits`: the script's hits for it even on a stand-in with its weapon (a hit window the
                // game's sensor misses when it is sped up); `pinHeight`: its body's height held as it stood when the attack
                // began (a clip that rises on its own: Kotake's charge), its turns and the attack's `alt` kept
                scriptHits?: boolean; pinHeight?: boolean;
                // (v0.10.29) its model drawn this far lower through the attack, [frame, metres] points eased between
                // (its root bone moved down: the picture only; Link's body is not put underground, as an `alt` under 0 would)
                sink?: [number, number][];
                // (v0.10.30) its model drawn down so `bone` (its body: Skl_Root) is `to` metres over its root, whatever
                // its clip does (a flier's body sits 3 m over its root and its attack clips lift and drop it), weighted
                // by `w` ([frame, 0..1] points eased between): it swoops down to the ground and back
                sinkBone?: { bone: string; to: number; w: [number, number][] };
                // (v0.10.20) area `behind`: only what is within 60 degrees of the way its back faces now (a tail's sweep
                // turning with its spin), not all round at once
                area?: { radius: number; power: number; behind?: boolean; low?: number }; fx?: FxAt[]; spawn?: SpawnAt[];   // (v0.10.42 `low`: how far below it, 1.5 m if left out)
                // (v0.10.10) the creature held still at frame `at` for `frames` frames (its fist in the ground while its
                // effects play), the attack's own clock stopped with it
                freeze?: { at: number; frames: number; rate?: number };   // (v0.10.12: `rate`: slowed, not stopped)
                // (v0.10.13) the clip's pace from a frame on (until the next step's state): a landing played slower,
                // smoothly, with the step's length made to match (no hold, no snap)
                rates?: { at: number; rate: number }[];
                lunge?: { from: number; to: number; distance: number; even?: boolean }; alt?: [number, number][];
                leap?: Leap };
// A ranged attack: its states, the frame the shot leaves, and from `chargeFrom` (when given) the ball held overhead,
// growing, until then (`hold`: metres up and ahead of the creature's feet)
// (v0.10.1) `shot`: an actor flown as the shot in place of the energy ball (Skull Kid's nut); `straight`: with no
// target it flies level ahead its whole range (a slingshot's), not down to the ground ahead
// (v0.10.4) `keys`: the shot actor's effect-link keys asked as it flies (actors.emitEffect), `impact` where it lands;
// `hold.side`: metres to the creature's right (negative: its left), the hand it leaves
type Ranged = { steps: Step[]; fireAt: number; range: number; power: number; speed: number; shot?: string; straight?: boolean;
                keys?: string[]; impact?: string[]; fx?: FxAt[]; spawn?: SpawnAt[];   // (v0.10.20: spawn as an attack's)
                // (v0.10.11) looks to try, one a throw in turn, each its actor and keys (logged as "look N"): to find the
                // one that shows (Ganondorf's ball)
                shotLooks?: { actor: string; keys: string[]; note: string }[];
                // (v0.10.13) the ball as a hidden copy of the creature itself (`actor`) holding `state` still, its hand
                // where the ball is: an effect drawn on the creature's hand bone (Ganondorf's red charge, 光球チャージ) has a
                // hand to be drawn on; made as the charge begins (its effects load while it is held), moved so its hand
                // follows the ball
                carrier?: { actor: string; state: string; keys: string[]; impact?: string[] };
                chargeFrom?: number; hold?: { up: number; ahead: number; side?: number }; alt?: [number, number][];
                // (v0.10.31) its pace from these frames, as an attack's `rates`
                rates?: { at: number; rate: number }[];
                // (v0.10.31) aimed as Link's bow: ZR held keeps it drawn at frame `holdAt` (its clip held still with
                // `freeze`, else playing on: a loop), let go it goes on and the shot leaves at `fireAt` for the point aimed at
                aimHold?: { holdAt: number; freeze?: boolean };
                // (v0.10.31) where the shot leaves, from its body bone (Skl_Root) in place of `hold`: metres up, ahead, right
                holdBone?: { up: number; ahead: number; side?: number };
                // (v0.10.32) the shot made as the throw begins and held on this bone of the creature (actors.attach): it
                // leaves from the hand that throws it, wherever the clip puts that hand
                hand?: string;
                // (v0.10.32) bones drawn at a hundredth of their size through it (Kotake's riding broom: her beam's clip
                // moves it through her, where the game hides it by a visibility track the stand-in does not play)
                hideBones?: string[];
                // (v0.10.33) its body (Skl_Root) held at the height it had as it began to aim, whatever the clip does
                keepBody?: boolean;
                // (v0.10.39) fire lights what can be lit where it lands; ice holds the enemies it hits still a while
                element?: "fire" | "ice";
                mp?: number };   // (v0.10.41: magic each shot takes)
// (v0.10.41) magic a shot takes (see the magic section): fire and ice arrows' cost, light arrows'
const MP_FIRE_ICE = 20, MP_LIGHT = 40;   // (v0.10.42: the meter's units are 240 to its 8 blocks)
type Form = {
  puppets: string[];                                 // stand-ins, best first
  accepted: string[];                                // the states Longshot's play takes on the stand-in (probed, v0.4)
  roles: Record<Exclude<Role, "track">, string[]>;   // states by role, best first
  // Turning on the spot (ZL holding it on an enemy that moves round it): `state` played with its steps to the side it
  // turns to (DirectionAngle +-`angle`, SideSpeed), paced by how fast it turns; its side-step clips do not turn its Root
  // (its Turn clips do, 270 degrees: they would turn it twice, with the facing set every frame)
  track?: { state: string; angle: number };
  rates?: Partial<Record<Role, number>>;             // a slot speed for a role that borrows another's state
  attacks: Attack[];                                 // Y: each press the next
  hurt?: Step;                                       // played when Link (under the creature) is hit
  idleCycle?: Step[];                                // standing, without its real idle: these in turn, cross-faded
  idleCycleAlways?: boolean;                         // (v0.10.16) its idle cycle even though its idle state plays (one that stands still)
  extra?: string[];                                  // states a Longshot with the name check opened plays too
  fullAttacks?: Attack[];                            // the creature's own attacks, used when its extra states play
  ranged?: Ranged;                                   // ZR
  fullRanged?: Ranged;                               // ZR with its extra states
  reach: number; radius: number; power: number;      // the weapon's sweep: its centre in front, its width; quarter hearts
  jumps: boolean;                                    // the creature has a jump of its own (X)
  view?: number;                                     // the camera's field of view scaled while in this form (R17: a flier or a large creature)
  rangedLift?: number;                               // metres the creature rises through its ranged attack (and comes down after)
  blocks?: boolean;                                  // (v0.9.17) it has a shield or a block of its own: Link's block counts.
                                                     // Without it a hit Link blocks is taken as if he had no shield
  guardHold?: number;                                // its guard state held still (speed 0) this many frames in, while ZL is held
  guardIdle?: string;                                // (v0.9.34) after guardHold frames, this state loops instead (its idle's weight shift)
  endBlend?: number;                                 // (v0.10.14) frames its role's state cross-fades in over as an attack ends (6 if unset)
  zrAttack?: Attack;                                 // (v0.10.19) ZR: an attack of its own in place of a shot (a breath)
  runSpeed?: number;                                 // (v0.10.19) its run's own speed, m/s (BSA/MovementParam RunSpeed)
  // (v0.10.20) walking back or sideways (with ZL it faces its mark): `dirWalk` states of its own for those ways (a
  // hop's loop: the Wolfos has no walk back or sideways), each with the DirectionAngle it picks its side by; `faceMove`:
  // with none, it turns to the way it walks (the Iron Knuckle has one walk, ahead)
  dirWalk?: { L?: [string, number]; R?: [string, number]; B?: [string, number] };
  faceMove?: boolean;
  faceBack?: boolean;                                // (v0.10.21) walking back it turns to the way it goes (sideways it walks sideways)
  dirFlip?: boolean;                                 // (v0.10.21) its graph counts DirectionAngle the other way (left and right swapped)
  forwardOnly?: boolean;                             // (v0.10.21) the stick ahead only: no walking back or sideways; it turns with the camera
  noZL?: boolean;                                    // (v0.10.22) ZL kept from the game and the form: no lock-on, no guard; it always walks the way it faces
  noBackZL?: boolean;                                // (v0.10.22) with ZL held, the stick's back part kept from the game (no walk back in its graph)
  paceScale?: number;                                // (v0.10.26) its walk's pace times this (slower legs at the same speed)
  yawOffset?: number;                                // (v0.10.26) degrees its model is turned from the way it goes (a model drawn askew)
  hitFx?: { actor: string; keys: string[] };
  noJump?: boolean;
  // (v0.10.30) it does not walk: the stick turns it (its turn played), `turn` degrees a frame at full stick, and the stick
  // ahead with A is its leap (an attack, and its only way to move); Y does nothing
  tank?: { turn: number };
  // (v0.10.31) its shots aimed as Link's bow or slingshot: while ZR is held the view is over its shoulder (`back` metres
  // behind its body bone, `up` over it, `side` to its right; `fov` degrees), the sticks aim, a reticle shows where the
  // shot will land; let go, it throws there
  aim?: { back: number; up: number; side: number; fov?: number;
          // (v0.10.35) `draw`: ZR starts the attack at once and it is held drawn (`aimHold`) or kept going (`aimLoop`) while
          // ZR is held, in place of idling until ZR is let go; `still`: no moving while it aims
          draw?: boolean; still?: boolean;
          // (v0.10.37) while ZR is held and the aim turns it, this state on `slot` (its crawl), the attack's own again
          // once it stops turning
          crawl?: { state: string; slot: number } };
  noMelee?: boolean;   // (v0.10.31) no Y attack (its old ones kept in `retiredAttacks`, unused)
  retiredAttacks?: Attack[];                                  // (v0.10.27) X (its jump) kept from the game, its leap and hops still its own         // (v0.10.27) an effect actor made on each enemy its script hits (Ganon's blows)
  leapChain?: boolean;                               // (v0.10.25) a Y pressed during its leap gives its first attack after it (the Wolfos)
  moveRateZL?: number;                               // (v0.10.24) Link's speed with ZL held, in place of moveRate (the thief faster only walking ahead)
  zlAheadOnly?: boolean;                             // (v0.10.23) with ZL held, the stick's ahead part only, but with A (its hops and back flip) all of it
  pickup?: number;                                   // (v0.10.20) metres round Link that hearts and rupees are drawn in from (a big body)
  // Its weapon's hit shape, the game's own (Phive/ShapeParam/Enemy_<creature>_Atk_*, on the bone its
  // RigidBodyControllerSensorParam names): a segment `a`-`b` in that bone's space, `r` round it (v0.8.5)
  blade?: { bone: string; a: [number, number, number]; b: [number, number, number]; r: number };
  // Its stand-in carries the creature's own weapon (tools/form_weapons.py, v0.9.0): the game makes its hits, a real blow
  // (the enemy's flinch, knockback, guard, effects, sounds) at the frames its graph's AtCollision events give
  gameWeapon?: boolean;
  hops?: { left?: Hop; right?: Hop; back?: Hop };   // its hops for Link's side hops and back flip (v0.9.2)
  walkSpeed?: number;                                // its own walk speed, m/s (BSA/MovementParam WalkSpeed): its walk played at Link's speed over it
  // A flier: drawn `lift` metres up, and over a gap Link is held at the height he left the ground from for up to `gap`
  // metres across (he lands on what he reaches; past that he falls); its lunges go on over gaps
  float?: { lift: number; gap: number };
  // (v0.10.1) Hits from the front do nothing (its armour: the block always up); a hit from behind turns Link back
  frontArmor?: boolean;
  // (v0.10.1) Walking or running into an enemy it faces hurts it: `power` quarter hearts, `reach` metres ahead of its
  // middle, `radius` round that, each enemy once in `every` frames
  ram?: { power: number; reach: number; radius: number; every: number };
  // (v0.10.1) Link himself in the creature's body: the stand-in plays nothing and takes Link's pose each frame; Link's
  // own buttons stay his (Dark Link)
  mimicLink?: boolean;
  // (v0.10.1) More slots that play the body's state too (a graph whose legs are a slot of their own: Ganon's Lower),
  // and states played once on slots of their own as the form begins
  bodySlots?: number[];
  layers?: [number, string][];
  // (v0.10.2) The camera further back instead of a wide angle (camera.setDistanceScale, longshot-patches/0007): `scale`
  // times the game's distance, the look point `lift` metres higher, and the angle `fov` times the game's with it. A
  // Longshot without the patch: `view` alone, as before
  dolly?: { scale: number; lift: number; fov: number };
  // (v0.10.3) Link's movement speed while in this form, times his own (player.setSpeedRate, 0.25 to 4): its walk and run
  moveRate?: number;
  // (v0.10.4) ZR's ranged attacks taken in turn, each press the next (Twinrova: her left hand's ice, her right's fire)
  rangedCycle?: Ranged[];
  // (v0.10.4) Walking and running: these states in turn, cross-faded (a move whose state plays once and stops)
  moveCycle?: Step[];
};

// The Lizalfos's leap (v0.8.0): GameParameter/LizalfosParam: JumpYHeight 2.5 m, JumpAttackingDistance 2.0 m (it lands
// that far from its mark). Clips: PreAttackJump 10 a crouch, AttackJump (AttackJump_St 50, then AttackJump_Lp while in
// the air), JumpWeaponAttack 33 its slash on the way down, down about 14 frames in: off the ground at 10, down at 74
const LIZALFOS_LEAP: Leap = { from: 10, to: 74, height: 2.5, gap: 2.0, min: 1.5, max: 8, none: 5 };
export const FORMS: Record<string, Form> = {
  Stalfos: {
    blocks: true,   // (its shield: GuardShock)
    // (the real one: Wait, Walk to close in, Run, QuickTurn, Brake_L/R; its slash, its three cuts, its leap)
    puppets: ["Enemy_Stalfos_BrybleeForm", "Enemy_Stalfos_Haribote"],
    accepted: ["NoGuardWait", "Walk", "Jump_Ed", "Jump", "WeaponAttack", "WeaponTripleAttackChance", "GuardShock",
               "GuardShockQuick", "BackStep_Ed", "BigDamageBack", "DictionaryPose1", "DictionaryPose2", "JumpAttack_St",
               "QuickTurn", "Sleep", "Stun_Lp"],
    // (Wait, Run, JumpAttack_Lp, JumpAttack, BackStep and WeaponAttackChance are not taken: never used)
    // (with the name check opened, D:\LongShot4.0\Longshot game/crates/api/src/services/animations.rs: its own idle,
    // run, slash and whole leap)
    extra: ["Wait", "Run", "WeaponAttackChance", "JumpAttack_Lp", "JumpAttack", "BackStep"],
    roles: { idle: ["Wait", "NoGuardWait"], walk: ["Walk"], run: ["Run", "Walk"], turn: ["QuickTurn"],
             air: ["Jump_Ed"], jump: ["JumpAttack_St"], guard: ["GuardShock", "GuardShockQuick"] },
    guardHold: 8,   // (GuardShock: the shield braced)
    // (v0.9.34: then its own Wait, its weight shifting foot to foot, as the real one stands guard; a blocked hit braces
    // again, GuardShockQuick. v0.9.9 to v0.9.33 held GuardShock still: no shuffle while ZL was held)
    guardIdle: "Wait",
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
      // (v0.8.9: hits on the game's own AtCollision frames, AnimationEvent/AsNode/Enemy_Stalfos.root.baev: Attack 35-42;
      // Attack_1 35-42, Attack_2 31-42 (from 46: 77-88), Attack_3 44-50 (from 142: 186-192). The old 38-62, 50-72,
      // 110-132, 170-196 were guesses from a study)
      { steps: [["WeaponAttackChance", 104]], hits: [[35, 42]] },
      { steps: [["WeaponTripleAttackChance", 254]], hits: [[35, 42], [77, 88], [186, 192]], segments: true },
      // (its leap, v0.8.0: AS/Enemy_Stalfos.root.asb plays JumpAttack_St as Attack_Jump_St 25, a crouch; JumpAttack_Lp as
      // Attack_Jump_Fa, looped while it is in the air, 38 frames in the v0.4.2 study (v0.7.9 cut it at 24); JumpAttack as
      // Attack_Jump 24, down by its 3rd frame, then Attack_Jump_Ed. Off the ground at 24, down at 66. Its height: no game
      // value found yet: 1.0 m, the arc the Lizalfos's own 2.5 m in its 64 frames gives in 42 (the same gravity))
      { steps: [["JumpAttack_St", 25], ["JumpAttack_Lp", 38], ["JumpAttack", 55], ["BackStep", 23], ["BackStep_Ed", 18]],
        // (its landing's AtCollision, 0-6 of that node: 63-69 here)
        // (v0.9.1: it lands on its mark, 0.3 m short: its jump attack's hit is its landing's stomp, not its sword. Its
        // AttackParam's sixth attack uses the Kick sensor alone, Atk_AtkFeet: a cylinder 0.5 m round, 0.4 m high, at its
        // feet; v0.9.0 landed 1.7 m short, the sword's reach, and the game's stomp never reached the Wolfos)
        hits: [[63, 70]], leap: { from: 24, to: 66, height: 1.0, gap: 0.3, min: 0, max: 7, none: 4, reaim: true } },
    ],
    hurt: ["BigDamageBack", 40],
    // (its hops, AS/Enemy_Stalfos.root.asb: BackStep picks Step_L / Step_B / Step_R by DirectionAngle, 23 frames each;
    // BackStep_Ed the matching landing, Step_L_Ed / Step_R_Ed 13, Step_B_Ed 18)
    hops: { left: { air: [["BackStep", 23]], land: ["BackStep_Ed", 13], angle: -90 },
            right: { air: [["BackStep", 23]], land: ["BackStep_Ed", 13], angle: 90 },
            back: { air: [["BackStep", 23]], land: ["BackStep_Ed", 18], angle: 0 } },
    walkSpeed: 3.0,   // (BSA/MovementParam/Enemy_Stalfos: WalkSpeed 3.0, RunSpeed 6.7; its walk graph reads MoveSpeedRate)
    moveRate: 1.5,    // (v0.10.22: faster, the user's choice; its walk paced to it)
    runSpeed: 6.7,   // (v0.10.19: BSA/MovementParam RunSpeed: its run clip paced to Link's speed over it)
    gameWeapon: true,
    track: { state: "Walk", angle: 90 },   // (its Walk graph: SideWalk_L / SideWalk_R by DirectionAngle)
    dirFlip: true,   // (v0.10.21: walking with ZL, left and right were swapped)
    // (Enemy_Stalfos_Atk_0, "Atk_AtkWeapon", on Weapon_R (the unit Punch_R): a box, centre 0.018 0 0.616, half 0.15 0.1
    // 1.3: its sword from the hilt, 2.6 m along the bone's z)
    // (v0.8.6: from the grip, the bone's origin: the box's 0.68 m behind it ran back past the hilt into the arm)
    blade: { bone: "Weapon_R", a: [0.018, 0, 0], b: [0.018, 0, 1.916], r: 0.15 },
    reach: 1.7, radius: 1.7, power: 4, jumps: true,
  },
  Lizalfos: {
    // (no shield and no block in its graph, only dodges (SideStepDodge, DodgeJump): it cannot block, v0.9.17)
    // (the real one: Wait, Uproar_Wait and Uproar between fights, Walk, SideWalk, QuickWaitTurn; its slash, its leap)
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
      { steps: [["JumpWeaponAttack", 33]], hits: [[9, 18]] },   // (the leap's landing swing, standing; AtCollision 9-18)
      { steps: [["PreAttackJump", 10], ["AttackJump", 50], ["JumpWeaponAttack", 33]], hits: [[69, 78]], leap: LIZALFOS_LEAP },
    ],
    // (its slash, then its leap. Lengths: the clips, WeaponAttack 58; PreAttackJump 10, AttackJump_St 50,
    // JumpWeaponAttack 33: v0.6.1's 80 and 67 held the last pose past the clip's end, the stall after an attack)
    fullAttacks: [
      // (v0.8.9: AtCollision, AnimationEvent/AsNode/Enemy_Lizalfos.root.baev: WeaponAttack 32-41, JumpWeaponAttack 9-18,
      // from 60 in the leap: 69-78; were 26-48 and 62-80)
      { steps: [["WeaponAttack", 58]], hits: [[32, 41]] },
      { steps: [["PreAttackJump", 10], ["AttackJump", 50], ["JumpWeaponAttack", 33]], hits: [[69, 78]], leap: LIZALFOS_LEAP },
    ],
    hurt: ["Repelled", 40],
    // (its dodges, AS/Enemy_Lizalfos.root.asb: SideStepDodge_St / _Lp / _Ed play SideStep_St 20, SideStep_Lp (a held
    // pose), SideStep_Ed 5, mirrored for DirectionAngle above 0; DodgeJump, its jump away, plays AttackJump_St 50 then
    // AttackJump_Lp held: no landing of its own)
    hops: { left: { air: [["SideStepDodge_St", 20], ["SideStepDodge_Lp", 1]], land: ["SideStepDodge_Ed", 5], angle: -90 },
            right: { air: [["SideStepDodge_St", 20], ["SideStepDodge_Lp", 1]], land: ["SideStepDodge_Ed", 5], angle: 90 },
            back: { air: [["DodgeJump", 50]], angle: 0 } },
    track: { state: "SideWalk", angle: 90 },   // (its side-walk round its target: SideWalk_L_90 / SideWalk_R_90 by DirectionAngle)
    // (v0.10.21: with ZL, sideways its SideWalk (its Walk froze). v0.10.22: left and right swapped back; no walk back in
    // its graph, so with ZL the stick's back part is kept from the game)
    dirWalk: { L: ["SideWalk", 90], R: ["SideWalk", -90] }, noBackZL: true,
    gameWeapon: true,
    // (Enemy_Lizalfos_Atk_0, "Atk_Weapon", on Item (the unit Body): a capsule 0 0 0 to 0 0 0.902, radius 0.081)
    blade: { bone: "Item", a: [0, 0, 0], b: [0, 0, 0.902], r: 0.081 },
    reach: 1.6, radius: 1.5, power: 4, jumps: true,
  },
  PhantomGanon: {
    blocks: true,   // (his spear's parry: Parry_Ready, Parry)
    puppets: ["Enemy_PhantomGanon_BrybleeForm", "Enemy_GhostPicturePerformer_PhantomGanon"],
    accepted: ["Wait", "SpearAttack_Hit", "SpearAttack_Turn", "SpearAttack_End", "BasicAttack", "BasicAttack_Start",
               "Parry_Ready", "Parry", "Appear", "Parry02", "PhaseChange", "RideJumpAttack_Start", "StrongParry", "Turn_Ride"],
    // (AS/Enemy_DungeonBoss_PhantomGanon.root.asb: his spear charge is SpearAttack_Ready > SpearAttack > SpearAttack_End,
    // clips Attack_Spear_Ready_St 60, Attack_Spear_St 27 + Attack_Spear_Lp 20 a loop, Attack_Spear_Ed 102; he flies: Fly)
    extra: ["SpearAttack_Ready", "SpearAttack", "Fly", "Fly_F"],
    roles: { idle: ["Wait"], walk: ["Fly_F", "Fly", "Wait"], run: ["Fly_F", "Fly", "Wait"], turn: ["Wait"], air: ["Wait"],
             jump: [], guard: ["Parry_Ready", "Parry"] },
    // (v0.9.9: his guard no longer held still: Parry_Ready raises the spear and goes on into its own loop, Parry_Lp; at
    // guardHold 20 he stood frozen while ZL was held)
    // (turning on the spot, v0.9.9: his Fly, which blends Fly_F / Fly_B / Fly_L / Fly_R by DirectionAngle, drifting to
    // the side he turns to, as the Lizalfos's SideWalk)
    track: { state: "Fly", angle: 90 },
    attacks: [   // (stock Longshot: what its list has)
      { steps: [["SpearAttack_Hit", 60]], hits: [[18, 34]] },
      { steps: [["SpearAttack_Turn", 70]], hits: [[20, 40]] },
    ],
    // His spear charge as the study saw it in his room (2026-12-14, two charges alike): SpearAttack_Ready 110 hovering
    // 4.4 m up, SpearAttack 91 diving to 0.3 m over its first 45 frames while it flies about 15 m, SpearAttack_Turn
    // 52 low, SpearAttack_Return 99 rising back to 4.4 m (he flies back 22 m: here he rises where the charge ended),
    // SpearAttack_End 135 (cut at 60, coming down). Hits while he is low.
    fullAttacks: [
      // (v0.10.25: his rise back and his coming down after the charge at 2x, the user's choice)
      { steps: [["SpearAttack_Ready", 110], ["SpearAttack", 91], ["SpearAttack_Turn", 52], ["SpearAttack_Return", 50],
                ["SpearAttack_End", 30]], rates: [{ at: 254, rate: 2 }, { at: 304, rate: 2 }],
        hits: [[150, 250]],   // (v0.9.14: from 150, when he is down; at 135 he was still high and halfway, and hit far)
        lunge: { from: 110, to: 201, distance: 15 },
        alt: [[0, 0.8], [40, 4.4], [110, 4.4], [155, 0.3], [253, 0.3], [303, 4.4], [313, 4.4], [333, 0.8]] },
    ],
    // His whole energy ball (asb BasicAttack_Start > BasicAttack_Loop > BasicAttack_Shoot; clips Attack_Light_St 30,
    // Attack_Light_Lp_St 60 then Attack_Light_Lp, Attack_Light_Ed 105): the arm raised, the ball growing overhead
    // through the loop, then thrown (v0.6.3 played BasicAttack_Start 18 and BasicAttack 52, the ball made at the throw)
    // (the study: BasicAttack_Start 30, BasicAttack_Loop 60, BasicAttack_Shoot 105, hovering still 4.6 m up)
    // (v0.10.35, the user's choice: aimed as Link's bow. ZR held, his charge (the ball growing in his raised hand) held in
    // its loop (frame 80) while he aims and moves at his float; let go, the throw at the reticle. No rise to 4.6 m now:
    // he could not be moved while carried up there)
    fullRanged: { steps: [["BasicAttack_Start", 30], ["BasicAttack_Loop", 60], ["BasicAttack_Shoot", 105]],
                  chargeFrom: 30, fireAt: 104, aimHold: { holdAt: 80 }, hold: { up: 2.9, ahead: 0.4 }, range: 15, power: 6, speed: 22, mp: MP_LIGHT },
    aim: { back: 4.0, up: 1.2, side: 1.5, draw: true },
    float: { lift: 0.8, gap: 8 },   // (he cannot jump: he floats; the real one flies 4.2 to 4.7 m up)
    view: 1.8,    // (R17: a flier. v0.9.3's 1.35 left his head and shoulders above the picture; 1.8 since v0.9.17)
    ranged: { steps: [["BasicAttack_Start", 18], ["BasicAttack", 52]], fireAt: 24, range: 15, power: 6, speed: 18, mp: MP_LIGHT },
    reach: 2.2, radius: 2.0, power: 8, jumps: false,
  },
  // ---- v0.10.0: the rest of the 3.0 list (docs/adding-souls.md section 11). Built while the user was away, from the
  // game files alone (no study yet): the states are the creatures' own AS commands (AS/<graph>.root.asb), the frames
  // their clips' lengths (Enemy_<creature>_Animation.anim.bfres), the hits their AtCollision frames
  // (AnimationEvent/AsNode/<graph>.baev) where the graph has them, else a guess marked "(guess)". They need the
  // opened name check (fullPlay): `accepted` is empty, stock Longshot's list never probed for them. Test each and
  // correct the frames by the study (setting "Study a real enemy's animations").
  Moblin: {
    // (v0.10.1, the user's design: armoured in front. A hit from the front does nothing (his block is always up, ZL or
    // not); a hit from behind turns him back at once. His spear thrust carries him forward as Phantom Ganon's charge
    // does (his own Discover thrust, not Phantom Ganon's animation), and walking or running into an enemy he faces
    // hurts it a little (`ram`). His charge (Run) is gone: the ram is his charge)
    blocks: true, frontArmor: true,
    puppets: ["Enemy_Moblin_BrybleeForm"],
    accepted: [],
    extra: ["Wait", "Walk", "Run", "Discover", "Search"],
    roles: { idle: ["Wait"], walk: ["Walk"], run: ["Run", "Walk"], turn: ["TurnL90", "Wait"], air: ["Wait"], jump: [],
             guard: ["Wait"] },
    attacks: [
      // (Discover 50: his spear thrust, AtCollision 25-45; v0.10.3: in place, no lunge (the user's choice). v0.10.14: the
      // clip ends on the thrust, the spear in the ground, and snapped to his idle: from frame 40 it plays at 0.3x (its
      // last 10 frames over 33), then his idle cross-fades in over 20 frames (`endBlend`))
      { steps: [["Discover", 73]], hits: [[16, 55]], rates: [{ at: 40, rate: 0.3 }] },
    ],
    ram: { power: 1, reach: 1.2, radius: 1.0, every: 45 },
    endBlend: 20,
    // (v0.10.22: turns any way again (v0.10.21 walked ahead only), but no ZL: it always walks the way it faces)
    noZL: true,
    // (v0.10.16: his Wait is Wait_0, a single pose (0 frames): he stood still. Standing, his Wait and his Search (looking
    // around; its clip a guess, Wait_1 190) in turn)
    idleCycle: [["Wait", 90], ["Search", 190]], idleCycleAlways: true,
    hurt: ["Stun_St", 12],
    track: { state: "Walk", angle: 90 },
    walkSpeed: 1.4,   // (BSA/MovementParam: WalkSpeed 1.4, RunSpeed 11.6)
    runSpeed: 11.6,   // (v0.10.19: BSA/MovementParam RunSpeed: its run clip paced to Link's speed over it)
    moveRate: 3,      // (v0.10.3: three times Link's speed, the user's choice)
    view: 1.8,        // (R17: large; v0.10.1 wider, 1.3 was too close)
    dolly: { scale: 1.6, lift: 1.2, fov: 1.1 },   // (v0.10.2: further back, not wider: the wide angle stretched the edges)
    gameWeapon: true, // (sensors Punch_R, Punch_Upper_R, Body)
    reach: 1.8, radius: 1.5, power: 4, jumps: false,
  },
  // (v0.10.3: the Great Moblin's form taken out: its graph has no walk, and it does not walk around (the user's choice))
  Dinolfos: {
    // (a Lizalfos's bigger kin: the same graph's shape. WeaponAttack 65 (AtCollision 32-40), its step attack (the
    // Attack_Step clips), its leap; dodges; no shield)
    puppets: ["Enemy_Dinolfos_BrybleeForm", "Enemy_Dinolfos_Haribote"],
    accepted: [],
    extra: ["Wait", "Walk", "Run", "WeaponAttack", "Uproar_Wait"],
    roles: { idle: ["Wait"], walk: ["Walk"], run: ["Run"], turn: ["QuickWaitTurn"], air: ["AttackJump"],
             jump: ["PreAttackJump", "AttackJump"], guard: ["Uproar_Wait", "Wait"] },
    attacks: [
      // (v0.10.25: every attack at 1.6x, the user's choice: each step's frames over 1.6, its pace set as each begins)
      { steps: [["WeaponAttack", 41]], rates: [{ at: 1, rate: 1.6 }], hits: [[20, 25]] },
      // (ForwardStepAttack: Attack_Step_St 55, Attack_Step_Lp 15 looped (AtCollision through it), Attack_Step_Ed 66)
      { steps: [["ForwardStepAttack", 53], ["ForwardStepAttack_Ed", 41]], rates: [{ at: 1, rate: 1.6 }, { at: 54, rate: 1.6 }],
        hits: [[34, 53]], lunge: { from: 34, to: 53, distance: 5 }, scriptHits: true },   // (v0.10.26: the game's sensor missed its sped-up window)
      // (its leap: PreAttackJump 10, Attack_Jump_St 35, Attack_Jump_Lp (guess 20), Attack_Jump_Ed 76; hit on landing (guess))
      { steps: [["PreAttackJump", 6], ["AttackJump_St", 22], ["AttackJump", 13], ["AttackJump_Ed", 25]],
        rates: [{ at: 1, rate: 1.6 }, { at: 7, rate: 1.6 }, { at: 29, rate: 1.6 }, { at: 42, rate: 1.6 }], hits: [[41, 47]],
        leap: { from: 6, to: 41, height: 2.5, gap: 2.0, min: 1.5, max: 8, none: 5 } },
    ],
    hurt: ["DamageWhileAttacking", 20],
    hops: { left: { air: [["SideStepDodge_St", 20], ["SideStepDodge_Lp", 1]], land: ["SideStepDodge_Ed", 5], angle: -90 },
            right: { air: [["SideStepDodge_St", 20], ["SideStepDodge_Lp", 1]], land: ["SideStepDodge_Ed", 5], angle: 90 },
            back: { air: [["BackStep", 32]], angle: 0 } },
    track: { state: "SideWalk", angle: 90 },
    // (v0.10.21: with ZL, sideways its SideWalk (SideWalk_L_90 / _R_90). v0.10.22: left and right swapped back; with ZL
    // the stick's back part kept from the game (its graph has no walk back))
    dirWalk: { L: ["SideWalk", 90], R: ["SideWalk", -90] }, noBackZL: true,
    walkSpeed: 4.0,
    runSpeed: 7.0,   // (v0.10.19: BSA/MovementParam RunSpeed: its run clip paced to Link's speed over it)
    gameWeapon: true, // (sensors Elbow_R (shape Atk_Weapon), Kick (Atk_Rush), Body)
    reach: 1.7, radius: 1.5, power: 4, jumps: true,
  },
  SkullKid: {
    // (v0.10.1, the user's design: no melee at all; ZR shoots a Deku Nut, as Link's slingshot does, with his attack's
    // swing (AttackOnce: Attack_St 24, the nut away as it ends). Y does nothing. Dodge picks its side by DirectionAngle;
    // a back flip; no block)
    puppets: ["Enemy_SkullKid_BrybleeForm"],
    accepted: [],
    extra: ["Battle_Wait", "Wait", "Walk", "AttackOnce"],
    roles: { idle: ["Battle_Wait", "Wait"], walk: ["Walk"], run: ["Walk"], turn: ["Walk"], air: ["Jump_Start"],
             jump: ["Jump_Start"], guard: ["Battle_Wait"] },
    rates: { run: 1.6 },
    attacks: [],
    // (v0.10.35, the user's choice: aimed as Link's slingshot: ZR held, he idles (and walks) and aims; let go, his swing at
    // 1.5x, the nut away at its end (frame 15) for the reticle)
    ranged: { steps: [["AttackOnce", 32]], rates: [{ at: 0, rate: 1.5 }], fireAt: 15, range: 20, power: 2, speed: 30, hold: { up: 1.6, ahead: 0.6 },
              shot: "Enemy_SkullKidNut_BrybleeForm", straight: true },
    aim: { back: 2.8, up: 0.8, side: 0.9 },
    hurt: ["SmallDamage", 36],
    hops: { left: { air: [["Dodge", 40]], angle: -90 }, right: { air: [["Dodge", 40]], angle: 90 },
            back: { air: [["Backflip_Start", 36], ["Backflip_Loop", 1]], land: ["Backflip_End", 21], angle: 0 } },
    track: { state: "Walk", angle: 90 },   // (its Walk: Walk_F / _L / _R / _B by direction)
    dirFlip: true,   // (v0.10.21: left and right were swapped)
    walkSpeed: 3.0,
    reach: 1.2, radius: 1.2, power: 2, jumps: true,
  },
  Wolfos: {
    blocks: true,   // (its arms' guard: Guard, GuardShock)
    // (v0.10.14: Guard 80 raises its arms over its face, holds them about a second, lowers them, and its graph then left
    // it standing still: now held at frame 20, arms up, while ZL is)
    guardHold: 20,
    puppets: ["Enemy_Wolfos_BrybleeForm"],
    accepted: [],
    extra: ["Wait", "Walk", "Run", "NoWeaponAttack", "Guard"],
    roles: { idle: ["Wait"], walk: ["Walk"], run: ["Run"], turn: ["Turn", "QuickTurn"], air: ["Jump_Lp"],
             jump: ["Jump_St"], guard: ["Guard", "GuardShock"] },
    attacks: [
      { steps: [["NoWeaponAttack", 55]], hits: [[38, 55]] },   // (Attack_01 55, AtCollision 38-55)
      // (its pounce, v0.10.14 from its graph's events: a node of 69 frames, Jump_St 41 then Jump_Ed 28, AtCollision 25-49.
      // Jump_Lp (44) is its hold at the top of a long jump: v0.10.0 played 20 of it, so it hung high in the air, arms out,
      // and dropped. The clips rise on their own, so Link goes only 0.5 m up)
      // (v0.10.23, the user's design: over its mark, landing 1.5 m behind it, turned to it, and its claws (NoWeaponAttack
      // 55, AtCollision 38-55) from behind: Jump_St, the first half of Jump_Ed, then the swipe)
      { steps: [["Jump_St", 41], ["Jump_Ed", 14], ["NoWeaponAttack", 55]], hits: [[93, 110]],
        leap: { from: 14, to: 41, height: 0.8, gap: 1.0, min: 1, max: 7, none: 4, behind: 1.5 } },
    ],
    hurt: ["SmallDamage", 40],
    // (v0.10.24: no side hops (the user's choice): only its back flip)
    hops: { // (v0.10.14: played whole. v0.10.15: the graph's names line up with its clips by their lengths: BackStep_St/
            // _Lp/_Ed are BackFlip_BackStep_St 27/_Lp 40/_Ed 42 (its side hops), BackFlipLong_St/_Lp/_Ed are BackFlip_St 36/
            // _Lp 29/_Ed 37 (a long flip, held in the air), and BackFlip is Back_Jump, 66 frames, one flip landed.
            // v0.10.14 held it 73: 7 frames still at its end, then the guard or idle cut in. Now 64, eased into what follows)
            back: { air: [["BackFlip", 64]], angle: 0, whole: true } },
    track: { state: "Walk", angle: 90 },   // (SideWalk 40 is its walk's side blend)
    walkSpeed: 5.5,
    runSpeed: 10.0,
    // (v0.10.20: no walk back or sideways in its graph (Walk_FL/_FR ahead only): its back-step's loop (BackStep_Lp:
    // BackFlip_BackStep_Lp 40), which picks its side by DirectionAngle as its side hops do)
    // (v0.10.23: with ZL, no walking sideways or back (the user's choice); its hops and back flip (ZL + A) kept)
    zlAheadOnly: true,
    leapChain: true,   // (v0.10.25: a Y pressed during its leap gives its claws after it)
    moveRate: 2,      // (v0.10.17: twice Link's speed, the user's choice)
    gameWeapon: true, // (sensors Punch_L, Punch_R: its claws)
    reach: 1.4, radius: 1.3, power: 4, jumps: true,
  },
  // (v0.10.18: retired, souls RETIRED_SOULS: its Soul is no longer made or dropped; kept here for the record)
  DarkLink: {
    blocks: true,   // (his shield: Link's own)
    // (v0.10.1, the user's design: Link himself in Dark Link's body. Dark Link's own graph is the player's, which a
    // stand-in cannot run (v0.10.0: broken), so the stand-in plays nothing: each frame it takes Link's pose, bone by bone
    // (actors.pose / setPose, rotations only: an adult body on the child's moves). Link's own buttons are his (his sword
    // on Y, his jump, roll and shield); B turns back as for every form)
    mimicLink: true,
    puppets: ["Enemy_DarkLink_BrybleeForm"],
    accepted: [],
    extra: [],
    roles: { idle: [], walk: [], run: [], turn: [], air: [], jump: [], guard: [] },
    attacks: [],
    walkSpeed: 5.4,
    reach: 1.4, radius: 1.3, power: 4, jumps: true,
  },
  GerudoThief: {
    blocks: true,   // (her twin swords' guard: Guard, QuickGuard)
    puppets: ["Enemy_GerudoThief_BrybleeForm"],
    accepted: [],
    extra: ["Wait", "Walk", "Run", "DoubleAttack_v1", "Guard"],
    roles: { idle: ["Wait"], walk: ["Walk"], run: ["Run"], turn: ["Turn"], air: ["Jump_Lp"], jump: ["Jump_St"],
             guard: ["Guard", "QuickGuard"] },
    guardHold: 12, guardIdle: "Wait",
    attacks: [
      // (DoubleAttack_v1: _First 70 (AtCollision 37-53), _Second 80 (27-40, from 70: 97-110))
      // (v0.10.20: the script's hit lands the frame an enemy is in reach, so it came before her blade: each sweep's hit
      // from its middle, and a shorter, narrower reach (1.3 m ahead, 1.1 round))
      // (v0.10.21: her attacks at 1.6x (her long wind-ups were slow), each hit at its sweep's end, when the blade is out)
      { steps: [["DoubleAttack_v1", 94]], rates: [{ at: 1, rate: 1.6 }], hits: [[29, 33], [63, 69]], segments: true },
      { steps: [["DoubleAttack_v2", 72]], rates: [{ at: 1, rate: 1.6 }], hits: [[30, 38]] },   // (Attack 115, AtCollision 34-60)
      // (her spin: SpinAttack_St 143, SpinAttack 26 looped (AtCollision through it), SpinAttack_Ed 33)
      { steps: [["SpinAttack", 125]], rates: [{ at: 1, rate: 1.6 }], hits: [[90, 119]], lunge: { from: 89, to: 119, distance: 5 } },
      // (v0.10.18: ZL + A, her leap. Her graph has no jump attack, and with none ZL + A was Link's own jump attack: his
      // hidden sword hit while she only played her jump's start. Now her jump (Jump_St 11, Jump_Lp, Jump_Ed 15) at her
      // mark, landing into her first cut (DoubleAttack_v1_First 70, AtCollision 37-53))
      // (v0.10.25: her first cut only after the leap (70 clip frames at 1.6x: 43), then her stance: a Y pressed in it no
      // longer gives her double cut after)
      { steps: [["Jump_St", 11], ["Jump_Lp", 22], ["Jump_Ed", 15], ["DoubleAttack_v1", 43]], rates: [{ at: 49, rate: 1.6 }], hits: [[77, 82]],
        leap: { from: 4, to: 34, height: 1.6, gap: 1.2, min: 1, max: 6, none: 3.5, behind: 1.3 } },   // (v0.10.23: over her mark, her cut from behind)
    ],
    hurt: ["SmallDamage", 25],
    // (v0.10.26: her graph counts DirectionAngle the other way (as her walk, `dirFlip`): her side hops went the wrong way)
    hops: { left: { air: [["BackStep", 32]], angle: 90 }, right: { air: [["BackStep", 32]], angle: -90 },
            // (v0.10.17: played whole and Link held still to its end: v0.10.16 cut it as Link landed and her Run took
            // over while he slid on backward)
            // (v0.10.18: at 1.2x, not paced to Link's hop: at 1.8x the 45-frame flip went by in 25 frames, a blur high
            // above him)
            back: { air: [["BackFlip", 45]], angle: 0, whole: true, rate: 1.2 } },
    track: { state: "Walk", angle: 90 },   // (Walk_L / Walk_R / Walk_B)
    dirFlip: true,   // (v0.10.22: with ZL, left and right were swapped)
    moveRate: 1.5, moveRateZL: 1,   // (v0.10.24: faster walking ahead, the user's choice; with ZL as before)
    noJump: true,   // (v0.10.27: no jump (X), the user's choice; her leap (ZL + A) kept)
    walkSpeed: 6.0,
    runSpeed: 8.0,   // (v0.10.19: BSA/MovementParam RunSpeed: its run clip paced to Link's speed over it)
    reach: 1.3, radius: 1.1, power: 4, jumps: true,
  },
  IronKnuckle: {
    // (its axe: WeaponAttack (Attack_Single_St 83, AtCollision 50-56, then _Ed 62), its double swing, its back swing;
    // no shield. Its weapon sensor is its body alone in the pack: the script's hits)
    puppets: ["Enemy_IronKnuckle_BrybleeForm"],
    accepted: [],
    extra: ["Wait", "Walk", "Run", "WeaponAttack"],
    roles: { idle: ["Wait"], walk: ["Walk"], run: ["Run", "Walk"], turn: ["Turn"], air: ["Wait"], jump: [], guard: ["Wait"] },
    attacks: [
      { steps: [["WeaponAttack", 145]], hits: [[50, 56]] },
      { steps: [["WeaponDoubleAttackFirst", 60], ["WeaponDoubleAttackSecond", 152]], hits: [[39, 60], [83, 112]], segments: true },
      { steps: [["WeaponAttackBack", 160]], hits: [[55, 85]] },
    ],
    hurt: ["SmallDamageFront", 45],
    track: { state: "Walk", angle: 90 },
    walkSpeed: 1.0,
    runSpeed: 3.8,
    forwardOnly: true,   // (v0.10.21: one walk (Walk_F): ahead only, turned by the camera, the user's choice)
    noZL: true,          // (v0.10.22: and no ZL, so it never strafes or backs off facing a mark)
    pickup: 2.0,         // (v0.10.25: hearts and rupees drawn in from 2 m)
    view: 1.4,      // (R17: large)
    dolly: { scale: 1.4, lift: 0.6, fov: 1.1 },   // (v0.10.2: further back, not wider: the wide angle stretched the edges)
    reach: 2.2, radius: 2.0, power: 8, jumps: false,
  },
  Kotake: {
    // (a flier on her broom: Fly; her charge (Move_Attack_Charge). v0.10.1: no ice beam (the user's choice), and drawn
    // higher: at 1.2 m her broom touched the ground)
    puppets: ["Enemy_Kotake_BrybleeForm"],
    accepted: [],
    extra: ["Wait", "Fly"],
    roles: { idle: ["Wait", "Fly"], walk: ["Fly"], run: ["Fly"], turn: ["Fly_Turn", "Fly"], air: ["Fly"], jump: [], guard: ["Wait"] },
    // (v0.10.31, the user's choice: no melee; ZR her beam attack as in her fight (BeamAttack_St 79 played at 2x, its
    // charge loop held while ZR is held, the shot away as its beam begins), an ice ball (Twinrova's ice look) aimed as
    // Link's bow)
    noMelee: true,
    attacks: [],
    // (v0.10.33: she idles (her flight) while ZR is held and aims; let go, her beam attack plays quick: its start at 3x,
    // the shot away as its beam begins, its end at 1.5x)
    ranged: { steps: [["BeamAttack_Start", 26], ["BeamAttack_Loop", 30], ["BeamAttack_End", 29]],
              rates: [{ at: 0, rate: 3 }, { at: 26, rate: 1 }, { at: 56, rate: 1.5 }], fireAt: 28, keepBody: true,
              range: 30, power: 4, speed: 22, straight: true, holdBone: { up: -0.2, ahead: 1.2, side: 0.4 },
              // (v0.10.33: every broom of hers hidden through the beam: v0.10.32 hid her riding broom, and her hand's broom
              // still crossed through her body (the game shows and hides them by a visibility track the stand-in does not play))
              hand: "Weapon_L", hideBones: ["Weapon_Center", "BroomModel_Center", "Broom_Center", "BroomTip_Center", "Ph_Broom_A_Center", "Ph_Broom_B_Center", "Ph_Broom_C_Center", "BroomModel_L", "Broom_L", "BroomTip_L", "Ph_Broom_A_L", "Ph_Broom_B_L", "Ph_Broom_C_L", "BroomModel_R", "Broom_R", "BroomTip_R", "Ph_Broom_A_R", "Ph_Broom_B_R", "Ph_Broom_C_R"],
              shot: "Bryblee_TwinrovaIce", keys: ["\u9b54\u6cd5\u5f3e"], impact: ["\u30a4\u30f3\u30d1\u30af\u30c8"], element: "ice", mp: MP_FIRE_ICE },
    aim: { back: 7.0, up: 2.0, side: 2.2 },   // (v0.10.32: further back, over her head: she filled the view)
    retiredAttacks: [
      // (v0.10.25, the user's design: she swoops down to the ground as her charge winds up (her clip rises on its own:
      // she was carried up, then dropped back), charges along it, and climbs back to her height over 40 frames of her
      // flight after it)
      // (v0.10.26: still high in v0.10.25: her clip's own rise carried her up from the lowered point. Now her body held
      // at its height through it (`pinHeight`), so the swoop is the attack's alone: down to the ground, her spinning
      // charge (Move_Attack_Charge_Lp from 130) along it, back up)
      // (v0.10.29: the bone hold of v0.10.28 held her body UP: her body sits 3 m over her root as she flies (Skl_Root
      // 3.06), and her charge's clip lowers it 1.7 m into the dive, which the hold undid. No hold now: her charge's
      // wind-up (Move_Attack_Charge_St 130, where she climbs) played at 3x, so the dive and spin (its _Lp) come at 44;
      // she is lowered to Link's height and her model 1.3 m more (`sink`: her body 3 m over her root, 1.7 m of it dived:
      // about 0.3 m over the ground), spins along it, and climbs back to her height over her flight after)
      { steps: [["Move_Attack_Charge", 104], ["Fly", 40]], rates: [{ at: 1, rate: 3 }, { at: 44, rate: 1 }],
        hits: [[44, 104]], lunge: { from: 44, to: 104, distance: 10 },
        // (v0.10.30: a fixed 1.3 m sank her into the ground: now her body drawn to 0.5 m over her root, whatever her clip does)
        alt: [[0, 2.6], [40, 0], [104, 0], [144, 2.6]], sinkBone: { bone: "Skl_Root", to: 0.5, w: [[0, 0], [40, 1], [104, 1], [144, 0]] } },
    ],
    hurt: ["SmallDamage", 40],
    track: { state: "Fly", angle: 90 },
    float: { lift: 2.6, gap: 8 },
    moveRate: 2,    // (v0.10.3: twice Link's speed, the user's choice)
    view: 2.2,      // (R17: a flier; v0.10.1 wider)
    dolly: { scale: 1.8, lift: 1.5, fov: 1.15 },   // (v0.10.2: further back, not wider: the wide angle stretched the edges)
    reach: 2.0, radius: 2.0, power: 4, jumps: false,
  },
  Koume: {
    // (v0.10.43, the user's choice: Kotake's sister, her fire. Kotake's form whole (the same graph's commands, the same
    // model in Koume's colour, Enemy_Koume_BrybleeForm by tools/gen_forms.py): her beam attack throwing a fire ball
    // (Twinrova's fire look), fire's element (it lights what it lands by), aimed as Link's bow; no melee)
    puppets: ["Enemy_Koume_BrybleeForm"],
    accepted: [],
    extra: ["Wait", "Fly"],
    roles: { idle: ["Wait", "Fly"], walk: ["Fly"], run: ["Fly"], turn: ["Fly_Turn", "Fly"], air: ["Fly"], jump: [], guard: ["Wait"] },
    // (v0.10.31, the user's choice: no melee; ZR her beam attack as in her fight (BeamAttack_St 79 played at 2x, its
    // charge loop held while ZR is held, the shot away as its beam begins), an ice ball (Twinrova's ice look) aimed as
    // Link's bow)
    noMelee: true,
    attacks: [],
    // (v0.10.33: she idles (her flight) while ZR is held and aims; let go, her beam attack plays quick: its start at 3x,
    // the shot away as its beam begins, its end at 1.5x)
    ranged: { steps: [["BeamAttack_Start", 26], ["BeamAttack_Loop", 30], ["BeamAttack_End", 29]],
              rates: [{ at: 0, rate: 3 }, { at: 26, rate: 1 }, { at: 56, rate: 1.5 }], fireAt: 28, keepBody: true,
              range: 30, power: 4, speed: 22, straight: true, holdBone: { up: -0.2, ahead: 1.2, side: 0.4 },
              // (v0.10.33: every broom of hers hidden through the beam: v0.10.32 hid her riding broom, and her hand's broom
              // still crossed through her body (the game shows and hides them by a visibility track the stand-in does not play))
              hand: "Weapon_L", hideBones: ["Ph_Head_Stone_0", "Ph_Head_Stone_1", "Ph_Head_Gritter_A", "Ph_Head_Gritter_B", "Ph_Head_Gritter_C", "Weapon_Center", "BroomModel_Center", "Broom_Center", "BroomTip_Center", "Ph_Broom_A_Center", "Ph_Broom_B_Center", "Ph_Broom_C_Center", "BroomModel_L", "Broom_L", "BroomTip_L", "Ph_Broom_A_L", "Ph_Broom_B_L", "Ph_Broom_C_L", "BroomModel_R", "Broom_R", "BroomTip_R", "Ph_Broom_A_R", "Ph_Broom_B_R", "Ph_Broom_C_R"],
              shot: "Bryblee_TwinrovaFire", keys: ["\u9b54\u6cd5\u5f3e"], impact: ["\u30a4\u30f3\u30d1\u30af\u30c8"], element: "fire", mp: MP_FIRE_ICE },
    // (v0.10.44: her beam's clip shows Kotake's ice head (the model's head stones and their glitter: a visibility track
    // the stand-in plays, over Koume's colour), so those bones are hidden through it too; her fire hair is an effect)
    aim: { back: 7.0, up: 2.0, side: 2.2 },   // (v0.10.32: further back, over her head: she filled the view)
    hurt: ["SmallDamage", 40],
    track: { state: "Fly", angle: 90 },
    float: { lift: 2.6, gap: 8 },
    moveRate: 2,    // (v0.10.3: twice Link's speed, the user's choice)
    view: 2.2,      // (R17: a flier; v0.10.1 wider)
    dolly: { scale: 1.8, lift: 1.5, fov: 1.15 },   // (v0.10.2: further back, not wider: the wide angle stretched the edges)
    reach: 2.0, radius: 2.0, power: 4, jumps: false,
  },
  Twinrova: {
    // (a flier: Fly. v0.10.4, the user's design: higher in the air; her flight's shoulder sway kept going (Fly played
    // once and held: Fly and Fly_Start in turn, cross-faded); ZR throws a ball as in her fight, from her hands in turn:
    // her left hand's ice (Attack_L), her right hand's fire (Attack_R), each the game's own bullet's look
    // (Twinrova_Bullet_IceBullet / FireBullet's effect link: tools/gen_twinrova_balls.py); her Attack_L / Attack_R 142,
    // the ball away at their ObjThrow event, frame 87 (AnimationEvent/AsNode/Enemy_DungeonBoss_Twinrova.root.baev).
    // Y: her rush, as in her fight (RushAttack_Start 198, _Loop, _End 90, the rush's AtCollision through its loop))
    puppets: ["Enemy_Twinrova_BrybleeForm"],
    accepted: [],
    extra: ["Wait", "Fly"],
    roles: { idle: ["Wait", "Fly"], walk: ["Fly"], run: ["Fly"], turn: ["TurnWait", "Fly"], air: ["Fly"], jump: [], guard: ["Wait"] },
    moveCycle: [["Fly_Start", 60], ["Fly", 60]],
    // (v0.10.31, the user's choice: no melee (her rush kept in `retiredAttacks`); her balls aimed as Link's bow. v0.10.33:
    // ZR held, she idles (her flight) with the ball in her hand and aims; let go, her throw at 2x, the ball away at its
    // ObjThrow (frame 87 of 142, 44 at 2x); her body held at its idle height through it (her throw's clip lifted her))
    noMelee: true,
    attacks: [],
    aim: { back: 12.0, up: 2.5, side: 4.5 },   // (v0.10.32: further back: she filled the view)
    retiredAttacks: [
      // (her height through it, v0.10.4: a lunge with no `alt` was carried at the ground's height; she swoops down to
      // 1 m for the rush and climbs back after)
      // (v0.10.23: at 2x, the user's choice: each step at half its frames, its pace set as each begins)
      { steps: [["RushAttack_Start", 99], ["RushAttack_Loop", 26], ["RushAttack_End", 45], ["Fly", 40]], hits: [[99, 125]],
        rates: [{ at: 1, rate: 2 }, { at: 100, rate: 2 }, { at: 126, rate: 2 }],
        // (v0.10.25: swooping down to the ground as she winds up, the rush along it, then her flight back up over 40 frames)
        // (v0.10.30: her rush's clip lifts her body (it sits 3.4 m over her root): drawn to 0.6 m over her root through the
        // rush, so she swoops down to the ground; and further, 22 m)
        lunge: { from: 99, to: 125, distance: 22 }, alt: [[0, 4.0], [70, 0.2], [170, 0.2], [210, 4.0]],
        sinkBone: { bone: "Skl_Root", to: 0.6, w: [[0, 0], [70, 1], [170, 1], [210, 0]] } },
    ],
    rangedCycle: [
      { steps: [["Attack_L", 71]], rates: [{ at: 0, rate: 2 }], fireAt: 44, keepBody: true, hand: "Weapon_L", range: 18, power: 6, speed: 22, hold: { up: 5.2, ahead: 0.8, side: -0.9 },
        shot: "Bryblee_TwinrovaIce", keys: ["\u9b54\u6cd5\u5f3e"], impact: ["\u30a4\u30f3\u30d1\u30af\u30c8"], element: "ice", mp: MP_FIRE_ICE },   // (魔法弾; インパクト)
      { steps: [["Attack_R", 71]], rates: [{ at: 0, rate: 2 }], fireAt: 44, keepBody: true, hand: "Weapon_R", range: 18, power: 6, speed: 22, hold: { up: 5.2, ahead: 0.8, side: 0.9 },
        shot: "Bryblee_TwinrovaFire", keys: ["\u9b54\u6cd5\u5f3e"], impact: ["\u30a4\u30f3\u30d1\u30af\u30c8"], element: "fire", mp: MP_FIRE_ICE },
    ],
    hurt: ["Down_Damage", 48],
    track: { state: "Fly", angle: 90 },
    float: { lift: 4.0, gap: 8 },   // (v0.10.4: 4 m up, was 1.5)
    view: 2.4,      // (R17: a flier, large; v0.10.1 wider)
    dolly: { scale: 4.0, lift: 5.0, fov: 1.4 },   // (v0.10.5: further back (4x, the most), the look point 5 m up (the most))
    moveRate: 4,    // (v0.10.5: the user asked five times; Longshot's setSpeedRate goes to 4 at most)
    reach: 3.0, radius: 2.5, power: 6, jumps: false,
  },
  Ganondorf: {
    blocks: true,   // (his parry: Parry_Ready, Parry)
    // (he floats as Phantom Ganon does. Y: his dive and ground pound, and the strong one; each pound hurts every enemy round
    // him (`area`), with his own effects (his effect link's keys: 地面パンチ_拳の発光 his fist's glow, 闇の波動_予兆 / 闇の波動
    // the dark wave, SpecialAttackStrong_Impact / _Land) and his thunder shockwave (Bryblee_GanondorfShockwave).
    // v0.10.10, the user's design: the pound lands on its own clip's ObjThrow (Attack_Ground_Ed 55, frame 7: from 60,
    // 67), and he is held with his fist in the ground while its effects play (`freeze`); the shockwave in a ring as
    // wide as the pound hurts (`ring`). ZR: his light ball as his own red charge (光球チャージ) in his raised right hand,
    // thrown as a ball of the same look (Bryblee_GanondorfBall: his effect link on the balls' shadow model), 光球ヒット
    // where it lands; v0.10.9 drew Phantom Ganon's green ball at his chest. Holding ZL: his parry's raise, then Wait)
    puppets: ["Enemy_Ganondorf_BrybleeForm"],
    accepted: [],
    extra: ["Wait", "Fly"],
    roles: { idle: ["Wait"], walk: ["Fly", "Wait"], run: ["Fly", "Wait"], turn: ["Turn", "Wait"], air: ["Wait"], jump: [],
             guard: ["Parry_Ready", "Parry"] },
    guardHold: 14, guardIdle: "Wait",
    attacks: [
      // (SpecialAttack_Start 40 up, _Loop 20 the dive, _End 55 the landing: down at 66, the pound at 67)
      // (v0.10.11: its landing is SpecialAttack_Land (Attack_Ground_Ed 55, the fist into the ground, ObjThrow at 7); v0.10.10
      // played SpecialAttack_End, which is not the pound: he stood up)
      // (v0.10.13: no hold (v0.10.11 stopped the clip, v0.10.12 slowed it for a second then snapped back: a stutter
      // both times). His landing, SpecialAttack_Land (Attack_Ground_Ed 55: the fist into the ground at its 7th frame, the
      // rest his crouch and rise), plays whole at 0.6x from the pound on, so his fist stays down about 1.3 s while the
      // wave spreads, smoothly; then SpecialAttack_End and back up to his float)
      { steps: [["SpecialAttack_Start", 40], ["SpecialAttack_Loop", 20], ["SpecialAttack_Land", 87], ["SpecialAttack_End", 50]],
        // (v0.10.42: the wave hurts out to 6.5 m (4.5 missed an enemy inside its effect) for as long as it spreads (66-110))
        hits: [[66, 110]], rates: [{ at: 67, rate: 0.6 }],
        alt: [[0, 0.8], [30, 3.0], [50, 3.0], [66, 0], [147, 0], [190, 0.8]], area: { radius: 6.5, power: 8, low: 2.5 },
        fx: [{ at: 20, keys: ["\u5730\u9762\u30d1\u30f3\u30c1_\u62f3\u306e\u767a\u5149"] }, { at: 52, keys: ["\u95c7\u306e\u6ce2\u52d5_\u4e88\u5146"] }, { at: 67, keys: ["\u95c7\u306e\u6ce2\u52d5"] }],
        spawn: [{ at: 67, actor: "Bryblee_GanondorfShockwave", keys: ["ThunderShockWave_Shoot_Effect", "ThunderShockWave_Shoot"],
                  linger: 80, ring: { count: 6, radius: 2.8 } }] },
      // (the strong one: SpecialAttackStrong_Start 154 his charge, _Loop 20 the dive, _Land 80 at 0.6x from the pound, 181)
      { steps: [["SpecialAttackStrong_Start", 154], ["SpecialAttackStrong_Loop", 20], ["SpecialAttackStrong_Land", 129], ["SpecialAttackStrong_End", 50]],
        // (v0.10.42: out to 9 m (6.5 before), through its spread (180-230))
        hits: [[180, 230]], rates: [{ at: 181, rate: 0.6 }],
        alt: [[0, 0.8], [140, 3.5], [166, 3.5], [180, 0], [303, 0], [345, 0.8]], area: { radius: 9.0, power: 12, low: 2.5 },
        fx: [{ at: 10, keys: ["\u6e9c\u3081\u30d1\u30f3\u30c1_\u30c1\u30e3\u30fc\u30b8"] }, { at: 166, keys: ["SpecialAttackStrong_Fall"] },
             { at: 181, keys: ["SpecialAttackStrong_Impact", "\u95c7\u306e\u6ce2\u52d5"] }, { at: 182, keys: ["SpecialAttackStrong_Land"] }],
        spawn: [{ at: 181, actor: "Bryblee_GanondorfShockwave", keys: ["ThunderShockWave_Shoot_Effect", "ThunderShockWave_Shoot"],
                  linger: 100, ring: { count: 8, radius: 4.2 } }] },
    ],
    // (his light ball: BasicAttack_Start 30, BasicAttack_Loop 60 (his hand up, the charge growing), BasicAttack_Shoot 80;
    // his own charge glow 光球チャージ in his hand as it begins, the ball away as the throw starts)
    // (v0.10.13: the seven looks of v0.10.11 and v0.10.12 shown: his own effects never on another model (they are drawn on
    // his hand's bone), the boss ball's green or white ones at his head. Now the ball is a hidden copy of him holding his
    // raise (BasicAttack_Loop) with his red charge asked on it, moved so its hand is the ball; held at his raised right
    // hand (3.5 m up: v0.10.12's 2.6 was his head))
    // (v0.10.35, the user's choice: aimed as Link's bow: ZR held, his charge held in its loop (frame 80) while he aims and
    // moves; let go, the throw at the reticle)
    aim: { back: 4.5, up: 1.2, side: 1.6, draw: true },
    ranged: { steps: [["BasicAttack_Start", 30], ["BasicAttack_Loop", 60], ["BasicAttack_Shoot", 80]],
              chargeFrom: 20, fireAt: 97, aimHold: { holdAt: 80 }, hold: { up: 3.5, ahead: 0.3, side: 0.35 }, range: 15, power: 6, speed: 22, mp: MP_LIGHT,
              // (his own hand's charge glow no longer asked on him: the carrier's, at the same hand, is the glow, and it
              // leaves with the throw; if no red shows in his hand while he charges, the carrier's effect is not drawn)
              carrier: { actor: "Enemy_Ganondorf_BrybleeForm", state: "BasicAttack_Loop", keys: ["\u5149\u7403\u30c1\u30e3\u30fc\u30b8"], impact: ["\u5149\u7403\u30d2\u30c3\u30c8"] } },                                  // (光球チャージ; 光球ヒット)
    hurt: ["LightBallDamage_Start", 30],
    track: { state: "Wait", angle: 0 },   // (v0.10.9: his idle while he turns to what ZL holds)
    dirFlip: true,   // (v0.10.25: with ZL, left and right were swapped)
    float: { lift: 0.8, gap: 8 },
    view: 1.6,      // (R17: a flier)
    dolly: { scale: 1.5, lift: 1.0, fov: 1.1 },   // (v0.10.2: further back, not wider: the wide angle stretched the edges)
    reach: 0.5, radius: 3.0, power: 8, jumps: false,
  },
  Ganon: {
    // (the beast: Move, his blades (Left/RightHandWeaponAttack), his area sweep (AtCollision 10-22 of its end, from 58:
    // 68-80), his rush (Rush_Ed's AtCollision 14-119), his jump attack)
    // (v0.10.1: his graph has four slots, Upper, Lower, Visibility and Arm (AS/Enemy_DungeonBoss_Ganon.root.asb):
    // v0.10.0 played slot 0 only and his legs stood still, straight. The body's state on slot 1 too (his legs), his
    // arms' and his look's on theirs; his walk's speed is DesiredSpeed. The slots' order is a guess: the log lists them)
    bodySlots: [1], layers: [[2, "Visibility_Default"], [3, "Arm_Wait"]],
    puppets: ["Enemy_Ganon_BrybleeForm"],
    accepted: [],
    extra: ["Wait", "Move"],
    roles: { idle: ["Wait"], walk: ["Move"], run: ["Move"], turn: ["Turn", "Wait"], air: ["Wait"], jump: [], guard: ["Wait"] },
    rates: { run: 1.5 },
    attacks: [
      // (v0.10.29: each at its own pace, set as it begins, his legs' slot too: his walk's slower pace (paceScale) must
      // not carry into them)
      { steps: [["LeftHandWeaponAttack", 155]], rates: [{ at: 0, rate: 1 }], hits: [[95, 115]] },   // (guess: Attack_L_St 90, _Lp 20, _Ed 45)
      { steps: [["LeftAreaAttack", 174]], rates: [{ at: 0, rate: 1 }], hits: [[68, 80]] },
      // (v0.10.27: his rush at 2x and further, the user's choice: a charge at speed)
      { steps: [["RushAttack", 100]], rates: [{ at: 0, rate: 2 }], hits: [[15, 75]], lunge: { from: 15, to: 75, distance: 16 } },
      { steps: [["JumpAttack_Start", 40], ["JumpAttack_Loop", 30], ["JumpAttack_End", 60]], rates: [{ at: 0, rate: 1 }, { at: 41, rate: 1 }, { at: 71, rate: 1 }], hits: [[70, 82]],
        leap: { from: 30, to: 70, height: 3.0, gap: 2.0, min: 2, max: 10, none: 6 } },
    ],
    // (v0.10.27: no flinch: Tail_NearDamage left him in his bind pose (a T-pose); and his blows seen where they land:
    // Ganondorf's thunder shockwave on each enemy he hits)
    hitFx: { actor: "Bryblee_GanondorfShockwave", keys: ["ThunderShockWave_Shoot_Effect", "ThunderShockWave_Shoot"] },
    track: { state: "Move", angle: 90 },
    walkSpeed: 1.9,
    runSpeed: 3.5,   // (v0.10.19: BSA/MovementParam RunSpeed: its run clip paced to Link's speed over it)
    // (v0.10.24: his head bobbed: his body's walk was paced to Link and his legs' slot (1) was not; now both. He walks
    // slowly (1.9 m/s, 3.5 his run): Link at 0.75x so his walk is not hurried; hearts and rupees drawn in from 3 m)
    moveRate: 1.0, pickup: 3.0,   // (v0.10.25: Link's own speed again: 0.75 was too slow)
    paceScale: 0.6,   // (v0.10.26: his walk slower at the same speed, the user's choice)
    view: 2.6,      // (R17: very large; v0.10.1 wider, near the 140-degree limit)
    dolly: { scale: 2.6, lift: 2.0, fov: 1.2 },   // (v0.10.2: further back, not wider: the wide angle stretched the edges)
    reach: 3.0, radius: 3.0, power: 8, jumps: false,
  },
  Stalchild: {
    // (v0.10.1: its armed stand-in was given up in v0.10.0: its unit's contact collection is "Attack", which the pack
    // lacked (fixed in form_weapons.py); the plain one if it still is)
    puppets: ["Enemy_Stalchild_BrybleeForm", "Enemy_Stalchild_BrybleeFormP"],
    accepted: [],
    extra: ["Wait", "Walk", "NoWeaponAttack"],
    roles: { idle: ["Wait"], walk: ["Walk"], run: ["Walk"], turn: ["Walk"], air: ["Wait"], jump: [], guard: ["Wait"] },
    rates: { run: 1.8 },
    attacks: [{ steps: [["NoWeaponAttack", 72]], hits: [[27, 40]] }],   // (Attack 72, AtCollision 27-40)
    hurt: ["SmallDamage", 30],
    track: { state: "Walk", angle: 90 },   // (Walk_L30 / Walk_R30)
    zlAheadOnly: true,   // (v0.10.24: its walks curve 30 or 45 degrees at most: with ZL ahead only)
    walkSpeed: 1.3,
    moveRate: 0.45, paceScale: 0.8,   // (v0.10.25: slower; v0.10.26: slower still, and its walk slower, the user's choice)
    gameWeapon: true, // (sensors Punch_L, Punch_R)
    reach: 1.0, radius: 1.0, power: 2, jumps: false,
  },
  KingDodongo: {
    // (his roll (Rolling_St 155, AtCollision 138-146, then Rolling looped and its end); no jump, no block. v0.10.1: no
    // fire breath (the user's choice))
    puppets: ["Enemy_KingDodongo_BrybleeForm"],
    accepted: [],
    extra: ["Wait", "Walk_Loop"],
    roles: { idle: ["Wait"], walk: ["Walk_Loop"], run: ["Walk_Loop"], turn: ["Walk_Loop"], air: ["Wait"], jump: [], guard: ["Wait"] },
    rates: { run: 1.5 },
    attacks: [
      // (v0.10.26: rolling only once he is curled into his ball (Rolling_Start's end, 155): he moved ahead from 138, before)
      { steps: [["Rolling_Start", 155], ["Rolling_Loop", 100], ["Rolling_End", 50]], hits: [[150, 255]],
        lunge: { from: 155, to: 255, distance: 16 } },
    ],
    // (v0.10.19, ZR: his fire again (the user's choice): his inhale (Inhale_Start 70, Inhale_Loop held 30), then
    // Attack_Fire_Start (Fire_St 50) and Attack_Fire_End (Fire_Ed 80). v0.10.20: StrongFire_Start drew its flame up out
    // of the top of his head (it is his fireball's launch, mouth up), and his own data has no breath: his fire is the
    // fireball (DungeonBossDodongo_Bullet_StrongFire: 火炎弾). Now that, the game's look on Bryblee_KingDodongoFire
    // (tools/gen_twinrova_balls.py), made at his mouth as he draws breath, thrown at his mark (else straight ahead) at
    // Fire_End, bursting (Break) where it lands. The wind he draws in (WindSuction_Loop) on a hidden copy of him, gone with it)
    ranged: { steps: [["Inhale_Start", 70], ["Inhale_Loop", 30], ["Attack_Fire_Start", 50], ["Attack_Fire_End", 80]],
              // (v0.10.24: the ball made only as he breathes out (v0.10.23 held it at his mouth from 100, glowing while he
              // still drew breath, his head up), the stream from 156, his mouth open)
              // (v0.10.35, the user's choice: aimed, standing still: ZR held, his inhale kept going (Inhale_Loop, frame 85)
              // while he aims; let go, he breathes out: the fireball at the reticle, the stream along the aim)
              aimHold: { holdAt: 85 }, element: "fire", mp: MP_FIRE_ICE,
              chargeFrom: 148, fireAt: 152, hold: { up: 2.4, ahead: 3.4 }, range: 20, power: 8, speed: 18, straight: true,
              // (v0.10.21: the fireball's own look barely showed: Twinrova's fire ball (魔法弾, インパクト) thrown, and a
              // stream of fire from his mouth as he breathes it, 2.5 to 6 m)
              shot: "Bryblee_TwinrovaFire", keys: ["\u9b54\u6cd5\u5f3e"], impact: ["\u30a4\u30f3\u30d1\u30af\u30c8"],
              spawn: [{ at: 1, actor: "Enemy_KingDodongo_BrybleeForm", keys: [], linger: 100,
                        hidden: { state: "Inhale_Loop" }, follow: true, keyTimes: [[62, ["WindSuction_Loop"]]] },
                      ...flameJet(156, 205, 4, 2.5, 6.0, 1.6)] },
    aim: { back: 9.0, up: 3.0, side: 2.0, draw: true, still: true, crawl: { state: "Walk_Loop", slot: 0 } },   // (v0.10.35; v0.10.37 crawls as it turns)
    pickup: 3.5,     // (v0.10.20: his body is wide)
    hurt: ["Damage", 30],
    track: { state: "Walk_Loop", angle: 90 },
    walkSpeed: 3.5,
    view: 2.6,      // (R17: very large; v0.10.1 wider, near the 140-degree limit)
    dolly: { scale: 2.4, lift: 1.0, fov: 1.2 },   // (v0.10.2: further back, not wider: the wide angle stretched the edges)
    reach: 3.0, radius: 2.5, power: 6, jumps: false,
  },
  Dodongo: {
    // (its tail spin (SpinSign 62, AtCollision 57-62, then Spin 72, AtCollision 0-30). v0.10.1: no fire (the user's
    // choice); v0.10.19: its fire again (the user's choice), on ZR. Enemy_Dodongo is the grown Dodongo (the baby is
    // Enemy_BabyDodongo), drawn at the game's own size)
    puppets: ["Enemy_Dodongo_BrybleeForm"],
    accepted: [],
    extra: ["Wait", "Walk"],
    roles: { idle: ["Wait"], walk: ["Walk"], run: ["Walk"], turn: ["Turn", "Walk"], air: ["Wait"], jump: [], guard: ["Wait"] },
    rates: { run: 1.6 },
    attacks: [
      // (v0.10.19: the spin is its AI's: the clips turn in place, so it did not turn at all. Now a full turn from the
      // end of its wind-up (SpinSign 62) through Spin (72), and its tail's sweep hits all round)
      // (v0.10.20: at 1.5x (134 frames in 90); the hit only where its tail is as it turns (`behind`), 2.2 m, from the
      // turn's start; its tail's effect (TailAttack) asked as it turns)
      { steps: [["SpinAttack", 90]], rates: [{ at: 1, rate: 1.5 }], hits: [[42, 86]], spin: { from: 40, to: 84, degrees: 360 },
        area: { radius: 2.2, power: 4, behind: true }, fx: [{ at: 40, keys: ["TailAttack"] }] },
    ],
    // (v0.10.19, ZR: its fire. Attack_Start (Fire_St 75), Attack_Loop (Fire 60, held 90), Attack_End (Fire_Ed 45); the
    // Upper half on slot 1 with it; hits 3.5 m ahead, 2 m round, every 15 frames. v0.10.20: the flame on a hidden copy
    // showed nothing (held still on one slot, its effect may want the fire state on both): now its effect Flamethrower
    // asked on it itself as the breath starts, and again halfway)
    zrAttack: { steps: [["Attack_Start_Lower", 75], ["Attack_Loop", 90], ["Attack_End", 45]],
                side: { slot: 1, steps: ["Attack_Start_Upper", "Attack_Loop", "Attack_End"] },
                hits: [[75, 89], [90, 104], [105, 119], [120, 134], [135, 149], [150, 164]],
                reachOver: { reach: 3.5, radius: 2.0, power: 2 },
                fx: [{ at: 76, keys: ["Flamethrower"] }, { at: 120, keys: ["Flamethrower"] }],
                // (v0.10.21: Flamethrower on it showed nothing either: a stream of fire from its mouth, 1 to 3.8 m)
                spawn: flameJet(76, 160, 5, 1.0, 3.8, 0.6),
                // (v0.10.35, the user's choice: aimed, standing still: its breath kept going while ZR is held (back from 158
                // to 90 in its loop: its flame, hits and effect again), the stream along the aim; let go, it ends)
                aimLoop: { from: 90, to: 158 }, mp: MP_FIRE_ICE },
    aim: { back: 4.0, up: 1.2, side: 1.0, draw: true, still: true, crawl: { state: "Walk", slot: 0 } },   // (v0.10.37: its legs crawl as it turns, its upper half still breathing)
    moveRate: 0.4,
    forwardOnly: true,   // (v0.10.21: ahead only, turned by the camera, the user's choice)
    noZL: true,          // (v0.10.22: and no ZL)
    pickup: 1.6,     // (v0.10.20: its legs walked over hearts and rupees)   // (v0.10.19: its walk is slow (1.5 m/s): Link slowed to it, its walk paced to him)
    hurt: ["Damage", 28],
    track: { state: "Walk", angle: 90 },   // (Walk_L30 / L60 / R30 / R60)
    walkSpeed: 1.5,
    view: 1.3,      // (R17: large)
    dolly: { scale: 1.3, lift: 0.3, fov: 1.05 },   // (v0.10.2: further back, not wider: the wide angle stretched the edges)
    reach: 1.5, radius: 2.0, power: 4, jumps: false,
  },
  Tektite: {
    // (it hops: its jump (PreJump 10, Jump_St, Jump_Lp 31) and its landing blow (Attack 33, AtCollision from 3)
    // (v0.10.1: given up in v0.10.0: its legs' shapes missing from the pack, fixed; the plain one if it still is)
    puppets: ["Enemy_Tektite_BrybleeForm", "Enemy_Tektite_BrybleeFormP"],
    accepted: [],
    extra: ["Wait", "Walk", "Jump_Start"],
    roles: { idle: ["Wait"], walk: ["Walk"], run: ["Walk"], turn: ["Turn", "Walk"], air: ["Jump_Start"],
             jump: ["PreJump", "Jump_Start"], guard: ["Wait"] },
    rates: { run: 1.5 },
    attacks: [
      // (v0.10.28: the script's hits too: its own blow's sensor hit nothing)
      { steps: [["AttackHit", 26]], hits: [[3, 20]], scriptHits: true },
      { steps: [["PreJump", 10], ["Jump_Start", 31], ["AttackHit", 26]], hits: [[41, 52]], scriptHits: true,
        leap: { from: 10, to: 41, height: 2.0, gap: 0.3, min: 1, max: 7, none: 4 } },
    ],
    hurt: ["SmallDamage", 28],
    // (v0.10.26: no hops: its small jump picks no side (it jumped ahead as if attacking): with ZL ahead only; its model
    // turned 10 degrees back to the left (it walked turned to the right))
    // (v0.10.29: no Walk clip in its files: its Walk played something that turned it (the skew). v0.10.30, the user's
    // design: it does not walk. The stick turns it (its Turn played), and the stick ahead with A is its leap at what it
    // faces (an attack): its only way to move. Y does nothing)
    tank: { turn: 3 }, noJump: true,
    track: { state: "Turn", angle: 90 },
    // (v0.10.24: its walk ran fast: paced from 3 m/s, Link's full speed played it twice over. Now Link at 0.7x and its walk
    // counted 4 m/s, about its own pace)
    walkSpeed: 4.0, moveRate: 0.7,
    gameWeapon: true, // (sensors Body, Punch_L, Punch_R)
    reach: 0.8, radius: 0.7, power: 2, jumps: true,   // (v0.10.29: tighter: it hit beyond its reach)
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
let leapQueued = false;
// Link's hop (v0.9.2): ZL + A with the stick sideways or back arms it for 10 frames; when he leaves the ground in that
// time, the way he moves (against the way the creature faces) says which hop
type HopNow = { dir: "left" | "right" | "back"; h: Hop; at: number; step: number; stepAt: number; landAt: number; rate: number; down?: boolean };
let hopArmed = 0, hop: HopNow | null = null, hopLogs = 0;
// Link's time in the air, frames, by hop (the last one's): the creature's hop is paced to it (first guesses here)
const HOP_SETTLE = 6;                  // (v0.10.17) frames a whole hop holds Link still after its clip, his landing slide spent
const hopAir: Record<string, number> = { left: 18, right: 18, back: 24 };                // ZL + A pressed during an attack: the leap cuts in once its last hit is done
let turnSm = 0, trackHold = 0;         // how fast the creature turns (degrees a frame, smoothed, + left) and the frames tracking holds
let lastA = false, aHold = false, aLogs = 0;      // A kept from the game while held: a press that was the form's jump attack (ZL + A)
let airFrames = 0;                     // frames Link has been off the ground (a slope or a step flickers it)
let guardFrames = 0, guardIdled = false, braceNow = false;
let holdUntilUp = false;               // B and Y kept from the game after turning back, until they are let go
// the attack under way: which, its frame, its step
let atk: { a: Attack; n: number; step: number; stepAt: number; ranged: boolean; freezeLeft?: number; base?: { x: number; y: number; z: number };
           lunge?: { dir: { x: number; z: number }; max: number; done: number; pos: { x: number; y: number; z: number };
                     ground: number | null; noGround: boolean; stopped: string | null; wall?: number } } | null = null;
let attackIndex = 0;
let queued = false;                    // a Y press in the attack's combo window: the next attack follows it
let comboStep = 0;                     // attacks in the combo so far
let lastAttackEnd = -1000;             // the frame the last attack ended
let lastHopEnd = -1000;                // (v0.10.15) the frame the last hop ended
let moveRel = 0;                       // (v0.10.17) Link's way of moving against the creature's facing, degrees
let paceLogs = 0;
let spinNow = 0;                       // (v0.10.20) the attack's spin this frame, degrees
let dirSector = "F", dirWant = "F", dirSince = 0;   // (v0.10.20) the way walked against the facing, and a change waiting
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
let moveIndex = 0, moveAt = 0;         // (v0.10.4) the move cycle's step and when it started
const hitKeys = new Set<string>();
type Shot = { ball: any; fx: BallFx | null; game: GameBall | null; hum?: any; target: any; from: any; to: any; travelled: number; length: number; frames: number; aimed?: boolean; element?: "fire" | "ice" };
let shot: Shot | null = null;
let charge: { ball: any; fx: BallFx | null; size: number; game: GameBall | null; mid?: V3 } | null = null;   // the ball held while it grows
let rangedIdx = 0;   // (v0.10.4: the next of a rangedCycle)
let lookIdx = 0;     // (v0.10.11: the next of a ranged attack's shotLooks)
const rangedOf = (f: Form) => (f.rangedCycle?.length ? f.rangedCycle[rangedIdx % f.rangedCycle.length]
  : fullPlay && f.fullRanged ? f.fullRanged : f.ranged);
// The held ball's offset from the creature (it follows the creature: the game moves it, no lag); a billboard stands on
// its point, so half its height lower puts its middle at the hand
function holdOffset(r: Ranged, size: number) {
  const fw = forward(), h = r.hold ?? { up: 2.0, ahead: 1.2 };
  const side = h.side ?? 0;   // (v0.10.12: the hand it is held in, to the right of (fw.z, -fw.x))
  return { x: fw.x * h.ahead + fw.z * side, y: h.up - size / 2, z: fw.z * h.ahead - fw.x * side };
}
function dropCharge() { if (charge) { try { charge.ball?.release(); } catch (e) { /* */ } ballFxDrop(charge.fx); gameBallDrop(charge.game); charge = null; } }
// ---- the energy ball drawn (v0.9.8) -------------------------------------------------------------------------------
// The boss's own ball (a white core in a faint shell, its sparks round it) cannot be shown from the mod: the game removes
// its ball unless the boss fires it, and the mod's copy of it (Bryblee_PhantomGanonBall) shows none of its effects. So it
// is drawn: layers of the mod's own pictures (assets/pgball_*.png, tools/make_ball_art.py: original, none of the game's),
// each a billboard on the ball's middle (a billboard stands on its point: half its height lower), tinted and faded each
// frame: a haze and the core pulsing, the shell's rim (a ring, as a sphere's edge looks from anywhere), three spark
// pictures taken in turn. While it charges it follows the creature and comes up from faint to whole
type BallFx = { layers: { b: any; size: number; name: string; tint: string }[]; t: number };
const BALL_LAYERS: [string, number, string][] = [["haze", 2.8, "a0fff0"], ["ring", 1.9, "e6fffa"], ["spark0", 2.3, "ffffff"],
                                                 ["spark1", 2.3, "ffffff"], ["spark2", 2.3, "ffffff"], ["core", 1.1, "ffffff"]];
const hexA = (rgb: string, a: number) => `#${rgb}${Math.round(Math.max(0, Math.min(1, a)) * 255).toString(16).padStart(2, "0")}`;
// mid: its middle, an offset from `actor` when it follows one, else in the world
function ballFxNew(mid: V3, actor?: any): BallFx | null {
  const fx: BallFx = { layers: [], t: 0 };
  try {
    for (const [name, size, tint] of BALL_LAYERS) {
      const b = world.billboard({ x: mid.x, y: mid.y - size / 2, z: mid.z }, { image: `assets/pgball_${name}.png`, size, color: hexA(tint, 0) });
      if (actor) b.follow(actor);
      fx.layers.push({ b, size, name, tint });
    }
  } catch (e) { log.warn(`bryblee: form ${form}: the energy ball cannot be drawn: ${e}`); ballFxDrop(fx); return null; }
  return fx;
}
// k: how whole it is (0 to 1)
function ballFxSet(fx: BallFx | null, mid: V3, k: number) {
  if (!fx) return;
  const t = ++fx.t, spark = `spark${Math.floor(t / 4) % 3}`;
  for (const L of fx.layers) {
    const a = L.name === "haze" ? 0.55 * (0.85 + 0.15 * Math.sin(t * 0.21))
            : L.name === "core" ? 0.85 + 0.15 * Math.sin(t * 0.47)
            : L.name === "ring" ? 0.6 + 0.25 * Math.sin(t * 0.33)
            : L.name === spark ? 1 : 0.2;
    try { L.b.moveTo({ x: mid.x, y: mid.y - L.size / 2, z: mid.z }); L.b.setStyle({ color: hexA(L.tint, a * k) }); } catch (e) { /* */ }
  }
}
function ballFxDrop(fx: BallFx | null) {
  if (!fx) return;
  for (const L of fx.layers) { try { L.b.release(); } catch (e) { /* */ } }
  fx.layers = [];
}
// ---- the energy ball as the game's own (v0.9.5) -------------------------------------------------------------------
// The setting "Phantom Ganon's energy ball": the game's own (Bryblee_PhantomGanonBall: the cutscene stand-in with the
// boss's ball's model, effect and sound links and its blackboard dark from the start, tools/gen_pg_effects.py: its dark
// ball and trail), moved by the mod where its picture went; or the picture (assets/energyball.png). The actor is made
// as the charge begins and takes a few frames: the picture shows until it is there. Its middle is where the picture's
// is (a picture stands on its point, the actor on its middle). It cannot be scaled: its effects swell as they start
const BALL_TYPE = "Bryblee_PhantomGanonBall";
// ---- the ball's own effects (v0.9.11): its effect link's keys emitted on it the game's way, by Longshot's
// actors.emitEffect (longshot-patches/0003). Read through the module's namespace: a Longshot without the patch has
// no such export, and the ball is drawn then. The keys are the ball's effect link's (DungeonBossPhantomGanon_
// Bullet_LightBall), byte for byte as the game's data names them; the setting "pgBallLook" picks a set
const emitFx: ((actor: any, key: string) => boolean) | null =
  typeof (actorsNs as any).emitEffect === "function" ? (actorsNs as any).emitEffect : null;
const PG_BALL_KEYS: string[] = ["Death_Disappear", "LightBall_Light", "LightBall_Dark", "\u5149\u7403_\u63fa\u308c", "Player_Hit", "\u30ac\u30fc\u30c9\u6642\u7528\u30a8\u30d5\u30a7\u30af\u30c8", "\u30d5\u30a1\u30f3\u30c8\u30e0\u30ac\u30ce\u30f3\u5149\u5f3e\u30d2\u30c3\u30c8\u30a8\u30d5\u30a7\u30af\u30c8(from\u30d7\u30ec\u30a4\u30e4\u30fc)", "\u30d5\u30a1\u30f3\u30c8\u30e0\u30ac\u30ce\u30f3\u3000\u5149\u5f3e\u767a\u5c04", "\u30ac\u30fc\u30c9\u5206\u5c90", "\u8056\u306a\u308b\u5149\u5f3e", "\u8056\u306a\u308b\u5149\u5f3e_\u8ecc\u8de1", "\u90aa\u60aa\u5149\u5f3e", "\u5149\u7403_\u63fa\u308c_00", "Player_Hit_FX", "2dVolume\u5f71\u97ff_Player_Hit", "\u5149\u7403_\u30d2\u30c3\u30c8_\u63fa\u308c", "\u30d5\u30a1\u30f3\u30c8\u30e0\u30ac\u30ce\u30f3\u5149\u5f3e\u30d2\u30c3\u30c8\u30a8\u30d5\u30a7\u30af\u30c8", "\u5149\u3001\u95c7\u3000\u5206\u5c90", "\u90aa\u60aa\u5149\u5f3e\uff08\u6c7a\u3081\u7403\uff09", "\u5730\u9762\u7740\u5f3e", "\u30d5\u30a1\u30f3\u30c8\u30e0\u30ac\u30ce\u30f3\u3000Defeat", "\u90aa\u60aa\u5149\u5f3e\uff08\u6c7a\u3081\u7403\uff09_\u8ecc\u8de1_\u5206\u5c90", "\u30a4\u30f3\u30bf\u30e9\u30af\u30b7\u30e7\u30f3", "\u90aa\u60aa\u5149\u5f3e_\u8ecc\u8de1", "\u90aa\u60aa\u5149\u5f3e\uff08\u6c7a\u3081\u7403\uff09_\u8ecc\u8de1"];
const PG_BALL_LOOKS: string[][] = [
  // (the v0.9.12 study, each key in turn on a ball kept a minute: the finishing ball showed the dark green orb, the
  // light ball the yellow-white one; LightBall_Dark only light and shadow, the evil ball key alone nothing new)
  ["LightBall_Dark"],                                                                  // its dark glow
  ["\u90aa\u60aa\u5149\u5f3e", "\u90aa\u60aa\u5149\u5f3e_\u8ecc\u8de1"],     // the evil ball, its trail
  ["\u90aa\u60aa\u5149\u5f3e\uff08\u6c7a\u3081\u7403\uff09", "\u90aa\u60aa\u5149\u5f3e\uff08\u6c7a\u3081\u7403\uff09_\u8ecc\u8de1"],  // the finishing ball, its trail
  ["LightBall_Light", "\u8056\u306a\u308b\u5149\u5f3e_\u8ecc\u8de1"],          // the light (sent back) ball, its trail
];
let emitWarned = false, emitLogs = 0;
function emitKeys(actor: any, keys: string[], why: string): boolean {
  if (!emitFx) {
    if (!emitWarned) { emitWarned = true; log.warn("bryblee: this Longshot has no actors.emitEffect (longshot-patches/0003): the ball is drawn"); }
    return false;
  }
  let any = false;
  for (const k of keys) {
    try {
      const ok = emitFx(actor, k); any = any || ok;
      if (emitLogs++ < 200) log.info(`bryblee: ${why}: effect ${k} ${ok ? "asked" : "refused (no effect link, or not in play)"}`);
    } catch (e) { log.warn(`bryblee: ${why}: effect ${k}: ${e}`); }
  }
  return any;
}
// (the setting's fourth choice: the game's ball and its effects only, while the patch is there and the game makes it)
const EMIT_AT = [3, 40];   // (frames after the ball is there)
const gameOnly = () => ballMode() === 3 && emitFx !== null && gameBallOk;
let gameBallOk = true;   // (false once the game made none: the picture from then on)
type GameBall = { key: string | null; actor: any; gone: boolean; born: number; emits: number; type: string; keys?: string[];
                  carry?: { state: string; off: V3; yaw: number }; emitAt?: number[]; keyTimes?: [number, string[]][];
                  bound?: boolean };   // (v0.10.32: held on a bone by the game: not moved by the mod)
// (v0.9.8: the setting's choices: 0 the ball drawn, 1 the old picture (v0.9.4), 2 the ball drawn and the game's ball
// actor with it (a test: in v0.9.5 to v0.9.7 it showed nothing, moving or standing still))
const ballMode = () => 3;   // (v0.9.37: the game's own ball, the setting "Phantom Ganon's energy ball" removed: its default since v0.9.13)
// (v0.10.1: `type` another shot's actor, Skull Kid's nut: made the same way, with no effects asked of it)
function gameBallNew(at: V3, type = BALL_TYPE, keys?: string[]): GameBall | null {
  if (type === BALL_TYPE && (!gameBallOk || (ballMode() !== 2 && ballMode() !== 3))) return null;
  const g: GameBall = { key: null, actor: null, gone: false, born: 0, emits: 0, type, keys };
  try {
    void spawn({ type, position: at }).then((key: any) => {
      if (!key) {
        if (type === BALL_TYPE) { gameBallOk = false; log.warn(`bryblee: the game made no ${BALL_TYPE}: the mod's picture of the ball from now on`); }
        else log.warn(`bryblee: form ${form}: the game made no ${type}: the shot flies unseen`);
        return;
      }
      if (g.gone) { remove(key); return; }
      const a = list({ key, limit: 1 })[0];
      if (!a) { remove(key); return; }
      g.key = key; g.actor = a.actor; g.born = frame;
      if (g.carry) {   // (v0.10.13: a carrier: hidden, its hand raised and held, turned as the creature)
        try { setVisible(a.actor, false); } catch (e) { /* */ }
        try { setRotation(a.actor, { yaw: g.carry.yaw, pitch: 0, roll: 0 }); } catch (e) { /* */ }
        try { play(a.actor, 0, g.carry.state, { blend: 0 }); setAnimRate(a.actor, 0, 0.05); } catch (e) { log.warn(`bryblee: ${type}: ${g.carry.state}: ${e}`); }
      }
      if (ballLogs++ < 10) log.info(`bryblee: form ${form}: ${type === BALL_TYPE ? "the game's own energy ball" : type} (key ${key})`);
    }).catch((e: any) => { if (type === BALL_TYPE) gameBallOk = false; log.warn(`bryblee: ${type}: ${e}`); });
  } catch (e) { if (type === BALL_TYPE) gameBallOk = false; log.warn(`bryblee: ${type}: ${e}`); return null; }
  return g;
}
let ballLogs = 0;
function gameBallMove(g: GameBall | null, at: V3) {
  if (!g?.actor) return;
  const o = g.carry?.off;   // (v0.10.13: a carrier stands so its hand is at `at`)
  if (!g.bound) { try { setPosition(g.actor, o ? { x: at.x - o.x, y: at.y - o.y, z: at.z - o.z } : at); } catch (e) { /* */ } }
  // (v0.9.12: emitted twice. At 3 frames its light and shadow showed but no particles (v0.9.11 run): the particles come
  // from its effect file, likely still loading for a ball just made; at 40 frames, still in his hand, again)
  if (g.type === BALL_TYPE && !g.keys?.length && ballMode() === 3 && g.emits < EMIT_AT.length && frame >= g.born + EMIT_AT[g.emits]) {
    emitKeys(g.actor, PG_BALL_LOOKS[2]   /* (v0.9.37: the dark green orb, the setting removed) */,
             `form ${form}: the game's ball, ${frame - g.born} frames old`);
    g.emits++;
  }
  // (v0.10.4: another shot's own keys, asked the same way: Twinrova's balls)
  if (g.keyTimes && g.actor) {   // (v0.10.19: keys of their own at their own frames)
    while (g.emits < g.keyTimes.length && frame >= g.born + g.keyTimes[g.emits][0]) {
      emitKeys(g.actor, g.keyTimes[g.emits][1], `form ${form}: ${g.type}, ${frame - g.born} frames old`);
      g.emits++;
    }
    return;
  }
  const when = g.emitAt ?? SHOT_EMIT_AT;
  if (g.keys?.length && g.emits < when.length && frame >= g.born + when[g.emits]) {
    emitKeys(g.actor, g.keys, `form ${form}: ${g.type}, ${frame - g.born} frames old`);
    g.emits++;
  }
}
function gameBallDrop(g: GameBall | null) {
  if (!g) return;
  g.gone = true;
  if (g.key) { try { remove(g.key); } catch (e) { /* */ } }
  g.key = null; g.actor = null;
}
// (v0.10.4) A shot's keys asked again a little after it is made (its effect file may still be loading at first, as the
// energy ball's was); and a landed shot kept a while for its impact to show, then removed
const SHOT_EMIT_AT = [3, 40];   // (v0.10.12: the energy ball's frames; 2 and 20 were too early, and the ball gone by 20)
const SHOT_LINGER = 45;
const lingering: { key: string; until: number }[] = [];
function shotLand(g: GameBall | null, impact?: string[]) {
  if (!g) return;
  if (g.actor && g.key && impact?.length) {
    emitKeys(g.actor, impact, `form ${form}: ${g.type} landed`);
    lingering.push({ key: g.key, until: frame + SHOT_LINGER });
    g.gone = true; g.key = null; g.actor = null;
    return;
  }
  gameBallDrop(g);
}
// (v0.10.9) An effect actor made at the creature's feet (its point less its height), its keys asked as the shots' are,
// removed after `linger` frames
const fxActors: { g: GameBall; at: V3; until: number; follow?: boolean }[] = [];
function spawnFx(x: SpawnAt, link: any) {
  const body = bodyAt(link) ?? link.position;
  if (!body) return;
  const fw0 = forward();
  let at = { x: body.x + fw0.x * (x.ahead ?? 0), y: body.y - hover() + (x.up ?? 0), z: body.z + fw0.z * (x.ahead ?? 0) };
  if (aim && x.ahead !== undefined && !x.hidden) {   // (v0.10.35: a stream along the aim, up and down too)
    const d = aim.dir, k = x.ahead;
    at = { x: body.x + d.x * k, y: body.y - hover() + (x.up ?? 0) + d.y * k, z: body.z + d.z * k };
  }
  const points = [at];
  for (let i = 0; i < (x.ring?.count ?? 0); i++) {
    const t = (i / x.ring!.count) * Math.PI * 2 + (yaw * Math.PI / 180);
    points.push({ x: at.x + Math.sin(t) * x.ring!.radius, y: at.y, z: at.z + Math.cos(t) * x.ring!.radius });
  }
  if (x.hidden) {   // (v0.10.19: one hidden copy where the creature stands)
    const q = placed ?? at;
    const g = gameBallNew(q, x.actor, x.keys);
    if (g) {
      g.carry = { state: x.hidden.state, off: { x: 0, y: 0, z: 0 }, yaw }; g.emitAt = x.emitAt; g.keyTimes = x.keyTimes;
      fxActors.push({ g, at: q, until: frame + x.linger, follow: x.follow });
    }
    return;
  }
  for (const q of points) {
    const g = gameBallNew(q, x.actor, x.keys);
    if (g) { g.emitAt = x.emitAt; fxActors.push({ g, at: q, until: frame + x.linger }); }
    if (x.actor === "Bryblee_TwinrovaFire") fireLight(q, 1.5, "its breath");   // (v0.10.39: a flame lights what it touches)
  }
}
function fxTick() {
  for (let i = fxActors.length - 1; i >= 0; i--) {
    const e = fxActors[i];
    if (frame >= e.until) { gameBallDrop(e.g); fxActors.splice(i, 1); continue; }
    if (e.follow && placed) {
      e.at = placed;
      if (e.g.actor) { try { setRotation(e.g.actor, { yaw, pitch: 0, roll: 0 }); } catch (x) { /* */ } }
    }
    gameBallMove(e.g, e.at);
  }
}
// ---- (v0.10.41) magic -----------------------------------------------------------------------------------------------
// The forms' energy, fire, ice and light attacks take magic from Link's meter (PlayerStatus.MP: Longshot writes his
// magic's own record with it), as the game's magic arrows do: the cost as OoT's (fire and ice arrows 4, light arrows 8,
// of its 48-unit meter) on this game's meter, 240 units to its first meter's 8 blocks (the v0.10.41 run: full at 240;
// 2 and 4 took a seventh of a block): fire and ice 20 (two thirds of a block), light 40 (a block and a third). Not enough magic: the attack does not begin. Link's own magic use is logged while he is not
// transformed (how much his arrows take), to check the costs against the game's.
// (MP_FIRE_ICE, MP_LIGHT: declared before the forms)
function mpNow(): number | null { try { const v = flags.get("PlayerStatus.MP"); return typeof v === "number" ? v : null; } catch (e) { return null; } }
let mpLogs = 0;
function mpHas(n: number | undefined): boolean {
  if (!n) return true;
  const m = mpNow();
  if (m === null) return true;   // (not readable: not held back)
  if (m < n && mpLogs++ < 20) log.info(`bryblee: form ${form}: not enough magic (${m} of ${n})`);
  return m >= n;
}
function mpSpend(n: number | undefined, what: string) {
  if (!n) return;
  const m = mpNow();
  if (m === null) return;
  try { flags.set("PlayerStatus.MP", Math.max(0, m - n)); } catch (e) { log.warn(`bryblee: form ${form}: magic not taken: ${e}`); }
  if (mpLogs++ < 40) log.info(`bryblee: form ${form}: ${what} took ${n} magic (${m} -> ${Math.max(0, m - n)})`);
}
let mpWatch: number | null = null, mpWatchLogs = 0;
function mpWatchTick() {   // (Link's own use, untransformed)
  const m = mpNow();
  if (m !== null && mpWatch !== null && m < mpWatch && mpWatchLogs++ < 30) log.info(`bryblee: Link used ${mpWatch - m} magic (${mpWatch} -> ${m})`);
  mpWatch = m;
}
// ---- (v0.10.39) fire and ice ----------------------------------------------------------------------------------------
// Fire: what can be lit within `radius` of a flame (actors.light: a bomb's fuse, and whatever else the game lets catch
// fire as from a lit arrow: a torch, if it takes it), each at most once a second; what took it is logged by name.
// Ice: an enemy hit is held still (actors.freeze: its behaviour, movement and animation stop, drawn in its pose) for 3
// seconds with the ice ball's look on it; frozen 2 frames after the hit, so the game takes the hit first (a frozen
// actor's update, where a hit lands, is skipped), and not if the hit killed it.
const litAt = new Map<string, number>(), litNames = new Set<string>();
let fireLogs = 0;
function fireLight(at: V3, radius: number, what: string) {
  const lightFn = (actorsNs as any).light;
  if (!lightFn) return;
  let near: any[] = [];
  try { near = list({ near: { position: at, within: radius }, limit: 16 }); } catch (e) { return; }
  for (const a of near) {
    const name = a.file || a.type || "";
    if (!a.key || a.key === puppetKey || a.type === "Player" || /^Player|^Bryblee_|_BrybleeForm$|^Npc_Navi/.test(name)) continue;
    if (frame - (litAt.get(a.key) ?? -999) < 60) continue;
    litAt.set(a.key, frame);
    let ok = false;
    try { ok = !!lightFn(a.actor); } catch (e) { /* */ }
    if (ok && !litNames.has(name)) { litNames.add(name); log.info(`bryblee: form ${form}: ${what} lit ${name}`); }
    else if (!ok && fireLogs++ < 10) log.info(`bryblee: form ${form}: ${what}: ${name} cannot be lit`);
  }
  if (litAt.size > 400) litAt.clear();
}
const frozen: { key: string; actor: any; at: number; until: number; on: boolean; look: GameBall | null; name: string }[] = [];
const ICE_FRAMES = 180;
function iceHold(t: any) {
  if (!t?.key || !(actorsNs as any).freeze) return;
  const had = frozen.find((z) => z.key === t.key);
  if (had) { had.until = frame + 2 + ICE_FRAMES; return; }
  frozen.push({ key: t.key, actor: t.actor, at: frame + 2, until: frame + 2 + ICE_FRAMES, on: false, look: null, name: t.file || t.type || "?" });
}
function iceTick() {
  for (let i = frozen.length - 1; i >= 0; i--) {
    const z = frozen[i];
    let alive = false;
    try { alive = !!z.actor.alive(); } catch (e) { /* */ }
    if (!z.on && frame >= z.at) {
      if (!alive) { frozen.splice(i, 1); continue; }   // (the hit killed it)
      try { z.on = !!(actorsNs as any).freeze(z.actor, true); } catch (e) { z.on = false; }
      const a = list({ key: z.key, limit: 1 })[0];
      if (a?.position) z.look = gameBallNew({ x: a.position.x, y: a.position.y + 0.8, z: a.position.z }, "Bryblee_TwinrovaIce", ["\u9b54\u6cd5\u5f3e"]);
      log.info(`bryblee: form ${form}: ${z.name} ${z.on ? "frozen for 3 seconds" : "could not be frozen"}`);
      if (!z.on) { gameBallDrop(z.look); frozen.splice(i, 1); continue; }
    }
    if (z.on && z.look) {   // (the ice look kept on it)
      const zp = list({ key: z.key, limit: 1 })[0]?.position;
      if (zp) gameBallMove(z.look, { x: zp.x, y: zp.y + 0.8, z: zp.z });
    }
    if (frame >= z.until || (z.on && !alive)) { iceThaw(z); frozen.splice(i, 1); }
  }
}
function iceThaw(z: (typeof frozen)[number]) {
  if (z.on) { try { (actorsNs as any).freeze(z.actor, false); } catch (e) { /* */ } }
  gameBallDrop(z.look);
}
function iceThawAll() { for (const z of frozen) iceThaw(z); frozen.length = 0; }
// ---- (v0.10.40) the forms' damage scaled down ------------------------------------------------------------------------
// While transformed, every hit the form deals is scaled by the setting "Transformation damage" (default 50%; at least a
// quarter heart): a damage rule the game applies where it lowers a life, on its own threads. Two rules: the script's
// hits (dealt as Link's: sourceKind player) and the stand-in's own weapon (`gameWeapon` forms: dealt by the stand-in,
// sourceKind other, its type). Removed as the form ends; set again when the setting changes.
const DMG_SCALES = [0.25, 0.5, 0.75, 1];
let dmgRules: any[] = [], dmgFor: string | null = null;
function damageRulesTick() {
  if (!form || !puppetKey) return;
  let idx = 1;
  try { const v = settings.get("formDamage"); if (typeof v === "number") idx = v; } catch (e) { /* */ }
  const want = DMG_SCALES[idx] ?? 0.5;
  const key = `${puppetKey}:${want}`;
  if (key === dmgFor) return;
  damageRulesOff();
  dmgFor = key;
  if (want >= 1) { log.info(`bryblee: form ${form}: its damage at full strength`); return; }
  const t = list({ key: puppetKey, limit: 1 })[0]?.type;
  try { dmgRules.push((rules as any).damageDealt.add({ scale: want, min: 1, where: { sourceKind: "player" } })); }
  catch (e) { log.warn(`bryblee: form ${form}: its damage could not be scaled: ${e}`); }
  if (t) {
    try { dmgRules.push((rules as any).damageDealt.add({ scale: want, min: 1, where: { sourceKind: "other", source: { type: t } } })); }
    catch (e) { log.warn(`bryblee: form ${form}: its weapon's damage could not be scaled: ${e}`); }
  }
  log.info(`bryblee: form ${form}: its damage at ${Math.round(want * 100)}% (${dmgRules.length} rules${t ? `, its weapon as ${t}` : ""})`);
}
function damageRulesOff() {
  for (const r of dmgRules) { try { (rules as any).remove(r); } catch (e) { /* */ } }
  dmgRules = []; dmgFor = null;
}
// (v0.10.38) every effect actor and landed shot removed at once (they are kept and removed by the form's tick, which no
// longer runs once it is gone)
function fxDropAll() {
  for (const e of fxActors) gameBallDrop(e.g);
  fxActors.length = 0;
  for (const l of lingering) { try { remove(l.key); } catch (e) { /* */ } }
  lingering.length = 0;
}
function lingerTick() {
  fxTick();
  iceTick();   // (v0.10.39)
  for (let i = lingering.length - 1; i >= 0; i--) {
    if (frame < lingering[i].until) continue;
    try { remove(lingering[i].key); } catch (e) { /* */ }
    lingering.splice(i, 1);
  }
}
let showing = "";                                 // the state asked for now
let shownAt = 0;                                  // the frame it was asked for
let hurtPending = false;                          // Link was hit while transformed
let pending: { n: string; blend: number; rate?: number } | null = null;   // a state to start again next frame

const linkInfo = () => list({ type: "Player", limit: 1 })[0] ?? null;
let zlTarget: string | null = null;   // the enemy ZL holds the creature on
// The enemy the game's lock-on holds, by Navi: she hovers over it (more than 1.5 m from Link), the enemy within 3 m of her
function naviTarget(link: any) {
  if (!link?.position) return null;
  const all = list({ near: { position: link.position, within: 25 }, nearest: true, limit: 128 });
  const navi = all.find((a: any) => a.file === "Npc_Navi" || a.type === "Npc_Navi");
  if (!navi?.position || Math.hypot(navi.position.x - link.position.x, navi.position.z - link.position.z) < 1.5) return null;
  let best: any = null, bestD = 3;
  // (v0.9.34: and in front of Link, within 15 m: Navi drifting by an enemy to his side is not a lock-on)
  const ly = (link.rotation?.yaw ?? yaw) * Math.PI / 180, lf = { x: Math.sin(ly), z: Math.cos(ly) };
  for (const a of all) {
    if (!isEnemy(a)) continue;
    const ex = a.position.x - link.position.x, ez = a.position.z - link.position.z, ed = Math.hypot(ex, ez);
    if (ed > 15 || (ed > 0.1 && (ex * lf.x + ez * lf.z) / ed < 0)) continue;
    if (inSight(link, a) === false) continue;   // (v0.9.35: not one behind a wall)
    const d = Math.hypot(a.position.x - navi.position.x, a.position.z - navi.position.z);
    if (d < bestD) { best = a; bestD = d; }
  }
  return best;
}
// Whether Link can see an enemy (v0.9.35): a ray from his chest to it, against the world's own collision (not
// characters), clear but for its last 0.6 m (a Skullwalltula flat on a wall). A Skullwalltula in the next room, through
// the hallway's wall, turned the Stalfos to the wall. Rays settle a frame or so later: an enemy not yet asked is not
// taken this frame; an answer is kept 30 frames; at most 6 asked a frame
const sight = new Map<string, { ok: boolean; at: number }>();
const sightAsked = new Set<string>();
let sightFrame = -1, sightCasts = 0;
function inSight(link: any, a: any): boolean | null {
  const s = sight.get(a.key);
  const fresh = s && frame - s.at < 30;
  if (!fresh && !sightAsked.has(a.key) && link?.position && a.position) {
    if (sightFrame !== frame) { sightFrame = frame; sightCasts = 0; }
    if (sightCasts < 6) {
      sightCasts++;
      sightAsked.add(a.key);
      const from = { x: link.position.x, y: link.position.y + 1.0, z: link.position.z };
      const to = { x: a.position.x, y: a.position.y + 0.6, z: a.position.z };
      const len = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
      try {
        void ray(from, to, { characters: false, water: false, ignore: puppetKey ?? undefined }).then((h: any) => {
          sightAsked.delete(a.key);
          sight.set(a.key, { ok: !h?.hit || h.distance >= len - 0.6, at: frame });
        }).catch(() => sightAsked.delete(a.key));
      } catch (e) { sightAsked.delete(a.key); }
    }
  }
  if (sight.size > 64) for (const [k, v] of sight) if (frame - v.at > 120) sight.delete(k);
  return s ? s.ok : null;
}
function pickTarget(link: any) {
  if (!link?.position) return null;
  const fw = forward();
  let best: any = null, bestScore = Infinity;
  // (v0.9.34: only an enemy in front, within 60 degrees of the way the creature faces and 12 m, as the game's own lock-on
  // takes one; none: ZL keeps the way it faces. v0.9.33 took the nearest anywhere within 15 m, a Skullwalltula on a
  // wall to its side: ZL by a chest turned the Stalfos away from it)
  for (const a of list({ near: { position: link.position, within: 12 }, nearest: true, limit: 64 })) {
    if (!isEnemy(a)) continue;
    const dx = a.position.x - link.position.x, dz = a.position.z - link.position.z, d = Math.hypot(dx, dz);
    const ahead = d > 0.1 ? (dx * fw.x + dz * fw.z) / d : 1;   // (1 straight ahead, -1 behind)
    if (ahead < 0.5) continue;
    if (inSight(link, a) !== true) continue;   // (v0.9.35: one Link can see)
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
let placedLift = 0;   // (the float the creature was drawn with last frame: its point is that far above the ground)
// A flier off the ground: it glides on, its own point moved each frame (Link's snapshot is a frame behind a write: v0.7.2
// put him at it and pinned him at the edge he left): at the level it left the ground from, on the way it was going
// (its step a frame before it left, or a lunge's), for the form's `gap` metres (or two seconds still), then sinking
// 0.05 m a frame; a ray below it each frame (answered a frame later) lands it where ground is just under it, a ray
// ahead stops its glide at a wall. Never fall damage while it floats (its fall is measured from where it lands).
let glide: { x: number; y: number; z: number; vx: number; vz: number; run: number; still: number; afterAttack: boolean } | null = null;
let floatHeld = false, floorBelow: number | null = null, wallAhead = false;
let lastStep = { x: 0, z: 0 }, lastAt: any = null, lastLevel: number | null = null, wasCarried = false;
let floatLogs = 0, landedAt = -100;
// (v0.10.32) A flier over a wall: pushed into a wall it finds (or a climb the game begins), two rays down from above it
// (answered a frame later) find the wall's top and the ground just past it; a wall no higher than its float (and a metre)
// is crossed: Link carried up and over in an arc, onto its top (a thick wall or a ledge) or down past it (a thin one),
// with the stick kept from the game meanwhile
let vault: { from: V3; to: V3; peak: number; n: number; len: number } | null = null;
let vaultBusy = false, vaultAt = -100, vaultLogs = 0;
function vaultTry(link: any, dir: { x: number; z: number }, dist: number) {
  const fl = form ? FORMS[form].float : undefined, at = link.position;
  if (!fl || !at || vault || vaultBusy || atk || frame - vaultAt < 20) return;
  const maxH = fl.lift + 1.0, top = at.y + maxH + 0.6;
  const p0 = { x: at.x + dir.x * (dist + 0.1), z: at.z + dir.z * (dist + 0.1) };    // (v0.10.33: three points on the wall's top:
  const pm = { x: at.x + dir.x * (dist + 0.6), z: at.z + dir.z * (dist + 0.6) };    // a thin wall was missed by one)
  const p1 = { x: at.x + dir.x * (dist + 0.35), z: at.z + dir.z * (dist + 0.35) };
  const p2 = { x: at.x + dir.x * (dist + 1.4), z: at.z + dir.z * (dist + 1.4) };
  const o = { characters: false, water: false, ignore: puppetKey ?? undefined };
  vaultBusy = true; vaultAt = frame;
  try {
    void Promise.all([ray({ x: p1.x, y: top, z: p1.z }, { x: p1.x, y: at.y - 3, z: p1.z }, o),
                      ray({ x: p2.x, y: top, z: p2.z }, { x: p2.x, y: at.y - 6, z: p2.z }, o),
                      ray({ x: p0.x, y: top, z: p0.z }, { x: p0.x, y: at.y - 3, z: p0.z }, o),
                      ray({ x: pm.x, y: top, z: pm.z }, { x: pm.x, y: at.y - 3, z: pm.z }, o)]).then(([h1, h2, h0, hm]: any[]) => {
      vaultBusy = false;
      const tops = [h0, h1, hm].filter((h: any) => h?.hit);
      if (!form || vault || atk || !tops.length || tops.some((h: any) => h.inside)) {
        if (tops.some((h: any) => h.inside) && vaultLogs++ < 20) log.info(`bryblee: form ${form}: a wall too high to fly over`);
        return;
      }
      const hiTop = tops.reduce((m: any, h: any) => (h.position.y > m.position.y ? h : m));
      if (hiTop.position.y - at.y < 0.25) return;   // (nothing to cross)
      h1 = hiTop;
      const wallTop = h1.position.y;
      if (wallTop - at.y > maxH) return;
      const beyond = h2?.hit && !h2.inside && (h2.normal?.y ?? 1) > 0.5 && h2.position.y <= wallTop + 0.05;
      const to = beyond ? { x: h2.position.x, y: h2.position.y + 0.05, z: h2.position.z } : { x: h1.position.x, y: wallTop + 0.05, z: h1.position.z };
      const rise = Math.max(0, wallTop - at.y);
      vault = { from: { x: at.x, y: at.y, z: at.z }, to, peak: wallTop + 0.6, n: 0, len: Math.round(Math.min(45, 26 + rise * 6)) };
      climbHold = null;
      if (vaultLogs++ < 30) log.info(`bryblee: form ${form}: over a wall ${rise.toFixed(1)} m high, ${beyond ? "down past it" : "onto it"}`);
    }).catch(() => { vaultBusy = false; });
  } catch (e) { vaultBusy = false; }
}
// (v0.10.33) where the creature is drawn while Link is carried over: along the way, eased, at the higher of the start
// and the landing (a flier floats over at its own height; it no longer rides Link's arc, read a frame late, a jitter)
function vaultBody(): V3 {
  const V = vault!, t = Math.min(1, V.n / V.len), e = t * t * (3 - 2 * t);
  const lo = Math.min(V.from.y, V.to.y), hi = Math.max(V.from.y, V.to.y);
  const y = V.to.y >= V.from.y ? V.from.y + (V.to.y - V.from.y) * Math.min(1, e * 1.6) : hi - (hi - lo) * Math.max(0, (e - 0.5) * 2);
  return { x: V.from.x + (V.to.x - V.from.x) * e, y, z: V.from.z + (V.to.z - V.from.z) * e };
}
function vaultTick(link: any): boolean {
  if (!vault) {
    // (pushed into a wall it found: the stick's way into it)
    const fl = form ? FORMS[form].float : undefined;
    if (fl && wall && frame - wall.f <= 3 && !atk && !glide && link.position) {
      const st = pad.state(), sx = st.left?.x ?? 0, sy = st.left?.y ?? 0;
      if (Math.hypot(sx, sy) > 0.5) {
        const w = stickWorld(sx, sy);
        if (-(w.x * wall.nx + w.z * wall.nz) > 0.5) vaultTry(link, { x: -wall.nx, z: -wall.nz }, wall.dist);
      }
    }
    return false;
  }
  const V = vault;
  V.n++;
  const t = Math.min(1, V.n / V.len), e = t * t * (3 - 2 * t);
  const up = Math.min(1, t * 2.2), down = Math.max(0, (t - 0.55) / 0.45);
  const y = V.from.y + (V.peak - V.from.y) * (up * up * (3 - 2 * up)) + (V.to.y - V.peak) * (down * down * (3 - 2 * down));
  try { setPosition(link.actor, { x: V.from.x + (V.to.x - V.from.x) * e, y, z: V.from.z + (V.to.z - V.from.z) * e }); } catch (err) { /* */ }
  try { resetAirPeak(); } catch (err) { /* */ }
  if (V.n >= V.len) { vault = null; lastLevel = V.to.y; landedAt = frame; wall = null; }
  return true;
}
function floatTick(link: any) {
  floatHeld = false;
  if (vault) { glide = null; lastAt = null; floatHeld = true; return; }   // (v0.10.32: carried over a wall)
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
    // (v0.9.14: just after a landing, with the floor near below, he only settles: no new glide)
    if (frame - landedAt < 20 && floorBelow !== null && at.y - floorBelow < 1.2) { wasCarried = false; return; }
    // just off the ground (or a carried attack ended off it): the glide begins at the level he left
    const level = lastLevel ?? at.y;
    glide = { x: at.x, y: level, z: at.z, vx: wasCarried ? 0 : lastStep.x, vz: wasCarried ? 0 : lastStep.z, run: 0, still: 0, afterAttack: wasCarried };
    wasCarried = false; wallAhead = false;
    if (floatLogs++ < 20) log.info(`bryblee: form ${form}: floating off the ground at ${level.toFixed(1)} m`);
  }
  const G = glide;
  // landing: ground just under it
  if (floorBelow !== null && G.y - floorBelow < 0.35) {
    glide = null; lastAt = null; lastLevel = floorBelow; landedAt = frame;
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
  if (vault) return vaultBody();   // (v0.10.33)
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
// (v0.9.15: the old ZL test that lowered the mask while transformed is gone, with its setting; nothing lowers it now,
// and raiseMask below does nothing unless something did)
function raiseMask(putBack: boolean) {
  if (!maskLowered) return;
  maskLowered = false;
  if (!putBack) return;
  try { const ok = flags.set(MASK_ON_FLAG, 1); log.info(`bryblee: the mask put back on: ${ok ? "done" : "refused"}`); }
  catch (e) { log.warn(`bryblee: the mask cannot be put back on: ${e}`); }
}
let lastUp = false;
let padSub: any = null;
let inPlay = true;
/** Whether the game is in play now (main.ts, every frame in any mode). */
export function setInPlay(on: boolean) { inPlay = on; }
// A creature lifts nothing and opens no chest (v0.9.31): while one is near Link, A is kept from the game. Liftable things
// are the actors whose snapshot has a liftable state (pots, boxes, rocks, bombs: `lift`, free on the ground); chests are
// the game's treasure boxes, Obj_TBox_* (not their pedestals). Looked for every 5 frames.
// (v0.9.33: the ring hidden a little further out than the game shows it, and kept hidden until Link is further away
// again, so neither its open nor its close is seen; looked for every 2 frames)
const GRAB_NEAR = 2.5, CHEST_NEAR = 3.0, GRAB_FAR = 3.5, CHEST_FAR = 4.0;
const CHEST = /^Obj_(HrlCity_Shop_)?TBox_(A_|GlassTruth)/;
let grabNear = false, grabLogged = "";
// (v0.9.32: and the action ring's "Lift" / "Open" is not shown: the ring's A holds the game's empty command, "Empty",
// while one is near, through longshot/ui's showActionPrompt, permission ui.hud; given back as it goes)
let grabHandle: any = null, grabPromptWarned = false;
function grabPrompt(on: boolean) {
  if (on && !grabHandle) {
    // (v0.9.33, Longshot patch 0006: "none" draws no button, so nothing of the ring shows; on a Longshot without it,
    // the A button with no text)
    for (const button of ["none", "A"]) {
      try { grabHandle = showActionPrompt(button as any, "Empty"); break; }
      catch (e) { if (button === "A" && !grabPromptWarned) { grabPromptWarned = true; log.warn(`bryblee: the action ring cannot be emptied: ${e}`); } }
    }
  } else if (!on && grabHandle) {
    try { grabHandle.release(); } catch (e) { /* */ }
    grabHandle = null;
  }
}
function grabWatch(link: any) {
  if (frame % 2 !== 0) return;
  // (near: within the near distances; once near, until past the far ones)
  const grab = grabNear ? GRAB_FAR : GRAB_NEAR, chest = grabNear ? CHEST_FAR : CHEST_NEAR;
  let found = "";
  try {
    for (const a of list({ near: { position: link.position, within: Math.max(grab, chest) }, limit: 24 })) {
      if (a.key === puppetKey || a.type === "Player" || !a.position) continue;
      const d = Math.hypot(a.position.x - link.position.x, a.position.z - link.position.z);
      if ((a.lift === "free" && d <= grab) || (CHEST.test(a.file || "") && d <= chest)) { found = a.file || a.type || "?"; break; }
    }
  } catch (e) { /* */ }
  grabNear = !!found;
  grabPrompt(grabNear);
  if (found && found !== grabLogged) log.info(`bryblee: form ${form}: ${found} near: A kept from the game, the action ring hidden`);
  grabLogged = found;
}
function padHold(on: boolean) {
  if (on && !padSub) {
    try {
      padSub = pad.intercept((d: any) => {
        if (!form && !holdUntilUp) return;
        // (v0.9.34: out of play (a got-item message, a talk, a cutscene) the controller is the game's: its A goes on
        // through the message; the form's tick runs only in play, so what it kept from the game (A by a heart or a pot)
        // would otherwise stay kept)
        if (!inPlay) return;
        if (!(form && FORMS[form].mimicLink)) d.buttons.y = false;   // (v0.10.1: Dark Link's sword is Link's own)
        // (a let-go: B held for the game by the filter itself, 8 frames; v0.7.5's press() never reached the game: Link
        // hung on the vines with the Let Go prompt up)
        d.buttons.b = !!form && frame - letGoAt <= 8;
        stickOffWall(d);   // (a wall ahead: no stick into it)
        if (vault && d.left) { d.left.x = 0; d.left.y = 0; }   // (v0.10.32: carried over a wall)
        // (v0.10.15: through a melee attack (and a flinch) the stick is kept from the game: v0.10.14 and before only
        // slowed Link to a quarter (the least his speed rate goes), so he slid along under the swing. A lunge or a leap
        // moves him by the script, not the stick)
        if (form && atk && !atk.ranged && d.left) { d.left.x = 0; d.left.y = 0; }
        // (v0.10.21: a form that walks ahead only: the stick's ahead part kept, so it goes where the camera looks)
        if (form && FORMS[form].forwardOnly && d.left) { d.left.x = 0; d.left.y = Math.max(0, d.left.y); }
        if (form && FORMS[form].tank) { if (d.left) { d.left.x = 0; d.left.y = 0; } d.buttons.a = false; }   // (v0.10.30)
        if (form && aim && d.right) { d.right.x = 0; d.right.y = 0; }   // (v0.10.34: the right stick aims; the left still moves)
        if (form && aim && FORMS[form].aim?.still && d.left) { d.left.x = 0; d.left.y = 0; }   // (v0.10.35: it stands while it aims)
        if (form && FORMS[form].noZL) d.buttons.zl = false;   // (v0.10.22: no lock-on: it walks the way it faces)
        if (form && FORMS[form].noBackZL && d.buttons.zl && d.left) d.left.y = Math.max(0, d.left.y);   // (v0.10.22)
        // (v0.10.23; v0.10.24: with A only the stick's ahead or back part: its back flip, never a side hop)
        if (form && FORMS[form].zlAheadOnly && d.buttons.zl && !hop && d.left) { d.left.x = 0; if (!d.buttons.a || !FORMS[form].hops?.back) d.left.y = Math.max(0, d.left.y); }   // (v0.10.26: no back flip without a hop of its own)
        // (v0.10.16: through the form's own hop (the Wolfos's flip) A and X are kept from the game, so Link's own back
        // flip or jump cannot start again under it; once he is down and it plays on, the stick too)
        if (form && hop) { d.buttons.a = false; d.buttons.x = false; if (hop.down && d.left) { d.left.x = 0; d.left.y = 0; } }
        if (form && (!FORMS[form].jumps || FORMS[form].noJump)) d.buttons.x = false;
        // (v0.10.3: a form that cannot jump has no jump attack: ZL + A is not Link's (his jump attack, side hop and back
        // flip all leave the ground), unless the form's own leap or hops take it)
        if (form && !FORMS[form].jumps && d.buttons.zl && !FORMS[form].hops) d.buttons.a = false;
        if (form && aHold) d.buttons.a = false;   // (ZL + A: the form's leap, not Link's jump attack, roll or hop)
        if (form && grabNear) d.buttons.a = false;   // (v0.9.31: a pot, a box or a chest by Link: not lifted, not opened)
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
const attacksOf = (f: Form) => (f.noMelee ? [] : fullPlay && f.fullAttacks ? f.fullAttacks : f.attacks);
const idleCycleOn = (f: Form) => !!f.idleCycle?.length && (!!f.idleCycleAlways || !playable(f.roles.idle[0]));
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
  // (v0.10.1: the same state on the form's other body slots: Ganon's legs)
  for (const sl of FORMS[form!].bodySlots ?? []) {
    try { play(p.actor, sl, n, { blend }); if (rate) setAnimRate(p.actor, sl, rate); else clearAnimRate(p.actor, { slot: sl }); }
    catch (e) { if (!warned.has(`${form}:slot${sl}`)) { warned.add(`${form}:slot${sl}`); log.warn(`bryblee: form ${form}: slot ${sl}: ${n}: ${e}`); } }
  }
  showing = n; shownAt = frame;
}
let trackLogs = 0;
function showRole(p: any, r: Role) {
  const f = FORMS[form!];
  if (r === "guard") guardIdled = false;
  if (r === "track") {
    if (f.track) show(p, f.track.state, 8);
    if (trackLogs++ < 10) log.info(`bryblee: form ${form}: turning on the spot (${turnSm > 0 ? "left" : "right"}, ${Math.abs(turnSm).toFixed(1)} degrees a frame): ${f.track?.state}`);
    role = r;
    return;
  }
  if ((r === "walk" || r === "run") && f.moveCycle?.length && fullPlay) {   // (v0.10.4)
    moveIndex = 0; moveAt = frame;
    show(p, f.moveCycle[0][0], 10, r === "run" ? f.rates?.run : undefined, true);
    role = r;
    return;
  }
  if (r === "idle" && idleCycleOn(f)) {
    idleIndex = 0; idleAt = frame;
    show(p, f.idleCycle![0][0], 10, undefined, true);
    role = r;
    return;
  }
  const n = f.roles[r].find((x) => playable(x));
  const blend = r === "jump" ? 2 : frame - lastAttackEnd <= 1 ? (f.endBlend ?? 6) : frame - lastHopEnd <= 1 ? 12 : 6;   // (v0.10.14: out of an attack, eased; v0.10.15: out of a hop)
  if (n) show(p, n, blend, n !== f.roles[r][0] ? f.rates?.[r] : undefined);   // (a borrowed state's speed)
  role = r;
}
// A state that does not loop ends, and the stand-in's own behaviour plays nothing after it (it would hold its last
// pose): every 10 frames the body slot is read, and when it is empty or holds another state the role's state plays again.
let slotLogs = 0;
function keepAlive(p: any, r: Role) {
  let now: string | null = null;
  try { now = animation(p.actor)?.[0]?.name ?? null; } catch (e) { return; }
  if (slotLogs < 16 && frame % 60 === 0) { slotLogs++; log.info(`bryblee: form ${form}: ${r}: slot 0 reads ${now ?? "empty"} (shown ${showing})`); }
  if (now !== showing) { if (r === "walk" || r === "run") { dirSector = "F"; dirWant = "F"; } showRole(p, r); }   // (v0.10.20: its way picked again)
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

// ---- what a form can take (v0.9.18) ---------------------------------------------------------------------------
// Each time Link is a creature it takes at most two hearts (hits that land and blocks it cannot make); then he is
// turned back by force and that Soul rests five minutes (wall-clock, so it counts through menus): its quick-menu tile
// and HUD show the time left (minutes rounded up while more than one is left, then seconds), and ZR does nothing with
// it until then. Turning back otherwise, or dying, leaves no rest. Not kept past a restart of the game.
const FORM_LIFE = 8;                  // (quarter hearts: two hearts)
const REST_MS = 5 * 60 * 1000;
let taken = 0, wornOut = false;
const restUntil = new Map<string, number>();
const restShown = new Map<string, number>();
let restLogs = 0;
function takeHit(amount: number, by: string) {
  if (!form || wornOut) return;
  taken += amount;
  log.info(`bryblee: form ${form}: took ${amount} from ${by} (${taken} of ${FORM_LIFE})`);
  if (taken >= FORM_LIFE) wornOut = true;   // (turned back at the next tick, after the game's own reaction to the hit)
}
// (v0.9.21, Longshot patch 0004: a resting Soul's tile shows its grey icon, Item_M034d9bfb_Grey<id>, and the stand-in
// flashes as the game's enemies do when Link is hit. Read through the modules' namespaces: without the patch neither is
// there, and each is skipped, logged once)
const setIconFn: ((item: string, icon: string) => void) | null =
  typeof (itemsNs as any).setUsableIcon === "function" ? (itemsNs as any).setUsableIcon : null;
const tintFn: ((actor: any, r: number, g: number, b: number) => boolean) | null =
  typeof (actorsNs as any).tint === "function" ? (actorsNs as any).tint : null;
let patchWarned = false;
function patch4Missing(what: string) {
  if (patchWarned) return;
  patchWarned = true;
  log.warn(`bryblee: this Longshot has no ${what} (longshot-patches/0004): no grey Soul, no red flash`);
}
function restIcon(soul: string, resting: boolean) {
  if (!setIconFn) return patch4Missing("items.setUsableIcon");
  try { setIconFn(usableRef(soul), resting ? `Item_M034d9bfb_Grey${soul}` : ""); log.info(`bryblee: Soul ${soul}: ${resting ? "grey" : "its own"} icon`); }
  catch (e) { log.warn(`bryblee: Soul ${soul}: its icon: ${e}`); }
}
// The red flash (v0.9.23): the enemies' own, as the game runs it (EnemyCommonParam: DamageColorTime 12 frames,
// DamageColorIntensityCurve; the colour added to the model 2 x red x the curve's value), stepped here a frame at a time
// through actors.tint (v0.9.21's actors.damageFlash asked an enemy component the stand-ins have none of)
const FLASH_FRAMES = 12;
const FLASH_TEST = false;
const FLASH_CURVE: [number, number][] = [[0, 0.723], [0.2, 1], [0.35, 1], [0.7, 0.25], [1, 0]];
let flashAt = -1, flashLogs = 0;
function flashValue(x: number): number {
  for (let i = 1; i < FLASH_CURVE.length; i++) {
    const [x0, y0] = FLASH_CURVE[i - 1], [x1, y1] = FLASH_CURVE[i];
    if (x <= x1) return y0 + (y1 - y0) * (x - x0) / Math.max(1e-6, x1 - x0);
  }
  return 0;
}
function flash() {
  if (!tintFn) return patch4Missing("actors.tint");
  flashAt = 0;
}
function flashTick(p: any) {
  if (flashAt < 0 || !tintFn) return;
  // (FLASH_TEST: a full red held for 45 frames, three quarters of a second, v0.9.26's test)
  const done = flashAt > (FLASH_TEST ? 45 : FLASH_FRAMES);
  const k = done ? 0 : FLASH_TEST ? 1 : flashValue(flashAt / FLASH_FRAMES);
  try {
    const ok = tintFn(p.actor, k, 0, 0);
    if (flashAt === 0 && flashLogs++ < 10) log.info(`bryblee: form ${form}: its red flash ${ok ? "begun" : "refused (no model, or not in play)"}`);
  } catch (e) { log.warn(`bryblee: form ${form}: its red flash: ${e}`); flashAt = -1; return; }
  flashAt = done ? -1 : flashAt + 1;
}
function restLeft(soul: string): number { return Math.max(0, (restUntil.get(soul) ?? 0) - Date.now()); }
// The resting Souls and their time left, for the HUD (restHud.tsx): each by its item's name, as the game draws its icon
export function restingSouls(): { id: string; item: string; left: number }[] {
  const out: { id: string; item: string; left: number }[] = [];
  for (const s of USABLE_SOULS) { const left = restLeft(s.id); if (left > 0) out.push({ id: s.id, item: `Item_M034d9bfb_Soul${s.id}`, left }); }
  return out;
}
// ---- the rests with the save (v0.9.22) ----
// A rest's time left is kept in the save's own data (storage.save, committed with the game's save), written each
// second while one runs: loading a slot brings back the rests as they were at that save (none from a save made before
// one began). Dying ends them: a death is noted (as Link or as a creature), and the save read again after it (Try
// Again) or Link back in play alive, whichever comes first, clears every rest. The title screen in between makes it a
// load instead.
const REST_KEY = "restLeft";
let diedPending = false, restSaveWarned = false, restSavedAt = 0;
function restSave(force = false) {
  const now = Date.now();
  if (!force && now - restSavedAt < 1000) return;
  restSavedAt = now;
  const left: Record<string, number> = {};
  for (const [soul, until] of restUntil) if (until > now) left[soul] = until - now;
  try { save.set(REST_KEY, left); }
  catch (e) { if (!restSaveWarned) { restSaveWarned = true; log.warn(`bryblee: the rests cannot be kept with the save: ${e}`); } }
}
function restClearAll(why: string) {
  let n = 0;
  for (const s of USABLE_SOULS) {
    if (!restUntil.has(s.id)) continue;
    n++; restUntil.delete(s.id); restShown.delete(s.id);
    try { setUsableCount(usableRef(s.id), -1); } catch (e) { /* */ }
    restIcon(s.id, false);
  }
  restSave(true);
  if (n) log.info(`bryblee: every Soul ready again (${why})`);
}
export function noteDeath() { if (!diedPending) { diedPending = true; log.info("bryblee: Link fell: the rests end with Try Again"); } }
export function aliveAgain() { if (diedPending) { diedPending = false; restClearAll("Try Again"); } }
try {
  save.loaded.on((e: any) => {
    if (e?.slot === null || e?.slot === undefined) { diedPending = false; }
    if (diedPending) { restClearAll("Try Again: the save read again"); return; }
    for (const s of USABLE_SOULS) { if (restUntil.has(s.id)) { restUntil.delete(s.id); restShown.delete(s.id); try { setUsableCount(usableRef(s.id), -1); } catch (x) { /* */ } restIcon(s.id, false); } }
    let kept: any = null;
    try { kept = save.get(REST_KEY); } catch (x) { /* */ }
    const now = Date.now();
    for (const s of USABLE_SOULS) {
      const left = Number(kept?.[s.id] ?? 0);
      if (left > 0) { restUntil.set(s.id, now + left); restIcon(s.id, true); log.info(`bryblee: Soul ${s.id} rests on from the save: ${Math.ceil(left / 1000)} s left`); }
    }
  });
} catch (e) { log.warn(`bryblee: the rests cannot follow the save: ${e}`); }
// Link's life is gone (v0.9.19: asked every frame in any mode by main.ts; v0.9.18 asked only in play, and the game's
// death is not play: the form, its flight's hum and its view stayed through it)
export function linkFell(): boolean {
  try { const l = flags.get("PlayerStatus.Life"); return typeof l === "number" && l <= 0; } catch (e) { return false; }
}
// Once a frame, in play or not (main.ts): each resting Soul's number on its tile, changed only when it changes
export function restTick() {
  if (restUntil.size) restSave();
  for (const s of USABLE_SOULS) {
    const until = restUntil.get(s.id);
    if (until === undefined) continue;
    const left = restLeft(s.id);
    let n = -1;
    if (left > 0) { const secs = Math.ceil(left / 1000); n = secs > 60 ? Math.ceil(secs / 60) : secs; }
    if (restShown.get(s.id) === n) continue;
    restShown.set(s.id, n);
    // (v0.9.19: each call and its answer logged: v0.9.18's tile showed no number, and an error was swallowed)
    try { setUsableCount(usableRef(s.id), n); if (restLogs++ < 40) log.info(`bryblee: Soul ${s.id}: tile number ${n} set`); }
    catch (e) { log.warn(`bryblee: Soul ${s.id}: tile number ${n} refused: ${e}`); }
    if (n < 0) { restUntil.delete(s.id); restShown.delete(s.id); restIcon(s.id, false); restSave(true); log.info(`bryblee: Soul ${s.id}: rested, ready again`); }
  }
}

async function start(soul: string) {
  const f = FORMS[soul];
  const link = linkInfo();
  if (!f || !link || !link.position || busy) return;
  const resting = restLeft(soul);
  if (resting > 0) {
    if (restLogs++ < 20) log.info(`bryblee: Soul ${soul} is resting: ${Math.ceil(resting / 1000)} s left`);
    return;
  }
  busy = true;
  try {
    yaw = link.rotation?.yaw ?? 0;
    const types = f.puppets;
    for (const type of types) {
      const key = await spawn({ type, position: link.position, rotation: { yaw } });
      if (!key) { log.warn(`bryblee: form ${soul}: the game made no ${type}`); continue; }
      const p = list({ key, limit: 1 })[0];
      const now = linkInfo();
      if (!p || !now) { remove(key); continue; }
      taken = 0; wornOut = false; flashAt = -1;
      plainPuppet = /FormP$/.test(type); mimicBones = null; mimicFailed = false; mimicLogs = 0; ramAt.clear();
      puppetKey = key; form = soul; playsLogged = 0; role = null; atk = null; queued = false; comboStep = 0; hop = null; hopArmed = 0;
      cancelOwn();
      setLinkShown(now, false);
      fullPlay = false; detected = false;   // (asked once its animation controller is up: tick)
      groundTrail.length = 0; climbLogs = 0; climbHold = null; glide = null; lastAt = null; lastLevel = null; wasCarried = false;
      if (FORMS[soul].view) applyView(soul);
      linkSounds(true);
      padHold(true);
      log.info(`bryblee: transformed into ${soul} (${type}, key ${key})`);
      formSpeed();
      sfxLoad(soul); stepDist = 0;
      sfx("appear");
      if (bank.fly) flyVoice = sfx("fly", { loop: true, volume: 0.6 });   // (he hovers: his flight's hum while he is him)
      return;
    }
    log.warn(`bryblee: form ${soul}: no stand-in could be made`);
  } finally {
    busy = false;
  }
}

// The view widened for a form with `view` (Phantom Ganon): the setting's choice, applied as he transforms and when the
// setting changes (read every 15 frames); the angle the game then draws is logged once. Longshot widens the field of
// view only (camera.setFovScale): a camera of the mod's own (camera.override) would lose the game's lock-on camera
// Link's sounds while transformed (v0.9.4): his own archives (voice, steps, sword and shield) routed "silent", a mode of
// the local Longshot change (audio.routeToPad: not played at all, with or without a DualSense). Made at the first
// transform and kept, set "silent" while transformed and "tv" (as the game plays them) after: releasing it and making it
// again would have Longshot read the archives (about 50 MB) again each time. Longshot's controller-speaker mod routes
// the low-health beep (Player) first, so it is still heard. A Longshot without the change: logged, Link heard as before
const LINK_SOUNDS = "Player|Player_Child|Player_Adult|Weapon_Sword_*|Weapon_Shield_*";
let linkQuiet: any = null, quietTried = false, quietNow = false;
function linkSounds(transformed: boolean) {
  const want = transformed;   // (v0.9.37: always, the setting "Silence Link while transformed" removed)
  if (!linkQuiet) {
    if (!want || quietTried) return;
    quietTried = true;
    try {
      linkQuiet = audio.routeToPad(LINK_SOUNDS, "*", { mode: "silent" });
      quietNow = true;
      log.info(`bryblee: Link's sounds silent while transformed (${LINK_SOUNDS})`);
    } catch (e) { log.warn(`bryblee: Link's sounds cannot be silenced (a Longshot without the local "silent" route mode): ${e}`); }
    return;
  }
  if (want === quietNow) return;
  try { linkQuiet.setMode(want ? "silent" : "tv"); quietNow = want; }
  catch (e) { log.warn(`bryblee: Link's sounds: ${e}`); }
}
// ---- the forms' own sounds (v0.9.7) ------------------------------------------------------------------------------
// The game's sound links play nothing on the stand-ins, so the mod plays the creature's own sounds itself: the game's
// assets decoded to WAV by tools/gen_form_sounds.py (sounds/<Soul>/<group>_<n>.wav), loaded as the form begins and
// released as it ends, placed on the stand-in (audio.playOn), a variant at random. Setting "The forms' own sounds"
const SFX: Record<string, Record<string, number>> = {   // group -> its variants
  Stalfos: { step: 4, rattle: 3, swing: 3, swingbig: 1, attack: 3, leapvoice: 2, jump: 3, hop: 2, land: 2, slam: 1, guard: 2, hurt: 2, appear: 3 },
  Lizalfos: { step: 3, run: 3, rattle: 3, swing: 1, attack: 3, leapvoice: 3, leap: 1, jump: 3, hop: 1, land: 3, guard: 2, hurt: 2, appear: 3 },
  PhantomGanon: { fly: 1, swing: 2, attack: 2, charge: 1, chargevoice: 2, dash: 1, dashend: 1, ballstart: 2, ballcharge: 1,
                  throwvoice: 2, shoot: 1, ballloop: 1, burst: 1, guard: 2, hurt: 2, appear: 3 },
  // (v0.10.0: tools/gen_form_sounds.py PATTERNS, the counts it printed)
  Moblin: { step: 3, rattle: 3, swing: 1, attack: 4, land: 2, guard: 1, hurt: 2, appear: 3 },
  Dinolfos: { step: 3, rattle: 3, swing: 3, attack: 3, leapvoice: 2, leap: 1, slam: 1, jump: 3, hop: 3, guard: 2, hurt: 2, appear: 3 },
  SkullKid: { step: 4, attack: 3, hop: 3, jump: 2, land: 2, hurt: 3, appear: 3 },
  Wolfos: { step: 3, run: 3, rattle: 4, swing: 3, attack: 4, jump: 3, hop: 1, land: 2, guard: 3, hurt: 2, appear: 3 },
  DarkLink: { step: 4, run: 4, swing: 1, attack: 4, leapvoice: 2, slam: 2, hop: 4, land: 2, guard: 3, hurt: 3, appear: 3 },
  GerudoThief: { step: 4, swing: 2, attack: 4, hop: 3, jump: 2, land: 1, guard: 2, hurt: 3, appear: 1 },
  IronKnuckle: { step: 3, rattle: 4, swing: 2, swingbig: 1, attack: 4, hurt: 2, guard: 2, appear: 1 },
  Kotake: { fly: 1, attack: 1, swing: 1, hurt: 1, appear: 2 },
  Koume: { fly: 1, attack: 1, swing: 1, hurt: 1, appear: 1 },   // (v0.10.43)
  Twinrova: { fly: 1, attack: 2, swing: 2, charge: 1, dash: 1, guard: 1, hurt: 1, appear: 1 },
  Ganondorf: { fly: 1, attack: 1, swing: 1, ballstart: 1, guard: 1, hurt: 2, appear: 1 },
  Ganon: { step: 4, swing: 3, attack: 4, leapvoice: 2, slam: 1, jump: 2, rattle: 1, hurt: 3, appear: 2 },
  Stalchild: { step: 4, rattle: 3, swing: 2, attack: 4, land: 2, guard: 2, hurt: 3, appear: 3 },
  KingDodongo: { step: 4, attack: 1, swing: 1, charge: 1, dash: 1, dashend: 2, hurt: 2, appear: 1 },
  Dodongo: { step: 4, rattle: 3, swing: 1, attack: 3, hurt: 3, appear: 2 },
  Tektite: { step: 3, attack: 3, swing: 1, jump: 3, hop: 2, land: 3, hurt: 3, appear: 3 },
};
// a footstep each this many metres, walking and running (the creature's own stride, by eye from its clips)
const STRIDE: Record<string, { walk: number; run: number }> = { Stalfos: { walk: 1.0, run: 1.7 }, Lizalfos: { walk: 0.9, run: 1.5 },
  // (v0.10.0, first guesses by size: the study corrects them)
  Moblin: { walk: 1.3, run: 2.2 }, Dinolfos: { walk: 1.0, run: 1.6 },
  SkullKid: { walk: 0.6, run: 1.0 }, Wolfos: { walk: 0.9, run: 1.6 }, DarkLink: { walk: 0.8, run: 1.4 },
  GerudoThief: { walk: 0.8, run: 1.4 }, IronKnuckle: { walk: 1.4, run: 2.0 }, Ganon: { walk: 3.0, run: 4.0 },
  Stalchild: { walk: 0.6, run: 0.9 }, KingDodongo: { walk: 2.5, run: 3.5 }, Dodongo: { walk: 1.2, run: 1.8 },
  Tektite: { walk: 0.8, run: 1.2 } };
let bank: Record<string, any[]> = {};
let flyVoice: any = null, sfxLogs = 0, stepDist = 0;
function sfxLoad(soul: string) {
  sfxFree();
  const g = SFX[soul];
  if (!g) return;   // (v0.9.37: always, the setting "The forms' own sounds" removed)
  try {
    for (const [k, n] of Object.entries(g)) { bank[k] = []; for (let i = 0; i < n; i++) bank[k].push(audio.load(`sounds/${soul}/${k}_${i}.wav`)); }
  } catch (e) { log.warn(`bryblee: form ${soul}: its sounds cannot be loaded: ${e}`); sfxFree(); }
}
function sfxFree() {
  try { flyVoice?.stop(); } catch (e) { /* */ }
  flyVoice = null;
  for (const list of Object.values(bank)) for (const snd of list) { try { snd.release(); } catch (e) { /* */ } }
  bank = {};
}
// One of the group's sounds on the stand-in (or at `at`); null when it has none or the file is missing (logged)
function sfx(group: string, opts: any = {}, at?: V3): any {
  const list = bank[group];
  if (!list?.length) return null;
  const snd = list[Math.floor(Math.random() * list.length)];
  try {
    if (snd.state() === "failed") {
      if (sfxLogs++ < 6) log.warn(`bryblee: form ${form}: sound ${group}: ${snd.failure()} (tools/gen_form_sounds.py makes them)`);
      return null;
    }
    const o = { near: 3, far: 45, ...opts };
    if (at) return audio.playAt(snd, at, o);
    const actor = puppetInfo()?.actor;
    return actor ? audio.playOn(snd, actor, o) : snd.play(opts);
  } catch (e) { if (sfxLogs++ < 6) log.warn(`bryblee: form ${form}: sound ${group}: ${e}`); return null; }
}
let viewNow = 1, viewLogAt = 0;
// (v0.10.2: Longshot's camera.setDistanceScale, patch 0007; read through the namespace, missing on a Longshot without it)
const setDistance: ((k: number, lift: number) => void) | null =
  typeof (camera as any).setDistanceScale === "function" ? (k: number, l: number) => (camera as any).setDistanceScale(k, l) : null;
let dollyFailed = false, dollyOn = false;
const dollyOf = (f: Form) => (f.dolly && setDistance && !dollyFailed ? f.dolly : null);
function viewOf(soul: string): number {
  const f = FORMS[soul];
  const d = dollyOf(f);
  if (d) return d.fov;
  if (!f.view) return 1;
  return f.view;   // (v0.9.36: each form's own, R17: a flier's or a large creature's; Phantom Ganon's 1.8x, fixed since v0.9.17)
}
function applyView(soul: string) {
  const d = dollyOf(FORMS[soul]);
  if (d && !dollyOn) {
    // (v0.10.6: kept to Longshot's ranges, 0.5 to 4 and -5 to 5 m: v0.10.5 asked a lift of 5.5, was refused, and fell back
    // to the wide angle for every form for the rest of the run)
    const k = Math.min(4, Math.max(0.5, d.scale)), l = Math.min(5, Math.max(-5, d.lift));
    try { setDistance!(k, l); dollyOn = true; log.info(`bryblee: form ${soul}: the camera ${k}x further back, ${l} m higher`); }
    catch (e) { dollyFailed = true; log.warn(`bryblee: the camera cannot be moved back (${e}): the wide angle instead`); }
  }
  const want = viewOf(soul);
  try { camera.setFovScale(want); viewNow = want; viewLogAt = frame + 10; }
  catch (e) { log.warn(`bryblee: the view cannot be widened: ${e}`); viewNow = want; }
}
function viewTick() {
  if (!form || !FORMS[form].view) return;
  if (frame % 15 === 0 && viewOf(form) !== viewNow) applyView(form);
  if (frame === viewLogAt) {
    let fov: number | null = null;
    try { fov = camera.state()?.fov ?? null; } catch (e) { /* */ }
    log.info(`bryblee: form ${form}: the view ${viewNow}x (the game draws ${fov === null ? "?" : fov.toFixed(1)} degrees high)`);
  }
}

export function end(why: string) {
  if (!form) return;
  grabNear = false; grabPrompt(false);
  raiseMask(why !== "the mask came off" && why !== "D-pad up");
  if (puppetKey) remove(puppetKey);
  if (shot) { try { shot.ball?.release(); } catch (e) { /* */ } try { shot.hum?.stop(); } catch (e) { /* */ } ballFxDrop(shot.fx); gameBallDrop(shot.game); shot = null; }
  dropCharge();
  aimEnd();
  vault = null; vaultBusy = false;
  fxDropAll();   // (v0.10.38: its flames and landed shots gone with it: a breath cut short left one burning)
  damageRulesOff();   // (v0.10.40: Link's own blows at their full strength again)
  iceThawAll();  // (v0.10.39: nothing left frozen)
  clearAnimationRules();
  try { clearSpeedRate(); } catch (e) { /* */ }
  if (FORMS[form].view) { try { camera.setFovScale(1); } catch (e) { /* */ } viewNow = 1; }
  if (dollyOn) { try { setDistance!(1, 0); } catch (e) { /* */ } dollyOn = false; }
  dollyFailed = false;   // (v0.10.6: a refusal holds for that form only; the next tries again)
  naviFloatEnd();
  invincibleEnd();
  linkSounds(false);
  const link = linkInfo();
  if (link) setLinkShown(link, true);
  log.info(`bryblee: back to Link (${why})`);
  holdUntilUp = true;   // (the B that turned him back, or a Y still held, must not reach the game)
  aHold = false; leapQueued = false; turnSm = 0; trackHold = 0;
  sfxFree();
  hitAreaClear(); bladeDrawClear(); bladeNow = null; bladePrev = null; bladeChain = null; placed = null;
  form = null; puppetKey = null; role = null; atk = null; queued = false; comboStep = 0; hop = null; hopArmed = 0; pending = null; fullPlay = false; detected = false;
}

// ---- hits ---------------------------------------------------------------------------------------------------------
function forward() { return { x: Math.sin(yaw * Math.PI / 180), z: Math.cos(yaw * Math.PI / 180) }; }
// A target: anything with health left but Link, the stand-in, characters and Link's gear (v0.5.0 counted only actor
// files named Enemy_*, and its swings never found the Deku Baba in front of them)
function isEnemy(a: any) {
  if (!a.position || a.key === puppetKey || (a.life ?? 0) <= 0) return false;
  if (/_BrybleeForm/.test(a.file || "")) return false;   // (v0.10.1: the mod's own stand-ins and shots)
  if (/^Land_/.test(a.file || "") || /^Land_/.test(a.type || "")) return false;   // (cuttable plants: not targets)
  // (a Deku Baba leaves an Enemy_Dekubaba_DekuStickDrop of type Default with 100 life: not a creature, never hit)
  if (a.type === "Default" || /Drop$/.test(a.file || "")) return false;
  if (/Enemy/.test(a.type || "") || /^Enemy_/.test(a.file || "")) return true;
  return !/^(Player|Npc)/.test(a.type || "") && !/^(Player|Npc|Armor_|Weapon_|Obj_)/.test(a.file || "");
}
// A leap made for where it goes: its mark (the one ZL holds, else the nearest enemy ahead, within 45 degrees of the way
// the creature faces) faced, and the distance to land `gap` short of it; then a lunge at an even speed and a parabola
let leapLogs = 0;
let leapMark: string | null = null;    // the leap's mark (its key), for a leap aimed again as it leaves the ground
function leapAt(p: any, a: Attack, l: Leap): Attack {
  const at = p.position, fw = forward();
  let mark: any = zlTarget ? list({ key: zlTarget, limit: 1 })[0] ?? null : null;
  if (mark && !isEnemy(mark)) mark = null;
  if (!mark) for (const e of list({ near: { position: at, within: l.max + l.gap }, nearest: true, limit: 64 })) {
    if (!isEnemy(e)) continue;
    const dx = e.position.x - at.x, dz = e.position.z - at.z, d = Math.hypot(dx, dz);
    if (d > 0.5 && (dx * fw.x + dz * fw.z) / d < 0.7) continue;
    mark = e; break;
  }
  let distance = l.none;
  leapMark = mark?.key ?? null;
  if (mark?.position) {
    const dx = mark.position.x - at.x, dz = mark.position.z - at.z, d = Math.hypot(dx, dz);
    if (d > 0.1) yaw = Math.atan2(dx, dz) * 180 / Math.PI;
    distance = l.behind !== undefined ? Math.min(l.max + l.behind, d + l.behind) : Math.min(l.max, Math.max(l.min, d - l.gap));
  }
  const alt: [number, number][] = [];
  for (let n = l.from; n <= l.to; n += 2) { const u = (n - l.from) / (l.to - l.from); alt.push([n, l.height * 4 * u * (1 - u)]); }
  if (alt[alt.length - 1][0] !== l.to) alt.push([l.to, 0]);
  if (leapLogs++ < 20)
    log.info(`bryblee: form ${form}: leap ${mark ? `at ${mark.file || mark.type}` : "with no mark"}: ${distance.toFixed(1)} m, ${l.height} m up`);
  return { ...a, lunge: { from: l.from, to: l.to, distance, even: true }, alt };
}
// The leap aimed again as it leaves the ground (v0.8.2): its mark (a Wolfos hops back during the Stalfos's 24-frame
// crouch: v0.8.1 landed where it had been, and missed), the way and the distance from where it stands, short of a wall
function reaim(L: any, l: Leap) {
  const m = leapMark ? list({ key: leapMark, limit: 1 })[0] ?? null : null;
  if (!m || !isEnemy(m) || !m.position) return;
  const dx = m.position.x - L.pos.x, dz = m.position.z - L.pos.z, d = Math.hypot(dx, dz);
  if (d < 0.1) return;
  L.dir = { x: dx / d, z: dz / d };
  yaw = Math.atan2(dx, dz) * 180 / Math.PI;
  L.max = Math.min(l.max, Math.max(l.min, d - l.gap));
  const from = { x: L.pos.x, y: L.pos.y + 1.2, z: L.pos.z };
  const to = { x: from.x + L.dir.x * L.max, y: from.y, z: from.z + L.dir.z * L.max };
  try {
    void ray(from, to, { characters: false, water: false, ignore: puppetKey ?? undefined }).then((h: any) => {
      if (h?.hit && !((h.normal?.y ?? 0) > 0.6)) { L.wall = Math.max(0, h.distance - 0.6); L.max = Math.min(L.max, L.wall); }
    }).catch(() => { /* */ });
  } catch (e) { /* (no ray: the whole distance) */ }
  if (leapLogs < 40) log.info(`bryblee: form ${form}: leap aimed again at take-off: ${m.file || m.type} ${d.toFixed(1)} m away, ${L.max.toFixed(1)} m`);
}
// In the air (v0.8.3): its way and the rest of its distance set each frame from where its mark is now, so a Wolfos
// that springs at it after take-off is not landed on (v0.8.2: 1:15 in the video) nor one that backs off left short; at
// an even pace over the frames it has left, never past a wall seen at take-off nor its longest leap. Null: no mark
function homeStep(L: any, l: Leap, left: number): number | null {
  const m = leapMark ? list({ key: leapMark, limit: 1 })[0] ?? null : null;
  if (!m || !isEnemy(m) || !m.position) return null;
  const dx = m.position.x - L.pos.x, dz = m.position.z - L.pos.z, d = Math.hypot(dx, dz);
  if (d < 0.1) return 0;
  L.dir = { x: dx / d, z: dz / d };
  yaw = Math.atan2(dx, dz) * 180 / Math.PI;
  const room = Math.min(l.max, L.wall ?? Infinity) - L.done;
  return Math.max(0, Math.min(d - l.gap, room)) / Math.max(1, left);
}
// The form's leap in its attack list (-1: none), and whether the stick asks for it with ZL + A: still, or within 60
// degrees of the way the creature faces (with ZL held: its target), as Link's jump attack
const leapIndex = (f: Form) => attacksOf(f).findIndex((a) => !!a.leap);
function leapStick(s: any) {
  const sx = s.left?.x ?? 0, sy = s.left?.y ?? 0;
  if (Math.hypot(sx, sy) < 0.3) return true;
  const w = stickWorld(sx, sy), fw = forward();
  return w.x * fw.x + w.z * fw.z >= 0.5;
}
// ---- the weapon's own hit shape (v0.8.5) --------------------------------------------------------------------------
// Where the creature's weapon is: its bone's world transform from the stand-in's pose (each bone's local rotation,
// translation and scale, parent first: R = Ry(yaw) Rx(-pitch) Rz(roll) as Longshot makes the game's 3x3), under the
// creature's own place and facing; the game's hit shape on it as a segment. A hit is the blade within its radius plus
// a body's (0.5 m) of an enemy's body (its feet 0.2 m up to 1.6 m), tested between last frame's blade and this one's so
// a fast swing does not pass through. No pose (not ready, or none): the old area ahead
type V3 = { x: number; y: number; z: number };
type Xf = number[];   // 3x4 by rows: the 3x3 then the translation in the last column
let placed: V3 | null = null;            // where the stand-in was put this frame
let bladeNow: { a: V3; b: V3; at: V3 } | null = null, bladePrev: { a: V3; b: V3; at: V3 } | null = null;
let bladeChain: { key: string; idx: number[] } | null = null;
let bladeLogs = 0;
function rot3(yaw: number, pitch: number, roll: number): number[] {
  const y = yaw * Math.PI / 180, p = pitch * Math.PI / 180, r = roll * Math.PI / 180;
  const sy = Math.sin(y), cy = Math.cos(y), sp = Math.sin(p), cp = Math.cos(p), sr = Math.sin(r), cr = Math.cos(r);
  return [cy * cr - sy * sp * sr, -cy * sr - sy * sp * cr, sy * cp,
          cp * sr, cp * cr, sp,
          -sy * cr - cy * sp * sr, sy * sr - cy * sp * cr, cy * cp];
}
function xf(r: number[], t: V3, s?: V3): Xf {
  const sx = s?.x ?? 1, sy = s?.y ?? 1, sz = s?.z ?? 1;
  return [r[0] * sx, r[1] * sy, r[2] * sz, t.x, r[3] * sx, r[4] * sy, r[5] * sz, t.y, r[6] * sx, r[7] * sy, r[8] * sz, t.z];
}
function xmul(A: Xf, B: Xf): Xf {
  const o: Xf = new Array(12);
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) o[i * 4 + j] = A[i * 4] * B[j] + A[i * 4 + 1] * B[4 + j] + A[i * 4 + 2] * B[8 + j];
    o[i * 4 + 3] = A[i * 4] * B[3] + A[i * 4 + 1] * B[7] + A[i * 4 + 2] * B[11] + A[i * 4 + 3];
  }
  return o;
}
const xapply = (A: Xf, v: number[]): V3 => ({ x: A[0] * v[0] + A[1] * v[1] + A[2] * v[2] + A[3],
  y: A[4] * v[0] + A[5] * v[1] + A[6] * v[2] + A[7], z: A[8] * v[0] + A[9] * v[1] + A[10] * v[2] + A[11] });
function bladeWorld(p: any): { a: V3; b: V3; at: V3 } | null {
  const f = form ? FORMS[form] : null, at = placed ?? p.position;
  if (!f?.blade || !at || !puppetKey) return null;
  let bones: any[] | null = null;
  try { bones = pose(p.actor); } catch (e) { if (bladeLogs++ < 3) log.warn(`bryblee: form ${form}: its bones cannot be read: ${e}`); return null; }
  if (!bones?.length) return null;
  if (!bladeChain || bladeChain.key !== puppetKey) {
    const i = bones.findIndex((b: any) => b.name === f.blade!.bone);
    if (i < 0) { if (bladeLogs++ < 3) log.warn(`bryblee: form ${form}: no bone ${f.blade.bone} (${bones.length} bones): the area ahead is used`); return null; }
    const idx: number[] = [];
    for (let j = i; j >= 0 && idx.length < 64; j = bones[j].parent) idx.unshift(j);
    bladeChain = { key: puppetKey, idx };
    log.info(`bryblee: form ${form}: its weapon's hit shape on ${f.blade.bone} (bone ${i} of ${bones.length}, ${idx.length} deep), ${bladeR(f).toFixed(2)} m round`);
  }
  let M = xf(rot3(yaw, 0, 0), at);
  for (const j of bladeChain.idx) {
    const b = bones[j];
    if (!b?.rotation || !b?.translation) return null;
    M = xmul(M, xf(rot3(b.rotation.yaw, b.rotation.pitch, b.rotation.roll), b.translation, b.scale));
  }
  return { a: xapply(M, f.blade.a), b: xapply(M, f.blade.b), at: { x: at.x, y: at.y, z: at.z } };
}
// The least distance between the segments p1-q1 and p2-q2
function segDist(p1: V3, q1: V3, p2: V3, q2: V3): number {
  const d1 = { x: q1.x - p1.x, y: q1.y - p1.y, z: q1.z - p1.z }, d2 = { x: q2.x - p2.x, y: q2.y - p2.y, z: q2.z - p2.z };
  const r = { x: p1.x - p2.x, y: p1.y - p2.y, z: p1.z - p2.z };
  const dot = (u: V3, v: V3) => u.x * v.x + u.y * v.y + u.z * v.z;
  const a = dot(d1, d1), e = dot(d2, d2), f = dot(d2, r);
  let s = 0, t = 0;
  if (a <= 1e-9 && e <= 1e-9) { s = 0; t = 0; }
  else if (a <= 1e-9) { t = Math.min(1, Math.max(0, f / e)); }
  else {
    const c = dot(d1, r);
    if (e <= 1e-9) { s = Math.min(1, Math.max(0, -c / a)); }
    else {
      const b = dot(d1, d2), den = a * e - b * b;
      s = den > 1e-9 ? Math.min(1, Math.max(0, (b * f - c * e) / den)) : 0;
      t = (b * s + f) / e;
      if (t < 0) { t = 0; s = Math.min(1, Math.max(0, -c / a)); } else if (t > 1) { t = 1; s = Math.min(1, Math.max(0, (b - c) / a)); }
    }
  }
  const x = r.x + d1.x * s - d2.x * t, y = r.y + d1.y * s - d2.y * t, z = r.z + d1.z * s - d2.z * t;
  return Math.hypot(x, y, z);
}
const BODY_R = 0.5, BODY_LOW = 0.2, BODY_HIGH = 1.6;
// The blade's reach round its line: the game's own radius plus the setting's (v0.8.6: the game's alone, 0.08 to 0.15 m,
// passed by bodies the swing plainly met)
const BLADE_THICK = [0, 0.15, 0.3, 0.5];
const bladeR = (f: Form) => (f.blade?.r ?? 0) + BLADE_THICK[2]   /* (v0.9.37: +0.3 m, the setting "Weapon hit thickness" removed) */;
const lerp3 = (u: V3, v: V3, t: number): V3 => ({ x: u.x + (v.x - u.x) * t, y: u.y + (v.y - u.y) * t, z: u.z + (v.z - u.z) * t });
// How near the blade came to an enemy's body since last frame (0, a half and a whole of the way)
function bladeGap(e: any, r: number): number {
  const lo = { x: e.position.x, y: e.position.y + BODY_LOW, z: e.position.z }, hi = { x: e.position.x, y: e.position.y + BODY_HIGH, z: e.position.z };
  let best = Infinity;
  for (const t of bladePrev ? [0, 0.5, 1] : [1]) {
    const a = bladePrev ? lerp3(bladePrev.a, bladeNow!.a, t) : bladeNow!.a, b = bladePrev ? lerp3(bladePrev.b, bladeNow!.b, t) : bladeNow!.b;
    best = Math.min(best, segDist(a, b, lo, hi));
  }
  return best - r - BODY_R;
}
// (v0.8.8: every lookup for enemies nearest first, room for 64: `list` gives actors in the order they appeared unless
// asked for the nearest, and Link's hidden gear, Navi, the cameras, the grass and the rupees filled the 16 places
// before the Wolfos: a blade plainly through it, the Wolfos not looked at. Since v0.5's swings too)
function bladeHits(f: Form, link: any) {
  const B = bladeNow!, mid = lerp3(B.a, B.b, 0.5);
  for (const e of list({ near: { position: mid, within: 5 }, nearest: true, limit: 64 })) {
    if (!isEnemy(e) || hitKeys.has(e.key)) continue;
    if (bladeGap(e, bladeR(f)) > 0) continue;
    hitKeys.add(e.key);
    if (e.actor.damage(f.power, link.actor)) log.info(`bryblee: form ${form}: the blade hit ${e.file || e.type} (frame ${atk?.n})`);
    else log.info(`bryblee: form ${form}: the blade reached ${e.file || e.type}, but the game refused the hit`);
  }
}
// When a swing can hurt (v0.8.7): the blade's tip moving fast, against the creature's own body (its walking and
// carrying taken out), within the attack's hit window opened SWING_EARLY frames before it and SWING_LATE after. v0.8.6
// used the windows alone, from the old studies: a blade that plainly went through a Wolfos outside them did nothing
// (video, 58 s), and one resting on it when a window opened hit before the swing (the hits all at frames 36-38)
// (v0.8.9: the windows are now the game's own AtCollision frames, so the speed guess is gone; 2 frames' slack before and
// 3 after for the cross-fade into the state and the pose read a frame behind. The speed is still logged)
const SWING_SPEED = 0.10, SWING_EARLY = 2, SWING_LATE = 3;
let tipSpeed = 0, tipHot = -1000;   // (the frame the tip last went fast)
const SWING_HOLD = 6;               // frames a swing still hurts after its tip was last fast (v0.8.7: a touch at frame 43, just past it)
function tipSpeedNow(): number {
  if (!bladeNow || !bladePrev) return 0;
  const n = bladeNow, o = bladePrev;
  return Math.hypot((n.b.x - n.at.x) - (o.b.x - o.at.x), (n.b.y - n.at.y) - (o.b.y - o.at.y), (n.b.z - n.at.z) - (o.b.z - o.at.z));
}
function inWindow(widen: boolean): boolean {
  if (!atk || atk.ranged) return false;
  const e = widen ? SWING_EARLY : 0, l = widen ? SWING_LATE : 0;
  return atk.a.hits.some((h) => atk!.n >= h[0] - e && atk!.n < h[1] + l);
}
// Hurting now: the blade's way (fast, in its widened window); without a blade, the window as before
const hurting = () => inWindow(true);
// Each attack's record (logged as it ends): the blade's top speed, and how near it came to the nearest enemy, when, and
// whether it could hurt then: what a miss was
let atkLog: { name: string; top: number; gap: number; at: number; hurt: boolean; who: string } | null = null;
function atkLogFrame() {
  if (!atk || atk.ranged || !atkLog || !bladeNow || !form) return;
  atkLog.top = Math.max(atkLog.top, tipSpeed);
  const f = FORMS[form];
  for (const e of list({ near: { position: lerp3(bladeNow.a, bladeNow.b, 0.5), within: 6 }, nearest: true, limit: 64 })) {
    if (!isEnemy(e)) continue;
    const g = bladeGap(e, bladeR(f));
    if (g < atkLog.gap) { atkLog.gap = g; atkLog.at = atk.n; atkLog.hurt = hurting(); atkLog.who = e.file || e.type; }
  }
}
let atkLogs = 0;
function atkLogEnd() {
  if (!atkLog || atkLogs >= 80) { atkLog = null; return; }
  atkLogs++;
  const L = atkLog;
  log.info(`bryblee: form ${form}: attack ${L.name}: blade top ${L.top.toFixed(2)} m a frame; ` +
    (L.who ? `nearest ${L.who} ${L.gap <= 0 ? "touched" : `${L.gap.toFixed(2)} m off`} at frame ${L.at} (${L.hurt ? "could hurt" : "could not hurt then"})` : "no enemy near"));
  atkLog = null;
}
// ---- the hit area drawn (setting "Show the hit areas", v0.8.4) ----------------------------------------------------
// What swingHits tests, drawn in the world: a cylinder, `radius` + 1.2 m round a point `reach` ahead of the creature's
// feet, from 1.5 m under them to 3 m over them (an enemy's position, its feet, inside it is hit), and a line out to its
// middle. Gold while no hit can land; red and wider on an attack's hit frames. Each enemy within 8 m of it: a small ring
// at the point tested, green inside, white outside
let hitArea: { form: string; R: number; rings: any[]; posts: any[]; reach: any; marks: any[]; live: boolean | null } | null = null;
function hitAreaClear() {
  if (!hitArea) return;
  for (const sh of [...hitArea.rings, ...hitArea.posts, hitArea.reach, ...hitArea.marks]) { try { sh?.release(); } catch (e) { /* */ } }
  hitArea = null;
}
function hitAreaTick(p: any) {
  if (hitAreaFailed || !form || !p?.position || !settings.get("showHitbox")) { hitAreaClear(); bladeDrawClear(); return; }
  if (bladeNow) { hitAreaClear(); bladeDraw(); return; }
  bladeDrawClear();
  const f = FORMS[form], R = f.radius + 1.2, at = p.position, fw = forward();
  const c = { x: at.x + fw.x * f.reach, y: at.y, z: at.z + fw.z * f.reach };
  const live = hurting();
  const style = { color: live ? "#ff3030" : "#ffc040", width: live ? 5 : 2, occlude: "fade" };
  try {
    if (hitArea && hitArea.form !== form) hitAreaClear();
    if (!hitArea) {
      hitArea = { form, R, rings: [-1.5, 0, 3].map(() => world.circle(c, R, style)), posts: [0, 1, 2, 3].map(() => world.line(c, c, style)),
                  reach: world.line(c, c, style), marks: [], live: null };
      log.info(`bryblee: form ${form}: hit area drawn: ${f.reach} m ahead, ${R.toFixed(1)} m round (radius ${f.radius} + 1.2)`);
    }
    const H = hitArea;
    [-1.5, 0, 3].forEach((dy, i) => H.rings[i].moveTo({ x: c.x, y: c.y + dy, z: c.z }));
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2, px = c.x + Math.sin(a) * R, pz = c.z + Math.cos(a) * R;
      H.posts[i].setPoints({ x: px, y: c.y - 1.5, z: pz }, { x: px, y: c.y + 3, z: pz });
    }
    H.reach.setPoints({ x: at.x, y: at.y + 1, z: at.z }, { x: c.x, y: c.y + 1, z: c.z });
    if (H.live !== live) { for (const sh of [...H.rings, ...H.posts, H.reach]) sh.setStyle(style); H.live = live; }
    // the enemies near it, each at the point the test takes
    const near = list({ near: { position: c, within: 8 }, nearest: true, limit: 64 }).filter((a: any) => isEnemy(a)).slice(0, 8);
    while (H.marks.length < near.length) H.marks.push(world.circle(c, 0.35, { color: "#ffffff", width: 3, occlude: "none" }));
    H.marks.forEach((m, i) => {
      const e = near[i];
      if (!e) { m.setVisible(false); return; }
      const dy = e.position.y - at.y, inside = Math.hypot(e.position.x - c.x, e.position.y - c.y, e.position.z - c.z) <= R && dy >= -1.5 && dy <= 3;
      m.moveTo(e.position); m.setStyle({ color: inside ? "#40ff60" : "#ffffff" }); m.setVisible(true);
    });
  } catch (e) {
    log.warn(`bryblee: the hit area cannot be drawn: ${e}`);
    hitAreaFailed = true; hitAreaClear();
  }
}
let hitAreaFailed = false;
// The weapon's hit shape drawn (v0.8.5): the blade, gold, red and wider on the hit frames; each enemy near it, its body
// as two rings (feet and top) and a post, green when the blade is within reach of it now
let bladeShapes: { blade: any; ends: any[]; bodies: { lo: any; hi: any; post: any }[]; live: boolean | null; r: number } | null = null;
function bladeDrawClear() {
  if (!bladeShapes) return;
  for (const sh of [bladeShapes.blade, ...bladeShapes.ends, ...bladeShapes.bodies.flatMap((b) => [b.lo, b.hi, b.post])]) { try { sh?.release(); } catch (e) { /* */ } }
  bladeShapes = null;
}
function bladeDraw() {
  const f = FORMS[form!], B = bladeNow!;
  const live = hurting();
  const style = { color: live ? "#ff3030" : "#ffc040", width: live ? 7 : 4, occlude: "none" };
  try {
    const r = bladeR(f), mid = lerp3(B.a, B.b, 0.5);
    if (bladeShapes && bladeShapes.r !== r) bladeDrawClear();
    if (!bladeShapes) bladeShapes = { blade: world.line(B.a, B.b, style), ends: [B.a, mid, B.b].map((c) => world.circle(c, r, style)), bodies: [], live: null, r };
    const S = bladeShapes;
    S.blade.setPoints(B.a, B.b); S.ends[0].moveTo(B.a); S.ends[1].moveTo(mid); S.ends[2].moveTo(B.b);
    if (S.live !== live) { S.blade.setStyle(style); S.ends.forEach((e) => e.setStyle(style)); S.live = live; }
    const near = list({ near: { position: lerp3(B.a, B.b, 0.5), within: 8 }, nearest: true, limit: 64 }).filter((a: any) => isEnemy(a)).slice(0, 6);
    while (S.bodies.length < near.length) {
      const st = { color: "#ffffff", width: 3, occlude: "none" };
      S.bodies.push({ lo: world.circle(B.a, BODY_R, st), hi: world.circle(B.a, BODY_R, st), post: world.line(B.a, B.a, st) });
    }
    S.bodies.forEach((bd, i) => {
      const e = near[i];
      for (const sh of [bd.lo, bd.hi, bd.post]) sh.setVisible(!!e);
      if (!e) return;
      const lo = { x: e.position.x, y: e.position.y + BODY_LOW, z: e.position.z }, hi = { x: e.position.x, y: e.position.y + BODY_HIGH, z: e.position.z };
      const col = { color: bladeGap(e, bladeR(f)) <= 0 ? "#40ff60" : "#ffffff" };
      bd.lo.moveTo(lo); bd.hi.moveTo(hi); bd.post.setPoints(lo, hi);
      for (const sh of [bd.lo, bd.hi, bd.post]) sh.setStyle(col);
    });
  } catch (e) {
    log.warn(`bryblee: the blade cannot be drawn: ${e}`);
    hitAreaFailed = true; bladeDrawClear();
  }
}   // (once it fails, it is not tried again this run)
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
  // (what each enemy's hit takes from Link, learned as hits land, transformed or not: a block a form cannot make is
  // taken at that much, v0.9.17)
  if (e.type === "Player" && (e.amount ?? 0) > 0) hitOnLink.set(e.ownerType || e.sourceType || "?", e.amount);
  if (!form) return;
  if (e.type === "Player") {
    // (v0.10.7: a flier high above what hit it: a blow from the ground could not reach it (Link's own body, which the
    // game hits, stays on the ground under it): undone. A shot (its maker not the one that hit) still lands)
    if ((e.amount ?? 0) > 0 && outOfReach(e)) {
      try {
        const life = flags.get("PlayerStatus.Life");
        if (typeof life === "number") flags.set("PlayerStatus.Life", life + e.amount);
      } catch (ex) { log.warn(`bryblee: form ${form}: a hit from below could not be undone: ${ex}`); }
      if (reachLogs++ < 30) log.info(`bryblee: form ${form}: ${e.ownerType || e.sourceType || "?"} hit from below, out of reach (${placedLift.toFixed(1)} m up): no harm`);
      return;
    }
    // (v0.10.1: armoured in front: a hit from the front undone, one from behind turns Link back at once. v0.10.15: the
    // game's invincibility keeps front hits off while no enemy is behind (invincibleTick); this is for the rest)
    if (FORMS[form].frontArmor && (e.amount ?? 0) > 0) {
      const side = hitSide(e);
      if (side !== "back") {
        try {
          const life = flags.get("PlayerStatus.Life");
          if (typeof life === "number") flags.set("PlayerStatus.Life", life + e.amount);
        } catch (ex) { log.warn(`bryblee: form ${form}: its armour could not undo a hit: ${ex}`); }
        sfx("guard");
        if (armorLogs++ < 30) log.info(`bryblee: form ${form}: ${e.ownerType || e.sourceType || "?"} hit its armour (${side}): no harm`);
        return;
      }
      // (v0.10.16: destroyed: turned back at the next tick and the Soul rests five minutes, as two hearts taken do)
      log.info(`bryblee: form ${form}: hit from behind by ${e.ownerType || e.sourceType || "?"}: destroyed, back to Link, its Soul rests`);
      wornOut = true;
      return;
    }
    hurtPending = true; takeHit(e.amount ?? 0, e.ownerType || e.sourceType || "?");
    if (typeof e.life === "number" && e.life <= 0) end("Link fell");   // (v0.9.19: at once, before the game's death takes over)
    return;
  }
  if (hitLogs++ < 60) log.info(`bryblee: form ${form}: ${e.type || e.file} took ${e.amount} (life left ${e.life}, ` +
    `${e.sourceType ? `by ${e.sourceType}${e.ownerType && e.ownerType !== e.sourceType ? ` of ${e.ownerType}` : ""}` : "by a script"}, ${e.sourceKind ?? "?"})`);
});

// A form with no shield and no block (v0.9.17): Link's own block (ZL raises his shield, and ZL is also the lock-on,
// so it cannot be kept from the game) is undone as the game tells it: the hit's damage taken from his life, as much as
// that enemy's hits took when they landed (one heart when none has yet), and the creature's flinch. At 0 the game's
// own defeat (player.kill). Nayru's Love still blocks.
const hitOnLink = new Map<string, number>();
const UNBLOCK_DEFAULT = 4;   // (quarter hearts)
let unblockLogs = 0;
function unblock(e: any) {
  const by = e.ownerType || e.sourceType || "?";
  const amount = hitOnLink.get(by) ?? UNBLOCK_DEFAULT;
  try {
    const life = flags.get("PlayerStatus.Life");
    if (typeof life !== "number") return;
    const left = life - amount;
    if (left <= 0) kill(); else flags.set("PlayerStatus.Life", left);
    hurtPending = true;
    takeHit(amount, by);
    if (unblockLogs++ < 30) log.info(`bryblee: form ${form}: no block (it has none): Link takes ${amount} from ${by} (${Math.max(0, left)} left)`);
  } catch (ex) { log.warn(`bryblee: form ${form}: a block could not be undone: ${ex}`); }
}
// A block of one of the stand-in's blows (its own weapon: v0.9.0), as the game tells it
let blockLogs = 0;
guarded.on((e: any) => {
  if (form && e.type === "Player") {
    if (outOfReach(e)) { /* (v0.10.7: a blow from below a flier: no block to undo, no harm) */ }
    else if (FORMS[form].blocks || e.nayrusLove) { sfx("guard"); if (FORMS[form].blocks && role === "guard") braceNow = true; }   // (v0.9.7: Link blocked: the creature's guard voice; v0.9.34: and its brace)
    else unblock(e);
  }
  if (!form || !puppetKey || blockLogs >= 40) return;
  if (e.sourceKey !== puppetKey && e.ownerKey !== puppetKey) return;
  blockLogs++;
  log.info(`bryblee: form ${form}: ${e.type || e.file} blocked its blow (${e.reaction ?? "a block"})`);
});
// ---- v0.10.1: armour, ram, Link's pose -----------------------------------------------------------------------------
let plainPuppet = false;               // the stand-in is the plain twin (no weapon): the script hits
// (v0.10.7) Whether a hit on Link came from something that cannot reach the flier drawn above him: the form drawn 2 m up
// or more, the hit its maker's own blow (not a shot: a projectile is its source, its maker the owner), and the maker's
// place plus MELEE_REACH below the creature's feet. A hit whose maker is not found counts as in reach
const MELEE_REACH = 2.5;
let reachLogs = 0;
function outOfReach(e: any): boolean {
  if (!form || !FORMS[form].float || flierHeight() < 2) return false;
  if (e.sourceKey && e.ownerKey && e.sourceKey !== e.ownerKey) return false;   // (a shot)
  const key = e.ownerKey ?? e.sourceKey;
  const by = key ? list({ key, limit: 1 })[0] : null;
  const link = linkInfo();
  if (!by?.position || !link?.position) return false;
  return by.position.y + MELEE_REACH < link.position.y + flierHeight();
}
// (v0.10.8) A flier's height above the ground now: its float, or through a carried attack the attack's own height
function flierHeight(): number { return carried() ? hover() : placedLift; }
// (v0.10.8) Link held invincible while a flier is high (Longshot's player.setInvincible, longshot-patches/0008: the game's
// own invincibility, the Cheats mod's Invincible row's: no damage and no knockback; enemies still see him and swing):
// from INV_UP metres up, let go below INV_DOWN (a dive, a landing), and as the form ends. A Longshot without it: the hits
// from below undone, as v0.10.7 (outOfReach)
const setInvincible: ((on: boolean) => boolean) | null =
  typeof (playerNs as any).setInvincible === "function" ? (on: boolean) => (playerNs as any).setInvincible(on) : null;
const INV_UP = 2.0, INV_DOWN = 1.5;
let invOn = false, invLogs = 0;
// (v0.10.15) A form armoured in front (the Moblin): the game's own invincibility held (no harm, no flinch, no knockback:
// v0.10.1 gave the life back after the hit, and he still flinched) while no enemy is behind him; an enemy within 5 m
// behind (past his sides) lets it go, so its blow lands and turns him back (the damage handler's back check)
let armorBehind = false, armorLogsInv = 0;
function armorClear(): boolean {
  if (frame % 3 === 0) {
    armorBehind = false;
    const link = linkInfo(), at = link?.position, fw = forward();
    if (at) for (const e of list({ near: { position: at, within: 5 }, nearest: true, limit: 24 })) {
      if (!isEnemy(e) || !e.position) continue;
      const dx = e.position.x - at.x, dz = e.position.z - at.z, d = Math.hypot(dx, dz);
      if (d > 0.05 && (dx * fw.x + dz * fw.z) / d < -0.1) { armorBehind = true; break; }
    }
  }
  return !armorBehind;
}
function invincibleTick() {
  if (!setInvincible) return;
  const f = form ? FORMS[form] : undefined;
  const h = f?.float ? flierHeight() : 0;
  const high = invOn ? h >= INV_DOWN : h >= INV_UP;
  const armor = !!f?.frontArmor && armorClear();
  const want = high || armor;
  if (want === invOn) return;
  try {
    const ok = setInvincible(want);
    if (ok) invOn = want;
    if (f?.frontArmor) { if (armorLogsInv++ < 40) log.info(`bryblee: form ${form}: ${want ? "nothing behind: his armour holds (invincible)" : "an enemy behind him: he can be hit"}${ok ? "" : ": refused"}`); }
    else if (invLogs++ < 40) log.info(`bryblee: form ${form}: Link ${want ? "untouchable" : "can be hit again"} (${h.toFixed(1)} m up${ok ? "" : ": refused"})`);
  } catch (e) { log.warn(`bryblee: Link cannot be held invincible: ${e}`); }
}
function invincibleEnd() {
  if (!invOn || !setInvincible) return;
  try { setInvincible(false); } catch (e) { /* */ }
  invOn = false;
}
// (v0.10.3) Link's speed for the form now: its `moveRate`, else his own
let zlNow = false;   // (v0.10.24: ZL held this frame, for moveRateZL)
function formSpeed() {
  const f0 = form ? FORMS[form] : undefined;
  const r = f0 ? (zlNow && f0.moveRateZL !== undefined ? f0.moveRateZL : f0.moveRate) : undefined;
  try { if (r && r !== 1) setSpeedRate(Math.min(4, Math.max(0.25, r))); else clearSpeedRate(); }
  catch (e) { log.warn(`bryblee: form ${form}: its speed cannot be set: ${e}`); }
}
let armorLogs = 0;
// Where a hit on Link came from against the way the creature faces: its owner's (else its source's) place; a hit whose
// maker is not found counts as from the front
function hitSide(e: any): "front" | "back" | "unknown" {
  const link = linkInfo();
  const key = e.ownerKey ?? e.sourceKey;
  const by = key ? list({ key, limit: 1 })[0] : null;
  if (!link?.position || !by?.position) return "unknown";
  const dx = by.position.x - link.position.x, dz = by.position.z - link.position.z, d = Math.hypot(dx, dz);
  if (d < 0.05) return "unknown";
  const fw = forward();
  return (dx * fw.x + dz * fw.z) / d >= 0 ? "front" : "back";
}
// Walking or running into an enemy ahead: a small hit, each enemy once in `every` frames
const ramAt = new Map<string, number>();
let ramLogs = 0;
function ramTick(link: any, f: Form) {
  const r = f.ram!;
  if (frame % 3 !== 0) return;
  const at = bodyAt(link) ?? link.position, fw = forward();
  if (!at) return;
  const c = { x: at.x + fw.x * r.reach, y: at.y, z: at.z + fw.z * r.reach };
  for (const a of list({ near: { position: c, within: r.radius + 0.6 }, nearest: true, limit: 16 })) {
    if (!isEnemy(a)) continue;
    const dy = a.position.y - at.y;
    if (dy < -1.5 || dy > 3) continue;
    const dx = a.position.x - at.x, dz = a.position.z - at.z, d = Math.hypot(dx, dz);
    if (d > 0.3 && (dx * fw.x + dz * fw.z) / d < 0.5) continue;   // (only what it faces)
    if (frame - (ramAt.get(a.key) ?? -1e9) < r.every) continue;
    ramAt.set(a.key, frame);
    const ok = a.actor.damage(r.power, link.actor);
    if (ramLogs++ < 30) log.info(`bryblee: form ${form}: ran into ${a.file || a.type}${ok ? "" : " (the game refused the hit)"}`);
  }
}
// (v0.10.5) Navi floats with a flier: while she hovers by Link (within 1.5 m of him across: not off at a target), her
// model is drawn as high as the form is (her root bone moved up: only the picture, actors.poseBone; where she is, and so
// the lock-on read from her place, stays the game's). Eased in and out; cleared as the form ends
let naviKey: string | null = null, naviLift = 0, naviLogs = 0, naviFailed = false;
function naviFloatTick(link: any, want: number) {
  if (naviFailed || !link?.position) return;
  if (frame % 2 !== 0) return;
  let navi: any = naviKey ? list({ key: naviKey, limit: 1 })[0] : null;
  if (!navi) {
    navi = list({ near: { position: link.position, within: 25 }, limit: 128 }).find((a: any) => a.file === "Npc_Navi" || a.type === "Npc_Navi");
    naviKey = navi?.key ?? null;
    if (!navi) return;
  }
  const near = navi.position && Math.hypot(navi.position.x - link.position.x, navi.position.z - link.position.z) < 1.5;
  const goal = near ? want : 0;
  naviLift += (goal - naviLift) * 0.15;
  if (Math.abs(naviLift) < 0.01 && goal === 0) naviLift = 0;
  try {
    const ok = poseBone(navi.actor, { index: 0, mode: "add", translation: { x: 0, y: naviLift, z: 0 } });
    if (naviLogs++ === 0) log.info(`bryblee: form ${form}: Navi drawn ${want} m up with it (${ok ? "posed" : "refused"})`);
  } catch (e) { naviFailed = true; log.warn(`bryblee: form ${form}: Navi cannot float with it: ${e}`); }
}
function naviFloatEnd() {
  if (naviKey) { const n = list({ key: naviKey, limit: 1 })[0]; if (n) { try { clearPose(n.actor); } catch (e) { /* */ } } }
  naviKey = null; naviLift = 0; naviLogs = 0;
}
// Link's pose on the stand-in (Dark Link): the bones both skeletons have, the 64 nearest the root (the most setPose
// takes), each frame set to Link's rotation; their places stay the body's own (an adult's body on a child's moves)
let mimicBones: string[] | null = null, mimicLogs = 0, mimicFailed = false;
function mimicTick(p: any, link: any) {
  if (mimicFailed) return;
  try { setRotation(p.actor, { yaw: link.rotation?.yaw ?? yaw, pitch: 0, roll: 0 }); } catch (e) { /* */ }
  let lb: any[] | null = null;
  try { lb = pose(link.actor); } catch (e) { /* */ }
  if (!lb) return;
  if (!mimicBones) {
    let pb: any[] | null = null;
    try { pb = pose(p.actor); } catch (e) { /* */ }
    if (!pb) return;
    const have = new Set(pb.map((b: any) => b.name));
    const depth = (i: number) => { let n = 0; for (let k = i; k >= 0 && n < 99; n++) k = lb![k]?.parent ?? -1; return n; };
    // (v0.10.17: physics helpers (Ph_*, cloth and belt the game swings itself) and the weapon's root left out: v0.10.1
    // took the 64 nearest the root, many of them helpers, and his arms and head were not among them: they stayed spread
    // in the body's bind pose while he ran)
    const shared = lb.filter((b: any) => b.name && have.has(b.name) && !/^(Ph_|Weapon)/.test(b.name))
      .map((b: any) => ({ name: b.name, d: depth(b.index) }));
    shared.sort((a: any, b: any) => a.d - b.d);
    mimicBones = shared.slice(0, 64).map((b: any) => b.name);
    log.info(`bryblee: form ${form}: posed: ${mimicBones.join(", ")}; left out: ${shared.slice(64).map((b: any) => b.name).join(", ") || "none"}`);
    log.info(`bryblee: form ${form}: Link's pose on its body: ${shared.length} bones shared of Link's ${lb.length} and its ` +
             `${pb.length}; ${mimicBones.length} posed (${mimicBones.slice(0, 12).join(", ")}...)`);
  }
  const by = new Map(lb.map((b: any) => [b.name, b]));
  const bones: any[] = [];
  for (const n of mimicBones) {
    const b: any = by.get(n);
    if (b?.rotation) bones.push({ bone: n, mode: "set", rotation: { yaw: b.rotation.yaw, pitch: b.rotation.pitch, roll: b.rotation.roll } });
  }
  try { setPose(p.actor, bones); }
  catch (e) { mimicFailed = true; log.warn(`bryblee: form ${form}: Link's pose cannot be set on its body: ${e}`); }
  if (mimicLogs++ === 120) log.info(`bryblee: form ${form}: Link's pose set on its body for 120 frames`);
}
// Through a sweep's frames, each enemy whose body is within the weapon's reach in front of the creature takes one hit
function swingHits(p: any, link: any) {
  const f = FORMS[form!];
  // (v0.9.0: its stand-in's own weapon hits through the game; the script's hit is the test setting's, to compare)
  if (f.gameWeapon && !plainPuppet && !atk?.a.scriptHits) return;   // (v0.10.1: the plain stand-in has no weapon: the script hits)
  if (bladeNow && f.blade) { bladeHits(f, link); return; }
  // (v0.9.14: from where its body is this frame, not the stand-in's point, a frame behind and lagging a lunge; 0.6 m
  // past the reach's circle, not 1.2: the spear charge killed a Wolfos he was far from)
  const at = bodyAt(link) ?? p.position ?? link.position, fw = forward();
  if (!at) return;
  const area = atk?.a.area;   // (v0.10.9: a ground pound's sweep all round it)
  const ro = atk?.a.reachOver;   // (v0.10.19: a breath's reach)
  const reach = area ? 0 : ro ? ro.reach : f.reach, radius = area ? area.radius : ro ? ro.radius : f.radius,
        power = area ? area.power : ro ? ro.power : f.power;
  const c = { x: at.x + fw.x * reach, y: at.y, z: at.z + fw.z * reach };
  for (const a of list({ near: { position: c, within: radius + (area ? 0.2 : 0.6) }, nearest: true, limit: 64 })) {
    if (!isEnemy(a) || hitKeys.has(a.key)) continue;
    const dy = a.position.y - at.y;
    if (dy < -(area?.low ?? 1.5) || dy > 3) continue;   // (v0.10.42: a pound reaches further down a slope)
    if (area?.behind) {   // (v0.10.20: where its tail is now)
      const t = (yaw + spinNow + 180) * Math.PI / 180, ex = a.position.x - at.x, ez = a.position.z - at.z, ed = Math.hypot(ex, ez);
      if (ed > 0.3 && (ex * Math.sin(t) + ez * Math.cos(t)) / ed < 0.5) continue;
    }
    hitKeys.add(a.key);
    const d = Math.hypot(a.position.x - at.x, a.position.z - at.z);
    if (a.actor.damage(power, link.actor)) {
      log.info(`bryblee: form ${form}: the swing hit ${a.file || a.type} ${d.toFixed(1)} m from it (attack frame ${atk?.n ?? "?"})`);
      if (f.hitFx) {   // (v0.10.27: the blow seen where it lands)
        const q = { x: a.position.x, y: a.position.y, z: a.position.z };
        const g = gameBallNew(q, f.hitFx.actor, f.hitFx.keys);
        if (g) { g.emitAt = [2, 10]; fxActors.push({ g, at: q, until: frame + 40 }); }
      }
    }
    else log.info(`bryblee: form ${form}: the swing reached ${a.file || a.type}, but the game refused the hit`);
  }
}

// The ranged attack: the creature's energy ball (assets/energyball.png drawn in the world) flown from in front of it
// to the nearest enemy in front within range (or straight ahead), hitting it on arrival
// ---- (v0.10.31) aiming, as Link's bow -------------------------------------------------------------------------------
// ZR starts the throw and the aim: the view goes over the creature's shoulder, looking along the aim; the sticks turn it
// (2.2 degrees a frame across, 1.6 up and down, at full tilt; up aims up), the creature turned with it; a ray along the
// view says where the shot will land, shown by a reticle (red on an enemy). Held, the throw waits drawn (`aimHold`); let
// go, it goes on and the shot leaves for that point. The view is the game's again as the throw ends.
type Aim = { view: any; yaw: number; pitch: number; eye: V3; dir: V3; point: V3 | null; enemyKey: string | null;
             reticle: any; rayBusy: boolean; held: boolean; fired: boolean; logs: number;
             ball: GameBall | null; bound: boolean; tries: number; r: Ranged | null;
             pre: boolean; restY: number;
             locked: boolean; lastYaw: number; turning: number; crawling: boolean };   // (v0.10.36: ZL holds an enemy: no reticle or view of its own, the shot at that enemy)   // (v0.10.33: aiming before the throw; its body's height then)   // (v0.10.32: the shot in its hand)
let aim: Aim | null = null;
let zrDown = false, zlDown = false;
const AIM_RANGE = 40;
// (v0.10.37) its body bone's height over its root: read this frame, else the last read for this form, else 1.5 m. v0.10.36
// kept one value for every form: the first aim of a form took the last form's (Ganondorf's view 9 m up, his shot long)
const boneYs = new Map<string, number>(), idleBoneY = new Map<string, number>();
function bodyBoneYRaw(p: any): number | null {
  try {
    const b = pose(p.actor)?.find((x: any) => x.name === "Skl_Root");
    const y = b?.translation?.y;
    if (typeof y === "number" && isFinite(y) && y > 0.05 && y < 12) { if (form) boneYs.set(form, y); return y; }
  } catch (e) { /* */ }
  return null;
}
function bodyBoneY(p: any): number { return bodyBoneYRaw(p) ?? (form ? boneYs.get(form) : undefined) ?? 1.5; }
// (v0.10.37) read as it idles (every 20 frames, no attack): the height its aim's view is set from
function idleBoneSample(p: any) { const y = bodyBoneYRaw(p); if (y !== null && form) idleBoneY.set(form, y); }
function rootAt(p: any): V3 | null { const q = placed ?? p.position; return q ? { x: q.x, y: q.y, z: q.z } : null; }
function boneHold(p: any, h: { up: number; ahead: number; side?: number }): V3 {
  const q = rootAt(p) ?? { x: 0, y: 0, z: 0 }, y = bodyBoneY(p), fw = forward(), sd = h.side ?? 0;
  return { x: q.x + fw.x * h.ahead + fw.z * sd, y: q.y + y + h.up, z: q.z + fw.z * h.ahead - fw.x * sd };
}
function aimDir(): V3 {
  const yr = aim!.yaw * Math.PI / 180, pr = aim!.pitch * Math.PI / 180;
  return { x: Math.sin(yr) * Math.cos(pr), y: Math.sin(pr), z: Math.cos(yr) * Math.cos(pr) };
}
function aimPoint(): V3 {
  if (aim!.point) return aim!.point;
  const e = aim!.eye, d = aim!.dir;
  return { x: e.x + d.x * AIM_RANGE, y: e.y + d.y * AIM_RANGE, z: e.z + d.z * AIM_RANGE };
}
function aimStart(p: any, link: any, f: Form, drawn = false) {
  aimEnd();
  aim = { view: null, yaw, pitch: -10, eye: { x: 0, y: 0, z: 0 }, dir: { x: 0, y: 0, z: 1 }, point: null, enemyKey: null,
          reticle: null, rayBusy: false, held: false, fired: false, logs: 0, ball: null, bound: false, tries: 0, r: rangedOf(f) ?? null,
          pre: !drawn, restY: 0, locked: false, lastYaw: yaw, turning: 0, crawling: false };
  // (its first aim at what ZL holds, else the nearest enemy in front within 30 m: a tap throws at it, as before)
  const q = rootAt(p), hy = q ? q.y + bodyBoneY(p) : 0;
  let t: any = zlTarget ? list({ key: zlTarget, limit: 1 })[0] ?? null : null;
  if (t && !isEnemy(t)) t = null;
  if (!t && q) for (const a of list({ near: { position: q, within: 30 }, nearest: true, limit: 64 })) {
    if (!isEnemy(a)) continue;
    const fw = forward(), dx = a.position.x - q.x, dz = a.position.z - q.z, d = Math.hypot(dx, dz);
    if (d > 0.5 && (dx * fw.x + dz * fw.z) / d < 0.7) continue;
    t = a; break;
  }
  if (t && q) {
    const dx = t.position.x - q.x, dz = t.position.z - q.z;
    aim.yaw = Math.atan2(dx, dz) * 180 / Math.PI;
    aim.pitch = Math.max(-70, Math.min(50, Math.atan2(t.position.y + 0.5 - hy, Math.max(0.5, Math.hypot(dx, dz))) * 180 / Math.PI));
  }
  yaw = aim.yaw;
  const a = f.aim!;
  if (!aimLockedOn()) aimViewOn(a);
  // (v0.10.32: the shot made now in its hand; its riding broom hidden)
  const r = aim.r;
  if (r?.hand && r.shot) aim.ball = gameBallNew(r.holdBone ? boneHold(p, r.holdBone) : fallbackHold(p, link, r), r.shot, r.keys);
  aim.restY = (form ? idleBoneY.get(form) : undefined) ?? bodyBoneYRaw(p) ?? 0;   // (v0.10.37: its idle height first)
  log.info(`bryblee: form ${form}: aiming from its body ${aim.restY ? aim.restY.toFixed(2) + " m" : "(not read yet)"} over its root`);
  try { aim.reticle = world.billboard(aimPoint(), { image: "assets/reticle.png", pixels: 72, occlude: "none", maxDistance: 200, fade: 0 }); }
  catch (e) { log.warn(`bryblee: form ${form}: no reticle: ${e}`); }
  log.info(`bryblee: form ${form}: aiming${t ? ` at ${t.file || t.type}` : ""} (yaw ${aim.yaw.toFixed(0)}, pitch ${aim.pitch.toFixed(0)})`);
  aimTick(p, link);
}
function aimViewOn(a: NonNullable<Form["aim"]>) {
  if (!aim || aim.view) return;
  const rig: any = { fov: a.fov ?? 55, blendSeconds: 0.2, drivePlayerFacing: true };
  try { aim.view = camera.override(rig); }
  catch (e) {
    try { delete rig.drivePlayerFacing; aim.view = camera.override(rig); }
    catch (e2) { log.warn(`bryblee: form ${form}: no aiming view: ${e2}`); }
  }
}
// (v0.10.36) ZL held on an enemy (the creature's own lock-on): that enemy, else null
function aimLockedOn(): any {
  if (!zlDown || !zlTarget) return null;
  const t = list({ key: zlTarget, limit: 1 })[0];
  return t && isEnemy(t) && t.position ? t : null;
}
function aimTick(p: any, link: any) {
  if (!aim || !form) return;
  const a = FORMS[form].aim;
  if (!a) { aimEnd(); return; }
  // (v0.10.36) ZL on an enemy comes first: the game's own view (its lock-on camera), no reticle, the aim on that enemy
  // (its middle, from the creature's body), the shot at it. ZL let go: the aiming view again, from where it was turned
  const lockT = aimLockedOn();
  if (lockT && !aim.fired) {
    const q0 = rootAt(p);
    if (q0) {
      const dx = lockT.position.x - q0.x, dz2 = lockT.position.z - q0.z, hy = q0.y + (aim.restY || bodyBoneY(p));
      aim.yaw = Math.atan2(dx, dz2) * 180 / Math.PI;
      aim.pitch = Math.max(-70, Math.min(50, Math.atan2(lockT.position.y + 0.5 - hy, Math.max(0.5, Math.hypot(dx, dz2))) * 180 / Math.PI));
    }
    aim.enemyKey = lockT.key; aim.point = { x: lockT.position.x, y: lockT.position.y + 0.5, z: lockT.position.z };
    if (!aim.locked) {
      aim.locked = true;
      try { aim.view?.release(); } catch (e) { /* */ }
      aim.view = null;
      log.info(`bryblee: form ${form}: ZL on ${lockT.file || lockT.type}: the shot goes to it, no reticle`);
    }
  } else if (aim.locked) {
    aim.locked = false; aim.point = null; aim.enemyKey = null;
    if (!aim.fired) aimViewOn(a);
  }
  // (the sticks aim until the shot is away: right turns it right (its yaw down), up aims up)
  if (!aim.fired && !aim.locked) {
    // (v0.10.34: the right stick alone, as the camera's; the left stick moves Link, the creature facing the aim)
    const st = pad.state(), rx = st.right?.x ?? 0, ry = st.right?.y ?? 0;
    const dz = (v: number) => (Math.abs(v) < 0.15 ? 0 : v);
    aim.yaw -= dz(rx) * 2.2;
    aim.pitch = Math.max(-70, Math.min(50, aim.pitch + dz(ry) * 1.6));
    aim.yaw = ((aim.yaw + 540) % 360) - 180;
  }
  yaw = aim.yaw;
  aim.dir = aimDir();
  // (v0.10.37) a creature that stands to aim crawls round while the aim turns it (ZR held), its attack's state again once
  // it stops (8 frames still)
  const dyaw = Math.abs(((aim.yaw - aim.lastYaw + 540) % 360) - 180);
  aim.lastYaw = aim.yaw;
  aim.turning = dyaw > 0.3 ? 8 : Math.max(0, aim.turning - 1);
  if (a.crawl && atk) {
    const want = aim.turning > 0 && zrDown && !aim.fired;
    if (want !== aim.crawling) {
      aim.crawling = want;
      const back = atk.a.side && a.crawl.slot === atk.a.side.slot ? atk.a.side.steps[atk.step] : atk.a.steps[atk.step]?.[0];
      try { play(p.actor, a.crawl.slot, want ? a.crawl.state : back, { blend: 6 }); } catch (e) { log.warn(`bryblee: form ${form}: crawl ${a.crawl.state}: ${e}`); }
      if (aim.logs++ < 6) log.info(`bryblee: form ${form}: ${want ? `crawling round (${a.crawl.state})` : `back to ${back}`} on slot ${a.crawl.slot}`);
    }
  }
  // (v0.10.32) the shot in its hand: put on the hand bone once the game has made it; if the game will not bind it, carried
  // to where the hand is reckoned each frame
  const g = aim.ball;
  if (g && !aim.fired) {
    if (g.actor && !aim.bound && aim.tries < 6 && aim.r?.hand) {
      aim.tries++;
      let ok = false;
      try { ok = !!(actorsNs as any).attach?.(g.actor, p.actor, { bone: aim.r.hand }); } catch (e) { if (aim.tries === 6) log.warn(`bryblee: form ${form}: the shot not held on ${aim.r.hand}: ${e}`); }
      if (ok) { aim.bound = true; g.bound = true; log.info(`bryblee: form ${form}: its shot held on its ${aim.r.hand}`); }
      else if (aim.tries === 6) log.warn(`bryblee: form ${form}: the game would not hold its shot on ${aim.r.hand}: carried there by the mod`);
    }
    if (aim.r) gameBallMove(g, aim.r.holdBone ? boneHold(p, aim.r.holdBone) : fallbackHold(p, link, aim.r));
  }
  const q = rootAt(p);
  if (!q) return;
  const by = bodyBoneY(p), fw = forward();
  // (v0.10.33) through the throw its body held at its height as it began to aim: the clip's lift taken off at its root
  if (!aim.pre && atk?.ranged && aim.r?.keepBody && aim.restY) {
    try { poseBone(p.actor, { index: 0, mode: "add", translation: { x: 0, y: -(by - aim.restY), z: 0 } }); sinkOn = true; } catch (err) { /* */ }
  }
  if (!aim.restY && !atk) { const y = bodyBoneYRaw(p); if (y !== null) aim.restY = y; }   // (v0.10.37: read once it can be)
  const eyeBy = aim.restY || by;   // (v0.10.33: the view at the body's aiming height, not riding the clip)
  aim.eye = { x: q.x - fw.x * a.back + fw.z * a.side, y: q.y + eyeBy + a.up, z: q.z - fw.z * a.back - fw.x * a.side };
  const d = aim.dir, e = aim.eye;
  try { aim.view?.setPosition(e); aim.view?.setTarget({ x: e.x + d.x * 30, y: e.y + d.y * 30, z: e.z + d.z * 30 }); }
  catch (err) { if (aim.logs++ < 3) log.warn(`bryblee: form ${form}: the aiming view: ${err}`); }
  // (where it lands: a ray along the view, past the creature; answered a frame or two later)
  if (!aim.rayBusy && !aim.fired && !aim.locked) {
    aim.rayBusy = true;
    const mine = aim;
    try {
      void ray(e, { x: e.x + d.x * AIM_RANGE, y: e.y + d.y * AIM_RANGE, z: e.z + d.z * AIM_RANGE }, { ignore: puppetKey ?? undefined })
        .then((h: any) => {
          mine.rayBusy = false;
          if (aim !== mine || !h || mine.locked) return;
          mine.point = h.hit ? { x: h.position.x, y: h.position.y, z: h.position.z } : null;
          mine.enemyKey = h.hit && h.kind === "character" && h.actorKey ? h.actorKey : null;
        }).catch(() => { mine.rayBusy = false; });
    } catch (err) { aim.rayBusy = false; }
  }
  // (the reticle: its middle in the middle of the view, 12 m along it (where the view looks, so it never swims behind the
  // ray's answers, a frame or two late), as big on the screen whatever its distance; red while the ray finds an enemy)
  if (aim.reticle) {
    const dist = 12, pt = { x: e.x + d.x * dist, y: e.y + d.y * dist, z: e.z + d.z * dist };
    const perPx = 2 * dist * Math.tan(((a.fov ?? 55) * Math.PI / 180) / 2) / 1080;
    const onEnemy = !!aim.enemyKey && isEnemy(list({ key: aim.enemyKey, limit: 1 })[0] ?? {});
    try {
      aim.reticle.moveTo({ x: pt.x, y: pt.y - 28 * perPx, z: pt.z });
      aim.reticle.setStyle({ color: onEnemy ? "#ff5050" : "#ffffff" });
      aim.reticle.setVisible(!aim.fired && !aim.locked);
    } catch (err) { aim.reticle = null; }
  }
}
// (held at its draw while ZR is held: its clock waits there, its clip held still or playing on)
// (v0.10.43) While the throw is held drawn, the ball held (its charge) goes on as in its loop: kept at the raised hand as
// the creature moves and turns (the hold skips the attack's frame, where it was moved: it stayed behind), its effect
// asked again every 75 frames (Ganondorf's red charge went out after a few seconds), the carrier turned with it
let chargeHeldAt = -1;
function chargeHoldTick(p: any, r: Ranged) {
  if (!charge || r.chargeFrom === undefined) return;
  const base = placed ?? p.position;
  if (!base) return;
  const cOff = holdOffset(r, 0);
  const mid = { x: base.x + cOff.x, y: base.y + cOff.y, z: base.z + cOff.z };
  const g = charge.game;
  if (g?.carry) {
    g.carry.off = cOff; g.carry.yaw = yaw;
    if (g.actor) { try { setRotation(g.actor, { yaw, pitch: 0, roll: 0 }); } catch (e) { /* */ } }
  }
  gameBallMove(g, mid); charge.mid = mid;
  ballFxSet(charge.fx, cOff, 0.25 + 0.75 * charge.size);
  if (chargeHeldAt < 0) chargeHeldAt = frame;
  if (g?.actor && (frame - chargeHeldAt) % 75 === 74) {
    const keys = g.keys?.length ? g.keys : g.type === BALL_TYPE ? PG_BALL_LOOKS[2] : null;
    if (keys) emitKeys(g.actor, keys, `form ${form}: its held ball, asked again`);
  }
}
function aimHoldTick(p: any, a: Attack): boolean {
  const r = rangedOf(FORMS[form!]);
  if (!aim || !r?.aimHold || !atk || atk.n !== r.aimHold.holdAt) return false;
  if (zrDown) {
    for (const e of fxActors) if (e.follow) e.until = Math.max(e.until, frame + 30);   // (v0.10.38: King Dodongo's suction kept while he holds his breath)
    chargeHoldTick(p, r);   // (v0.10.43: the held ball kept in his hand and alight)
    if (!aim.held) {
      aim.held = true;
      if (r.aimHold.freeze) { try { setAnimRate(p.actor, 0, 0); } catch (e) { /* */ } }
    }
    return true;
  }
  if (aim.held) {
    aim.held = false; chargeHeldAt = -1;
    if (r.aimHold.freeze) {
      let rate = 1;
      for (const x of a.rates ?? []) if (x.at <= atk.n) rate = x.rate;
      try { if (rate === 1) clearAnimRate(p.actor, { slot: 0 }); else setAnimRate(p.actor, 0, rate); } catch (e) { /* */ }
    }
  }
  return false;
}
// (v0.10.33) ZR let go: the throw begins (its bones hidden, if any), the aim kept until the shot is away
function aimRelease(p: any) {
  if (!aim?.pre || !form) return;
  aim.pre = false;
  const r = aim.r ?? rangedOf(FORMS[form]);
  if (!r) { aimEnd(); return; }
  beginAttack(p, { steps: r.steps, hits: [], rates: r.rates }, true);
  for (const bn of r.hideBones ?? []) { try { poseBone(p.actor, { bone: bn, mode: "add", scale: { x: 0.01, y: 0.01, z: 0.01 } }); sinkOn = true; } catch (e) { log.warn(`bryblee: form ${form}: ${bn} not hidden: ${e}`); } }
  log.info(`bryblee: form ${form}: ZR let go: the throw`);
}
function fallbackHold(p: any, link: any, r: Ranged): V3 {
  const at = bodyAt(link) ?? rootAt(p) ?? { x: 0, y: 0, z: 0 }, fw = forward(), h = r.hold ?? { up: 2.0, ahead: 1.2 }, sd = h.side ?? 0;
  return { x: at.x + fw.x * h.ahead + fw.z * sd, y: at.y + h.up - 0.8, z: at.z + fw.z * h.ahead - fw.x * sd };
}
// (v0.10.32) the shot held in the hand, taken for the throw: where it is now (the game's place for it, in its hand), let go
function aimBallTake(): { g: GameBall; at: V3 | null } | null {
  if (!aim?.ball) return null;
  const g = aim.ball; aim.ball = null;
  let at: V3 | null = null;
  if (g.key) { const a = list({ key: g.key, limit: 1 })[0]; if (a?.position) at = { x: a.position.x, y: a.position.y, z: a.position.z }; }
  if (aim.bound && g.actor) { try { (actorsNs as any).detach?.(g.actor); } catch (e) { /* */ } }
  g.bound = false; aim.bound = false;
  return { g, at };
}
function aimEnd() {
  if (!aim) return;
  if (aim.ball) { const t = aimBallTake(); gameBallDrop(t?.g ?? null); }
  try { aim.view?.release(); } catch (e) { /* */ }
  try { aim.reticle?.release(); } catch (e) { /* */ }
  aim = null;
}
function fire(p: any, link: any) {
  const r = rangedOf(FORMS[form!])!;
  const at = bodyAt(link), fw = forward();
  if (!at || shot) { dropCharge(); return; }
  const h = r.hold ?? { up: 2.0, ahead: 1.2 };
  const side = h.side ?? 0;   // (v0.10.4: its right is (fw.z, -fw.x))
  const held = charge?.mid && charge?.game?.type !== BALL_TYPE ? charge.mid : null;   // (v0.10.12: from where it was held)
  const inHand = aimBallTake();   // (v0.10.32)
  const aimHeld = aim && charge?.mid ? { ...charge.mid, y: charge.mid.y - (charge.game?.type === BALL_TYPE ? 0.8 : 0) } : null;   // (v0.10.35)
  const from = inHand?.at ? { ...inHand.at } : aimHeld ? aimHeld : held ? { ...held } : r.holdBone ? boneHold(p, r.holdBone)
             : { x: at.x + fw.x * h.ahead + fw.z * side, y: at.y + h.up - 0.8, z: at.z + fw.z * h.ahead - fw.x * side };
  // the target: the one ZL holds, else the nearest enemy in front within range
  let target: any = zlTarget ? list({ key: zlTarget, limit: 1 })[0] ?? null : null;
  if (target && !isEnemy(target)) target = null;
  if (!target) for (const a of list({ near: { position: at, within: r.range }, nearest: true, limit: 64 })) {
    if (!isEnemy(a)) continue;
    const dx = a.position.x - at.x, dz = a.position.z - at.z, d = Math.hypot(dx, dz);
    if (d > 0.5 && (dx * fw.x + dz * fw.z) / d < 0.7) continue;
    target = a; break;
  }
  // Thrown down from his height, as in his fight: at a target, straight down at it (its middle); with none, ahead and
  // down at 45 degrees to the ground at Link's feet height (as far ahead as it is high), where it bursts
  const ground = atk?.base?.y ?? at.y - hover(), drop = Math.max(1, from.y - ground);
  // (v0.10.31) aimed: at the point the reticle shows (what the aim's ray hit, or its end), the enemy there its target
  if (aim) {
    const e = aim.enemyKey ? list({ key: aim.enemyKey, limit: 1 })[0] ?? null : null;
    target = e && isEnemy(e) ? e : null;
  }
  const to = aim ? (target ? { x: target.position.x, y: target.position.y + 0.5, z: target.position.z } : { ...aimPoint() })
           : target ? { x: target.position.x, y: target.position.y + 0.5, z: target.position.z }
           : r.straight ? { x: from.x + fw.x * r.range, y: from.y, z: from.z + fw.z * r.range }   // (v0.10.1: a slingshot's)
                    : { x: from.x + fw.x * drop, y: ground, z: from.z + fw.z * drop };
  // (the held ball follows the creature by offsets: it is let go and the thrown one drawn where it was, in the world)
  // (the game's ball, made or still being made, goes on as the thrown one; the picture only without it there)
  // (v0.10.12: the ball held through the charge goes on as the thrown one; with no charge, made now)
  const look = r.shotLooks?.length ? r.shotLooks[lookIdx++ % r.shotLooks.length] : null;
  const game = inHand?.g ?? charge?.game ?? (look ? gameBallNew(from, look.actor, look.keys) : r.shot ? gameBallNew(from, r.shot, r.keys) : null);
  if (charge) charge.game = null;
  dropCharge();
  let ball: any = null, fx: BallFx | null = null;
  if (r.shot || look) { /* (its own actor: no ball drawn) */ }
  else if (ballMode() === 1) {
    try { ball = world.billboard(from, { image: "assets/energyball.png", size: 1.6 }); }
    catch (e) { log.warn(`bryblee: form ${form}: the energy ball cannot be drawn: ${e}`); }
  } else if (!(gameOnly() && game)) fx = ballFxNew({ x: from.x, y: from.y + 0.8, z: from.z });
  mpSpend(r.mp, "its shot");   // (v0.10.41)
  shot = { ball, fx, game, target, from, to, travelled: 0, length: Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z), frames: 0, aimed: !!aim, element: r.element };
  if (aim) { aim.fired = true; log.info(`bryblee: form ${form}: aimed shot to (${to.x.toFixed(1)}, ${to.y.toFixed(1)}, ${to.z.toFixed(1)}), ${shot.length.toFixed(1)} m${target ? ` at ${target.file || target.type}` : ""}`); }
  sfx("throwvoice"); sfx(bank.shoot ? "shoot" : "attack");   // (v0.10.4: a form with no shot sound: its attack's)
  shot.hum = sfx("ballloop", { loop: true }, from);   // (its flight's hum, moved with it)
}
function flyShot(link: any) {
  if (!shot) return;
  const r = form ? rangedOf(FORMS[form]) : undefined;
  const s = shot;
  s.frames++;
  s.travelled += (r?.speed ?? 18) / 60;
  const t = Math.min(1, s.travelled / Math.max(0.1, s.length));
  const at = { x: s.from.x + (s.to.x - s.from.x) * t, y: s.from.y + (s.to.y - s.from.y) * t, z: s.from.z + (s.to.z - s.from.z) * t };
  gameBallMove(s.game, s.game?.type === BALL_TYPE ? { x: at.x, y: at.y + 0.8, z: at.z } : at);
  ballFxSet(s.fx, { x: at.x, y: at.y + 0.8, z: at.z }, 1);
  try { s.hum?.moveTo(at); } catch (e) { /* */ }
  try { s.ball?.moveTo(at); } catch (e) { s.ball = null; }
  // (v0.10.31) an aimed shot bursts on the first enemy it passes within 1.5 m of
  if (s.aimed && t < 1 && s.frames % 2 === 0) {
    for (const a of list({ near: { position: at, within: 1.5 }, nearest: true, limit: 8 })) {
      if (!isEnemy(a)) continue;
      s.target = a; s.to = { ...at }; s.travelled = s.length; break;
    }
  }
  if ((s.aimed && s.travelled >= s.length) || t >= 1 || s.frames > 180) {
    if (s.target && s.target.actor.alive() && r && s.target.actor.damage(r.power, link.actor)) {
      log.info(`bryblee: form ${form}: the shot hit ${s.target.file || s.target.type}`);
      if (s.element === "ice") iceHold(s.target);   // (v0.10.39)
    }
    // its burst where it lands: each enemy within 2 m of it takes the hit too (once)
    if (r) for (const a of list({ near: { position: s.to, within: 2 }, nearest: true, limit: 64 })) {
      if (!isEnemy(a) || a.key === s.target?.key) continue;
      if (a.actor.damage(r.power, link.actor)) {
        log.info(`bryblee: form ${form}: the shot's burst hit ${a.file || a.type}`);
        if (s.element === "ice") iceHold(a);
      }
    }
    if (s.element === "fire") fireLight(s.to, 2.5, "its fireball");   // (v0.10.39)
    try { s.ball?.release(); } catch (e) { /* */ }
    ballFxDrop(s.fx);
    shotLand(s.game, r?.carrier?.impact ?? r?.impact);   // (v0.10.4: its impact shown where it lands)
    try { s.hum?.stop(); } catch (e) { /* */ }
    sfx("burst", {}, s.to);
    shot = null;
  }
}

// ---- attacks ------------------------------------------------------------------------------------------------------
function beginAttack(p: any, a: Attack, ranged: boolean) {
  if (a.leap && p.position && !ranged) a = leapAt(p, a, a.leap);
  atkLogEnd();
  atk = { a, n: 0, step: 0, stepAt: 0, ranged }; hitKeys.clear(); role = null;
  if (!ranged && a.hits.length) atkLog = { name: a.steps.map((st) => st[0]).join(">"), top: 0, gap: Infinity, at: -1, hurt: false, who: "" };
  // (the ground it began on: the stand-in's point less the float it was drawn with. v0.9.13 took the point itself, 0.8 m
  // up for Phantom Ganon: his attacks were carried 0.8 m high and ended with Link in the air, floating and landing by
  // turns, a hop)
  if (p.position) atk.base = { x: p.position.x, y: p.position.y - placedLift, z: p.position.z };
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
  // its voice as it starts: the leap's, the charge's, or its attack's (a flinch has no hits: its hurt voice is played)
  if (!ranged && a.hits.length) {
    if (a.leap) sfx(bank.leapvoice ? "leapvoice" : "attack");
    else if (a.lunge) { sfx("charge"); sfx("chargevoice"); }
    else sfx("attack");
  }
  show(p, a.steps[0][0], 3, undefined, true);
  sidePlay(p, a, 0);
  if (a.pinHeight) pinStart(p);
  try { setSpeedRate(0.25); } catch (e) { /* */ }   // (Link held nearly still: the creature attacks, or lunges, from there)
}
function attackTick(p: any, link: any): boolean {
  if (!atk) return false;
  const f = FORMS[form!], a = atk.a;
  // (v0.10.10) held still: the clock waits, the sweep goes on (each enemy once), then its pace again
  if (atk.freezeLeft) {
    atk.freezeLeft--;
    if (hurting()) swingHits(p, link);
    if (atk.freezeLeft === 0) { try { clearAnimRate(p.actor, { slot: 0 }); } catch (e) { /* */ } atk.n++; }
    return true;
  }
  if (atk.ranged && aimHoldTick(p, a)) return true;   // (v0.10.31: drawn while ZR is held)
  if (aim && a.aimLoop && zrDown && atk.n === a.aimLoop.to && mpHas(a.mp)) { atk.n = a.aimLoop.from; mpSpend(a.mp, "its breath, going on"); }   // (v0.10.35: kept going while held; v0.10.41: while there is magic)
  // a segmented attack: after each sweep but its last, a press carries it on to the next sweep, else it stops there
  if (a.segments && !atk.ranged) {
    const i = a.hits.findIndex((h) => atk!.n === h[1] + CANCEL_AFTER);
    if (i >= 0 && i < a.hits.length - 1) {
      if (queued) queued = false;
      else return stopAttack(true);
    }
  }
  // ZL + A pressed during it: the leap cuts in once this one's last hit is done (v0.8.3: a press then was lost)
  if (leapQueued && !atk.ranged && atk.n >= lastHitEnd(a) + CANCEL_AFTER) {
    leapQueued = false;
    const li = leapIndex(f);
    if (li >= 0) { attackIndex = li + 1; comboStep = 1; beginAttack(p, attacksOf(f)[li], false); return true; }
  }
  // a chained press: the next attack cuts in once this one's last hit is done
  if (queued && !atk.ranged && comboStep > 0 && atk.n >= lastHitEnd(a) + CANCEL_AFTER) {
    const list = attacksOf(f);
    queued = false;
    if (a.leap && f.leapChain) attackIndex = 0;   // (v0.10.24: a press during a leap gives its first attack after it; v0.10.25: the Wolfos only)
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
    if (atk.n === a.lunge.from && a.leap?.reaim) reaim(L, a.leap);
    const t = (atk.n + 1 - a.lunge.from) / (a.lunge.to - a.lunge.from);
    const want = L.max * (a.lunge.even ? t : 1 - (1 - t) * (1 - t));   // (ease-out: fast, then slowing to a stop; a leap: even)
    let step = Math.max(0, want - L.done);
    if (a.leap?.reaim && atk.n > a.lunge.from) { const h = homeStep(L, a.leap, a.lunge.to - atk.n); if (h !== null) step = h; }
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
      // (v0.10.23: landed behind its mark: turned to it)
      if (a.leap?.behind !== undefined && leapMark) {
        const m = list({ key: leapMark, limit: 1 })[0];
        if (m?.position) { yaw = Math.atan2(m.position.x - L.pos.x, m.position.z - L.pos.z) * 180 / Math.PI; log.info(`bryblee: form ${form}: landed behind ${m.file || m.type}: turned to it`); }
      }
    }
  }
  // (v0.10.9) its effects at their frames: keys on the stand-in, effect actors at its feet
  for (const x of a.rates ?? []) if (atk.n === x.at) {   // (v0.10.31: a ranged one's too)
    try { setAnimRate(p.actor, 0, x.rate); } catch (e) { /* */ }
    for (const sl of f.bodySlots ?? []) { try { setAnimRate(p.actor, sl, x.rate); } catch (e) { /* */ } }   // (v0.10.28: Ganon's legs with his body)
  }
  if (pinOn && !atk.ranged && a.pinHeight) pinTick(p);   // (v0.10.26)
  if (!atk.ranged && a.sink) sinkTick(p, a.sink, atk.n);   // (v0.10.29)
  if (!atk.ranged && a.sinkBone) sinkBoneTick(p, a.sinkBone, atk.n);   // (v0.10.30)
  const fxList = atk.ranged ? rangedOf(f)?.fx : a.fx;
  for (const x of fxList ?? []) if (atk.n === x.at) emitKeys(p.actor, x.keys, `form ${form}: frame ${atk.n}`);
  for (const x of (atk.ranged ? rangedOf(f)?.spawn : a.spawn) ?? []) if (atk.n === x.at) spawnFx(x, link);
  // its sounds: a swing's whoosh just before each hit (the last of three, the big one), the leap's take-off and landing,
  // the charge's dash
  if (!atk.ranged) {
    const lp = a.leap;
    if (lp && atk.n === lp.from) sfx(bank.leap ? "leap" : "jump");
    if (lp && atk.n === lp.to) sfx(bank.slam ? "slam" : "land");
    if (a.lunge && atk.n === a.lunge.from) sfx("dash");
    if (!lp && !a.lunge) a.hits.forEach(([h0], i) => {
      if (atk!.n === Math.max(1, h0 - 5)) sfx(i === a.hits.length - 1 && a.hits.length > 2 && bank.swingbig ? "swingbig" : "swing");
    });
  }
  // its steps in turn, each for its own length
  if (atk.n - atk.stepAt >= a.steps[atk.step][1]) {
    atk.step++; atk.stepAt = atk.n;
    if (atk.step < a.steps.length) { show(p, a.steps[atk.step][0], 3, undefined, true); sidePlay(p, a, atk.step); }
    if (a.steps[atk.step]?.[0] === "SpearAttack_End") sfx("dashend");
  }
  if (atk.ranged) {
    const r = rangedOf(f)!;
    // the ball made in his raised hand and grown from a fifth of its size to the whole, kept there as he moves
    if (r.chargeFrom !== undefined && atk.n >= r.chargeFrom && atk.n < r.fireAt) {
      const grow = 0.2 + 0.8 * (atk.n - r.chargeFrom) / Math.max(1, r.fireAt - r.chargeFrom);
      const off = holdOffset(r, 1.6 * grow), cOff = holdOffset(r, 0);   // (the picture's point; the ball's middle)
      const base = placed ?? p.position;
      const mid = base ? { x: base.x + cOff.x, y: base.y + cOff.y, z: base.z + cOff.z } : null;
      if (!charge) {
        sfx("ballstart"); sfx("ballcharge");
        // (v0.10.12: a shot actor of its own, or the look being tried, made now and held in the hand while it grows:
        // its effects take a moment to load (the energy ball's showed only when asked again 40 frames in), and a
        // ball made at the throw was gone before they showed: v0.10.10 and v0.10.11's seven looks were never seen)
        const lk = r.shotLooks?.length ? r.shotLooks[lookIdx % r.shotLooks.length] : null;
        if (lk) log.info(`bryblee: form ${form}: its ball, look ${(lookIdx % r.shotLooks!.length) + 1} of ${r.shotLooks!.length}: ${lk.note}`);
        let game: GameBall | null = null;
        if (mid && r.carrier) {   // (v0.10.13)
          game = gameBallNew(mid, r.carrier.actor, r.carrier.keys);
          if (game) game.carry = { state: r.carrier.state, off: holdOffset(r, 0), yaw };
          log.info(`bryblee: form ${form}: its ball: a hidden ${r.carrier.actor} holding ${r.carrier.state}, its hand at the ball`);
        } else game = !mid ? null : lk ? gameBallNew(mid, lk.actor, lk.keys) : r.shot ? gameBallNew(mid, r.shot, r.keys) : gameBallNew(mid);
        let ball: any = null, fx: BallFx | null = null;
        if (ballMode() === 1) {
          try { ball = world.billboard(off, { image: "assets/energyball.png", size: 1.6 }); ball.follow(p.actor); }
          catch (e) { log.warn(`bryblee: form ${form}: the energy ball cannot be drawn: ${e}`); }
        } else if (!gameOnly()) fx = ballFxNew(cOff, p.actor);
        charge = { ball, fx, size: grow, game };
      }
      if (mid) { gameBallMove(charge.game, mid); charge.mid = mid; }
      try { charge.ball?.moveTo(off); } catch (e) { /* */ }
      ballFxSet(charge.fx, cOff, 0.25 + 0.75 * grow);
    }
    if (atk.n === r.fireAt) fire(p, link);
  }
  for (const [h0] of a.hits) if (atk.n === h0 - (bladeNow ? SWING_EARLY : 0)) hitKeys.clear();
  if (hurting()) swingHits(p, link);
  atkLogFrame();
  if (!atk.ranged && a.freeze && atk.n === a.freeze.at && a.freeze.frames > 0) {   // (v0.10.10)
    atk.freezeLeft = a.freeze.frames;
    try { setAnimRate(p.actor, 0, a.freeze.rate ?? 0); } catch (e) { /* */ }
    return true;
  }
  atk.n++;
  if (atk.step >= a.steps.length) return stopAttack(false);
  return true;
}
// (v0.10.19) an attack's state on its side slot, step by step; emptied as the attack ends
// (v0.10.26; v0.10.28) An attack's body held at its height. v0.10.26 held the first bone under the root, which on Kotake
// is her broom's (no height in it), and v0.10.27 kept that. Now: the form's bones near the root (the root, its children
// and theirs) read once as it stands (`pinRef`, a few frames after it is made); through the attack each frame, any of
// them the clip has lifted more than 0.15 m from that is set back to its height (its x and z, and its turn, the clip's)
let pinOn = false, pinLogs = 0;
const pinRef = new Map<string, { name: string; y: number }[]>();
function pinLearn(p: any) {
  if (pinRef.has(form!)) return;
  let bones: any[] | null = null;
  try { bones = pose(p.actor); } catch (e) { /* */ }
  if (!bones?.length) return;
  const depth = (i: number) => { let n = 0; for (let k = i; k >= 0 && n < 9; n++) k = bones![k]?.parent ?? -1; return n; };
  const near = bones.filter((b: any) => b.name && b.translation && depth(b.index) <= 3)
    .map((b: any) => ({ name: b.name, y: b.translation.y }));
  pinRef.set(form!, near);
  if (pinLogs++ < 10) log.info(`bryblee: form ${form}: its bones near the root, as it stands: ${near.map((b) => `${b.name} ${b.y.toFixed(2)}`).join(", ")}`);
}
function pinStart(p: any) { pinOn = !!pinRef.get(form!)?.length; if (!pinOn && pinLogs++ < 10) log.warn(`bryblee: form ${form}: no bones read to hold its height by`); }
let pinSeen = new Set<string>();
function pinTick(p: any) {
  const ref = pinRef.get(form!);
  if (!pinOn || !ref) return;
  let bones: any[] | null = null;
  try { bones = pose(p.actor); } catch (e) { return; }
  if (!bones) return;
  const by = new Map(bones.map((b: any) => [b.name, b]));
  for (const r of ref) {
    const b: any = by.get(r.name);
    if (!b?.translation || Math.abs(b.translation.y - r.y) < 0.15) continue;
    try { poseBone(p.actor, { bone: r.name, mode: "set", translation: { x: b.translation.x, y: r.y, z: b.translation.z } }); } catch (e) { /* */ }
    if (!pinSeen.has(r.name) && pinLogs++ < 30) { pinSeen.add(r.name); log.info(`bryblee: form ${form}: ${r.name} lifted ${(b.translation.y - r.y).toFixed(2)} m by its clip: held at its height`); }
  }
}
let sinkOn = false;
function sinkTick(p: any, pts: [number, number][], n: number) {
  let v = pts[pts.length - 1][1];
  for (let i = 0; i < pts.length - 1; i++) {
    const [a0, v0] = pts[i], [a1, v1] = pts[i + 1];
    if (n >= a0 && n <= a1) { const u = (n - a0) / Math.max(1, a1 - a0); v = v0 + (v1 - v0) * (u * u * (3 - 2 * u)); break; }
    if (n < a0) { v = v0; break; }
  }
  try { poseBone(p.actor, { index: 0, mode: "add", translation: { x: 0, y: -v, z: 0 } }); sinkOn = true; } catch (e) { /* */ }
}
function curve(pts: [number, number][], n: number): number {
  let v = pts[pts.length - 1][1];
  for (let i = 0; i < pts.length - 1; i++) {
    const [a0, v0] = pts[i], [a1, v1] = pts[i + 1];
    if (n < a0) { v = v0; break; }
    if (n <= a1) { const u = (n - a0) / Math.max(1, a1 - a0); v = v0 + (v1 - v0) * (u * u * (3 - 2 * u)); break; }
  }
  return v;
}
let sinkLogs = 0;
function sinkBoneTick(p: any, sb: { bone: string; to: number; w: [number, number][] }, n: number) {
  let bones: any[] | null = null;
  try { bones = pose(p.actor); } catch (e) { return; }
  const b = bones?.find((x: any) => x.name === sb.bone);
  if (!b?.translation) { if (sinkLogs++ < 5) log.warn(`bryblee: form ${form}: no ${sb.bone} to draw it down by`); return; }
  const down = Math.max(0, b.translation.y - sb.to) * curve(sb.w, n);
  try { poseBone(p.actor, { index: 0, mode: "add", translation: { x: 0, y: -down, z: 0 } }); sinkOn = true; } catch (e) { /* */ }
  if (sinkLogs < 40 && n % 20 === 0) { sinkLogs++; log.info(`bryblee: form ${form}: attack frame ${n}: ${sb.bone} ${b.translation.y.toFixed(2)} m over its root, drawn ${down.toFixed(2)} m down`); }
}
function pinEnd() {
  if (sinkOn) { sinkOn = false; const pp = puppetInfo(); if (pp) { try { clearPose(pp.actor); } catch (e) { /* */ } } }
  if (!pinOn) return;
  pinOn = false;
  const pp = puppetInfo();
  if (pp) { try { clearPose(pp.actor); } catch (e) { /* */ } }
}
function sidePlay(p: any, a: Attack, i: number) {
  const n = a.side?.steps[i];
  if (!a.side || !n) return;
  try { play(p.actor, a.side.slot, n, { blend: 3 }); } catch (e) { log.warn(`bryblee: form ${form}: slot ${a.side.slot} ${n}: ${e}`); }
}
// The attack over (played through, or `early`: stopped after a sweep, its rest cut): the combo with it
function stopAttack(early: boolean): boolean {
  atkLogEnd();
  pinEnd();
  const pp = puppetInfo();
  if (atk?.a.side && pp) { try { stopAnimation(pp.actor, atk.a.side.slot, { blend: 6 }); } catch (e) { /* */ } }
  if (carried()) groundTrail.length = 0;   // (v0.9.16: its points are from before the attack carried him away)
  atk = null;
  dropCharge();
  aimEnd();   // (v0.10.31)
  lastAttackEnd = frame;
  queued = false; comboStep = 0;
  role = null;   // (the role's state played again: from a cut attack, cross-faded)
  if (early) log.info(`bryblee: form ${form}: the combo stopped after a swing (no press)`);
  formSpeed();
  return false;
}

// ---- once a frame, in play ----------------------------------------------------------------------------------------
// `maskWorn`: the Bryblee mask is on; `chosen`: the Soul chosen in Quick Select, or null.
export function tick(maskWorn: boolean, chosen: string | null) {
  frame++;
  const b0 = pad.state().buttons;
  const b = form && FORMS[form]?.noZL ? { ...b0, zl: false } : b0;   // (v0.10.22: ZL not the form's)
  if (form && FORMS[form].moveRateZL !== undefined && !!b.zl !== zlNow) { zlNow = !!b.zl; if (!atk) formSpeed(); }   // (v0.10.24)
  const zr = b.zr && !lastZR, yPress = b.y && !lastY, bPress = b.b && !lastB;
  lastZR = b.zr; lastY = b.y; lastB = b.b;
  zrDown = !!b.zr; zlDown = !!b.zl;
  const aPress = b.a && !lastA;
  lastA = b.a;
  if (aHold && !b.a) aHold = false;
  if (holdUntilUp && !b.y && !b.b) holdUntilUp = false;
  if (!form && !holdUntilUp && padSub) padHold(false);   // (the controller the game's own again)

  if (!form) {
    mpWatchTick();   // (v0.10.41)
    if (zr && maskWorn && chosen && FORMS[chosen]) void start(chosen);
    return;
  }
  mpWatch = null;
  const upNow = !!b.dpadUp, upPress = upNow && !lastUp;
  lastUp = upNow;
  if (maskLowered && upPress) return end("D-pad up");   // (the mask taken off for good: it is already off in the game)
  if (!maskWorn && !maskLowered) return end("the mask came off");
  if (chosen !== form) return end(chosen ? `${chosen} chosen` : "no Soul chosen");
  if (bPress && frame - letGoAt > 12) return end("B");
  // (v0.9.18: Link's life gone: the form ends before the game's defeat, so its sounds stop and the game's own death
  // camera finds Link; two hearts taken as the form: turned back, the Soul resting)
  const lifeNow = flags.get("PlayerStatus.Life");
  if (typeof lifeNow === "number" && lifeNow <= 0) return end("Link fell");
  if (wornOut) {
    const soul = form;
    restUntil.set(soul, Date.now() + REST_MS); restShown.delete(soul); restIcon(soul, true); restSave(true);
    end(`two hearts taken: ${soul} rests five minutes`);
    restTick();
    return;
  }

  const p = puppetInfo();
  const link = linkInfo();
  if (!p) return end("the stand-in is gone");
  if (detected && frame % 30 === 0 && FORMS[form].attacks.some((x) => x.pinHeight)) pinLearn(p);   // (v0.10.28)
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
      // (v0.10.1: its slots as the game has them, and its layers: states on slots of their own)
      try {
        const sl = animation(p.actor) ?? [];
        log.info(`bryblee: form ${form}: ${sl.length} animation slots: ${sl.map((x: any, i: number) => `${i} ${x?.name ?? "empty"}`).join(", ")}`);
      } catch (e) { /* */ }
      for (const [sl, st] of FORMS[form].layers ?? []) {
        try { play(p.actor, sl, st, { blend: 0 }); log.info(`bryblee: form ${form}: slot ${sl}: ${st}`); }
        catch (e) { log.warn(`bryblee: form ${form}: slot ${sl}: ${st}: ${e}`); }
      }
    }
  }
  if (pending) { const q = pending; pending = null; show(p, q.n, q.blend, q.rate); }
  if (!link || !link.position) return;
  if (frame % 30 === 0) {   // (the game may show him again, and draw an item he takes out)
    if (link.visible) setVisible(link.actor, false);
    for (const a of list({ near: { position: link.position, within: 1.5 }, limit: 32 }))
      if (/^(Weapon_|Armor_)/.test(a.file) && a.visible && setVisible(a.actor, false)) hidden.push(a.key);
  }

  // the way it faces: what Link targets while ZL is held (he faces it), else the way he moves, kept while he stands
  const v = link.velocity, speed = v ? Math.hypot(v.x, v.z) : 0;
  const before = yaw;
  if (form && FORMS[form].tank && !atk && !b.zl) {   // (v0.10.30: the stick turns it; right turns it right)
    const sx = pad.state().left?.x ?? 0;
    if (Math.abs(sx) > 0.2) yaw -= sx * FORMS[form].tank!.turn;
  }
  // ZL: the creature locks on itself (Link's own lock-on is not seen while he is hidden): the nearest enemy within 15 m,
  // the one in front first, kept while ZL is held and it lives; it faces it, walking or standing. No enemy: Link's facing.
  if (b.zl) {
    let t = zlTarget ? list({ key: zlTarget, limit: 1 })[0] : null;
    if (t && inSight(link, t) === false) { log.info(`bryblee: form ${form}: ZL let go of ${t.file || t.type}: out of sight`); t = null; zlTarget = null; }
    if (!t || !isEnemy(t)) { t = pickTarget(link); zlTarget = t?.key ?? null; if (t) log.info(`bryblee: form ${form}: ZL on ${t.file || t.type}`); }
    // the game's own lock-on, as Navi shows it: she flies to the enemy it holds (Longshot 4.1 does not give its target);
    // the enemy nearest her is the mark when it is not ours (v0.8.3 took the nearest in front: two Wolfos, the wrong one)
    if (frame % 6 === 0) { const g = naviTarget(link); if (g && g.key !== zlTarget) { t = g; zlTarget = g.key; log.info(`bryblee: form ${form}: ZL on ${g.file || g.type} (the game's lock-on, by Navi)`); } }
    const flying = !!(atk && !atk.ranged && atk.a.leap?.behind !== undefined && atk.n < atk.a.leap.to);   // (v0.10.23: held over its mark)
    if (flying) { /* (its facing held until it lands behind) */ }
    else if (t && link.position) yaw = Math.atan2(t.position.x - link.position.x, t.position.z - link.position.z) * 180 / Math.PI;
    else if (link.rotation) yaw = link.rotation.yaw;
  } else {
    zlTarget = null;
    // (v0.10.29: a flier's facing held 30 frames after its attack: its lunge left Link drifting, and it turned to his drift)
    if (v && speed > 0.3 && !atk && !hop && frame - lastHopEnd > 10 && !(FORMS[form!]?.float && frame - lastAttackEnd < 30)) yaw = Math.atan2(v.x, v.z) * 180 / Math.PI;   // (and through a hop: it hops sideways or back)   // (kept through an attack: a lunge's moves turned it)
  }
  wallWatch(link);
  grabWatch(link);
  // a climb undone (not in a carried attack, which places Link itself): the fallback, if one begins all the same
  const vaulting = vaultTick(link);   // (v0.10.32)
  if (!vaulting && !carried() && link.position) {
    let now: string | null = null;
    try { now = animation(link.actor)?.[0]?.name ?? null; } catch (e) { /* */ }
    if (now && CLIMB.test(now) && FORMS[form].float && !atk) vaultTry(link, forward(), 0.6);   // (v0.10.32: a flier goes over)
    if (now && CLIMB.test(now)) {
      // (moving him did not end a climb: v0.7.1 put him back 49 times while he climbed on, and put a floating or
      // lunging creature back where it began. He lets go himself: B, the game's let-go, let through and pressed;
      // meanwhile he is held at the foot of the wall, so the creature never climbs (v0.7.3 let it start up the wall))
      if (!glide) {
        // (v0.9.16: the trail's point only when it is under a second old and within 3 m; else where he is, a step back.
        // The trail is not kept through a carried attack: after a spear charge into a slope its newest point was where
        // the charge began, and Link was put back there, a teleport)
        if (!climbHold) {
          const g = groundTrail[0], at = link.position, fw = forward();
          const fresh = g && frame - g.f < 60 && Math.hypot(g.x - at.x, g.z - at.z) < 3;
          climbHold = fresh ? { x: g.x, y: g.y, z: g.z } : { x: at.x - fw.x * 0.8, y: at.y, z: at.z - fw.z * 0.8 };
        }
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
    // (v0.9.16: Link's own body carried below the creature by its float, as when it is not attacking: an attack that
    // ends at the float's height (Phantom Ganon's 0.8 m) leaves him on the ground, not 0.8 m up for a frame with the
    // creature drawn 0.8 m above that, a hop)
    const drop = Math.min(hover(), FORMS[form].float?.lift ?? 0);
    try { setPosition(link.actor, drop > 0 ? { x: body.x, y: body.y - drop, z: body.z } : body); } catch (e) { /* */ }
    carryUntil = frame + 30;
  }
  if (frame <= carryUntil || floatHeld || climbHold) { try { resetAirPeak(); } catch (e) { /* */ } }   // (no fall damage from a carry's or float's height)
  if (body) {
    const lift = !carried() ? FORMS[form].float?.lift ?? 0 : 0;   // (a flier drawn floating; a carried attack sets its own height)
    placedLift = lift;
    placed = lift ? { x: body.x, y: body.y + lift, z: body.z } : body;
    setPosition(p.actor, placed);
  }
  let spinOff = 0;   // (v0.10.19: an attack's spin, eased in and out)
  spinNow = 0;
  const sp = atk && !atk.ranged ? atk.a.spin : undefined;
  if (sp && atk!.n >= sp.from) { const u = Math.min(1, (atk!.n - sp.from) / Math.max(1, sp.to - sp.from)); spinOff = sp.degrees * (u * u * (3 - 2 * u)); }
  spinNow = spinOff;
  setRotation(p.actor, { yaw: yaw + spinOff + (FORMS[form].yawOffset ?? 0), pitch: 0, roll: 0 });
  if (FORMS[form].float) naviFloatTick(link, placedLift);   // (v0.10.5: Navi up with a flier)
  invincibleTick();   // (v0.10.8: a flier high up cannot be hit)
  bladePrev = bladeNow; bladeNow = bladeWorld(p); tipSpeed = tipSpeedNow(); if (tipSpeed >= SWING_SPEED) tipHot = frame;
  hitAreaTick(p);

  const f = FORMS[form];
  viewTick();
  if (frame % 30 === 0) linkSounds(true);   // (the setting changed while transformed)
  const grounded = link.onGround !== false;
  const airBefore = airFrames;
  airFrames = grounded ? 0 : airFrames + 1;
  // (its jump and landing: Link's own, as he leaves the ground going up and comes down after a while; not a form that
  // floats, not in an attack (a leap has its own), a hop its own take-off)
  if (!f.float && !atk) {
    if (airFrames === 3 && (v?.y ?? 0) > 1.5 && !hop) sfx("jump");
    if (grounded && airBefore > 10) sfx("land");
  }
  const rising = !grounded && (v?.y ?? 0) > 1.5;   // (X: Link's own jump, seen as he leaves the ground going up)
  guardFrames = b.zl && speed < 0.3 ? guardFrames + 1 : 0;
  flyShot(link);
  lingerTick();

  // Link hit: the creature's flinch (any melee attack under way stops), and its red flash, a frame at a time
  if (hurtPending) {
    hurtPending = false;
    sfx("hurt");
    flash();   // (v0.9.21: the game's own red, as its enemies flash)
    // (a leap goes on through a hit, as the real ones' do: v0.8.2 lost a leap to a Wolfos's bite in its crouch)
    if (f.hurt && !(atk && (atk.ranged || atk.a.leap))) { atk = null; queued = false; comboStep = 0; beginAttack(p, { steps: [f.hurt], hits: [] }, false); }
  }
  flashTick(p);
  if (f.mimicLink) { mimicTick(p, link); return; }   // (v0.10.1: Dark Link: Link's own moves, in his body)
  // (v0.10.16: a hop under way plays to its end: no attack, leap or new hop starts in it (a leap or a Y cut the flip))
  if (hop && !atk && hopTick(p, f, grounded, v)) return;

  // attacks: Y the next of the creature's attacks (a press during one queues the next), ZR its ranged attack
  // A press during an attack chains the next one when it comes before CHAIN_GRACE frames after the attack's last hit;
  // one press is kept, more are dropped, as Link's are: mashing Y gives the combo once, not a swing a press
  if (yPress && atk && !atk.ranged && comboStep > 0 && atk.n <= segEnd(atk.a, atk.n) + CHAIN_GRACE) queued = true;
  // ZL + A, Link's jump attack (v0.8.1): the form's own leap at what ZL holds, whether his sword is out or not; the A
  // is kept from the game while held, so Link never slashes, rolls or hops. With the stick sideways or back it is still
  // the game's (Link's side hop, back flip). A form with no leap: A is Link's as before
  const li = leapIndex(f);
  // (every A that is not a leap, and why: what the v0.8.3 test's missing leaps were)
  if (aPress && aLogs < 40) {
    const why = !b.zl ? "A without ZL: Link's own sprint or roll" : li < 0 ? "ZL + A: this form has no leap"
      : !leapStick(pad.state()) ? "ZL + A with the stick sideways or back: Link's side hop or back flip" : "";
    if (why) { aLogs++; log.info(`bryblee: form ${form}: ${why}`); }
  }
  if (aPress && b.zl && f.hops && !leapStick(pad.state()) && !atk) hopArmed = frame + 10;   // (Link's side hop or back flip)
  if (aPress && (b.zl || f.tank) && li >= 0 && (f.tank ? (pad.state().left?.y ?? 0) > 0.5 : leapStick(pad.state()))) {
    aHold = true;
    if (!atk) {
      attackIndex = li + 1; comboStep = 1;
      if (leapLogs < 20) log.info(`bryblee: form ${form}: ZL + A: its leap`);
      beginAttack(p, attacksOf(f)[li], false);
    } else if (!atk.ranged) {
      leapQueued = true;
      if (leapLogs < 20) log.info(`bryblee: form ${form}: ZL + A during an attack: its leap follows it`);
    }
  }
  if (!atk && leapQueued) {   // (an attack that stopped before its last hit was done)
    leapQueued = false;
    if (li >= 0) { attackIndex = li + 1; comboStep = 1; beginAttack(p, attacksOf(f)[li], false); }
  }
  if (!atk) {
    if (yPress && attacksOf(f).length && !f.tank) {
      const list = attacksOf(f);
      attackIndex = 0;   // (a press with no attack under way starts the combo from its first attack, as Link's CutS1)
      comboStep = 1;
      beginAttack(p, list[attackIndex++], false);
    }
    else if (zr && f.zrAttack && mpHas(f.zrAttack.mp)) {   // (v0.10.19: a breath; v0.10.41: its magic)
      comboStep = 0;
      mpSpend(f.zrAttack.mp, "its breath");
      beginAttack(p, f.zrAttack, false);
      if (f.aim) aimStart(p, link, f, true);   // (v0.10.35: aimed while it breathes)
    }
    else if (zr && rangedOf(f) && !shot && mpHas((f.rangedCycle?.length ? f.rangedCycle[(rangedIdx + 1) % f.rangedCycle.length] : rangedOf(f))?.mp)) {
      if (f.rangedCycle?.length) rangedIdx = (rangedIdx + 1) % f.rangedCycle.length;   // (v0.10.4: the other hand)
      if (f.aim && !f.aim.draw) aimStart(p, link, f);   // (v0.10.33: aiming first, idle; the throw when ZR is let go)
      else {
        beginAttack(p, { steps: rangedOf(f)!.steps, hits: [], rates: rangedOf(f)!.rates }, true);
        if (f.aim) aimStart(p, link, f, true);   // (v0.10.35: drawn at once, held while ZR is held)
      }
    }
  }
  if (aim?.pre && !zrDown && !atk) aimRelease(p);   // (v0.10.33)
  if (frame % 15 === 0) damageRulesTick();   // (v0.10.40)
  if (aim) aimTick(p, link);   // (v0.10.31)
  else if (!atk && frame % 20 === 0 && FORMS[form].aim) idleBoneSample(p);   // (v0.10.37)
  if (attackTick(p, link)) return;
  if (hopTick(p, f, grounded, v)) return;

  // turning on the spot: how fast (smoothed), held 12 frames after it slows, so a target circling it keeps its feet going
  const dyaw = ((yaw - before + 540) % 360) - 180;
  turnSm = turnSm * 0.8 + dyaw * 0.2;
  if (speed < 0.3 && Math.abs(turnSm) > 0.5) trackHold = 12; else if (trackHold > 0) trackHold--;
  // (v0.10.17) which way Link moves against the way it faces (0 ahead, -90 left, +90 right, 180 back, as its hops' angles):
  // with ZL held it faces its mark and he can back away or circle; its walk's DirectionAngle blends that way (the Gerudo
  // thief's Walk_F/_FL/_L/_BL/_B/_BR/_R/_FR); v0.10.16 played its run ahead while he backed off
  moveRel = 0;
  if (v && speed > 0.3) {
    const r = yaw * Math.PI / 180, fw = v.x * Math.sin(r) + v.z * Math.cos(r), lf = v.x * Math.cos(r) - v.z * Math.sin(r);
    moveRel = Math.atan2(-lf, fw) * 180 / Math.PI;
    if ((f.faceMove && Math.abs(moveRel) > 60) || (f.faceBack && Math.abs(moveRel) >= 130)) { yaw = Math.atan2(v.x, v.z) * 180 / Math.PI; moveRel = 0; }   // (v0.10.20)
  }
  let want: Role;
  if (f.jumps && (rising || (role === "jump" && !grounded))) want = "jump";
  else if (airFrames > 12 && (v?.y ?? 0) < -2) want = "air";   // (falling for real, not a slope's flicker)
  else if (f.track && trackHold > 0 && speed < 0.3) want = "track";
  else if (guardFrames > 0 && f.blocks) want = "guard";   // (a form with no block only tracks: v0.9.17)
  else if (speed < 0.3) {
    let turn = Math.abs(((yaw - before + 540) % 360) - 180);
    want = turn > 25 ? "turn" : "idle";
  } else want = speed < 3 || Math.abs(moveRel) > 60 ? "walk" : "run";   // (v0.10.17: back or sideways, its walk's blend)
  if (want === "turn" && role === "idle") want = "idle";   // (a turn on the spot: the idle stays, the creature turns)
  if (want !== role) { showRole(p, want); dirSector = "F"; dirWant = "F"; }
  else if ((want === "walk" || want === "run") && dirTick(p, f)) { /* (v0.10.20: its walk that way) */ }
  else if (want === "guard" && braceNow) {   // (a blocked hit: the brace again, then the guard's idle)
    braceNow = false;
    const q = f.roles.guard.slice().reverse().find((x) => playable(x)) ?? f.roles.guard[0];
    show(p, q, 4, undefined, true); guardIdled = false;
  }
  else if (want === "guard" && f.guardHold !== undefined && !guardIdled && frame - shownAt >= f.guardHold) {
    guardIdled = true;
    if (f.guardIdle && playable(f.guardIdle)) show(p, f.guardIdle, 12);   // (its idle's weight shift, the shield up)
    else { try { setAnimRate(p.actor, 0, 0); } catch (e) { /* */ } }     // (the guard braced and held while ZL is)
  }
  else if (want === "guard" && f.guardHold === undefined && frame % 20 === 0) showRole(p, want);
  else if (want === "idle" && idleCycleOn(f)) {   // (the idle cycle: the next pose when this one's time is up)
    const c = f.idleCycle!;
    if (frame - idleAt >= c[idleIndex % c.length][1]) {
      idleIndex = (idleIndex + 1) % c.length; idleAt = frame;
      show(p, c[idleIndex][0], 15, undefined, true);
    }
  }
  else if ((want === "walk" || want === "run") && f.moveCycle?.length && fullPlay) {   // (v0.10.4: the move cycle)
    const c = f.moveCycle;
    if (frame - moveAt >= c[moveIndex % c.length][1]) {
      moveIndex = (moveIndex + 1) % c.length; moveAt = frame;
      show(p, c[moveIndex][0], 12, want === "run" ? f.rates?.run : undefined, c.length === 1);
    }
  }
  else if (frame % 10 === 0 && frame - shownAt >= 10) keepAlive(p, want);   // (a state that ended: played again)
  if (f.ram && (want === "walk" || want === "run")) ramTick(link, f);
  pickupTick(link, f);   // (v0.10.20)   // (v0.10.1: the Moblin's charge into what it faces)
  // its footsteps, by the distance it walks (with its rattle now and then)
  const stride = STRIDE[form];
  if (stride && grounded && (want === "walk" || want === "run" || want === "track")) {
    stepDist += Math.max(speed, want === "track" ? 1.5 : 0) / 60;
    const running = want === "run";
    if (stepDist >= (running ? stride.run : stride.walk)) {
      stepDist = 0;
      sfx(running && bank.run ? "run" : "step", { volume: running ? 1.0 : 0.8 });
      if (bank.rattle && Math.random() < 0.4) sfx("rattle", { volume: 0.6 });
    }
  } else stepDist = 0.5 * (stride?.walk ?? 0);   // (the first step soon after it sets off)
  // the locomotion blend's inputs: straight ahead at Link's speed
  if (frame % 5 === 0 && (want === "walk" || want === "run")) {
    const rr = moveRel * Math.PI / 180;
    const altNow = dirSector !== "F" ? f.dirWalk?.[dirSector as "L" | "R" | "B"] : undefined;   // (v0.10.20)
    const angNow = altNow ? altNow[1] : Math.round(f.dirFlip ? -moveRel : moveRel);   // (v0.10.21)
    setAnimVar(p.actor, "DirectionAngle", angNow);
    setAnimVar(p.actor, "ChangeWalkAnimDirectionAngle", angNow);
    setAnimVar(p.actor, "SideSpeed", speed * Math.sin(rr));
    setAnimVar(p.actor, "ForwardSpeed", speed * Math.cos(rr));
    setAnimVar(p.actor, "MoveSpeed", speed);
    setAnimVar(p.actor, "DesiredSpeed", speed);   // (v0.10.1: Ganon's walk reads this)
    // (its walk's pace: Link's speed over its own walk speed, so its steps match how fast it goes; v0.8.1 played it at
    // full pace however slowly Link walked)
    // (v0.10.19: its walk or run clip itself paced to Link's speed over that clip's own speed, so its feet keep up with
    // the ground (the thief's and the Dodongo's slid); the graph's own pace variable then left at 1)
    const nat = !f.float && !f.moveCycle?.length ? (showing === f.roles.run[0] && showing !== f.roles.walk[0] ? f.runSpeed : f.walkSpeed) : undefined;
    if (nat) {
      const pr = Math.min(2.5, Math.max(0.4, (speed / nat) * (f.paceScale ?? 1)));
      try { setAnimRate(p.actor, 0, pr); } catch (e) { /* */ }
      for (const sl of f.bodySlots ?? []) { try { setAnimRate(p.actor, sl, pr); } catch (e) { /* */ } }   // (v0.10.24: Ganon's legs with his body)
      setAnimVar(p.actor, "MoveSpeedRate", 1);
      if (paceLogs++ < 12 && frame % 60 === 0) log.info(`bryblee: form ${form}: ${showing} paced ${pr.toFixed(2)}x (Link ${speed.toFixed(1)} m/s over its ${nat} m/s)`);
    } else
    setAnimVar(p.actor, "MoveSpeedRate", want === "walk" && f.walkSpeed ? Math.min(Math.abs(moveRel) > 60 ? 2 : 1.2, Math.max(0.3, speed / f.walkSpeed)) : 1);
  }
  // turning on the spot: its steps to the side it turns to (+ left; TRACK_SIGN flips it should the graph count the other
  // way), as fast as it turns: 2 degrees a frame full pace
  if (frame % 3 === 0 && want === "track" && f.track) {
    const side = Math.sign(turnSm) * TRACK_SIGN, pace = Math.min(1.2, Math.max(0.4, Math.abs(turnSm) / 2));
    try {
      setAnimVar(p.actor, "DirectionAngle", side * f.track.angle);
      setAnimVar(p.actor, "ForwardSpeed", 0);
      setAnimVar(p.actor, "SideSpeed", side * pace * (f.walkSpeed ?? 3));
      setAnimVar(p.actor, "MoveSpeed", pace * (f.walkSpeed ?? 3));
      setAnimVar(p.actor, "MoveSpeedRate", pace);
    } catch (e) { /* (a variable its graph does not have) */ }
  }
}
const TRACK_SIGN = 1;
// (v0.10.21) A flame: Twinrova's fire ball's look (Bryblee_TwinrovaFire, 魔法弾: the fire that has shown in the game) made
// every `every` frames from `from` to `to`, each further ahead than the last (from `near` to `far` metres, again and
// again), `up` from its feet, kept 24 frames: a stream from its mouth
function flameJet(from: number, to: number, every: number, near: number, far: number, up: number): SpawnAt[] {
  const out: SpawnAt[] = [];
  const steps = Math.max(2, Math.round((far - near) / 0.7) + 1);
  for (let t = from, i = 0; t <= to; t += every, i++)
    out.push({ at: t, actor: "Bryblee_TwinrovaFire", keys: ["\u9b54\u6cd5\u5f3e"], linger: 24, emitAt: [3, 12],
               ahead: near + (i % steps) * (far - near) / (steps - 1), up });
  return out;
}

// (v0.10.20) Walking: the way against the facing in four (ahead, left, right, back), a change taken once it has held 6
// frames. Its walk played again from the start that way (a graph that picks its clip by DirectionAngle as the state
// begins: the Skull Kid's Walk_F/_L/_R/_B, its ChangeWalkAnimDirectionAngle too), or its own state for that way
function dirTick(p: any, f: Form): boolean {
  const a = Math.abs(moveRel), sec = a <= 50 ? "F" : a >= 130 ? "B" : moveRel < 0 ? "L" : "R";
  if (sec !== dirWant) { dirWant = sec; dirSince = frame; }
  if (dirWant === dirSector || frame - dirSince < 6) return false;
  dirSector = dirWant;
  const alt = dirSector !== "F" ? f.dirWalk?.[dirSector as "L" | "R" | "B"] : undefined;
  const ang = alt ? alt[1] : Math.round(f.dirFlip ? -moveRel : moveRel);
  try { setAnimVar(p.actor, "DirectionAngle", ang); setAnimVar(p.actor, "ChangeWalkAnimDirectionAngle", ang); } catch (e) { /* */ }
  const n = alt ? alt[0] : (dirSector === "F" ? (role === "run" ? f.roles.run : f.roles.walk) : f.roles.walk).find((x) => playable(x));
  if (n) show(p, n, 6, undefined, true);
  if (dirLogs++ < 20) log.info(`bryblee: form ${form}: walking ${({ F: "ahead", L: "left", R: "right", B: "back" } as any)[dirSector]} (${Math.round(moveRel)} degrees): ${n} (DirectionAngle ${ang})`);
  return true;
}
let dirLogs = 0;
// (v0.10.20) A big body: hearts, rupees and the like within `pickup` metres of Link drawn onto him, so the game gives them
// (he is at its middle, and its legs walk over them)
const PICKUP = /^Obj_(Heart|Rupee|Arrow|Magic|DekuNut|DekuSeed|DekuStick|Fairy)/;
let pickupLogs = 0;
function pickupTick(link: any, f: Form) {
  if (!f.pickup || frame % 4 !== 0 || !link?.position) return;
  for (const a of list({ near: { position: link.position, within: f.pickup }, limit: 16 })) {
    if (!a.position || !PICKUP.test(a.file || "")) continue;
    if (Math.hypot(a.position.x - link.position.x, a.position.z - link.position.z) < 0.4) continue;
    try { setPosition(a.actor, { x: link.position.x, y: link.position.y + 0.3, z: link.position.z }); } catch (e) { /* */ }
    if (pickupLogs++ < 20) log.info(`bryblee: form ${form}: ${a.file} drawn in to Link`);
  }
}

// ---- Link's hops (v0.9.2) -----------------------------------------------------------------------------------------
// Armed by ZL + A with the stick sideways or back; it begins the frame Link leaves the ground: sideways (left is +x
// turned with the creature's facing) its side hop that way, back its back hop. Its air steps paced to Link's last hop
// that way (rate 0.8 to 1.8), its landing as he comes down, then the roles again. An attack (or a hit) ends it
function hopTick(p: any, f: Form, grounded: boolean, v: any): boolean {
  if (atk) { hop = null; hopArmed = 0; return false; }
  if (hop && hop.landAt && !grounded && frame - hop.landAt > 2) hop = null;   // (off the ground again: a hop after a hop)
  if (hop && !hop.landAt && frame - hop.at > 90) { hop = null; role = null; return false; }   // (a fall: the air role)
  if (!hop) {
    if (!f.hops || !hopArmed || frame > hopArmed || grounded || !v) return false;
    hopArmed = 0;
    const r = yaw * Math.PI / 180;
    const fwd = v.x * Math.sin(r) + v.z * Math.cos(r), left = v.x * Math.cos(r) - v.z * Math.sin(r);
    const dir = Math.abs(left) > Math.abs(fwd) ? (left > 0 ? "left" : "right") : fwd < 0 ? "back" : null;
    const h = dir ? f.hops[dir] : undefined;
    if (!dir || !h || !playable(h.air[0][0])) return false;
    const len = h.air.reduce((t, x) => t + x[1], 0);
    const rate = h.rate ?? Math.min(1.8, Math.max(0.8, len / hopAir[dir]));
    hop = { dir, h, at: frame, step: 0, stepAt: frame, landAt: 0, rate };
    try { setAnimVar(p.actor, "DirectionAngle", h.angle); } catch (e) { /* */ }
    show(p, h.air[0][0], 3, rate, true);
    sfx("hop");
    role = null;
    if (hopLogs++ < 30) log.info(`bryblee: form ${form}: Link's ${dir} hop: ${h.air.map((x) => x[0]).join(">")}${h.land ? ">" + h.land[0] : ""} ` +
                                 `(DirectionAngle ${h.angle}, rate ${rate.toFixed(2)}; sideways ${left.toFixed(1)}, ahead ${fwd.toFixed(1)} m/s)`);
    return true;
  }
  if (!hop.landAt) {
    const airLen = hop.h.air.reduce((t, x) => t + x[1], 0) / hop.rate + (hop.h.whole ? HOP_SETTLE : 0);
    const inAir = !grounded || frame - hop.at < 3;
    if (!inAir && hop.h.whole && frame - hop.at < airLen) {   // (v0.10.14: Link down, its flip still going)
      if (!hop.down) {
        hop.down = true; hopAir[hop.dir] = Math.max(8, frame - hop.at);
        if (hopLogs < 60) { hopLogs++; log.info(`bryblee: form ${form}: down after ${frame - hop.at} frames in the air; its ${hop.dir} hop plays on (${Math.round(airLen)} frames)`); }
      }
    }
    if (inAir || (hop.h.whole && frame - hop.at < airLen)) {   // (in the air; his first frame or two may still read as on the ground)
      const cur = hop.h.air[hop.step];
      if (hop.step < hop.h.air.length - 1 && (frame - hop.stepAt) * hop.rate >= cur[1]) {
        hop.step++; hop.stepAt = frame;
        show(p, hop.h.air[hop.step][0], 3, hop.rate);
      }
      return true;
    }
    const t = frame - hop.at;
    if (!hop.down) hopAir[hop.dir] = Math.max(8, t);
    if (!hop.down && hopLogs < 60) { hopLogs++; log.info(`bryblee: form ${form}: down after ${t} frames in the air (its next ${hop.dir} hop paced to it)`); }
    if (!hop.h.land) { hop = null; role = null; lastHopEnd = frame; return false; }
    hop.landAt = frame;
    try { setAnimVar(p.actor, "DirectionAngle", hop.h.angle); } catch (e) { /* */ }
    show(p, hop.h.land[0], 3);
    return true;
  }
  if (frame - hop.landAt < hop.h.land![1]) return true;
  hop = null; role = null; lastHopEnd = frame;
  return false;
}

// ---- study --------------------------------------------------------------------------------------------------------
// A real creature spawned in front of Link, its own animation plays logged, then taken away: what the forms are tuned from
let study: { key: string; until: number; lines: number; type: string; last?: any; made: boolean; fxN?: number; nextFx?: number } | null = null;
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
    // every 15 frames, and every frame while it jumps (a leap's length and height, v0.8.0): its height (y, and above
    // Link), how far it went since the line before, how far from Link, its state
    // (a ball, v0.9.11: each key of its effect link emitted on it in turn, one each 3 seconds, logged: what shows
    // names its key)
    if (/Ball/.test(study.type) && emitFx && frame >= (study.nextFx ?? 0) && (study.fxN ?? 0) < PG_BALL_KEYS.length) {
      const i = study.fxN ?? 0;
      emitKeys(it.actor, [PG_BALL_KEYS[i]], `study ${study.type}: key ${i + 1} of ${PG_BALL_KEYS.length}`);
      study.fxN = i + 1; study.nextFx = frame + 180;
    }
    let st = "?";
    try { st = animation(it.actor)?.[0]?.name ?? "empty"; } catch (e) { /* */ }
    if ((frame % 15 === 0 || /Jump/.test(st)) && it.position && study.lines < 1500) {
      const l = linkInfo(), was = study.last;
      const moved = was ? Math.hypot(it.position.x - was.x, it.position.z - was.z) : 0;
      study.lines++; study.last = it.position;
      log.info(`bryblee: study ${study.type}: frame ${frame} y ${it.position.y.toFixed(2)}, above Link ${l?.position ? (it.position.y - l.position.y).toFixed(2) : "?"} m, ` +
               `moved ${moved.toFixed(2)} m, ${l?.position ? Math.hypot(it.position.x - l.position.x, it.position.z - l.position.z).toFixed(1) : "?"} m from Link, ` +
               `slot 0 ${st}`);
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
  // (a ball, v0.9.6: 1.5 m up, where it can be seen; its glow is what the study is for)
  const up = /Ball/.test(which) ? 1.5 : 0;
  const key = await spawn({ type: which, position: { x: link.position.x + fx * 6, y: link.position.y + up, z: link.position.z + fz * 6 },
                            rotation: { yaw: yawL + 180 } });
  if (!key) { log.warn(`bryblee: study: the game made no ${which}`); study = null; return; }
  study.key = key; study.until = frame + 60 * 60;
  log.info(`bryblee: study ${which}: made in front of Link (key ${key}); its plays are logged for a minute`);
}
