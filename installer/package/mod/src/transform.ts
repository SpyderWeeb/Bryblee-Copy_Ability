// Bryblee v0.14.2: the ZR transform as a puppet, its moves taken from the real creatures.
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
import * as gfxNs from "longshot/gfx";
import { pad } from "longshot/input";
import log from "longshot/log";
import { ray } from "longshot/world";
import * as worldNs from "longshot/world";
import { clearSpeedRate, kill, resetAirPeak, setSpeedRate } from "longshot/player";
import * as playerNs from "longshot/player";
import { setUsableCount } from "longshot/items";
import * as itemsNs from "longshot/items";
import { save } from "longshot/storage";
import { GROUP2_SOULS, GROUP3_SOULS, USABLE_SOULS, usableRef } from "./souls";
import settings from "longshot/settings";
import rules from "longshot/rules";
import { showActionPrompt } from "longshot/ui";
import { fearDrop, fearRules, fearTick } from "./fear";
import { fits, roomAt, type Room } from "./room";
// (v1.0.1) A sphere swept from one point to another: `cast` since Longshot 4.3, `sphereCast` before it (gone in 4.3)
function sweep(from: any, to: any, radius: number, options: any): Promise<any> {
  const w = worldNs as any;
  return w.cast ? w.cast({ kind: "sphere", radius }, from, to, options) : w.sphereCast(from, to, radius, options);
}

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
// (v0.13.0) `until`: the frame it is ended at (else it ends with the attack: see "the effect copy")
type FxAt = { at: number; keys: string[]; until?: number };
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
                // (v0.14.0) `brood`: eggs thrown at these frames, which land, hatch, and send out larvae that hunt for `secs` seconds
                brood?: { at: number[]; secs: number; power: number; speed: number; seek: number };
                // (v0.14.1) `jet`: a stream shot from its mouth (`bone`) through frames `from` to `to`, a shot every `every` frames, each
                // of `shots` in turn (actor, its keys), `speed` metres a second to where it aims, `range` metres at most; `at`: the
                // mouth from its root when the bone cannot be read (up, ahead)
                jet?: { from: number; to: number; every: number; speed: number; range: number; bone: string; at: { up: number; ahead: number }; shots: [string, string[]][] };
                blendIn?: number;   // (v0.14.0: frames its first state fades in over, in place of 3)
                // (v0.13.6) `letGo`: ZR let go, a breath stops: from frame `min` on (a tap still breathes until then) it goes
                // to frame `to`, its effects, sound and stream off; what it froze is held its whole time from there
                letGo?: { min: number; to: number; end?: boolean };   // (v0.14.0 `end`: the attack ends there)
                iceFor?: number;   // (v0.13.6: frames its ice holds an enemy, in place of ICE_FRAMES)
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
                // (v0.13.0) `beam`: its hits along the way it aims, `length` metres from its mouth, `radius` round that (a breath)
                // (v0.13.1) `swarm`: at frame `at`, `count` small creatures let go that chase enemies for `secs` seconds
                swarm?: { at: number; actor: string; state: string; count: number; secs: number; speed: number; power: number; every: number; seek: number };
                beam?: { length: number; radius: number; power: number; up: number };
                area?: { radius: number; power: number; behind?: boolean; low?: number; breaks?: boolean; ahead?: number }; fx?: FxAt[]; spawn?: SpawnAt[];   // (v0.10.42 `low`: how far below it, 1.5 m if left out)
                // (v0.10.10) the creature held still at frame `at` for `frames` frames (its fist in the ground while its
                // effects play), the attack's own clock stopped with it
                freeze?: { at: number; frames: number; rate?: number };   // (v0.10.12: `rate`: slowed, not stopped)
                // (v0.12.0) `gone`: from its first frame to its second the creature is out of the world, under the ground
                // (the Leever, the Baby Dodongo, the Stinger) or vanished (the Poe): not drawn, and Link untouchable
                gone?: [number, number];
                // (v0.12.0) `element`: ice holds each enemy its script hits still for three seconds (the Freezard's breath);
                // fire lights what it passes through its hits (the Torch Slug's burning body)
                element?: "fire" | "ice";
                // (v0.12.0) on a stand-in with its own weapon: an enemy within its reach that the game's blow has not hurt in
                // six frames takes the script's instead (a weapon that is the body's own sphere hit nothing on the Tektite)
                scriptBackup?: boolean;
                sounds?: [number, string][];   // (v0.12.0: groups of its sounds at these frames)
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
type Ranged = { light?: boolean;   // (v0.13.7: a light arrow's blow flies in its shot: Bryblee_LightHit)
                shotState?: string;   // (v0.12.0: the state its shot plays as it flies: a creature thrown, the Peahat's larva)
                steps: Step[]; fireAt: number; range: number; power: number; speed: number; shot?: string; straight?: boolean;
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
  zlStill?: boolean;                                 // (v0.14.2) with ZL held it stands: no walking (its graph has no walk to its sides)
  slotAs?: Record<string, Record<number, string>>;   // (v0.14.2) with this state on its body, another on one of its `bodySlots`
  noBackZL?: boolean;                                // (v0.10.22) with ZL held, the stick's back part kept from the game (no walk back in its graph)
  paceMax?: number;                                  // (v0.13.3) ... and no faster than this (2.5 without it)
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
  // (v0.14.0) `seek`: how far ahead its swoop looks for an enemy (9 m)
  // (v0.13.0) `fly`: it flies free: X held rises, A held comes down, else it keeps its height; `speed` metres a second,
  // `rise` up and down, no more than `top` metres over the ground it took off from
  float?: { lift: number; gap: number; fly?: { speed: number; rise: number; top: number; seek?: number; hover?: number } };   // (v0.14.2 `hover`: it keeps this far over the ground, evenly, over steps and stairs)
  // (v0.14.0) a long body that follows the way its head went: `bones` in turn from the first behind its body, `gap` metres
  // apart, the first `from` metres behind its root; `bend`: the most one bone turns from the one before, degrees; what the
  // body touches through an attack is hurt too
  tail?: { bones: string[]; gap: number; from: number; bend: number; radius: number; breath?: { [bone: string]: [number, number, number] } };   // (v0.14.2 `breath`: these bones held so as it breathes: yaw, pitch, roll in their parents')
  turnRate?: number;   // (v0.14.0) degrees a frame it turns at most, as it is drawn (a very large body)
  // (v0.10.1) Hits from the front do nothing (its armour: the block always up); a hit from behind turns Link back
  frontArmor?: boolean;
  // (v0.10.1) Walking or running into an enemy it faces hurts it: `power` quarter hearts, `reach` metres ahead of its
  // middle, `radius` round that, each enemy once in `every` frames
  ram?: { power: number; reach: number; radius: number; every: number };
  // (v0.10.1) Link himself in the creature's body: the stand-in plays nothing and takes Link's pose each frame; Link's
  // own buttons stay his (Dark Link)
  mimicLink?: boolean;
  // (v0.12.0) effect-link keys it always shows (the Torch Slug's flames, the Freezard's cold), asked again every `every` frames
  aura?: { keys: string[]; every: number };
  // (v0.13.0) `auraCopy`: its aura asked on the effect copy, so it goes when the creature vanishes (the Poe's glow);
  // `animRate`: every state's pace that has none of its own (the larva: a quarter slower); `flap`: its walk paced by its
  // speed, `per` times the metres a second, from `min` to `max` (the Stinger's fins)
  auraCopy?: boolean;
  // (v0.13.2) `fxActor`: its effect copy is this actor instead, its effect link and nothing else, held on its Root: no state
  // starts an effect of its own; `trail`: its keys while it moves, ended as it stops
  fxActor?: string;
  fxCopy?: boolean;   // (v0.13.7: its attacks' effects on a copy made as one begins, gone with it: a large creature's)
  trail?: string[];
  animRate?: number;
  flap?: { per: number; min: number; max: number };
  // (v0.13.0) no block at all: ZL is kept from the game (Link never raises his shield), the creature's own hold on its
  // mark stays, and the stick's ahead goes to it
  noGuard?: boolean;
  // (v0.13.0) actors held on its bones (the Poe's lantern, the Torch Slug's flame); `hideAt`: gone from this frame of an
  // attack that takes it out of the world, there again as it comes back
  mates?: { actor: string; bone: string; offset?: V3; keys?: string[]; hideAt?: number }[];
  // (v0.13.0) what it walks into catches fire: `power` as it touches it and twice more as it burns, once in `every` frames
  burns?: { radius: number; power: number; every: number };
  // (v0.13.0) it spins as it moves, `speed` degrees a frame, and what it touches all round it is hurt
  whirl?: { speed: number; radius: number; power: number; every: number; low: number; high: number };
  // (v0.13.0) usable for `secs` seconds at a time, then its Soul rests `rest` seconds
  use?: { secs: number; rest: number };
  // (v0.13.0) an enemy whose metal weapon hits it is shocked: hurt, and held still
  shock?: { power: number; frames: number; keys: string[] };
  // (v0.13.0) X: it blows itself up, a real bomb (`state` played while it flashes); its Soul then rests `rest` seconds
  bomb?: { rest: number };
  idleRate?: number;        // (v0.13.1) its idle's pace
  swim?: { speed: number; rise: number };   // (v0.15.5) one at home in water: how fast it goes there, and up and down, m/s
  // (v0.16.0) ZR changes its colour: the stand-in of the other colour (the blue Tektite). `skates`: the other colour's: it
  // stands on water and skates over it, at most so fast (m/s); `skating`: as it is on the water
  blue?: string;
  skates?: number;
  skating?: boolean;
  water?: "own" | "touch";  // (v0.13.1) "own": at home in water; "touch": any water turns it back (fire); others: deep water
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
    // (with the name check opened, Longshot's game/crates/api/src/services/animations.rs: its own idle,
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
                  chargeFrom: 30, fireAt: 104, aimHold: { holdAt: 80 }, hold: { up: 2.9, ahead: 0.4 }, range: 15, power: 6, speed: 22, mp: MP_LIGHT, light: true },
    aim: { back: 4.0, up: 1.2, side: 1.5, draw: true },
    float: { lift: 0.8, gap: 8 },   // (he cannot jump: he floats; the real one flies 4.2 to 4.7 m up)
    view: 1.8,    // (R17: a flier. v0.9.3's 1.35 left his head and shoulders above the picture; 1.8 since v0.9.17)
    ranged: { steps: [["BasicAttack_Start", 18], ["BasicAttack", 52]], fireAt: 24, range: 15, power: 6, speed: 18, mp: MP_LIGHT, light: true },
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
    water: "touch",   // (v0.13.1: fire)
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
    guardHold: 14, guardIdle: "Wait", fxCopy: true,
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
        alt: [[0, 0.8], [30, 3.0], [50, 3.0], [66, 0], [147, 0], [190, 0.8]], area: { radius: 6.5, power: 8, low: 2.5, breaks: true },
        // (v0.13.7: the dark wave and its sign loop: the game's own fight ends them, the stand-in kept them until Link was
        // back. Now on a copy (`fxCopy`) that goes with them at 150. His fist's glow and the strong one's charge, fall and
        // impact are his states' own (his effect link's AS[0] and Skl[0] actions) and end by themselves: not asked twice)
        fx: [{ at: 52, keys: ["\u95c7\u306e\u6ce2\u52d5_\u4e88\u5146"], until: 150 }, { at: 67, keys: ["\u95c7\u306e\u6ce2\u52d5"], until: 150 }],
        spawn: [{ at: 67, actor: "Bryblee_GanondorfShockwave", keys: ["ThunderShockWave_Shoot_Effect", "ThunderShockWave_Shoot"],
                  linger: 80, ring: { count: 6, radius: 2.8 } }] },
      // (the strong one: SpecialAttackStrong_Start 154 his charge, _Loop 20 the dive, _Land 80 at 0.6x from the pound, 181)
      { steps: [["SpecialAttackStrong_Start", 154], ["SpecialAttackStrong_Loop", 20], ["SpecialAttackStrong_Land", 129], ["SpecialAttackStrong_End", 50]],
        // (v0.10.42: out to 9 m (6.5 before), through its spread (180-230))
        hits: [[180, 230]], rates: [{ at: 181, rate: 0.6 }],
        alt: [[0, 0.8], [140, 3.5], [166, 3.5], [180, 0], [303, 0], [345, 0.8]], area: { radius: 9.0, power: 12, low: 2.5, breaks: true },
        fx: [{ at: 181, keys: ["\u95c7\u306e\u6ce2\u52d5"], until: 285 }],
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
              chargeFrom: 20, fireAt: 97, aimHold: { holdAt: 80 }, hold: { up: 3.5, ahead: 0.3, side: 0.35 }, range: 15, power: 6, speed: 22, mp: MP_LIGHT, light: true,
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
    water: "touch",   // (v0.13.1: fire)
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
    water: "touch",   // (v0.13.1: fire)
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
    blue: "Enemy_TektiteBlue_BrybleeForm",   // (v0.16.0: ZR: red or blue; blue it skates over water: TEKTITE_BLUE below)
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
  // ---- v0.12.0: group 2, the smaller enemies (docs/adding-souls.md section 13). Built from the game files while the user
  // was away; none seen in play yet. Each attack's states, their lengths and the frames its blow is on are read from its
  // own graph (tools/graph.py: the clip each state plays, its AtCollision frames), its heights from its clips
  // (tools/poses.py), its speeds from its MovementParam and its own parameters. A guess is marked "(guess)".
  Keese: {
    // (it hovers (Walk: Hovering 52), glides when it goes fast (Glide), and swoops: Attack_St 28, Attack_Lp 24 looped,
    // Attack_Ed 30, where it pulls up and back. Its graph has no AtCollision in the attack: its blow is its body's, so the
    // script's here, through the swoop. Its body flies 0.25 m over its root)
    puppets: ["Enemy_Keese_BrybleeForm"],
    accepted: [],
    extra: ["Walk", "Glide", "Attack_Start"],
    roles: { idle: ["Walk"], walk: ["Walk"], run: ["Glide", "Walk"], turn: ["Walk"], air: ["Walk"], jump: [], guard: ["Walk"] },
    attacks: [
      { steps: [["Attack_Start", 28], ["Attack_Loop", 48], ["Attack_End", 30]], hits: [[28, 76]],
        lunge: { from: 28, to: 76, distance: 5 }, alt: [[0, 1.3], [27, 0.6], [40, 0.4], [76, 0.4], [106, 1.3]],
        fx: [{ at: 28, keys: ["Attack"], until: 80 }] },
    ],
    hurt: ["Stun_Start", 10],
    track: { state: "Walk", angle: 90 },
    float: { lift: 1.3, gap: 8, fly: { speed: 6.5, rise: 4.5, top: 40 } },   // (v0.13.0: free flight)
    view: 1, dolly: { scale: 0.6, lift: 0.3, fov: 1 },   // (0.4 m across: the camera close)
    reach: 0.3, radius: 0.9, power: 2, jumps: false,
  },
  GohmaLarva: {
    // (its pounce: Attack_Hit_Anticipation 30, its crouch; Attack_Hit_St 7 and Attack_Hit_Lp looped in the air, down with
    // AfterAttack (Attack_End_St 50, AtCollision to 12), then AfterAttack_End 15. GohmaLarvaParam: InitSpeed 12 m/s,
    // JumpHeight 0.6. The pounce is its only jump: X does nothing)
    puppets: ["Enemy_GohmaLarva_BrybleeFormP"],   // (v0.13.1: with no weapon of its own: its blow struck its own effect copy)
    accepted: [],
    extra: ["Wait", "Walk", "Run", "Attack_Start"],
    // (v0.13.3: Walk at every speed. Its Run is a waddle of 13 frames that rolls its body 9 degrees each way, made to be quick:
    // at half its pace it rocked about, and it began anew at each change between the two)
    roles: { idle: ["Wait"], walk: ["Walk"], run: ["Walk"], turn: ["Turn", "Walk"], air: ["Wait"], jump: [], guard: ["Wait"] },
    attacks: [
      // (v0.13.0: a quarter slower; v0.13.1: its clips at their own pace again, it still flies as slowly)
      { steps: [["Attack_Hit_Anticipation", 30], ["Attack_Start", 7], ["Attack_Loop", 26], ["AfterAttack", 40], ["AfterAttack_End", 15]],
        hits: [[30, 77]], fx: [{ at: 30, keys: ["Attack_Start"] }, { at: 63, keys: ["AfterAttack"] }],
        leap: { from: 30, to: 63, height: 0.6, gap: 0.2, min: 1, max: 6, none: 4 } },
    ],
    hurt: ["Damage", 30],
    track: { state: "Turn", angle: 90 },
    walkSpeed: 3.0, moveRate: 0.75, paceScale: 0.85, paceMax: 1, idleRate: 0.5,   // (v0.13.0; v0.13.2: its legs at half of v0.13.1's pace, not itself)
    view: 1, dolly: { scale: 0.85, lift: -0.2, fov: 1 },
    reach: 0.4, radius: 0.6, power: 2, jumps: false,
  },
  BabyDodongo: {
    // (Enemy_BabyDodongo: not the Dodongo above. Its bite: AttackSign, its mouth opening (Move_AttackSign 24, AtCollision
    // from 8), then Attack, its jump (Jump 36, AtCollision 0-20: the clip lifts it half a metre itself).
    // ZR: it burrows, as the real one does: Dive 40, under the ground to its mark (to 8 m), up under it with Appear 40)
    puppets: ["Enemy_BabyDodongo_BrybleeFormP"],   // (v0.13.1: with no weapon of its own: its blow struck its own effect copy)
    accepted: [],
    extra: ["Wait", "Walk", "Attack"],
    roles: { idle: ["Wait"], walk: ["Walk"], run: ["Walk"], turn: ["Walk"], air: ["Wait"], jump: [], guard: ["Wait"] },
    attacks: [
      { steps: [["AttackSign", 24], ["Attack", 36]], hits: [[20, 46]], scriptBackup: true, fx: [{ at: 24, keys: ["AttackStart", "Attack"] }],
        leap: { from: 24, to: 46, height: 0.3, gap: 0.3, min: 0.5, max: 3, none: 2.5 } },
    ],
    zrAttack: { steps: [["Dive", 40], ["WaitUnderGround", 60], ["Appear", 40]], hits: [[104, 124]], scriptHits: true,
                leap: { from: 40, to: 98, height: 0, gap: 0.2, min: 1, max: 8, none: 5 }, gone: [38, 100],
                area: { radius: 1.0, power: 2 }, sounds: [[4, "burrow"], [98, "emerge"]],
                fx: [{ at: 4, keys: ["Dive"], until: 38 }, { at: 98, keys: ["Appear"], until: 136 }] },   // (v0.13.0: nothing shows while it is under)
    bomb: { rest: 30 },   // (v0.13.0; v0.13.1: it walks on, flashing)
    hurt: ["Miss", 35],
    track: { state: "Walk", angle: 90 },
    // (its MovementParam says 3 and 8.4, the game's defaults, not its own: slower here, its wriggle paced (guess))
    walkSpeed: 2.2, moveRate: 0.55, paceScale: 0.6, idleRate: 0.6,   // (v0.13.1: slower legs and idle; they ran at 1.75x)
    zlAheadOnly: true,
    view: 1, dolly: { scale: 0.7, lift: -0.3, fov: 1 },
    reach: 0.6, radius: 0.5, power: 2, jumps: false,
  },
  TorchSlug: {
    // (its rush: Attack_Rush_St 50, here at 2x; its jump Attack_Rush_Jump_St 19 (AtCollision from 5), _Lp 10 looped
    // (AtCollision throughout), _Ed 55. TorchSlugParam: AttackJumpSpeed 4 m/s, AttackRange 2.25; it runs away at 4.5 m/s
    // (Run_Away). Burning always: its body's look on slot 1, its eyes' on slot 2 (its graph's Main, Material and
    // MaterialEye), its flames asked again as they run out; its blow is fire, and it lights what it passes through)
    layers: [[1, "MtBodyIgnitedHigh"], [2, "MtEyesBattle"]],
    aura: { keys: ["Fire"], every: 150 },
    puppets: ["Enemy_TorchSlug_BrybleeFormP"],   // (v0.13.1: with no weapon of its own: its blow struck its own effect copy)
    accepted: [],
    extra: ["Wait", "Walk", "Run_Away"],
    roles: { idle: ["Wait"], walk: ["Walk"], run: ["Run_Away", "Run"], turn: ["Walk"], air: ["Wait"], jump: [], guard: ["Wait"] },
    attacks: [
      { steps: [["AttackRushSt", 25], ["AttackRushJumpSt", 19], ["AttackRushJumpLp", 12], ["AttackRushJumpEd", 40]], rates: [{ at: 0, rate: 2 }],
        hits: [[30, 60]], scriptBackup: true, element: "fire", fx: [{ at: 25, keys: ["Lash_Jump"] }],
        leap: { from: 27, to: 56, height: 0.4, gap: 0.2, min: 0.5, max: 3, none: 2.25 } },
    ],
    hurt: ["Damage", 30],
    track: { state: "Walk", angle: 90 },
    walkSpeed: 1.5, runSpeed: 4.5, moveRate: 0.6,
    water: "touch", noGuard: true, zlAheadOnly: true,   // (v0.13.0: it cannot block)
    burns: { radius: 0.75, power: 1, every: 150 },
    mates: [{ actor: "Bryblee_SlugFlame", bone: "Root", offset: { x: 0, y: 0, z: 1.0 } }],   // (a real flame ahead of it: torches, webs, bushes)
    view: 1, dolly: { scale: 0.7, lift: -0.3, fov: 1 },
    reach: 0.3, radius: 0.6, power: 2, jumps: false,
  },
  Freezard: {
    // (it slides upright: no walk of its own, Run and Turn. Y: its rush, PreRun (Partial_Body_Rush 66) at 2x and Run,
    // at its own 6 m/s for its MoveTime of 80 frames less the wind-up. ZR: its ice breath, Attack (350 frames, breathing
    // from its PreAttackTime 60): a stream of ice from its mouth, straight ahead, for as long as ZR is held; what it
    // reaches is frozen three seconds. FreezardParam: BreathMaxLength 12, BreathAtkRadius 0.6)
    // (v0.13.0: its cold, 常時冷気, no longer shown as it moves: only its breath shows)
    puppets: ["Enemy_Freezard_BrybleeForm"],
    accepted: [],
    extra: ["Wait", "Run", "Attack"],
    roles: { idle: ["Wait"], walk: ["Run"], run: ["Run"], turn: ["Turn", "Wait"], air: ["Wait"], jump: [], guard: ["Wait"] },
    attacks: [
      { steps: [["PreRun", 33], ["Run", 60]], rates: [{ at: 0, rate: 2 }], hits: [[33, 83]], lunge: { from: 33, to: 83, distance: 6 },
        fx: [{ at: 1, keys: ["PreLaunch"], until: 86 }, { at: 33, keys: ["Run_Attack"], until: 86 }] },
    ],
    // (v0.13.6: it breathed on for its whole 240 frames whatever ZR did, and froze for 3 s from its last touch: little was
    // left of it once the creature could move. Now let go it stops, and its ice holds for 240 frames from then: the
    // game's own time for an ice arrow, FrozenDurationFrame of the Stalfos, Lizalfos, Wolfos, ReDead, Like Like, Dodongo)
    zrAttack: { steps: [["Attack", 226]], letGo: { min: 84, to: 215 }, iceFor: 240,
                hits: [[62, 76], [77, 91], [92, 106], [107, 121], [122, 136], [137, 151], [152, 166], [167, 181], [182, 196], [197, 211]],
                beam: { length: 9, radius: 1.0, power: 1, up: 0.8 }, element: "ice",   // (v0.13.0: along the aim, to 9 m)
                sounds: [[20, "breath"], [62, "breathloop"]],
                fx: [{ at: 60, keys: ["Attack", "\u30d6\u30ec\u30b9"], until: 214 }, { at: 130, keys: ["\u30d6\u30ec\u30b9"], until: 214 }],   // (ブレス, the breath)
                spawn: flameJet(60, 210, 4, 1.0, 9.0, 0.8, "Bryblee_TwinrovaIce"),
                aimLoop: { from: 92, to: 200 }, mp: MP_FIRE_ICE },
    aim: { back: 4.0, up: 1.4, side: 1.2, draw: true, still: true },
    track: { state: "Turn", angle: 90 },
    // (no flinch: its hurt clips are drawn over its body on a slot of their own)
    moveRate: 0.8,
    reach: 0.6, radius: 0.8, power: 2, jumps: false,
  },
  Floormaster: {
    // (it walks on its fingers: Walk 80 (1 m/s), and in a fight Battle_Walk 96 (3.5 m/s). Its rush: Attack_Start 65 and
    // Attack_End 95, both at 1.5x here, between them Attack_Loop 70, the fist flying at its mark with its blow on
    // (AtCollision from 5; a sphere 0.9 m round). Its grab is left out, as Link has nothing to be held by)
    puppets: ["Enemy_Floormaster_BrybleeForm", "Enemy_Floormaster_BrybleeFormP"],
    accepted: [],
    extra: ["Battle_Wait", "Battle_Walk", "Attack_Loop"],
    roles: { idle: ["Battle_Wait"], walk: ["Walk", "Battle_Walk"], run: ["Battle_Walk"], turn: ["Battle_Turn", "Battle_Wait"], air: ["Fall_Loop"], jump: [],
             guard: ["Battle_Wait"] },
    attacks: [
      { steps: [["Attack_Start", 43], ["Attack_Loop", 60], ["Attack_End", 63]], rates: [{ at: 0, rate: 1.5 }, { at: 104, rate: 1.5 }],
        hits: [[46, 103]], scriptBackup: true, lunge: { from: 43, to: 103, distance: 8 } },
    ],
    hurt: ["SmallDamage_Start", 30],
    track: { state: "Battle_Walk", angle: 90 },
    walkSpeed: 1.6, runSpeed: 3.5, moveRate: 0.7, zlAheadOnly: true,   // (v0.13.0: its walk clips go ahead only)
    gameWeapon: true,   // (sensor Body)
    reach: 0.4, radius: 0.9, power: 3, jumps: false,
  },
  Guay: {
    // (it flies: Wait, Walk and Run are its flight (Fly 135 and its kinds), 4.5 m/s. Y: its swoop (Attack_St 28,
    // Attack_Lp 40 looped, Attack_Ed 70, cut at 50), its blow on from the start (AtCollision throughout); then its chase, claws first
    // (Attack_Chase: Chase_St 38, Chase 40 looped, AtCollision through Chase). FlyingEnemyCommonParam: 5 m/s in its attack)
    puppets: ["Enemy_Guay_BrybleeFormP"],   // (v0.13.1: with no weapon of its own: its blow struck its own effect copy)
    accepted: [],
    extra: ["Wait", "Walk", "Run", "Attack_Loop"],
    roles: { idle: ["Wait"], walk: ["Walk"], run: ["Run"], turn: ["Turn", "Wait"], air: ["Wait"], jump: [], guard: ["Wait"] },
    attacks: [
      { steps: [["Attack_Start", 28], ["Attack_Loop", 60], ["Attack_End", 50]], hits: [[24, 88]], scriptBackup: true,
        lunge: { from: 28, to: 88, distance: 6 }, alt: [[0, 1.6], [26, 0.9], [40, 0.6], [84, 0.6], [138, 1.6]], fx: [{ at: 28, keys: ["Attack"], until: 92 }] },
      { steps: [["Attack_Chase", 88], ["Attack_Hit", 30]], hits: [[38, 88]], scriptBackup: true,
        lunge: { from: 38, to: 88, distance: 6 }, alt: [[0, 1.6], [18, 1.9], [37, 0.9], [50, 0.6], [88, 0.6], [118, 1.6]], fx: [{ at: 38, keys: ["Attack"], until: 92 }] },
    ],
    hurt: ["Attack_Guard", 30],
    track: { state: "Turn", angle: 90 },
    float: { lift: 1.6, gap: 8, fly: { speed: 7.5, rise: 4.5, top: 40 } },   // (v0.13.0: free flight)
    view: 1, dolly: { scale: 0.75, lift: 0.5, fov: 1 },
    reach: 0.4, radius: 0.95, power: 2, jumps: false,
  },
  Poe: {
    // (it drifts, 0.3 m over its root already: Wait 84, Walk 90; backwards BackWalk (Run_Back). Its lantern: Attack
    // (Attack_St 50, then Attack_Lp 115 at 1.1x, AtCollision 16-115 of it), AttackEnd 55. PoeParam: ChargeAttackMoveSpeed
    // 4 m/s for ChargeAttackTime 90. ZR: it vanishes, as the real one does (Disappear, 72 frames), and comes back (Appear
    // 40) behind what ZL holds or what is ahead: not to be hit while it is gone)
    aura: { keys: ["Wait"], every: 180 }, auraCopy: true,   // (v0.13.0: gone with it as it vanishes)
    mates: [{ actor: "Bryblee_PoeLantern", bone: "Weapon_R", keys: ["LoopLight"], hideAt: 18 }],   // (v0.13.0: its lantern)
    puppets: ["Enemy_Poe_BrybleeFormP"],   // (v0.13.1: with no weapon of its own: its blow struck its own effect copy)
    accepted: [],
    extra: ["Wait", "Walk", "Attack"],
    roles: { idle: ["Wait"], walk: ["Walk"], run: ["Walk"], turn: ["Turn", "Wait"], air: ["Wait"], jump: [], guard: ["Wait"] },
    dirWalk: { B: ["BackWalk", 0] },
    attacks: [
      { steps: [["Attack", 150], ["AttackEnd", 55]], hits: [[65, 106], [107, 148]], lunge: { from: 60, to: 150, distance: 6, even: true },
        alt: [[0, 0.2], [205, 0.2]], scriptBackup: true, sounds: [[20, "rattle"]] },
    ],
    zrAttack: { steps: [["Disappear", 96], ["Appear", 42]], hits: [], gone: [56, 96],
                leap: { from: 58, to: 96, height: 0, gap: 1, min: 1, max: 10, none: 6, behind: 1.6 }, alt: [[0, 0.2], [138, 0.2]],
                sounds: [[2, "vanish"], [96, "return"]] },
    hurt: ["SmallDamage", 26],
    track: { state: "Walk", angle: 90 },
    float: { lift: 0.2, gap: 8 },
    moveRate: 0.65,
    reach: 0.9, radius: 0.8, power: 2, jumps: false,
  },
  Biri: {
    // (a jellyfish adrift: Walk the way it goes (Walk_F 72 and its eight ways); it has no idle of its own, its Walk is.
    // Its shock: Attack (AtMove_F 56 and its ways), moving, all round it: the script's, with its own sparks. HoverEnemyParam:
    // FloatHeight 0.5 (its cables hang 0.5 m under its root). Very slow in the wild, 0.25 m/s and 1 in its attack: here
    // about as slow as the Stalchild)
    puppets: ["Enemy_Biri_BrybleeForm"],
    accepted: [],
    extra: ["Walk", "Attack"],
    roles: { idle: ["Walk"], walk: ["Walk"], run: ["Walk"], turn: ["Walk"], air: ["Walk"], jump: [], guard: ["Walk"] },
    attacks: [
      // (v0.13.1: longer and further: 100 frames and 4 m, from 56 and 1.5; its clip loops)
      { steps: [["Attack", 100], ["AfterAttack", 12]], hits: [[6, 30], [31, 55], [56, 78], [79, 98]], lunge: { from: 6, to: 98, distance: 4, even: true },
        alt: [[0, 1.0], [112, 1.0]], area: { radius: 1.7, power: 2 },
        fx: [{ at: 3, keys: ["Attack"], until: 104 }, { at: 30, keys: ["Attack"], until: 104 }, { at: 60, keys: ["Attack"], until: 104 }], sounds: [[6, "swing"], [31, "swing"], [56, "swing"], [79, "swing"]] },
    ],
    hurt: ["Reaction", 25],
    track: { state: "Walk", angle: 0 },
    shock: { power: 2, frames: 60, keys: ["Counter_Attack"] },   // (v0.13.0)
    water: "own", swim: { speed: 3, rise: 2 },   // (v0.13.1; v0.15.5)
    float: { lift: 1.0, gap: 8 },
    moveRate: 0.45,
    view: 1, dolly: { scale: 0.7, lift: 0, fov: 1 },
    reach: 0.4, radius: 1.0, power: 2, jumps: false,
  },
  Peahat: {
    // (large: 4.8 m across, 4 m tall over its root as it flies. In the air all the time: Fly 120, its blades' and roots'
    // drill (RootsRotate) turning on slot 2 (its graph's Body, Leaf and Tail). Y: it drives at what is ahead, its blades
    // cutting all round it (a disc 4 m round in its files; 3.6 here), then its recoil (Hit, cut at 40). ZR: it throws a
    // larva (SpawnAir 160, away at its ObjThrow, 36), aimed as Link's bow; the larva flies (Fly) and bursts on what it hits.
    // PeahatParam: FollowSpeed 4 m/s, MoveHight 1.5)
    layers: [[2, "RootsRotate"]],
    puppets: ["Enemy_Peahat_BrybleeForm"],
    accepted: [],
    extra: ["Fly", "SpawnAir"],
    roles: { idle: ["Fly"], walk: ["Fly"], run: ["Fly"], turn: ["Fly"], air: ["Fly"], jump: [], guard: ["Fly"] },
    attacks: [
      { steps: [["Fly", 64], ["Hit", 40]], hits: [[12, 36], [37, 62]], lunge: { from: 10, to: 60, distance: 6 }, alt: [[0, 1.4], [14, 0.8], [62, 0.8], [104, 1.4]],
        area: { radius: 3.6, power: 4, low: 3 }, fx: [{ at: 4, keys: ["TakeOff_Blade", "Fly_Blur_Rotation"] }], sounds: [[2, "attack"], [12, "swing"]] },
    ],
    // (v0.13.1: ZR: three larvae at once, no aiming; they chase enemies for ten seconds while it flies on; the next three
    // once those are gone. SpawnAir cut at 50: they are away at its ObjThrow, 36)
    zrAttack: { steps: [["SpawnAir", 50]], hits: [], sounds: [[30, "throwvoice"]],
                swarm: { at: 36, actor: "Enemy_PeahatLarva_BrybleeForm", state: "Fly", count: 3, secs: 10, speed: 6.5, power: 2, every: 45, seek: 16 } },
    hurt: ["AnyDamageEd", 36],
    track: { state: "Fly", angle: 90 },
    whirl: { speed: 9, radius: 2.6, power: 2, every: 45, low: 3, high: 4 }, use: { secs: 30, rest: 120 },   // (v0.13.0)
    float: { lift: 1.4, gap: 8, fly: { speed: 5, rise: 0, top: 0 } },   // (v0.13.2: it flies over gaps; it cannot rise)
    moveRate: 0.7, pickup: 3.0,
    view: 2.4, dolly: { scale: 2.4, lift: 2.0, fov: 1.2 },
    reach: 2.5, radius: 3.0, power: 4, jumps: false,
  },
  Leever: {
    // (above the ground it never stops: Run 60, spinning, is its idle too. Y: Attack (Attack_St 20, Attack 20 looped), a
    // short drive; its graph has no AtCollision: the script's blow. ZR: it burrows, as the real one does: Disappear 44,
    // under the ground to its mark (to 10 m), up under it with Appear 60. On any ground, not only sand)
    // (v0.13.2: the stand-in without its effect link: its graph starts at Wait, whose sand (Appearance_Sign) went on for good.
    // Its sand is asked on an actor of its own: as it moves, attacks and burrows)
    puppets: ["Enemy_Leever_BrybleeFormQ", "Enemy_Leever_BrybleeForm"],
    fxActor: "Bryblee_LeeverSand", trail: ["Run_Trail"],
    accepted: [],
    extra: ["Run", "Attack", "Disappear"],
    // (v0.13.1: its effect link starts the sand itself with the state Run (Run_Trail), and ends it with it; of its states over
    // the ground only Stun_Ed starts nothing: 40 frames, it ends upright. So it stands in that, and runs only as it moves)
    roles: { idle: ["Stun_Ed"], walk: ["Run"], run: ["Run"], turn: ["Stun_Ed"], air: ["Stun_Ed"], jump: [], guard: ["Stun_Ed"] },
    attacks: [
      { steps: [["Attack", 60]], hits: [[18, 56]], lunge: { from: 18, to: 50, distance: 4 }, fx: [{ at: 18, keys: ["Attack_Sand"], until: 56 }] },
    ],
    zrAttack: { steps: [["Disappear", 44], ["PreAppear", 50], ["Appear", 60]], hits: [[98, 122]],
                leap: { from: 44, to: 92, height: 0, gap: 0, min: 1, max: 10, none: 5 }, gone: [42, 94],
                area: { radius: 1.3, power: 3 }, sounds: [[4, "burrow"], [92, "emerge"]],
                fx: [{ at: 6, keys: ["Disappear_SandSmoke"], until: 42 }, { at: 60, keys: ["Upheave"], until: 150 }, { at: 92, keys: ["Appear_SandSmoke"], until: 150 }] },
    hurt: ["SmallDamage", 30],
    whirl: { speed: 14, radius: 1.0, power: 2, every: 45, low: 1.5, high: 2 }, use: { secs: 30, rest: 120 },   // (v0.13.0)
    walkSpeed: 5.0,   // (its MovementParam: 3 and 6.5)
    reach: 0.5, radius: 0.8, power: 2, jumps: false,
  },
  Stinger: {
    // (a ray that flies low over the ground: Walk (Swim 421). Y: its dart (Attack_Assault: its wind-up 44, then 11 looped;
    // StingerParam AttackMoveSpeed 16 m/s, AttackRange 15), round again with Attack_Skate_Turn 40; then its flip
    // (Attack_Flip 60) at what is close. No AtCollision in either: the script's blows. ZR: it digs in, as the real one does:
    // Dig 67 (drawn down into the ground as it goes: its AI lowers the real one), along under it to its mark (to 10 m), out
    // with JumpOut (Takeoff 134, up by its 33rd frame; cut at 80). On land only: in deep water it swims: `swim`)
    puppets: ["Enemy_Stinger_BrybleeForm"],
    accepted: [],
    extra: ["Walk", "Attack_Assault", "Attack_Flip"],
    roles: { idle: ["Walk"], walk: ["Walk"], run: ["Walk"], turn: ["Walk"], air: ["Walk"], jump: [], guard: ["Walk"] },
    attacks: [
      // (v0.13.1: all of it a quarter faster: each length over 1.25)
      { steps: [["Attack_Assault", 64], ["Attack_Skate_Turn", 32]], hits: [[35, 66]], lunge: { from: 35, to: 64, distance: 9 },
        alt: [[0, 1.1], [35, 0.8], [64, 0.8], [96, 1.1]], fx: [{ at: 35, keys: ["BasicAttack"], until: 67 }] },
      { steps: [["Attack_Flip", 48]], hits: [[11, 34]], area: { radius: 1.5, power: 2 }, alt: [[0, 1.1], [16, 0.8], [48, 1.1]], fx: [{ at: 11, keys: ["BasicAttack"], until: 37 }] },   // (its frames a guess)
    ],
    zrAttack: { steps: [["Dig", 54], ["WaitUnderGround", 40], ["JumpOut", 64]], hits: [[96, 117]],
                leap: { from: 50, to: 92, height: 0, gap: 0, min: 1, max: 10, none: 6 }, gone: [48, 94],
                alt: [[0, 1.1], [28, 0.4], [48, 0], [94, 0], [120, 1.1], [158, 1.1]], sink: [[0, 0], [30, 0], [50, 1.6], [92, 1.6], [93, 0]],
                area: { radius: 1.5, power: 2 }, sounds: [[16, "burrow"], [93, "emerge"]],
                fx: [{ at: 32, keys: ["Dig"], until: 48 }, { at: 93, keys: ["JumpOut"], until: 136 }] },   // (v0.13.0: no trail under the ground)
    hurt: ["Damage", 24],
    track: { state: "Walk", angle: 90 },
    float: { lift: 1.1, gap: 8 },
    moveRate: 1.1, water: "own", swim: { speed: 6.5, rise: 3.5 }, animRate: 1.25, flap: { per: 1.125, min: 1.25, max: 10 },   // (v0.13.0: Swim beats its fins twice in 421 frames: at a run, twice a second)
    view: 1, dolly: { scale: 0.9, lift: 0.2, fov: 1 },
    reach: 0.4, radius: 0.8, power: 2, jumps: false,
  },
  // ---- v0.14.0: group 3, the last bosses (the user's choice: Gohma, Volvagia; Bongo Bongo taken out in v0.14.1; docs/adding-souls.md section 20)
  Gohma: {
    // (the parasitic queen, at her own size: 4.6 m tall, 8 m across. Wait, Walk (86 frames, 4.2 m), Run 30. Y: her claws as
    // in her fight: PreAttack (Attack_St 40, reared up), Attack (Attack_Hit 54, AtCollision 24-36, 3 m ahead), and pulled out
    // of the ground (Attack_Miss 31). ZR: she lays, as she does from the ceiling: PreSpawn_Start 30, Spawn 100 (her tail
    // thrown up at its 40th frame), Spawn_End 30: three eggs, which hatch where they land into larvae that hunt what is
    // near. ZL: her arms over her eye, as she guards. MovementParam: 3, 6.2 and 8.4 m/s)
    blocks: true,
    puppets: ["Enemy_Gohma_BrybleeForm", "Enemy_Gohma_BrybleeFormP"],   // (the second with no weapon: her effects' copy, so its blow hits nobody)
    accepted: [],
    extra: ["Wait", "Walk", "Run", "PreAttack", "Spawn"],
    // (v0.14.1: her graph has slots of their own for her arms (GuardArm) and her eyelids: with nothing on them her arms stood
    // straight up in her model's rest pose whatever her body did. The body's state is on both now. Standing, her arms are
    // before her, as when she walks (GuardWait: Wait with them lowered); ZL: close over her eye (GuardDefault))
    // (v0.14.2: GuardDefault is one still pose: with it on her body she froze. It is on her arms and eyelids only now, and her
    // body goes on in Wait. With ZL she does not walk: her graph has a walk ahead and one back, none to her sides)
    bodySlots: [1, 2], slotAs: { Wait: { 1: "GuardDefault", 2: "GuardDefault" } }, zlStill: true,
    roles: { idle: ["GuardWait"], walk: ["Walk"], run: ["Run", "Walk"], turn: ["Turn", "Walk"], air: ["GuardWait"], jump: [], guard: ["Wait"] },
    attacks: [
      { steps: [["PreAttack", 24], ["Attack", 45], ["Attack_Miss", 24]], rates: [{ at: 0, rate: 1.7 }, { at: 24, rate: 1.2 }, { at: 69, rate: 1.3 }],
        hits: [[42, 56]], scriptBackup: true, area: { radius: 3.4, power: 8, low: 2, ahead: 2.6, breaks: true },
        // (v0.14.1: asked on herself: they are drawn only on a model that is shown, so not on a hidden copy; dust, each once)
        fx: [{ at: 4, keys: ["HandSwing_PreAttack"] }, { at: 44, keys: ["Attack"] }, { at: 70, keys: ["PullOut_Arm"] }],
        sounds: [[2, "charge"], [40, "swingbig"], [70, "pull"]] },
    ],
    zrAttack: { steps: [["PreSpawn_Start", 20], ["Spawn", 60], ["Spawn_End", 20]], rates: [{ at: 0, rate: 1.5 }, { at: 20, rate: 1.6 }, { at: 80, rate: 1.5 }],
                hits: [], brood: { at: [44, 48, 52], secs: 20, power: 2, speed: 5.0, seek: 18 }, sounds: [[2, "layvoice"], [18, "lay"], [42, "spawn"]] },
    hurt: ["SmallDamage", 40],
    track: { state: "Turn", angle: 90 },
    walkSpeed: 3.0, runSpeed: 7.0, turnRate: 6, pickup: 3.0,
    gameWeapon: true,   // (sensors: her arms, legs and body)
    view: 2.2, dolly: { scale: 2.2, lift: 1.5, fov: 1.15 },
    reach: 2.6, radius: 2.6, power: 8, jumps: false,
  },
  Volvagia: {
    water: "touch",   // (fire)
    // (the dragon of the Fire Temple at her own size: 27 m long. She flies free as the Keese does (X up, A down, B lands Link
    // where she is): Fly 150, swimming through the air, her long body after her along the way she went (`tail`: her own is the
    // game's physics, which a stand-in has not). Y: she charges through what is ahead, down to it and back up. ZR: she
    // breathes fire along the aim for as long as it is held, as in her fight: FireAttackLoop 209, then FireAttackShortEnd (its
    // first 140 frames the same), each from its 48th frame (they begin curled out of her turn), again and again)
    puppets: ["Enemy_Volvagia_BrybleeForm"],
    accepted: [],
    extra: ["Fly", "FireAttackLoop"],
    layers: [[1, "MaskOn"], [2, "Body"]],   // (what of her model shows: her bones and her bare face hidden)
    roles: { idle: ["Fly"], walk: ["Fly"], run: ["Fly"], turn: ["Fly"], air: ["Fly"], jump: [], guard: ["Fly"] },
    aura: { keys: ["Burn_Hair_Tail"], every: 1e9 },   // (her hair and her tail's fire: asked once, it goes on)
    attacks: [
      { steps: [["Fly", 76]], rates: [{ at: 0, rate: 2.4 }], hits: [[12, 58]], lunge: { from: 10, to: 56, distance: 15 }, alt: [[0, 4.5], [24, 2.6], [44, 2.6], [76, 4.5]],   // (v0.14.1: down from where she flies, and back)
       
        area: { radius: 3.2, power: 8, low: 4, ahead: 1.5, breaks: true }, element: "fire", sounds: [[1, "attack"]], blendIn: 10 },
    ],
    // (v0.14.1: her fire did not show: RootFlamethrower_Air is drawn only on a model that is shown, and it was asked on her
    // hidden copy. In her fight her breath is an actor shot from her mouth, again and again, its fire a trail behind it
    // (DungeonBossVolvagia_FireBreath): so now here, with Twinrova's fire between)
    // (v0.14.2: her two breath clips are out: each begins curled out of a turn, and every three seconds, as one gave way to the
    // other, all of her swung round again. She flies on in Fly, which goes round without a seam, and her neck, head and jaw are
    // held as those clips hold them (`tail.breath`); the fire and its sound go on until ZR is let go)
    zrAttack: { steps: [["Fly", 400]], rates: [{ at: 0, rate: 1.2 }], blendIn: 12,
                letGo: { min: 36, to: 259, end: true }, aimLoop: { from: 50, to: 257 },
                hits: Array.from({ length: 15 }, (_, i): [number, number] => [22 + i * 15, 35 + i * 15]),
                beam: { length: 24, radius: 1.6, power: 2, up: 3.5 }, element: "fire", mp: MP_FIRE_ICE,
                sounds: [[2, "breath"], [40, "breathloop"]],
                jet: { from: 14, to: 257, every: 4, speed: 40, range: 26, bone: "Effect_0", at: { up: -0.7, ahead: 4.3 },
                       shots: [["Bryblee_VolvagiaFire", ["Flamethrower_Air"]], ["Bryblee_TwinrovaFire", ["\u9b54\u6cd5\u5f3e"]]] } },
    aim: { back: 15.0, up: 4.5, side: 5.5, draw: true },
    hurt: ["SmallDamage", 25],
    tail: { bones: Array.from({ length: 17 }, (_, i) => `Tail_${i + 1}`), gap: 1.45, from: 3.2, bend: 24, radius: 1.3,
            breath: { Spine_1: [96.7, 2.9, 174.0], Spine_2: [-0.1, 0.3, -1.5], Neck_1: [4.4, 1.2, -0.9], Neck_2: [3.3, 1.3, 5.4], Neck_3: [1.2, 1.0, -3.4], Head: [0.9, -1.7, 27.0], Chin: [0, 0, 66] } },
    // (v0.14.1: 5.5 m over the ground, from 2.2: her legs and coils reach 3.6 m under her middle)
    // (v0.14.2: `hover`: Link under her kept to the ground step by step, and she jolted up a staircase with him: now he is
    // carried 1.2 m over it, on an even line, and she 4.5 m over him)
    float: { lift: 4.5, gap: 8, fly: { speed: 10, rise: 5.5, top: 45, seek: 14, hover: 1.2 } },
    turnRate: 5, pickup: 3.0,
    view: 2.6, dolly: { scale: 3.4, lift: 4.0, fov: 1.2 },
    reach: 2.0, radius: 3.0, power: 6, jumps: false,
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
type Shot = { hit?: GameBall | null; ball: any; fx: BallFx | null; game: GameBall | null; hum?: any; target: any; from: any; to: any; travelled: number; length: number; frames: number; aimed?: boolean; element?: "fire" | "ice" };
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
                  bound?: boolean;   // (v0.10.32: held on a bone by the game: not moved by the mod)
                  hide?: boolean; state?: string; face?: number };   // (v0.13.7 `hide`: not seen) (v0.12.0: a state it plays once made, and the way it faces)
// (v0.9.8: the setting's choices: 0 the ball drawn, 1 the old picture (v0.9.4), 2 the ball drawn and the game's ball
// actor with it (a test: in v0.9.5 to v0.9.7 it showed nothing, moving or standing still))
const ballMode = () => 3;   // (v0.9.37: the game's own ball, the setting "Phantom Ganon's energy ball" removed: its default since v0.9.13)
// (v0.10.1: `type` another shot's actor, Skull Kid's nut: made the same way, with no effects asked of it)
// (v0.12.0) An effect actor the game will not make, and the light one made in its place (tools/gen_light_fx.py: an effect
// and nothing else, a seventh of the memory). Ganondorf's ground pound asks for seven shockwaves at once, 390 kB each: as
// adult Link, in Ganon's castle's grounds, the game gave up all 28 asked for (run of 2026-12-25), and the pound showed
// nothing. Once one is refused the light one is asked for at once, until the next transformation
const SPARE: Record<string, string> = { Bryblee_GanondorfShockwave: "Bryblee_GanondorfShockwaveFx" };
const refusedFx = new Set<string>();
function gameBallNew(at: V3, type = BALL_TYPE, keys?: string[]): GameBall | null {
  if (refusedFx.has(type) && SPARE[type]) type = SPARE[type];
  if (type === BALL_TYPE && (!gameBallOk || (ballMode() !== 2 && ballMode() !== 3))) return null;
  const g: GameBall = { key: null, actor: null, gone: false, born: 0, emits: 0, type, keys };
  if (Object.values(SPARE).includes(type)) g.bound = true;   // (it has no body: the game cannot move it)
  const made = (key: any) => {
      if (!key && SPARE[type] && !g.gone) {
        const light = SPARE[type];
        if (!refusedFx.has(type)) { refusedFx.add(type); log.info(`bryblee: form ${form}: the game made no ${type}: ${light} in its place`); }
        type = light; g.type = light; g.bound = true;
        void spawn({ type: light, position: at }).then(made).catch((e: any) => log.warn(`bryblee: ${light}: ${e}`));
        return;
      }
      if (!key) {
        if (type === BALL_TYPE) { gameBallOk = false; log.warn(`bryblee: the game made no ${BALL_TYPE}: the mod's picture of the ball from now on`); }
        else { if (!refusedFx.has(type)) log.warn(`bryblee: form ${form}: the game made no ${type}: the shot flies unseen`); refusedFx.add(type); g.gone = true; }   // (v0.14.2: known, said once)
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
      if (g.hide) { try { setVisible(a.actor, false); } catch (e) { /* */ } }   // (v0.13.7)
      if (g.state) { try { play(a.actor, 0, g.state, { blend: 0 }); } catch (e) { log.warn(`bryblee: ${type}: ${g.state}: ${e}`); } }   // (v0.12.0)
      if (g.face !== undefined) { try { setRotation(a.actor, { yaw: g.face, pitch: 0, roll: 0 }); } catch (e) { /* */ } }
      if (ballLogs++ < 10) log.info(`bryblee: form ${form}: ${type === BALL_TYPE ? "the game's own energy ball" : type} (key ${key})`);
  };
  try {
    void spawn({ type, position: at }).then(made).catch((e: any) => { if (type === BALL_TYPE) gameBallOk = false; log.warn(`bryblee: ${type}: ${e}`); });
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
    if (!a.key || a.key === puppetKey || a.type === "Player" || /^Player|^Bryblee_|_BrybleeForm|^Npc_Navi/.test(name)) continue;
    if (frame - (litAt.get(a.key) ?? -999) < 60) continue;
    litAt.set(a.key, frame);
    let ok = false;
    try { ok = !!lightFn(a.actor); } catch (e) { /* */ }
    if (ok && !litNames.has(name)) { litNames.add(name); log.info(`bryblee: form ${form}: ${what} lit ${name}`); }
    else if (!ok && fireLogs++ < 10) log.info(`bryblee: form ${form}: ${what}: ${name} cannot be lit`);
  }
  if (litAt.size > 400) litAt.clear();
}
const frozen: { key: string; actor: any; at: number; until: number; on: boolean; look: GameBall | null; name: string; plain?: boolean }[] = [];
const ICE_FRAMES = 180;
function iceHold(t: any, frames = ICE_FRAMES, plain = false) {   // (v0.13.0: `plain`: held with no ice on it, a shock)
  if (!t?.key || !(actorsNs as any).freeze) return;
  const had = frozen.find((z) => z.key === t.key);
  if (had) { had.until = Math.max(had.until, frame + 2 + frames); return; }
  frozen.push({ key: t.key, actor: t.actor, at: frame + 2, until: frame + 2 + frames, on: false, look: null, name: t.file || t.type || "?", plain });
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
      if (a?.position && !z.plain) z.look = gameBallNew({ x: a.position.x, y: a.position.y + 0.8, z: a.position.z }, "Bryblee_TwinrovaIce", ["\u9b54\u6cd5\u5f3e"]);
      log.info(`bryblee: form ${form}: ${z.name} ${z.on ? (z.plain ? "held by the shock" : `frozen for ${((z.until - z.at) / 60).toFixed(0)} seconds`) : "could not be frozen"}`);
      if (!z.on) { gameBallDrop(z.look); frozen.splice(i, 1); continue; }
    }
    if (z.on && z.look) {   // (the ice look kept on it)
      const zp = list({ key: z.key, limit: 1 })[0]?.position;
      if (zp) gameBallMove(z.look, { x: zp.x, y: zp.y + 0.8, z: zp.z });
    }
    if (frame >= z.until || (z.on && !alive)) { iceThaw(z); frozen.splice(i, 1); }
  }
}
// (v0.13.6) A breath over (ZR let go, or its magic gone): its stream and sound off, what it froze held its whole time from now
let breathVoice: any = null;
function breathHush() { try { breathVoice?.stop(); } catch (e) { /* */ } breathVoice = null; }
function breathOff(a: Attack) {
  breathHush();
  for (const e of fxActors) e.until = Math.min(e.until, frame + 8);
  if (a.iceFor) for (const z of frozen) if (!z.plain) z.until = Math.max(z.until, frame + a.iceFor);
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
  if (lightLate.length) { const li = linkInfo(); if (li) lightTick(li); }   // (v0.13.7)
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
const hasTarget = typeof (playerNs as any).target === "function";
let zlLogs = 0;
/** Whom the game's own lock-on holds, if an enemy. */
function gameTarget(): any {
  if (!hasTarget) return null;
  try { const a = (playerNs as any).target(); return a?.position && isEnemy(a) ? a : null; } catch (e) { return null; }
}
// (v1.0.6) A tall creature, by the metres over its own point that its body goes from and to, and where a shot at it is
// aimed: the Peahat's point is at its blades, its weak root under it, its fruit 3 m up. The rest: half a metre up, as before
const TALL: [RegExp, { from: number; to: number; aim: number; weak?: number }][] = [
  [/^Enemy_Peahat(_AircraftCarrier)?$/, { from: -0.8, to: 3, aim: -0.4, weak: 2 }], [/^Enemy_DungeonBoss_/, { from: 0, to: 3, aim: 0.5 }]];
const tallOf = (a: any) => TALL.find(([re]) => re.test(a?.file || a?.type || ""))?.[1] ?? null;
const aimAt = (a: any): V3 => ({ x: a.position.x, y: a.position.y + (tallOf(a)?.aim ?? 0.5), z: a.position.z });
/** How far a point is from an enemy's body (its line, not its point). */
function bodyDist(a: any, p: V3): number {
  const k = tallOf(a), y = k ? Math.max(a.position.y + k.from, Math.min(a.position.y + k.to, p.y)) : a.position.y;
  return Math.hypot(a.position.x - p.x, y - p.y, a.position.z - p.z);
}
const nearBody = (p: V3, r: number, limit: number): any[] => list({ near: { position: p, within: r + 3 }, nearest: true, limit: 64 })
  .filter((a: any) => a.position && isEnemy(a) && bodyDist(a, p) <= r).sort((a: any, b: any) => bodyDist(a, p) - bodyDist(b, p)).slice(0, limit);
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
let glide: { x: number; y: number; z: number; vx: number; vz: number; run: number; still: number; afterAttack: boolean; drop?: boolean; vy?: number } | null = null;
// (v1.0.8) The Biri and the Stinger over water, or turned into in the middle of a jump: no glide. It held them at the height
// they left from and sank a hand's breadth at a time, took the water's surface for ground and began again on it, never in the
// water. They drop (`drop`), faster and faster as Link falls, unhurt, until they swim or stand
let floorWet = false, floorDry: number | null = null;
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
  if (air) { vault = null; return false; }   // (v0.13.0: it flies over)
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
// ---- floating over stairs (Phantom Ganon, Kotake, Koume, Twinrova, Ganondorf, Poe ...) -----------------------------------
// (v1.0.3) These go where Link walks, `lift` metres over him. On stairs they were jerked up with him at every step; steep ones
// were a wall ahead of him (the stick kept from it, and each few steps flown over as a wall); going down, he was off the ground
// for a moment at each step and floated out over the stairs at the height of the first, to drop onto them metres further on.
// The line through the stairs ahead (as the Keese's, v1.0.2) is what they are drawn along now, no step of it is a wall, and
// no float begins while it goes on
let tread: (OnRamp & { drawn: number | null; at: number; key: string }) | null = null;
function treadTick(link: any) {
  const fl = form ? FORMS[form].float : undefined, at = link.position;
  if (!fl || fl.fly || !at || air || sea || glide || vault || carried()) { tread = null; return; }
  if (!tread || tread.key !== form || Math.hypot(at.x - tread.x, at.z - tread.z) > 2 || Math.abs(at.y - tread.y) > 2) tread = { x: at.x, y: at.y, z: at.z, drawn: null, at: -100, key: form! };
  const T = tread;
  T.x = at.x; T.y = at.y; T.z = at.z;
  const s = pad.state(), sx = s.left?.x ?? 0, sy = s.left?.y ?? 0, v = link.velocity, sp = v ? Math.hypot(v.x, v.z) : 0;
  const d = sp > 0.5 ? { x: v.x / sp, z: v.z / sp } : Math.hypot(sx, sy) > 0.2 ? stickWorld(sx, sy) : null;
  if (!d) { T.ramp = null; return; }
  rampAsk(T, d, { characters: false, ignore: puppetKey ?? undefined }, () => tread === T);
}
/** On stairs (or a slope) as it goes: their line, or null. */
const onTread = (): Ramp | null => (tread && rampAt(tread) !== null ? tread.ramp! : null);
/** The height a floating creature is drawn over: Link's, but on stairs their line, and eased back to his after them. */
function treadLevel(link: any, y: number): number {
  const T = tread;
  if (!T) return y;
  const r = onTread(), v = link.velocity;
  if (T.drawn === null || Math.abs(T.drawn - y) > (r ? 3 : 2) || (!r && frame - T.at > 40)) { T.drawn = null; T.slope = 0; if (!r) return y; T.drawn = y; }
  if (r) {
    const go = v ? v.x * r.dx + v.z * r.dz : 0, line = r.y + r.slope * ((T.x - r.x) * r.dx + (T.z - r.z) * r.dz);
    T.slope = (T.slope ?? 0) + (r.slope - (T.slope ?? 0)) * 0.2;
    T.drawn += Math.max(-0.35, Math.min(0.35, T.slope * go / 60 + (line - T.drawn) * 0.15)); T.at = frame;
  } else { T.slope = 0; T.drawn += (y - T.drawn) * 0.15; }
  return T.drawn;
}
/** What it drops beside stops its way over, not its fall. */
function dropWall(G: NonNullable<typeof glide>) {
  const sp = Math.hypot(G.vx, G.vz);
  if (sp < 0.002) return;
  try {
    void ray({ x: G.x, y: G.y + 0.6, z: G.z }, { x: G.x + G.vx / sp * 0.6, y: G.y + 0.6, z: G.z + G.vz / sp * 0.6 },
             { characters: false, water: false, ignore: puppetKey ?? undefined }).then((h: any) => {
      if (glide === G && h?.hit && (h.normal?.y ?? 0) < 0.6) { G.vx = 0; G.vz = 0; }
    }).catch(() => { /* */ });
  } catch (e) { /* */ }
}
function floatTick(link: any) {
  floatHeld = false;
  if (air) { airTick(link); return; }   // (v0.13.0)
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
             { characters: false, ignore: puppetKey ?? undefined }).then((h: any) => { floorBelow = h?.hit ? h.position.y : null; floorWet = !!h?.hit && h.kind === "water"; }).catch(() => { /* */ });
    if (FORMS[form!].water === "own") void ray({ x: here.x, y: here.y + 0.6, z: here.z }, { x: here.x, y: here.y - 6, z: here.z },
             { characters: false, water: false, ignore: puppetKey ?? undefined }).then((h: any) => { floorDry = h?.hit && !h.inside ? h.position.y : null; }).catch(() => { /* */ });
  } catch (e) { /* */ }
  if (!glide) {
    const grounded = link.onGround !== false || swimming();   // (v0.13.1: a swimmer does not float off)
    if (grounded) {
      wasCarried = false;
      if (lastAt) lastStep = { x: at.x - lastAt.x, z: at.z - lastAt.z };
      lastAt = { x: at.x, z: at.z }; lastLevel = at.y;
      return;
    }
    if ((link.velocity?.y ?? 0) > 0.5 && !wasCarried) return;   // (rising: not his own float)
    if (tread && (onTread() || frame - tread.at < 25) && !wasCarried && floorBelow !== null && at.y - floorBelow < (onTread() ? 2.2 : 1.2)) { lastAt = { x: at.x, z: at.z }; lastLevel = at.y; return; }   // (v1.0.3: down the stairs, not off a ledge)
    let st: string | null = null;
    try { st = animation(link.actor)?.[0]?.name ?? null; } catch (e) { /* */ }
    if (st && CLIMB.test(st)) return;                              // (climbing: the climb guard's, not a float)
    // (v0.9.14: just after a landing, with the floor near below, he only settles: no new glide)
    if (frame - landedAt < 20 && floorBelow !== null && at.y - floorBelow < 1.2) { wasCarried = false; return; }
    // just off the ground (or a carried attack ended off it): the glide begins at the level he left
    const level = lastLevel ?? at.y;
    if (FORMS[form!].water === "own" && !wasCarried && (floorWet || lastLevel === null)) {   // (v1.0.8)
      const v = link.velocity ?? { x: 0, y: 0, z: 0 };
      glide = { x: at.x, y: at.y, z: at.z, vx: v.x / 60, vz: v.z / 60, run: 0, still: 0, afterAttack: false, drop: true, vy: Math.max(0, -v.y) };
      if (floatLogs++ < 60) log.info(`bryblee: form ${form}: dropping from ${at.y.toFixed(1)} m${floorWet ? `, water ${(at.y - (floorBelow ?? at.y)).toFixed(1)} m below` : ""}`);
    } else if (fl.fly) {   // (v0.13.0: off a ledge it flies on, at its height)
      airStart({ x: at.x, y: level, z: at.z }, wasCarried ? { x: 0, z: 0 } : { x: lastStep.x * 60, z: lastStep.z * 60 }, "off the ground");
      wasCarried = false; floatHeld = true;
      return;
    }
    else glide = { x: at.x, y: level, z: at.z, vx: wasCarried ? 0 : lastStep.x, vz: wasCarried ? 0 : lastStep.z, run: 0, still: 0, afterAttack: wasCarried };
    wasCarried = false; wallAhead = false;
    if (!glide.drop && floatLogs++ < 20) log.info(`bryblee: form ${form}: floating off the ground at ${level.toFixed(1)} m`);
  }
  const G = glide;
  if (!G.drop && floorWet && FORMS[form!].water === "own") { G.drop = true; G.vy = 0; }   // (v1.0.8: out over water)
  if (G.drop) {
    G.vy = Math.min(12, (G.vy ?? 0) + 22 / 60);
    const step = G.vy / 60;
    floatHeld = true;
    if (floorDry !== null && G.y - floorDry < Math.max(0.12, step + 0.05)) {   // (on the ground, or on the bed of a pool too shallow to swim in)
      G.y = floorDry + 0.02;
      try { setPosition(link.actor, { x: G.x, y: G.y, z: G.z }); } catch (e) { /* */ }
      glide = null; lastAt = null; lastLevel = floorDry; landedAt = frame;
      return;
    }
    if (++G.still > 600) { glide = null; return; }   // (nothing under it for ten seconds: the game's)
    dropWall(G);
    G.x += G.vx; G.z += G.vz; G.y -= step;
    try { setPosition(link.actor, { x: G.x, y: G.y, z: G.z }); } catch (e) { /* */ }
    return;
  }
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
let camYaw = 0, stickSign = -1, signErr = [0, 0];   // (v0.13.1: -1 until it is learned: a flier flies from the start)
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
  if (mag > 0.5 && sp > 1 && !wall && !glide && !air && !carried() && link.onGround !== false) {
    const vy = Math.atan2(v.x, v.z) * 180 / Math.PI;
    for (const [i, sign] of [[0, 1], [1, -1]] as const) {
      const w = stickWorld(sx, sy, sign);
      signErr[i] = signErr[i] * 0.95 + angDiff(Math.atan2(w.x, w.z) * 180 / Math.PI, vy) * 0.05;
    }
    stickSign = signErr[0] < signErr[1] ? 1 : -1;
  }
  if (wall && frame - wall.f > 3) wall = null;
  if (!at || mag < 0.2 || glide || air || carried()) return;
  const w = stickWorld(sx, sy), r = onTread(), c = r ? rampClear(r) : { climb: 0, over: 0 };   // (v1.0.3: along the stairs, clear of their edges)
  try {
    void ray({ x: at.x, y: at.y + 0.6 + c.over, z: at.z }, { x: at.x + w.x * 1.2, y: at.y + 0.6 + c.over + c.climb * 1.5, z: at.z + w.z * 1.2 },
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
  if (air) return { x: air.x, y: air.y, z: air.z };   // (v0.13.0)
  if (vault) return vaultBody();   // (v0.10.33)
  if (glide) return { x: glide.x, y: glide.y, z: glide.z };
  if (climbHold && frame <= climbHoldUntil) return { ...climbHold };
  return link?.position ?? null;
}
const puppetInfo = () => (puppetKey ? list({ key: puppetKey, limit: 1 })[0] ?? null : null);
export const transformed = () => form !== null;
/** A creature at home in water, under it (later.ts: v1.0.4). */
export const underWater = () => form !== null && sea !== null;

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
// (v0.16.5) The rests' clock, ms: only while the game runs with Link in it. It was the clock on the wall: two minutes in the
// pause menu and a Soul was ready. Not in the pause menu, a menu that stops Link (Quick Select: player.state() is null then),
// a cutscene, a loading, or with the game closed
let playClock = 0;
export function setInPlay(on: boolean, dt = 0) {
  inPlay = on;
  if (!on || !(dt > 0)) return;
  let there = true;
  try { const st = (playerNs as any).state; if (typeof st === "function") there = st() !== null; } catch (e) { /* */ }
  if (there) playClock += Math.min(dt, 0.25) * 1000;   // (a hitch is no quarter of a minute)
}
// A creature lifts nothing and opens no chest (v0.9.31): while one is near Link, A is kept from the game. Liftable things
// are the actors whose snapshot has a liftable state (pots, boxes, rocks, bombs: `lift`, free on the ground); chests are
// the game's treasure boxes, Obj_TBox_* (not their pedestals). Looked for every 5 frames.
// (v0.9.33: the ring hidden a little further out than the game shows it, and kept hidden until Link is further away
// again, so neither its open nor its close is seen; looked for every 2 frames)
const GRAB_NEAR = 2.5, CHEST_NEAR = 3.0, GRAB_FAR = 3.5, CHEST_FAR = 4.0;
const CHEST = /^Obj_(HrlCity_Shop_)?TBox_(A_|GlassTruth)/;
let grabNear = false, grabLogged = "";
// (v1.0.2) A creature does not talk: near someone who does (the game's Npc_ actors, but for Navi, fairies and what is no
// person), A is kept from the game and its "Talk" is not shown, as by a pot. Who Navi points out counts further off too (a
// shopkeeper over a counter; Longshot 4.3's player.attention). A door ahead of Link still opens with someone standing by it
const TALK_NEAR = 3.5, TALK_FAR = 4.5, DOOR_NEAR = 2.2;
const TALKER = /^Npc_(?!Navi|Bryblee|Fairy|Equipment|EventStarter|Narrator|Dream|Animal)/, DOOR = /^(Obj_\w*Door_(?!Hinge)|ShutterLocator_|DoorLocator_)/;
let talkWarned = false;
/** Someone to talk to by Link (its name), or "". */
function talkerNear(link: any, all: any[]): string {
  const far = grabNear ? TALK_FAR : TALK_NEAR, fw = forward();
  let who = "", whoAt = 1e9, door = 1e9;
  for (const a of all) {
    if (!a.position || a.key === puppetKey) continue;
    const dx = a.position.x - link.position.x, dz = a.position.z - link.position.z, d = Math.hypot(dx, dz), file = a.file || a.type || "";
    const ahead = d < 0.6 || (dx * fw.x + dz * fw.z) / d > 0.5;
    if (TALKER.test(file)) { if (d <= far && d + (ahead ? 0 : 1.5) < whoAt) { who = file; whoAt = d + (ahead ? 0 : 1.5); } }
    else if (ahead && d <= DOOR_NEAR && d < door && DOOR.test(file)) door = d;
  }
  if (who) return door < whoAt ? "" : who;
  try {
    const at = (playerNs as any).attention?.(), file = at?.target ? at.target.file || at.target.type || "" : "";
    if (TALKER.test(file) && door > DOOR_NEAR) return file;
  } catch (e) { if (!talkWarned) { talkWarned = true; log.info(`bryblee: whom Navi points out is not told: ${e}`); } }
  return "";
}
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
    const all = list({ near: { position: link.position, within: Math.max(grab, chest, TALK_FAR) }, nearest: true, limit: 48 });
    for (const a of all) {
      if (a.key === puppetKey || a.type === "Player" || !a.position) continue;
      const d = Math.hypot(a.position.x - link.position.x, a.position.z - link.position.z);
      if ((a.lift === "free" && d <= grab) || (CHEST.test(a.file || "") && d <= chest)) { found = a.file || a.type || "?"; break; }
    }
    if (!found) found = talkerNear(link, all);   // (v1.0.2)
  } catch (e) { /* */ }
  grabNear = !!found;
  grabPrompt(grabNear || wading() || onLake());   // (v0.15.5: in water, no Dive and no Dash)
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
        if (form && air) {   // (v0.13.0: in free flight: moved by the mod; v0.13.1: just over the ground, the stick let go, A is Link's: doors, talking)
          const at0 = air.low && Math.hypot(d.left?.x ?? 0, d.left?.y ?? 0) < 0.2;
          if (d.left) { d.left.x = 0; d.left.y = 0; }
          if (!at0) d.buttons.a = false;
          d.buttons.x = false;
        }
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
        if (form && FORMS[form].zlStill && d.buttons.zl && d.left) { d.left.x = 0; d.left.y = 0; }   // (v0.14.2)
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
        if (form && FORMS[form].noGuard && d.buttons.zl) {   // (v0.13.0: no shield; ahead is its mark's way)
          d.buttons.zl = false;
          if (zlTarget && d.left && !atk) {
            const m = Math.hypot(d.left.x, d.left.y), fw = forward(), a = Math.atan2(fw.x, fw.z) * 180 / Math.PI - camYaw;
            d.left.x = stickSign * Math.sin(rad(a)) * m; d.left.y = Math.cos(rad(a)) * m;
          }
        }
        if (form && (wading() || onLake())) { d.buttons.a = false; d.buttons.x = false; }   // (v0.15.5: Link's dive and dash)
        if (form && grabNear) d.buttons.a = false;   // (v0.9.31: a pot, a box or a chest by Link: not lifted, not opened; v1.0.2: nobody talked to)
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
function cancelOwn() {
  if (puppetKey) setAnimationRules([puppetKey, ...(copy?.key && !(form && FORMS[form].fxActor) ? [copy.key] : []), ...broodKeys()].map((key): any => ({ key, slot: 0, cancel: true })).concat(fearRules()));   // (v0.13.0: and the effect copy's; v1.0.4: and the frightened's)
}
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
  rate = rate ?? FORMS[form!].animRate;   // (v0.13.0)
  try { play(p.actor, 0, n, { blend }); } catch (e) { log.warn(`bryblee: form ${form}: ${n}: ${e}`); }
  copyPlay(n, blend, rate);   // (v0.13.0: the effect copy does what it does)
  if (rate) setAnimRate(p.actor, 0, rate); else clearAnimRate(p.actor, { slot: 0 });
  // (v0.10.1: the same state on the form's other body slots: Ganon's legs)
  for (const sl of FORMS[form!].bodySlots ?? []) {
    try { play(p.actor, sl, FORMS[form!].slotAs?.[n]?.[sl] ?? n, { blend }); if (rate) setAnimRate(p.actor, sl, rate); else clearAnimRate(p.actor, { slot: sl }); }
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
  if (n) show(p, n, blend, n !== f.roles[r][0] ? f.rates?.[r] : r === "idle" || r === "turn" ? f.idleRate : undefined);   // (v0.13.1: idleRate)   // (a borrowed state's speed)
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
// (v1.0.6) A model's `visible` can be written in play only: a scene that began (the owl, a first look at a place, a first
// find) had Link hidden to its end, and nobody was in it. His materials, held hidden one by one, can be let go in any mode. So
// as he transforms both are done; once every one of his materials reads hidden, his model is shown again with nothing of it
// drawn (`veilOk`), and as a scene begins he is there at once (cutsceneStarts). What does not fit (64 materials a mod) or does
// not take stays hidden the old way. His own effects, drawn again with his model, are kept out (Ply_*)
let veil: { actor: any; name: string }[] = [], veilGear: string[] = [], veilOk = false, veilAt = -1, veilTries = 0, veilBad = 0, veilLogs = 0, veilFx: any = null;
const VEIL_MOST = 58;
function veilAdd(actor: any): boolean {
  const F = actorsNs as any;
  if (typeof F.materials !== "function" || typeof F.setMaterialVisible !== "function") return false;
  try {
    const ms = F.materials(actor) as { name: string }[] | null, had = new Set(veil.filter((v) => v.actor === actor).map((v) => v.name));
    if (!ms?.length) return false;
    const more = ms.filter((m) => !had.has(m.name));
    if (veil.length + more.length > VEIL_MOST) return false;
    for (const m of more) { if (!F.setMaterialVisible(actor, m.name, false)) return false; veil.push({ actor, name: m.name }); }
    return true;
  } catch (e) { if (veilLogs++ < 5) log.warn(`bryblee: materials cannot be hidden: ${e}`); return false; }
}
function veilDrop() {
  for (const v of veil) { try { (actorsNs as any).setMaterialVisible(v.actor, v.name, true); } catch (e) { /* (gone) */ } }
  veil = []; veilGear = []; veilOk = false; veilAt = -1; veilTries = 0; veilBad = 0;
  if (veilFx) { try { veilFx.release(); } catch (e) { /* */ } veilFx = null; }
}
const bare = (actor: any): boolean => { try { const ms = (actorsNs as any).materials(actor); return !!ms?.length && ms.every((m: any) => !m.visible); } catch (e) { return false; } };
/** Each frame as a creature: the change from the one way to the other, and what he takes on meanwhile. */
function veilTick(link: any) {
  if (veilAt >= 0 && frame >= veilAt) {
    if (bare(link.actor)) {
      veilAt = -1;
      const ps = (gfxNs as any).particles ?? (gfxNs as any).default?.particles;
      try { veilFx = ps?.hide?.("Ply_*") ?? null; } catch (e) { /* */ }
      veilOk = setVisible(link.actor, true) !== false;
      for (const key of veilGear) { const a = list({ key, limit: 1 })[0]; if (a && bare(a.actor)) { setVisible(a.actor, true); hidden = hidden.filter((k) => k !== key); } }
      if (veilLogs++ < 20) log.info(`bryblee: Link hidden by his materials (${veil.length}): a scene can show him`);
    } else if (++veilTries > 6) {
      log.warn("bryblee: Link's materials do not stay hidden: his model is hidden as before (a scene that begins will not show him)");
      veilDrop(); setVisible(link.actor, false);
    } else veilAt = frame + 10;
    return;
  }
  if (frame % 30 !== 0) return;
  if (veilOk) {
    if (bare(link.actor)) veilBad = 0;
    else if (!veilAdd(link.actor) || ++veilBad > 3) { log.warn("bryblee: a part of Link was shown again: his model is hidden as before"); veilDrop(); setVisible(link.actor, false); }
  } else if (link.visible) setVisible(link.actor, false);   // (the game may show him again, and draw an item he takes out)
  for (const a of list({ near: { position: link.position, within: 1.5 }, limit: 32 })) {
    if (!/^(Weapon_|Armor_)/.test(a.file) || !a.visible || (veilGear.includes(a.key) && bare(a.actor))) continue;
    if (setVisible(a.actor, false)) hidden.push(a.key);
  }
}
function setLinkShown(link: any, shown: boolean) {
  if (!shown) {
    setVisible(link.actor, false);
    // (his sword, shield and worn mask are actors of their own, bound to him: hide the ones on him)
    veilDrop(); hidden = [];
    const him = veilAdd(link.actor);
    for (const a of list({ near: { position: link.position, within: 1.5 }, limit: 32 }))
      if (/^(Weapon_|Armor_)/.test(a.file)) { if (setVisible(a.actor, false)) hidden.push(a.key); if (him && veilAdd(a.actor)) veilGear.push(a.key); }
    if (him) veilAt = frame + 8; else veilDrop();
  } else {
    veilDrop();
    setVisible(link.actor, true);
    for (const key of hidden) { const a = list({ key, limit: 1 })[0]; if (a) setVisible(a.actor, true); }
    hidden = [];
  }
}

// ---- what a form can take (v0.9.18) ---------------------------------------------------------------------------
// Each time Link is a creature it takes at most two hearts (hits that land and blocks it cannot make); then he is
// turned back by force and that Soul rests three minutes (of play: v0.16.5, `playClock`): its quick-menu tile
// and HUD show the time left (minutes rounded up while more than one is left, then seconds), and ZR does nothing with
// it until then. Turning back otherwise, or dying, leaves no rest. Not kept past a restart of the game.
const FORM_LIFE = 8;                  // (quarter hearts: two hearts)
const REST_MS = 3 * 60 * 1000;   // (v0.16.4: three minutes, the user's choice; five before)
// (v0.16.4) Told on the screen (restNotice.tsx, set by main.ts): a Soul that begins to rest and why, or ZR pressed with one
let restSay: ((soul: string, left: () => number, why: string) => void) | null = null;
export function onRest(f: (soul: string, left: () => number, why: string) => void) { restSay = f; }
function restTell(soul: string, why: string) { try { restSay?.(soul, () => restLeft(soul), why); } catch (e) { log.warn(`bryblee: the notice of a resting Soul: ${e}`); } }
let taken = 0, wornOut = false;
// (v0.13.5) Turning back and into the creature again does not heal it: what each Soul has taken is kept for a minute after
// it is left, in play (menus and pauses do not count), and goes on from there. Nothing shows it. A whole minute as Link or
// another creature, its rest, or Try Again clears it
const HURT_KEEP = 60 * 60;   // (frames)
const hurtKept = new Map<string, { taken: number; at: number }>();
function hurtStart(soul: string): number {
  const had = hurtKept.get(soul);
  hurtKept.delete(soul);
  if (!had || frame - had.at >= HURT_KEEP) return 0;
  log.info(`bryblee: form ${soul}: hurt still, ${had.taken} of ${FORM_LIFE} (left ${((frame - had.at) / 60).toFixed(0)} s ago)`);
  return had.taken;
}
function hurtEnd(soul: string, why: string) {
  if (why === "Link fell") return;
  // (the last hit and B at once: its rest all the same)
  if (wornOut && restLeft(soul) <= 0) { restUntil.set(soul, playClock + REST_MS); restShown.delete(soul); restIcon(soul, true); restSave(true); log.info(`bryblee: two hearts taken: ${soul} rests three minutes`); restTell(soul, "Too much damage!"); }
  if (restLeft(soul) > 0) hurtKept.delete(soul);
  else if (taken > 0) hurtKept.set(soul, { taken, at: frame });
}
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
  try { setIconFn(usableRef(soul), resting || tooBig.has(soul) ? `Item_M034d9bfb_Grey${soul}` : ""); if (lookLogs++ < 90) log.info(`bryblee: Soul ${soul}: ${resting || tooBig.has(soul) ? "grey" : "its own"} icon`); }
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
function restLeft(soul: string): number { return Math.max(0, (restUntil.get(soul) ?? 0) - playClock); }
// The resting Souls and their time left, for the HUD (restHud.tsx): each by its item's name, as the game draws its icon
// (v0.13.0) `on`: the Soul in use and the time left of it, for a form only usable a while
export function restingSouls(): { id: string; item: string; left: number; on?: boolean }[] {
  const out: { id: string; item: string; left: number; on?: boolean }[] = [];
  const u = form ? useLeft.get(form) : undefined;
  if (form && u && FORMS[form].use) out.push({ id: form, item: `Item_M034d9bfb_Soul${form}`, left: Math.max(1, u.left) * 1000 / 60, on: true });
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
  const now = playClock;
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
  restSave(true); useLeft.clear(); hurtKept.clear();   // (v0.13.0)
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
    const now = playClock;
    for (const s of USABLE_SOULS) {
      const left = Math.min(REST_MS, Number(kept?.[s.id] ?? 0));   // (v0.16.4: one saved with five minutes)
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

// (v1.0.4) The big ones only where there is room for them: not in a house, a shop or a narrow passage, where they stood through
// the walls (Volvagia filled the lake's laboratory). What each needs, by its own model: the shorter side of the place and its
// height, metres (houses and shops are 8 to 12 m across, the halls of the temples and the boss rooms 20 and more; under the
// open sky three fifths of the side do). One that goes into a place clearly smaller than that turns back after two
// seconds; the others go anywhere, as before
const ROOM: Record<string, { side: number; high: number }> = {
  Volvagia: { side: 18, high: 8 }, KingDodongo: { side: 15, high: 6 }, Gohma: { side: 15, high: 6 }, Ganon: { side: 15, high: 6.5 },
  Twinrova: { side: 15, high: 6.5 }, Peahat: { side: 14, high: 5.5 }, Moblin: { side: 10, high: 4 }, Dodongo: { side: 6, high: 2 } };
const isBig = (soul: string) => (ROOM[soul]?.side ?? 0) >= 13;
let roomSay: ((soul: string) => void) | null = null, roomLogs = 0, roomAsked = false, tight = 0;
export function onNoRoom(f: (soul: string) => void) { roomSay = f; }
const roomText = (r: Room, n: { side: number; high: number }) => `${r.side.toFixed(1)} m across, ${r.high.toFixed(1)} m high${r.open ? ", open sky" : ""}; it needs ${n.side} and ${n.high}`;
function roomTell(soul: string) { try { roomSay?.(soul); } catch (e) { log.warn(`bryblee: the notice of a place too small: ${e}`); } }
/** Every half second while a big one is out: true once it has been in too small a place for two seconds. */
function roomTick(link: any): boolean {
  const need = form ? ROOM[form] : undefined;
  if (!need) return false;
  if (frame % 30 === 0 && !roomAsked && link.position) {
    const was = puppetKey, soul = form!;
    roomAsked = true;
    roomAt({ ...link.position }).then((r) => {
      roomAsked = false;
      if (!r || puppetKey !== was) return;
      tight = fits(r, need, 0.85) ? 0 : tight + 1;
      if (tight === 1 && roomLogs++ < 40) log.info(`bryblee: form ${soul}: a small place (${roomText(r, need)})`);
    }).catch(() => { roomAsked = false; });
  }
  return tight >= 4;
}
// (v1.0.9) What Quick Select and ZR's icon show of the Souls: one too big for the place he is in dimmed, as the game dims an item
// that can't be used there; the water ones (Biri, Stinger, and the Tektite, blue on it) lit in water, where the game dims every item (it does so before it looks at the
// item's own row, so the row's IsUsableSelectItemInWater, which the first two have, is not asked). Longshot patch 0009's
// items.setUsableLook; without it a Soul too big has the grey icon of a resting one, and the water ones stay dim
const lookFn: ((item: string, look: string) => void) | null =
  typeof (itemsNs as any).setUsableLook === "function" ? (itemsNs as any).setUsableLook : null;
const WET_SOULS = USABLE_SOULS.map((s) => s.id).filter((id) => FORMS[id]?.water === "own" || !!FORMS[id]?.blue);   // (the Tektite: blue there, it stands on the water)
const lookOf = new Map<string, string>(), tooBig = new Set<string>();
let lookFailed = false, lookLogs = 0, lookSaid = "", lookBusy = false, lookAt: V3 | null = null, lookAge = 0, lookWet = false, wetBusy = false;
function look(soul: string, how: string) {
  if ((lookOf.get(soul) ?? "") === how) return;
  lookOf.set(soul, how);
  if (lookFn) {
    if (lookFailed) return;
    try { lookFn(usableRef(soul), how); } catch (e) { lookFailed = true; log.warn(`bryblee: Soul ${soul}: its look (${how || "the game's"}) refused: ${e}`); }
    return;
  }
  if (!lookFailed) { lookFailed = true; log.warn("bryblee: this Longshot has no items.setUsableLook (longshot-patches/0009): Souls too big for a place are shown grey, and the water ones dim in water"); }
  if (how === "dimmed") tooBig.add(soul); else tooBig.delete(soul);
  if (how !== "lit") restIcon(soul, restLeft(soul) > 0);
}
function lookTick(worn: boolean) {
  if (!worn && !form) {   // (the mask off: no Soul is listed)
    if (lookOf.size) { for (const s of [...lookOf.keys()]) look(s, ""); lookOf.clear(); lookAt = null; lookWet = false; }
    return;
  }
  // The water: three times a second
  if (frame % 20 === 7 && !wetBusy) {
    const at = linkInfo()?.position;
    const set = (wet: boolean) => {
      if (wet !== lookWet && lookLogs++ < 60) log.info(`bryblee: Quick Select: ${wet ? `in water: ${WET_SOULS.join(", ")} lit` : "out of the water"}`);
      lookWet = wet;
      for (const s of WET_SOULS) look(s, wet ? "lit" : "");
    };
    if (form && FORMS[form].water === "own") set(!!sea || depth > 0.5);
    else if (skate) set(true);
    else if (at) { wetBusy = true; waterOver({ ...at }).then((d) => { wetBusy = false; set(d > 0.5); }).catch(() => { wetBusy = false; }); }
  }
  // The place: once he has gone a metre from where it was last measured, and every five seconds
  if (frame % 45 === 22 && !lookBusy && !roomAsked) {
    const at = linkInfo()?.position;
    if (!at || (lookAt && Math.hypot(at.x - lookAt.x, at.y - lookAt.y, at.z - lookAt.z) < 1 && ++lookAge < 7)) return;
    lookBusy = true; lookAge = 0; lookAt = { x: at.x, y: at.y, z: at.z };
    roomAt({ ...at }).then((r) => {
      lookBusy = false;
      if (!r || !lookAt) return;
      const small: string[] = [];
      for (const s in ROOM) { const no = !fits(r, ROOM[s]); if (no) small.push(s); look(s, no ? "dimmed" : ""); }
      const say = small.join(", ");
      if (say !== lookSaid) { lookSaid = say; if (lookLogs++ < 60) log.info(`bryblee: Quick Select: ${r.side.toFixed(1)} m across, ${r.high.toFixed(1)} m high${r.open ? ", open sky" : ""}: ${say ? `too small for ${say}` : "room for all"}`); }
    }).catch(() => { lookBusy = false; });
  }
}
async function start(soul: string) {
  const f = FORMS[soul];
  let link = linkInfo();
  if (!f || !link || !link.position || busy) return;
  if (SEIZED.test(linkState(link)) || holder(link, /^Attack_Loop$/)) return;   // (v0.13.2: not while a ReDead holds him)
  const resting = restLeft(soul);
  if (resting > 0) {
    if (restLogs++ < 20) log.info(`bryblee: Soul ${soul} is resting: ${Math.ceil(resting / 1000)} s left`);
    restTell(soul, "");   // (v0.16.4)
    return;
  }
  busy = true;
  try {
    const need = ROOM[soul];   // (v1.0.4)
    if (need) {
      let r: Room | null = null;
      try { r = await roomAt({ ...link.position }); } catch (e) { log.warn(`bryblee: the room round Link cannot be measured: ${e}`); }
      if (r && !fits(r, need)) {
        if (roomLogs++ < 40) log.info(`bryblee: no room for ${soul} here: ${roomText(r, need)}`);
        roomTell(soul);
        return;
      }
      if (r && roomLogs++ < 40) log.info(`bryblee: room for ${soul}: ${roomText(r, need)}`);
      link = linkInfo();
      if (!link?.position || form) return;
      tight = 0;
    }
    yaw = link.rotation?.yaw ?? 0;
    // (v0.16.0: red as he transforms; where he swims, blue: red it would be turned back at once)
    const types = f.blue && (await waterOver(link.position)) >= SWIM - 0.25 ? [f.blue, ...f.puppets] : f.puppets;
    for (const type of types) {
      const key = await spawn({ type, position: link.position, rotation: { yaw } });
      if (!key) { log.warn(`bryblee: form ${soul}: the game made no ${type}`); continue; }
      const p = list({ key, limit: 1 })[0];
      const now = linkInfo();
      if (!p || !now) { remove(key); continue; }
      taken = hurtStart(soul); wornOut = false; flashAt = -1;
      plainPuppet = /FormP$/.test(type); mimicBones = null; mimicFailed = false; mimicLogs = 0; ramAt.clear();
      blue = type === f.blue; colour = null; colourWant = 0; skate = null; bedUnder = 0; coat(soul);   // (v0.16.0)
      puppetKey = key; form = soul; playsLogged = 0; role = null; atk = null; queued = false; comboStep = 0; hop = null; hopArmed = 0;
      goneOn = false; auraAt = frame + 20; refusedFx.clear(); touched.clear();   // (v0.12.0)
      copy = null; copyUsed = false; copyAt = frame + 8; copyAura = 0; copyAsked.length = 0; showing = "";   // (v0.13.0)
      mates.length = 0; mateAt = frame + 6; burning.clear(); whirlYaw = 0; air = null; sea = null; boom = null; bound = false; useStart(soul); larvae.length = 0; depth = 0; wetFor = 0; beat = null;
      tail = null; brood.length = 0; drawnFor = null;   // (v0.14.0)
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
  Tektite: { step: 3, attack: 3, swing: 1, jump: 3, hop: 2, land: 3, hurt: 3, appear: 3, skate: 1, stroke: 3, splash: 2 },
  // (v0.12.0: group 2)
  Keese: { step: 3, attack: 3, dash: 1, hurt: 2, appear: 3 },
  GohmaLarva: { step: 4, run: 4, attack: 3, jump: 1, land: 3, hurt: 3, appear: 3 },
  BabyDodongo: { step: 4, attack: 3, jump: 3, land: 3, hurt: 2, burrow: 2, emerge: 2, appear: 1 },
  TorchSlug: { step: 3, run: 3, attack: 2, jump: 1, land: 3, hurt: 2, appear: 1 },
  Freezard: { step: 3, attack: 1, dash: 1, breath: 1, breathloop: 1, hurt: 3, appear: 1 },
  Floormaster: { step: 4, attack: 1, dash: 1, hurt: 1, appear: 1 },
  Guay: { step: 4, attack: 1, dash: 1, hurt: 2, appear: 3 },
  Poe: { step: 3, rattle: 3, attack: 1, charge: 1, dash: 1, vanish: 2, return: 1, hurt: 3, appear: 2 },
  Biri: { step: 4, attack: 1, swing: 1, hurt: 3, appear: 2 },
  Peahat: { fly: 1, attack: 1, swing: 1, throwvoice: 3, hurt: 1, appear: 2 },
  Leever: { fly: 1, attack: 1, burrow: 2, emerge: 3, hurt: 3, appear: 1 },
  Stinger: { attack: 3, dash: 1, swing: 1, burrow: 3, emerge: 3, hurt: 3, appear: 3 },
  // (v0.14.0: group 3)
  Gohma: { step: 6, rattle: 4, attack: 1, charge: 1, swingbig: 1, pull: 1, layvoice: 3, lay: 3, spawn: 1, eggland: 3, hatch: 3, hurt: 3, guard: 2, appear: 3 },
  Volvagia: { fly: 1, rattle: 3, attack: 2, dash: 1, breath: 1, breathloop: 1, hurt: 2, appear: 3 },
};
// a footstep each this many metres, walking and running (the creature's own stride, by eye from its clips)
const STRIDE: Record<string, { walk: number; run: number }> = { Stalfos: { walk: 1.0, run: 1.7 }, Lizalfos: { walk: 0.9, run: 1.5 },
  // (v0.10.0, first guesses by size: the study corrects them)
  Moblin: { walk: 1.3, run: 2.2 }, Dinolfos: { walk: 1.0, run: 1.6 },
  SkullKid: { walk: 0.6, run: 1.0 }, Wolfos: { walk: 0.9, run: 1.6 }, DarkLink: { walk: 0.8, run: 1.4 },
  GerudoThief: { walk: 0.8, run: 1.4 }, IronKnuckle: { walk: 1.4, run: 2.0 }, Ganon: { walk: 3.0, run: 4.0 },
  Stalchild: { walk: 0.6, run: 0.9 }, KingDodongo: { walk: 2.5, run: 3.5 }, Dodongo: { walk: 1.2, run: 1.8 },
  Tektite: { walk: 0.8, run: 1.2 },
  // (v0.12.0: group 2; a flier's are its wing beats)
  Keese: { walk: 0.8, run: 2.4 }, GohmaLarva: { walk: 0.8, run: 1.1 }, BabyDodongo: { walk: 0.9, run: 1.2 }, TorchSlug: { walk: 0.8, run: 1.1 },
  Freezard: { walk: 2.0, run: 3.0 }, Floormaster: { walk: 0.6, run: 0.9 }, Guay: { walk: 1.4, run: 2.6 }, Poe: { walk: 2.2, run: 3.0 },
  Biri: { walk: 1.6, run: 2.0 }, Gohma: { walk: 2.0, run: 2.6 } };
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
  if (why === "a map change") sceneSoul = null;
  if (!form) return;
  grabNear = false; grabPrompt(false);
  raiseMask(why !== "the mask came off" && why !== "D-pad up");
  if (puppetKey) remove(puppetKey);
  if (shot) { try { shot.ball?.release(); } catch (e) { /* */ } try { shot.hum?.stop(); } catch (e) { /* */ } ballFxDrop(shot.fx); gameBallDrop(shot.game); gameBallDrop(shot.hit ?? null); shot = null; }
  lightLate.length = 0;
  dropCharge();
  aimEnd();
  vault = null; vaultBusy = false;
  copyDrop(); matesDrop(); burnEnd(); boomDrop(); useEnd(form); hurtEnd(form, why); swarmDrop();   // (v0.13.0)
  jetsDrop(); broodDrop(); tail = null; drawnFor = null;   // (v0.14.0)
  if (sea) {   // (v0.15.5: turned back under water: he comes up at 1.8 m/s, and is not hurt for want of air on the way)
    const up = Math.max(0, sea.top - (air?.y ?? sea.top));
    if (up > 1.2 && setInvincible) { try { if (invOn || setInvincible(true)) { invOn = true; invAfter = Math.max(invAfter, frame + Math.min(1800, Math.round(up / 1.8 * 60) + 90)); } } catch (e) { /* */ } }
    sea = null; depth = 0;
  }
  if (air) { softFall = true; softAt = frame; }   // (v0.13.0: Link is where it was, and falls from there unhurt)
  air = null;
  if (colour?.key) remove(colour.key);   // (v0.16.0)
  colour = null; colourWant = 0; skateDrop(); blue = false; coat(form);
  fxDropAll();   // (v0.10.38: its flames and landed shots gone with it: a breath cut short left one burning)
  damageRulesOff();   // (v0.10.40: Link's own blows at their full strength again)
  iceThawAll();  // (v0.10.39: nothing left frozen)
  fearDrop(); tight = 0;   // (v1.0.4)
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
  return { ...a, lunge: { from: l.from, to: l.to, distance, even: true }, alt: a.alt ?? alt };   // (v0.12.0: a flier's own heights kept)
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
const SHOW_HITBOX = false;   // (v0.17.0: a setting until then. true while a new form's reach is tuned)
function hitAreaTick(p: any) {
  if (hitAreaFailed || !form || !p?.position || !SHOW_HITBOX) { hitAreaClear(); bladeDrawClear(); return; }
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
  if (sea && e.type === "Player" && (e.amount ?? 0) > 0 && !e.ownerType && (!e.sourceType || e.sourceType === "Player")) {   // (v0.15.5: the want of air: it breathes water)
    try { const life = flags.get("PlayerStatus.Life"); if (typeof life === "number") flags.set("PlayerStatus.Life", life + e.amount); } catch (ex) { /* */ }
    if (reachLogs++ < 30) log.info(`bryblee: form ${form}: ${e.amount} taken under water (${e.damageType ?? "no type"}): given back`);
    return;
  }
  if (boom && /Bomb/.test(e.sourceType || "")) boom.heard = true;   // (v0.13.0: something took its blast)
  if (e.type === "Player" && FORMS[form].shock && (e.amount ?? 0) > 0) shockBack(e);   // (v0.13.0)
  if (e.type === "Player" && (BINDERS.test(`${e.ownerType || ""} ${e.sourceType || ""}`) || (!e.ownerType && !e.sourceType && holder(linkInfo(), /^Attack_/)))) { bound = true; return; }   // (v0.13.2: their only blow is their hold)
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
      // (v0.10.16: destroyed: turned back at the next tick and the Soul rests three minutes, as two hearts taken do)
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
    else { if (FORMS[form].shock) shockBack(e); unblock(e); }   // (v0.13.0)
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
// (v0.12.0) out of the world for a part of its attack (`gone`): not drawn, Link untouchable
let goneOn = false, goneLogs = 0;
function goneNow(): boolean {
  const g = atk && !atk.ranged ? atk.a.gone : undefined;
  return !!g && atk!.n >= g[0] && atk!.n < g[1];
}
function goneTick(p: any) {
  const g = goneNow();
  if (g === goneOn) return;
  goneOn = g;
  if (g && copyUsed) copyDrop();   // (v0.13.0: nothing of it shows while it is gone)
  try { setVisible(p.actor, !g); } catch (e) { log.warn(`bryblee: form ${form}: ${g ? "not hidden" : "not shown again"}: ${e}`); }
  if (goneLogs++ < 20) log.info(`bryblee: form ${form}: ${g ? "gone from sight" : "there again"}`);
}
// (v0.12.0) its lasting effects (`aura`): asked a moment after it is made (its effects are still loading) and again as
// they run out
let auraAt = 0, auraLogs = 0;
function auraTick(p: any, f: Form) {
  if (!f.aura || f.auraCopy || !emitFx || goneNow() || frame < auraAt) return;
  auraAt = frame + f.aura.every;
  for (const k of f.aura.keys) {
    try { const ok = emitFx(p.actor, k); if (auraLogs++ < 6) log.info(`bryblee: form ${form}: its ${k} ${ok ? "asked" : "refused"}`); }
    catch (e) { if (auraLogs++ < 6) log.warn(`bryblee: form ${form}: ${k}: ${e}`); }
  }
}
function invincibleTick() {
  if (!setInvincible) return;
  const f = form ? FORMS[form] : undefined;
  const h = f?.float ? flierHeight() : 0;
  const high = invOn ? h >= INV_DOWN : h >= INV_UP;
  const armor = !!f?.frontArmor && armorClear();
  const want = high || armor || goneNow() || !!boom?.up || (!!sea && !seaNear);   // (v0.12.0: under the ground, or vanished; v0.13.0: about to blow up)
  if (want === invOn) return;
  try {
    const ok = setInvincible(want);
    if (ok) invOn = want;
    if (f?.frontArmor) { if (armorLogsInv++ < 40) log.info(`bryblee: form ${form}: ${want ? "nothing behind: his armour holds (invincible)" : "an enemy behind him: he can be hit"}${ok ? "" : ": refused"}`); }
    else if (invLogs++ < 40) log.info(`bryblee: form ${form}: Link ${want ? "untouchable" : "can be hit again"} (${h.toFixed(1)} m up${ok ? "" : ": refused"})`);
  } catch (e) { log.warn(`bryblee: Link cannot be held invincible: ${e}`); }
}
function invincibleEnd() {
  if (invOn && frame < invAfter) return;   // (v0.13.0: its own blast still going: let go by tick)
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
// ---- (v0.13.7) what is there to break -----------------------------------------------------------------------------
// The game's pots, crates, small rocks, grass and signs, by their files: they have a life of their own (pots, grass and
// small rocks 1, crates 5), and one at 0 breaks and drops what it holds as from any blow. The cracked walls, floors and
// boulders (WallCrack: a bomb's or the hammer's) are left whole
const BREAKS = /^(Obj_(Pot|BrokenBox|LiftRock|Plant_|Gerudo_HorsebackArcheryPot|SignBoard|GuidePost|Kokiri_Signboard|Zora_(GuidePost|SignBoard))|Land_Kokiri_(Plant_G|Zenmai)|Land_kokiri_Plant)/;
let breakLogs = 0;
function breakRound(link: any, at: V3, radius: number, low: number, high: number, by: string) {
  let n = 0;
  for (const a of list({ near: { position: at, within: radius }, nearest: true, limit: 96 })) {
    if (n >= 24) break;   // (the rest next frame: a mod writes to 64 actors a frame at most)
    if (!a.position || hitKeys.has(a.key) || !BREAKS.test(a.file || "") || (a.life ?? 0) <= 0) continue;
    if (a.lift && a.lift !== "free") continue;
    const dy = a.position.y - at.y;
    if (dy < -low || dy > high) continue;
    hitKeys.add(a.key); n++;
    const ok = a.actor.damage(40, link.actor);
    if (breakLogs++ < 60) log.info(`bryblee: form ${form}: ${by} ${ok ? "broke" : "did not break (the game refused the hit)"} ${a.file}, ${Math.hypot(a.position.x - at.x, a.position.z - at.z).toFixed(1)} m off`);
  }
}
// ---- (v0.13.7) the light arrow's blow ------------------------------------------------------------------------------
// Bryblee_LightHit (tools/gen_light_hit.py): hidden in Ganondorf's and Phantom Ganon's energy balls as they fly and for
// LIGHT_STAYS frames where they burst, its blow a light arrow's (type Arrow, element Light), so the game's own rules say
// what it does: the cores in Ganon's castle, eye and crystal switches, enemies light stuns. A core or a pot still whole
// LIGHT_LATE frames after the burst takes the script's hit (a core has a life of 1, and its room goes by that)
const LIGHT_STAYS = 24, LIGHT_LATE = 16;
const CORE = /^Obj_InsideGanonCastle_Core_/;
const lightLate: { at: V3; when: number }[] = [];
let lightLogs = 0;
function lightNear(at: V3): any {
  for (const a of list({ near: { position: at, within: 1.4 }, nearest: true, limit: 24 })) if (CORE.test(a.file || "") && (a.life ?? 0) > 0) return a;
  return null;
}
function lightTick(link: any) {
  for (let i = lightLate.length - 1; i >= 0; i--) {
    const l = lightLate[i];
    if (frame < l.when) continue;
    lightLate.splice(i, 1);
    const core = lightNear(l.at);
    if (core) { const ok = core.actor.damage(4, link.actor); log.info(`bryblee: form ${form}: ${core.file} still whole after its light: the script's hit ${ok ? "made" : "refused by the game"}`); }
    breakRound(link, l.at, 1.6, 1.6, 1.6, "its light");
  }
}
function lightBurst(s: Shot) {
  if (!s.hit) return;
  fxActors.push({ g: s.hit, at: s.to, until: frame + LIGHT_STAYS });
  s.hit = null;
  lightLate.push({ at: { ...s.to }, when: frame + LIGHT_LATE });
  if (lightLogs++ < 30) {
    const near = list({ near: { position: s.to, within: 3 }, nearest: true, limit: 6 }).filter((a: any) => a.key !== puppetKey && a.type !== "Player" && !/^(Bryblee_|Armor_|Weapon_|Npc_Navi)|_BrybleeForm/.test(a.file || ""));
    log.info(`bryblee: form ${form}: its light bursts; near: ${near.map((a: any) => `${a.file || a.type} life ${a.life ?? "-"}`).join(", ") || "nothing"}`);
  }
}

// ---- (v0.13.8) a core's cutscene finds Link -------------------------------------------------------------------------
// A trial's core broken starts a cutscene. The aim's view stands over every camera, a cutscene's too, and was still held
// (the form's tick stops with play), and in a cutscene the game's Link cannot be shown again (Longshot writes to actors in
// play only). So as the ball comes within CORE_AHEAD metres of a core on its way, the creature is Link again, and the ball
// flies its last metres by itself (`loose`), at least eight frames, its light and the script's late hit as before
const CORE_AHEAD = 6;
let loose: { s: Shot; core: string; name: string; step: number; type: string; impact?: string[]; at: number; done: boolean } | null = null;
function shotAt(s: Shot): V3 {
  const t = Math.min(1, s.travelled / Math.max(0.1, s.length));
  return { x: s.from.x + (s.to.x - s.from.x) * t, y: s.from.y + (s.to.y - s.from.y) * t, z: s.from.z + (s.to.z - s.from.z) * t };
}
function coreAhead(s: Shot): any {
  const at = shotAt(s), left = s.length - s.travelled, L = Math.max(0.1, s.length);
  const d = { x: (s.to.x - s.from.x) / L, y: (s.to.y - s.from.y) / L, z: (s.to.z - s.from.z) / L };
  for (const a of list({ near: { position: at, within: CORE_AHEAD }, nearest: true, limit: 48 })) {
    if (!CORE.test(a.file || "") || (a.life ?? 0) <= 0) continue;
    const q = { x: a.position.x - at.x, y: a.position.y - at.y, z: a.position.z - at.z };
    const t = Math.max(0, Math.min(left, q.x * d.x + q.y * d.y + q.z * d.z));
    if (Math.hypot(q.x - d.x * t, q.y - d.y * t, q.z - d.z * t) < 1.4) return a;
  }
  return null;
}
function looseStart(core: any) {
  const s = shot!, r = rangedOf(FORMS[form!])!, at = shotAt(s);
  shot = null;   // (kept from the form's end)
  try { s.hum?.stop(); } catch (e) { /* */ }
  s.from = at; s.to = { x: core.position.x, y: core.position.y, z: core.position.z }; s.travelled = 0;
  s.length = Math.hypot(s.to.x - at.x, s.to.y - at.y, s.to.z - at.z);
  end(`its light nears ${core.file}: a cutscene follows`);
  loose = { s, core: core.key, name: core.file, step: Math.min(r.speed / 60, s.length / 8), type: s.game?.type ?? "", impact: r.carrier?.impact ?? r.impact, at: 0, done: false };
}
function looseTick() {
  const l = loose; if (!l) return;
  const s = l.s;
  s.travelled += l.step;
  const at = shotAt(s);
  gameBallMove(s.game, s.game?.type === BALL_TYPE ? { x: at.x, y: at.y + 0.8, z: at.z } : at);
  ballFxSet(s.fx, { x: at.x, y: at.y + 0.8, z: at.z }, 1);
  if (s.hit) gameBallMove(s.hit, at);
  try { s.ball?.moveTo(at); } catch (e) { s.ball = null; }
  if (s.travelled < s.length) return;
  if (!l.at) { l.at = frame; if (s.game?.actor && l.impact?.length) emitKeys(s.game.actor, l.impact, `${l.type} landed`); }
  if (!l.done && frame >= l.at + LIGHT_LATE) {
    l.done = true;
    const core = list({ key: l.core, limit: 1 })[0], link = linkInfo();
    if (core && link && (core.life ?? 0) > 0) log.info(`bryblee: ${l.name} still whole after its light: the script's hit ${core.actor.damage(4, link.actor) ? "made" : "refused by the game"}`);
  }
  if (frame >= l.at + LIGHT_STAYS) looseDrop();
}
export function looseDrop() {
  const l = loose; if (!l) return;
  loose = null;
  try { l.s.ball?.release(); } catch (e) { /* */ }
  ballFxDrop(l.s.fx); gameBallDrop(l.s.game); gameBallDrop(l.s.hit ?? null);
}
// Any other cutscene that begins while transformed: the aim's view let go, the attack and the shot with it, so the
// cutscene's own camera is seen (the creature stays: Link could not be shown in his place until play goes on)
export function cutsceneStarts() {
  looseDrop();
  if (!form) return;
  if (fearDrop()) cancelOwn();   // (v1.0.4: a scene has them to itself)
  const link = linkInfo();
  log.info(`bryblee: form ${form}: a cutscene begins: ${aim ? "its aiming view let go, " : ""}Link ${link?.visible ? "shown" : "hidden"} by the game`);
  try {
    if (shot) { try { shot.ball?.release(); } catch (e) { /* */ } try { shot.hum?.stop(); } catch (e) { /* */ } ballFxDrop(shot.fx); gameBallDrop(shot.game); gameBallDrop(shot.hit ?? null); shot = null; }
    lightLate.length = 0;
    if (atk) stopAttack(false);
  } catch (e) { log.warn(`bryblee: form ${form}: its attack at a cutscene: ${e}`); }
  dropCharge(); aimEnd(); breathHush();
  // (v1.0.6) Link has the scene to himself, seen; a short one (a thing held up) over, he is the creature again
  // (v1.0.7) Longshot takes the stand-in away only once the scene is over: it stood there, and Link ran off without it. The game
  // itself hides it until then: patches/Scenes names every stand-in in the scenes' own lists of actors to hide
  if (veilOk) { const soul = form; end("a scene begins"); sceneSoul = soul; sceneAt = Date.now(); sceneN = 0; }
}
let sceneSoul: string | null = null, sceneAt = 0, sceneN = 0;
/** As Link, in play again after a scene. */
function sceneTick(maskWorn: boolean, chosen: string | null) {
  if (sceneN++ === 0 && Date.now() - sceneAt > 12000) { sceneSoul = null; return; }
  if (sceneN < 20) return;
  const soul = sceneSoul!;
  sceneSoul = null;
  if (maskWorn && chosen === soul) { log.info(`bryblee: the scene is over: ${soul} again`); void start(soul); }
}

function swingHits(p: any, link: any) {
  const f = FORMS[form!];
  // (v0.9.0: its stand-in's own weapon hits through the game; the script's hit is the test setting's, to compare)
  const backup = !!f.gameWeapon && !plainPuppet && !atk?.a.scriptHits;   // (v0.12.0: the game's blow first)
  if (backup && !atk?.a.scriptBackup) return;   // (v0.10.1: the plain stand-in has no weapon: the script hits)
  if (bladeNow && f.blade) { bladeHits(f, link); return; }
  if (f.tail && !atk?.a.beam) tailHits(link, f.tail);   // (v0.14.0: her body too)
  // (v0.9.14: from where its body is this frame, not the stand-in's point, a frame behind and lagging a lunge; 0.6 m
  // past the reach's circle, not 1.2: the spear charge killed a Wolfos he was far from)
  const at = bodyAt(link) ?? p.position ?? link.position, fw = forward();
  if (!at) return;
  if (atk?.a.beam) { beamHits(at, link, atk.a.beam); return; }   // (v0.13.0)
  const area = atk?.a.area;   // (v0.10.9: a ground pound's sweep all round it)
  const ro = atk?.a.reachOver;   // (v0.10.19: a breath's reach)
  const reach = area ? area.ahead ?? 0 : ro ? ro.reach : f.reach, radius = area ? area.radius : ro ? ro.radius : f.radius,
        power = area ? area.power : ro ? ro.power : f.power;
  const c = { x: at.x + fw.x * reach, y: at.y, z: at.z + fw.z * reach };
  if (area?.breaks) breakRound(link, c, radius, area.low ?? 1.5, 3, "its pound");   // (v0.13.7)
  for (const a of list({ near: { position: c, within: radius + (area ? 0.2 : 0.6) }, nearest: true, limit: 64 })) {
    if (!isEnemy(a) || hitKeys.has(a.key)) continue;
    const dy = a.position.y - at.y;
    if (dy < -(area?.low ?? 1.5) || dy > 3) continue;   // (v0.10.42: a pound reaches further down a slope)
    if (area?.behind) {   // (v0.10.20: where its tail is now)
      const t = (yaw + spinNow + 180) * Math.PI / 180, ex = a.position.x - at.x, ez = a.position.z - at.z, ed = Math.hypot(ex, ez);
      if (ed > 0.3 && (ex * Math.sin(t) + ez * Math.cos(t)) / ed < 0.5) continue;
    }
    hitKeys.add(a.key);
    if (backup) { touched.set(a.key, { life: a.life ?? 0, at: frame, power, element: atk?.a.element }); continue; }   // (v0.12.0)
    const d = Math.hypot(a.position.x - at.x, a.position.z - at.z);
    if (a.actor.damage(power, link.actor)) {
      if (atk?.a.element === "ice") iceHold(a);   // (v0.12.0)
      if (atk?.a.element === "fire") burnHold(a, 1);   // (v0.13.0)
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

// (v0.12.0) The enemies its attack has reached, waiting for the game's own blow: one whose life has gone down since was hit
// by it; one untouched after six frames takes the script's hit
const GROUP2 = new Set<string>(GROUP2_SOULS.map((g) => g.id)), GROUP3 = new Set<string>(GROUP3_SOULS.map((g) => g.id));   // (v0.14.0)
const touched = new Map<string, { life: number; at: number; power: number; element?: "fire" | "ice" }>();
let touchedLogs = 0;
function touchedTick(link: any) {
  for (const [key, t] of touched) {
    const a = list({ key, limit: 1 })[0], life = a?.life ?? 0;
    if (!a || life <= 0 || life < t.life) {
      touched.delete(key);
      if (a && life > 0 && t.element === "fire") burnHold(a, 1);   // (v0.13.0)
      if (touchedLogs++ < 40) log.info(`bryblee: form ${form}: its own blow hit ${a?.file || a?.type || "an enemy"}${life <= 0 ? ", beaten" : ` (${t.life} to ${life})`}`);
      continue;
    }
    if (frame - t.at < 6) continue;
    touched.delete(key);
    const ok = a.actor.damage(t.power, link.actor);
    if (ok && t.element === "ice") iceHold(a);
    if (ok && t.element === "fire") burnHold(a, 1);   // (v0.13.0)
    if (touchedLogs++ < 40) log.info(`bryblee: form ${form}: its own blow missed ${a.file || a.type}: the script's ${ok ? "hit it" : "was refused by the game"}`);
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
    aim.pitch = Math.max(-70, Math.min(50, Math.atan2(aimAt(t).y - hy, Math.max(0.5, Math.hypot(dx, dz))) * 180 / Math.PI));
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
      aim.pitch = Math.max(-70, Math.min(50, Math.atan2(aimAt(lockT).y - hy, Math.max(0.5, Math.hypot(dx, dz2))) * 180 / Math.PI));
    }
    aim.enemyKey = lockT.key; aim.point = aimAt(lockT);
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
          mine.enemyKey = h.hit && h.actorKey && isEnemy(list({ key: h.actorKey, limit: 1 })[0] ?? {}) ? h.actorKey : null;
          if (!mine.enemyKey && h.hit) mine.enemyKey = nearBody(h.position, 0.8, 1)[0]?.key ?? null;   // (v1.0.6)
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
  // (v1.0.6: aimed by hand it goes to the very point the reticle shows, not to its target's middle)
  const to = aim ? (target && (aim.locked || !aim.point) ? aimAt(target) : { ...aimPoint() })
           : target ? aimAt(target)
           : r.straight ? { x: from.x + fw.x * r.range, y: from.y, z: from.z + fw.z * r.range }   // (v0.10.1: a slingshot's)
                    : { x: from.x + fw.x * drop, y: ground, z: from.z + fw.z * drop };
  // (the held ball follows the creature by offsets: it is let go and the thrown one drawn where it was, in the world)
  // (the game's ball, made or still being made, goes on as the thrown one; the picture only without it there)
  // (v0.10.12: the ball held through the charge goes on as the thrown one; with no charge, made now)
  const look = r.shotLooks?.length ? r.shotLooks[lookIdx++ % r.shotLooks.length] : null;
  const game = inHand?.g ?? charge?.game ?? (look ? gameBallNew(from, look.actor, look.keys) : r.shot ? gameBallNew(from, r.shot, r.keys) : null);
  if (charge) charge.game = null;
  dropCharge();
  if (game && r.shotState) { game.state = r.shotState; game.face = Math.atan2(to.x - from.x, to.z - from.z) * 180 / Math.PI; }   // (v0.12.0)
  let ball: any = null, fx: BallFx | null = null;
  if (r.shot || look) { /* (its own actor: no ball drawn) */ }
  else if (ballMode() === 1) {
    try { ball = world.billboard(from, { image: "assets/energyball.png", size: 1.6 }); }
    catch (e) { log.warn(`bryblee: form ${form}: the energy ball cannot be drawn: ${e}`); }
  } else if (!(gameOnly() && game)) fx = ballFxNew({ x: from.x, y: from.y + 0.8, z: from.z });
  mpSpend(r.mp, "its shot");   // (v0.10.41)
  shot = { ball, fx, game, target, from, to, travelled: 0, length: Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z), frames: 0, aimed: !!aim, element: r.element };
  if (r.light) {   // (v0.13.7)
    const h = gameBallNew(from, "Bryblee_LightHit");
    if (h) { h.hide = true; h.state = "Attack_Loop"; }
    shot.hit = h;
  }
  if (aim) { aim.fired = true; log.info(`bryblee: form ${form}: aimed shot to (${to.x.toFixed(1)}, ${to.y.toFixed(1)}, ${to.z.toFixed(1)}), ${shot.length.toFixed(1)} m${target ? ` at ${target.file || target.type}` : ""}`); }
  sfx("throwvoice"); sfx(bank.shoot ? "shoot" : "attack");   // (v0.10.4: a form with no shot sound: its attack's)
  shot.hum = sfx("ballloop", { loop: true }, from);   // (its flight's hum, moved with it)
}
// (v1.0.6) A shot that lands is seen to: the enemy flashes red, as the game's own hits make it (the script's hit only lowered
// its life: four nuts took four of the Peahat's six and nothing showed it). On its weak root it counts double
const shotPower = (a: any, at: V3, power: number) => { const k = tallOf(a); return k?.weak && at.y < a.position.y + 0.3 ? power * k.weak : power; };
const flashes: { actor: any; n: number }[] = [];
function hitFlash(a: any) { if (tintFn && !flashes.some((x) => x.actor === a.actor)) flashes.push({ actor: a.actor, n: 0 }); }
function flashesTick() {
  for (let i = flashes.length - 1; i >= 0; i--) {
    const x = flashes[i], over = x.n > FLASH_FRAMES;
    try { tintFn!(x.actor, over ? 0 : flashValue(x.n / FLASH_FRAMES), 0, 0); } catch (e) { flashes.splice(i, 1); continue; }
    if (over) flashes.splice(i, 1); else x.n++;
  }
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
  if (s.hit) gameBallMove(s.hit, at);   // (v0.13.7)
  try { s.hum?.moveTo(at); } catch (e) { /* */ }
  try { s.ball?.moveTo(at); } catch (e) { s.ball = null; }
  // (v0.10.31) an aimed shot bursts on the first enemy it passes within 1.5 m of
  if (s.aimed && t < 1 && s.frames % 2 === 0) {
    for (const a of nearBody(at, 1.5, 1)) {   // (v1.0.6: by its body)
      s.target = a; s.to = { ...at }; s.travelled = s.length; break;
    }
  }
  if (r?.light && t < 1 && s.travelled < s.length && s.frames % 2 === 0) {   // (v0.13.7: a core on its way: it bursts there)
    const core = lightNear(at);
    if (core) { s.to = { x: core.position.x, y: core.position.y, z: core.position.z }; s.travelled = s.length; if (!s.aimed) s.target = null; s.aimed = true; }
  }
  if ((s.aimed && s.travelled >= s.length) || t >= 1 || s.frames > 180) {
    if (s.target && s.target.actor.alive() && r && s.target.actor.damage(shotPower(s.target, s.to, r.power), link.actor)) {
      hitFlash(s.target);   // (v1.0.6)
      log.info(`bryblee: form ${form}: the shot hit ${s.target.file || s.target.type}`);
      if (s.element === "ice") iceHold(s.target);   // (v0.10.39)
    }
    // its burst where it lands: each enemy within 2 m of it takes the hit too (once)
    if (r) for (const a of nearBody(s.to, 2, 16)) {
      if (a.key === s.target?.key) continue;
      if (a.actor.damage(shotPower(a, s.to, r.power), link.actor)) {
        hitFlash(a);
        log.info(`bryblee: form ${form}: the shot's burst hit ${a.file || a.type}`);
        if (s.element === "ice") iceHold(a);
      }
    }
    if (s.element === "fire") fireLight(s.to, 2.5, "its fireball");   // (v0.10.39)
    lightBurst(s);   // (v0.13.7)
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
  // (v0.12.0: how far over the ground it is as this one begins: through an attack that carries it `placedLift` is 0, so one
  // chained from a swoop began at the swoop's height and flew that much too high: the Guay's chase, the Stinger's flip)
  const over = flierHeight();
  if (copyUsed) copyDrop();   // (v0.13.0: the last attack's effects end as this one begins)
  breathHush();   // (v0.13.6: a flinch cuts its breath)
  atk = { a, n: 0, step: 0, stepAt: 0, ranged }; hitKeys.clear(); role = null;
  if (!ranged && a.hits.length) atkLog = { name: a.steps.map((st) => st[0]).join(">"), top: 0, gap: Infinity, at: -1, hurt: false, who: "" };
  // (the ground it began on: the stand-in's point less the float it was drawn with. v0.9.13 took the point itself, 0.8 m
  // up for Phantom Ganon: his attacks were carried 0.8 m high and ended with Link in the air, floating and landing by
  // turns, a hop)
  if (p.position) atk.base = { x: p.position.x, y: p.position.y - over, z: p.position.z };
  if (a.lunge && p.position) {
    // the way it goes, fixed now; a ray at 1.2 m along it (walls and objects, not creatures, not a floor or slope it
    // meets: v0.6.4 stopped short on rising ground) shortens it
    const dir = forward(), mine = atk, from = { x: p.position.x, y: p.position.y + 1.2, z: p.position.z };
    // (v0.12.0: from the ground under it, as `base`: a flier's lunge began a float's height too high for two frames)
    mine.lunge = { dir, max: a.lunge.distance, done: 0, pos: { x: p.position.x, y: p.position.y - over, z: p.position.z },
                   ground: null, noGround: false, stopped: null };
    const to = { x: from.x + dir.x * a.lunge.distance, y: from.y, z: from.z + dir.z * a.lunge.distance };
    try {
      void ray(from, to, { characters: false, water: false, ignore: puppetKey ?? undefined }).then((h: any) => {
        if (h?.hit && mine.lunge && !((h.normal?.y ?? 0) > 0.6)) { mine.lunge.max = Math.max(0, h.distance - 0.6);
          log.info(`bryblee: form ${form}: the lunge stops short at ${mine.lunge.max.toFixed(1)} m (${h.kind ?? "something"} in the way)`); }
      }).catch(() => { /* */ });
    } catch (e) { /* (no ray: the whole distance) */ }
  }
  if (air && FORMS[form!].float?.fly?.rise && a.lunge && atk.lunge && !ranged) diveAim(a);   // (v0.13.1)
  if (a.hits.length || ranged) scan(p.position);
  // its voice as it starts: the leap's, the charge's, or its attack's (a flinch has no hits: its hurt voice is played)
  if (!ranged && a.hits.length && !a.gone) {
    if (a.leap) sfx(bank.leapvoice ? "leapvoice" : "attack");
    else if (a.lunge) { sfx("charge"); sfx("chargevoice"); }
    else sfx("attack");
  }
  show(p, a.steps[0][0], a.blendIn ?? 3, undefined, !a.blendIn);   // (v0.14.0: eased in, never emptied first)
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
  if (aim && a.aimLoop && zrDown && atk.n === a.aimLoop.to && mpHas(a.mp)) {
    atk.n = a.aimLoop.from; mpSpend(a.mp, "its breath, going on");
    if (atk.n < atk.stepAt) { atk.step = 0; atk.stepAt = 0; if (copyUsed) copyDrop(); show(p, a.steps[0][0], a.blendIn ?? 3); }   // (v0.14.0: from its first state again)
  }   // (v0.10.35: kept going while held; v0.10.41: while there is magic)
  if (a.letGo && !atk.ranged) {   // (v0.13.6)
    if (!zrDown && atk.n >= a.letGo.min && atk.n < a.letGo.to) { log.info(`bryblee: form ${form}: ZR let go: its breath stops at frame ${atk.n}`); atk.n = a.letGo.to; }
    if (atk.n === a.letGo.to) { breathOff(a); if (a.letGo.end) return stopAttack(false); }
  }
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
  const L = atk.lunge as any;
  if (a.lunge && L && !L.stopped && atk.n >= a.lunge.from && atk.n < a.lunge.to) {
    if (atk.n === a.lunge.from && a.leap?.reaim) reaim(L, a.leap);
    const t = (atk.n + 1 - a.lunge.from) / (a.lunge.to - a.lunge.from);
    const want = L.max * (a.lunge.even ? t : 1 - (1 - t) * (1 - t));   // (ease-out: fast, then slowing to a stop; a leap: even)
    let step = Math.max(0, want - L.done);
    if (L.dive) step = diveStep(L, atk.n + 1);   // (v0.13.1)
    if (air?.wall && frame - air.wall.f <= 3 && -(L.dir.x * air.wall.nx + L.dir.z * air.wall.nz) > 0.3) step = 0;   // (v0.13.1: a wall on its way)
    if (a.leap?.reaim && atk.n > a.lunge.from) { const h = homeStep(L, a.leap, a.lunge.to - atk.n); if (h !== null) step = h; }
    const floats = !!FORMS[form!].float;
    const q = L.pos, gy = (air && !skate) || (L.noGround && floats) ? q.y : L.ground ?? q.y;   // (a flier goes on over a gap at its level)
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
          if (h.hit) { L.ground = h.position.y; L.noGround = false; L.wet = h.kind === "water"; } else L.noGround = true;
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
    copyRate(x.rate);   // (v0.13.0)
    for (const sl of f.bodySlots ?? []) { try { setAnimRate(p.actor, sl, x.rate); } catch (e) { /* */ } }   // (v0.10.28: Ganon's legs with his body)
  }
  if (a.swarm && atk.n === a.swarm.at) swarmShoot(link, a.swarm);   // (v0.13.1)
  if (a.brood?.at.includes(atk.n)) broodThrow(link, a.brood, a.brood.at.indexOf(atk.n));   // (v0.14.0)
  if (pinOn && !atk.ranged && a.pinHeight) pinTick(p);   // (v0.10.26)
  if (!atk.ranged && a.sink) sinkTick(p, a.sink, atk.n);   // (v0.10.29)
  if (!atk.ranged && a.sinkBone) sinkBoneTick(p, a.sinkBone, atk.n);   // (v0.10.30)
  const fxList = atk.ranged ? rangedOf(f)?.fx : a.fx;
  for (const x of fxList ?? []) if (atk.n === x.at) {
    if (copyWanted(f)) copyAsk(x.keys, x.until);   // (v0.13.0)
    else emitKeys(p.actor, x.keys, `form ${form}: frame ${atk.n}`);
  }
  for (const x of (atk.ranged ? rangedOf(f)?.spawn : a.spawn) ?? []) if (atk.n === x.at) spawnFx(x, link);
  // its sounds: a swing's whoosh just before each hit (the last of three, the big one), the leap's take-off and landing,
  // the charge's dash
  if (!atk.ranged) {
    const lp = a.leap;
    if (lp && !a.gone && atk.n === lp.from) sfx(bank.leap ? "leap" : "jump");
    if (lp && !a.gone && atk.n === lp.to) {
      sfx((atk.lunge as any)?.wet && bank.splash ? "splash" : bank.slam ? "slam" : "land");
      if ((atk.lunge as any)?.wet && f.blue) emitKeys(p.actor, ["\u6c34\u98db\u6cab"], `form ${form}: down on the water`);   // (v0.16.0: 水飛沫, its splash)
    }
    for (const [n, group] of a.sounds ?? []) if (atk.n === n) { const v = sfx(group, a.letGo?.end && group === "breathloop" ? { loop: true } : {});   // (v0.14.2: hers goes on, not begun again)
      if (a.letGo) { if (a.letGo.end) breathHush(); breathVoice = v; } }   // (v0.12.0)
    if (a.element === "fire" && atk.n % 6 === 0 && hurting()) { const q = bodyAt(link); if (q) fireLight(q, 1.2, "its fire"); }   // (v0.12.0)
    if (a.lunge && !a.gone && atk.n === a.lunge.from) sfx("dash");
    if (!lp && !a.lunge) a.hits.forEach(([h0], i) => {
      if (atk!.n === Math.max(1, h0 - 5)) sfx(i === a.hits.length - 1 && a.hits.length > 2 && bank.swingbig ? "swingbig" : "swing");
    });
  }
  // its steps in turn, each for its own length
  if (atk.n - atk.stepAt >= a.steps[atk.step][1]) {
    atk.step++; atk.stepAt = atk.n;
    if (atk.step < a.steps.length) { show(p, a.steps[atk.step][0], a.blendIn ?? 3, undefined, !a.blendIn); sidePlay(p, a, atk.step); }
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
  // (v0.12.0: a sweep opens SWING_EARLY frames before its first, and with no blade was cleared again at its first: every
  // enemy in reach took the hit twice. Once for group 2's; group 1's kept as they are, their damage set by play)
  for (const [h0] of a.hits) if (atk.n === h0 - (bladeNow || GROUP2.has(form!) || GROUP3.has(form!) ? SWING_EARLY : 0)) hitKeys.clear();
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
  if (copyUsed) copyDrop();   // (v0.13.0: its effects end with it)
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

// ==== v0.13.0 ======================================================================================================
// ---- the effect copy ----------------------------------------------------------------------------------------------
// `actors.emitEffect` gives no handle: an effect that loops goes on for as long as the actor it was asked on is there
// (the Biri's sparks, the Freezard's cold, the Keese's, the Stinger's after their attacks; the Baby Dodongo's digging
// under the ground). A group 2 form's attack effects are asked on a second, hidden copy of the creature that stands where
// it stands and plays what it plays; when they should end (`until`, the attack's end, a flinch, going out of sight) the
// copy is removed, its effects with it, and another is made for the next. Made 6 m under the ground, so the frame it is
// there before it is hidden shows nothing. The stand-in with no weapon of its own is used, so it hurts nothing
let copy: { key: string | null; actor: any; gone: boolean; born: number; held: boolean; tries: number } | null = null;
let trailOn = false, trailStill = 0;
let copyUsed = false, copyAt = 0, copyAura = 0, copyLogs = 0, copyN = Infinity, copyT = Infinity;
const copyAsked: { keys: string[]; from: number; by: number; n: number; t: number }[] = [];
const copyForms = new Map<Form, boolean>();
function copyWanted(f: Form): boolean {
  if (!form || !emitFx || !(GROUP2.has(form) || f.fxCopy)) return false;
  let w = copyForms.get(f);
  if (w === undefined) { w = !!f.auraCopy || !!f.shock || [...f.attacks, f.zrAttack].some((a) => !!a?.fx?.length); copyForms.set(f, w); }
  return w;
}
// `n`: the attack frame it ends at; `lasts`: or so many frames after it shows (asked from outside an attack, two frames on)
function copyAsk(keys: string[], n?: number, lasts?: number) {
  copyAsked.push({ keys, from: lasts !== undefined ? frame + 2 : frame, by: frame + 30, n: n ?? Infinity, t: lasts ?? Infinity });
}
function copyMake(f: Form) {
  const q = placed; if (!q) return;
  const c = { key: null as string | null, actor: null as any, gone: false, born: 0, held: !f.fxActor, tries: 0 };
  copy = c;
  const type = f.fxActor ?? f.puppets[f.puppets.length - 1];
  const lost = (why: string) => {
    if (copy === c) { copy = null; copyAt = frame + 120; }
    if (copyLogs++ < 20) log.warn(`bryblee: form ${form}: no effect copy (${type}): ${why}`);
  };
  try {
    void spawn({ type, position: { x: q.x, y: q.y - 6, z: q.z }, rotation: { yaw } }).then((key: any) => {
      if (!key) return lost("the game made none");
      if (c.gone) { remove(key); return; }
      const a = list({ key, limit: 1 })[0];
      if (!a) { remove(key); return lost("gone at once"); }
      c.key = key; c.actor = a.actor; c.born = frame;
      try { setVisible(a.actor, false); } catch (e) { /* */ }
      if (!f.fxActor) {
        cancelOwn();
        if (showing) { try { play(a.actor, 0, showing, { blend: 0 }); } catch (e) { /* */ } }
      }
      if (copyLogs++ < 6) log.info(`bryblee: form ${form}: its effect copy made (${type}, key ${key})`);
    }).catch((e: any) => lost(String(e)));
  } catch (e) { lost(String(e)); }
}
function copyDrop() {
  const c = copy;
  copy = null; copyUsed = false; copyN = Infinity; copyT = Infinity; copyAura = 0; copyAt = frame + 2; trailOn = false;
  for (let i = copyAsked.length - 1; i >= 0; i--) if (copyAsked[i].from <= frame) copyAsked.splice(i, 1);
  if (!c) return;
  c.gone = true;
  if (c.key) { try { remove(c.key); } catch (e) { /* */ } cancelOwn(); }
}
function copyPlay(n: string, blend: number, rate?: number) {
  if (!copy?.actor || FORMS[form!].fxActor) return;
  try { play(copy.actor, 0, n, { blend }); if (rate) setAnimRate(copy.actor, 0, rate); else clearAnimRate(copy.actor, { slot: 0 }); } catch (e) { /* */ }
}
function copyRate(rate: number) { if (copy?.actor && !FORMS[form!].fxActor) { try { setAnimRate(copy.actor, 0, rate); } catch (e) { /* */ } } }
function copyTick(p: any, f: Form, speed: number) {
  if (!copyWanted(f)) return;
  if (f.auraCopy && atk && !atk.ranged && atk.a.gone && atk.n < atk.a.gone[1]) {   // (vanishing: its glow gone until it is back)
    if (copy) copyDrop();
    copyAsked.length = 0; copyAt = frame + 1;
    return;
  }
  if (copyUsed && ((atk && atk.n >= copyN) || frame >= copyT)) copyDrop();
  if (f.fxCopy && !(atk && !atk.ranged && atk.a.fx?.length)) { if (copy) copyDrop(); copyAsked.length = 0; return; }   // (v0.13.7)
  if (!copy) { if (frame >= copyAt && (!f.fxCopy || atk!.a.fx!.some((x) => x.at > atk!.n + 3))) copyMake(f); return; }
  if (!copy.actor || !placed) return;
  if (!copy.held) {   // (v0.13.2: an actor with no body: the game holds it on the stand-in)
    if (copy.tries++ < 40) { try { copy.held = !!(actorsNs as any).attach?.(copy.actor, p.actor, { bone: "Root" }); } catch (e) { if (copy.tries === 40) log.warn(`bryblee: form ${form}: its effects cannot be held on it: ${e}`); } }
    if (!copy.held) return;
    copy.born = frame;
  }
  if (!f.fxActor) { try { setPosition(copy.actor, placed); setRotation(copy.actor, { yaw: drawnYaw, pitch: 0, roll: 0 }); } catch (e) { /* */ } }
  if (f.trail) {   // (v0.13.2)
    const moving = speed > 0.3 && !atk;
    trailStill = moving ? 0 : trailStill + 1;
    if (moving && !trailOn && frame >= copy.born + 3) { emitKeys(copy.actor, f.trail, `form ${form}: moving`); trailOn = true; copyUsed = true; }
    else if (trailOn && !atk && trailStill >= 4) { copyDrop(); return; }
  }
  if (f.auraCopy && f.aura && frame >= copy.born + 6 && frame >= copyAura) {
    copyAura = frame + f.aura.every;
    emitKeys(copy.actor, f.aura.keys, `form ${form}: its aura`);
  }
  for (let i = 0; i < copyAsked.length; i++) {
    const q = copyAsked[i];
    if (frame < q.from || (frame < copy.born + 3 && frame <= q.by)) continue;
    copyAsked.splice(i--, 1);
    if (frame > q.by) { if (copyLogs++ < 20) log.info(`bryblee: form ${form}: its copy was not ready for ${q.keys.join(", ")}`); continue; }
    emitKeys(copy.actor, q.keys, `form ${form}: on its copy${atk ? `, frame ${atk.n}` : ""}`);
    copyUsed = true;
    copyN = q.n; copyT = q.t === Infinity ? Infinity : frame + q.t;
  }
}
let drawnFor: string | null = null;
let drawnYaw = 0;   // (the way the stand-in is drawn this frame: its facing and any spin)

// ---- what it carries: actors held on its bones ----------------------------------------------------------------------
// The Poe's lantern (Bryblee_PoeLantern: the model of the real one's Weapon_PoeCantera, which the game equips on the same
// bone, Weapon_R) and the Torch Slug's flame (Bryblee_SlugFlame: nothing to see, a burning body of the game's own fire
// rules, as the Dodongo's fire breath is: what the game lets burn catches fire from it). tools/gen_mates.py makes both
const mates: { g: GameBall; c: NonNullable<Form["mates"]>[number]; bound: boolean; tries: number }[] = [];
let mateAt = 0, mateLogs = 0;
const mateSeen = new Set<string>();   // (made before: its effects are loaded, asked for sooner)
function mateTick(p: any, f: Form) {
  if (!f.mates || !placed) return;
  const a = atk && !atk.ranged ? atk.a : undefined;
  for (const c of f.mates) {
    const i = mates.findIndex((m) => m.c === c), m = i >= 0 ? mates[i] : null;
    if (a?.gone && atk!.n >= (c.hideAt ?? a.gone[0]) && atk!.n < a.gone[1]) {
      if (m) { gameBallDrop(m.g); mates.splice(i, 1); }
      mateAt = frame + 1;
      continue;
    }
    if (!m) {
      if (frame < mateAt) continue;
      const g = gameBallNew({ x: placed.x, y: placed.y - 4, z: placed.z }, c.actor, c.keys);   // (made out of sight, then held)
      if (g) { g.bound = true; g.emitAt = [mateSeen.has(c.actor) ? 8 : 30]; mateSeen.add(c.actor); mates.push({ g, c, bound: false, tries: 0 }); }
      mateAt = frame + 5;
      continue;
    }
    if (!m.g.actor) continue;
    if (!m.bound && m.tries < 20 && frame % 3 === 0) {
      m.tries++;
      let why = "refused";
      try { m.bound = !!(actorsNs as any).attach?.(m.g.actor, p.actor, { bone: c.bone, ...(c.offset ? { offset: c.offset } : {}) }); } catch (e) { why = String(e); }
      if (m.bound) { if (mateLogs++ < 10) log.info(`bryblee: form ${form}: ${c.actor} held on its ${c.bone}`); }
      else if (m.tries === 20) log.warn(`bryblee: form ${form}: ${c.actor} could not be held on its ${c.bone}: ${why}`);
    }
    gameBallMove(m.g, placed);   // (bound: only its keys, at their frame)
  }
}
function matesDrop() { for (const m of mates) gameBallDrop(m.g); mates.length = 0; }

// ---- fire: what the Torch Slug touches burns --------------------------------------------------------------------------
// An enemy it walks into, or its blow hits: hurt as it is touched and twice more, 45 frames apart, with Twinrova's fire on
// it meanwhile (the fire the forms' flames are drawn with). Not an enemy made of fire. What is no enemy burns by the
// flame it carries (above), a bomb's fuse by actors.light
// (v0.13.3: the flames are the enemy's own, all over it: Chemical_Fire, which each enemy's effect link has. The game gives
// no way to put one out, so what burns with it burns until it is dead, the slug gone or not. A boss, or one without the
// key, burns for a moment with Twinrova's fire on it, as before)
const burning = new Map<string, { next: number; left: number; power: number; look: GameBall | null; own: boolean; again: number }>();
const TOUGH = /Boss|IronKnuckle|DarkLink|GerudoThief/;
const FIREPROOF = /Fire|TorchSlug|FlareDancer|Volvagia|Dodongo|Koume/;
let burnLogs = 0;
function burnHold(a: any, power: number) {
  if (!a?.key || !a.position || burning.has(a.key) || burning.size >= 6 || FIREPROOF.test(`${a.file || ""} ${a.type || ""}`)) return;
  const own = !TOUGH.test(`${a.file || ""} ${a.type || ""}`) && emitKeys(a.actor, ["Chemical_Fire"], `${a.file || a.type} burning`);
  const look = own ? null : gameBallNew({ x: a.position.x, y: a.position.y + 0.5, z: a.position.z }, "Bryblee_TwinrovaFire", ["\u9b54\u6cd5\u5f3e"]);
  burning.set(a.key, { next: frame + 45, left: own ? Infinity : 2, power, look, own, again: frame + 150 });
  if (burnLogs++ < 20) log.info(`bryblee: form ${form}: ${a.file || a.type} set on fire${own ? ", its own flames: it burns until it is dead" : ""}`);
}
function burnOn() {   // (in play, whatever Link is)
  if (!burning.size) return;
  const link = linkInfo(); if (!link) return;
  for (const [key, b] of burning) {
    const a = list({ key, limit: 1 })[0];
    if (!a?.position || (a.life ?? 0) <= 0 || (b.left <= 0 && frame >= b.next)) { gameBallDrop(b.look); burning.delete(key); continue; }
    if (b.look) gameBallMove(b.look, { x: a.position.x, y: a.position.y + 0.5, z: a.position.z });
    if (b.own && frame >= b.again) { b.again = frame + 150; emitKeys(a.actor, ["Chemical_Fire"], `${a.file || a.type} burning on`); }
    if (b.left > 0 && frame >= b.next) { b.left--; b.next = frame + 45; a.actor.damage(b.power, link.actor); }
  }
}
function burnTick(link: any, f: Form) {
  if (!f.burns || goneNow() || frame % 3 !== 0) return;
  const at = bodyAt(link); if (!at) return;
  if (frame % 6 === 0) fireLight(at, f.burns.radius + 0.4, "its burning body");
  touchAll(link, at, { ...f.burns, low: 1, high: 1.6 }, "burned", (a) => burnHold(a, f.burns!.power));
}
function burnEnd() { for (const [key, b] of burning) if (!b.own) { gameBallDrop(b.look); burning.delete(key); } }
// Each enemy its body touches, all round it, hurt once in `every` frames
let touchLogs = 0;
function touchAll(link: any, at: V3, r: { radius: number; power: number; every: number; low: number; high: number }, what: string, then?: (a: any) => void) {
  let n = 0;
  for (const a of list({ near: { position: at, within: Math.max(r.low, r.high, r.radius) + 0.6 }, nearest: true, limit: 24 })) {
    if (!isEnemy(a)) continue;
    const dy = a.position.y - at.y;
    if (dy < -r.low || dy > r.high || Math.hypot(a.position.x - at.x, a.position.z - at.z) > r.radius + 0.5) continue;
    if (frame - (ramAt.get(a.key) ?? -1e9) < r.every) continue;
    ramAt.set(a.key, frame); n++;
    const ok = a.actor.damage(r.power, link.actor);
    if (ok) then?.(a);
    if (touchLogs++ < 30) log.info(`bryblee: form ${form}: ${what} ${a.file || a.type} as it touched it${ok ? "" : " (the game refused the hit)"}`);
  }
  return n;
}

// ---- the spin (Peahat, Leever) ------------------------------------------------------------------------------------------
// It turns as it moves, whichever way it goes, and through its own attack; still, aiming or going under it turns on to
// where it faces and stops there. Moving, whatever it touches is hurt
let whirlYaw = 0;
function whirlTick(link: any, f: Form, speed: number) {
  const w = f.whirl;
  if (!w) { whirlYaw = 0; return; }
  const moving = speed > 0.3 && !aim && !atk;
  if (moving || (atk && !atk.ranged && !atk.a.gone && atk.a.hits.length)) whirlYaw = (whirlYaw + w.speed) % 360;
  else if (whirlYaw) { whirlYaw += w.speed; if (whirlYaw >= 360) whirlYaw = 0; }
  if (!moving || frame % 2 !== 0) return;
  const at = bodyAt(link);
  if (at && touchAll(link, at, w, "its spin hit")) sfx("swing");
}

// ---- usable for a while ---------------------------------------------------------------------------------------------------
// `use`: seconds in play in the form; then its Soul rests. Turned back before that, what is left waits, and is whole again
// once it has been left alone for as long as its rest. The HUD shows the time (restHud.tsx); it flashes in the last three
const useLeft = new Map<string, { left: number; at: number }>();   // (frames left, when it was last used)
function useStart(soul: string) {
  const u = FORMS[soul].use;
  if (!u) return;
  const had = useLeft.get(soul);
  if (!had || playClock - had.at >= u.rest * 1000) useLeft.set(soul, { left: u.secs * 60, at: playClock });
  log.info(`bryblee: form ${soul}: ${Math.ceil(useLeft.get(soul)!.left / 60)} s of it`);
}
function useTick(soul: string): boolean {
  const u = useLeft.get(soul);
  if (!u) return false;
  u.left--;
  if (u.left === 180 || u.left === 120 || u.left === 60) flash();
  if (u.left > 0) return false;
  useLeft.delete(soul);
  return true;
}
function useEnd(soul: string) { const u = useLeft.get(soul); if (u) u.at = playClock; }
function endResting(ms: number, why: string, say: string) {
  const soul = form!;
  restUntil.set(soul, playClock + ms); restShown.delete(soul); restIcon(soul, true); restSave(true);
  end(why);
  restTick();
  restTell(soul, say);   // (v0.16.4)
}

// ---- the Biri's shock -----------------------------------------------------------------------------------------------------
// The real one shocks who strikes it with metal (its Counter_Attack). By who struck: the game's hit says whose it was, not
// what it was made of, so the enemies that fight with metal, by name
const METAL = /Stalfos|Lizalfos|Dinolfos|IronKnuckle|Moblin|Gerudo|PhantomGanon|DungeonBoss_Ganon(?!dorf)|DarkLink|Weapon_(Sword|Spear|Axe)/;
let shockLogs = 0;
function shockBack(e: any) {
  const s = form ? FORMS[form].shock : undefined, key = e.ownerKey ?? e.sourceKey;
  if (!s || !key) return;
  if (e.sourceKey && e.ownerKey && e.sourceKey !== e.ownerKey && /Arrow|Bullet|Ball/.test(e.sourceType || "")) return;   // (a shot)
  const a = list({ key, limit: 1 })[0], link = linkInfo(), who = `${e.ownerType || ""} ${e.sourceType || ""} ${a?.file || ""}`;
  if (!a || !link || a.type === "Player") return;
  if (!METAL.test(who)) { if (shockLogs++ < 20) log.info(`bryblee: form ${form}: hit by ${who.trim()}: no metal, no shock`); return; }
  if (frame - (ramAt.get(`shock ${key}`) ?? -1e9) < s.frames) return;
  ramAt.set(`shock ${key}`, frame);
  const ok = a.actor.damage(s.power, link.actor);
  iceHold(a, s.frames, true);
  copyAsk(s.keys, undefined, 45);
  sfx("swing");
  if (shockLogs++ < 20) log.info(`bryblee: form ${form}: ${a.file || a.type} shocked by its own metal${ok ? "" : " (the game refused the hit)"}`);
}

// ---- a breath along the aim ------------------------------------------------------------------------------------------------
// Each enemy near the line from its mouth the way it aims, wider as it goes, not through a wall; one already frozen only
// stays so
function beamHits(at: V3, link: any, b: NonNullable<Attack["beam"]>) {
  const fw = forward(), J = atk?.a.jet, line = J ? jetLine(J) : null;   // (v0.14.1: from her mouth to where she aims)
  const d = line ? line.dir : aim ? aim.dir : { x: fw.x, y: 0, z: fw.z }, o = line ? line.from : { x: at.x, y: at.y + b.up, z: at.z }, h = b.length / 2;
  for (const a of list({ near: { position: { x: o.x + d.x * h, y: o.y + d.y * h, z: o.z + d.z * h }, within: h + b.radius + 1 }, nearest: true, limit: 64 })) {
    if (!isEnemy(a) || hitKeys.has(a.key)) continue;
    const q = { x: a.position.x - o.x, y: a.position.y + 0.6 - o.y, z: a.position.z - o.z };
    const t = Math.max(0, Math.min(b.length, q.x * d.x + q.y * d.y + q.z * d.z));
    if (Math.hypot(q.x - d.x * t, q.y - d.y * t, q.z - d.z * t) > b.radius + 0.4 + t * 0.06) continue;
    if (inSight(link, a) === false) continue;
    hitKeys.add(a.key);
    const cold = atk?.a.element === "ice", held = cold && frozen.some((z) => z.key === a.key && z.on);
    if (held || a.actor.damage(b.power, link.actor)) {
      if (cold) iceHold(a, atk?.a.iceFor ?? ICE_FRAMES);
      if (!held) log.info(`bryblee: form ${form}: its breath reached ${a.file || a.type}, ${t.toFixed(1)} m off`);
    }
  }
}

// ---- it blows itself up (Baby Dodongo) -------------------------------------------------------------------------------------
// X: it flashes red, faster and faster, and walks on as it likes (no attacks), with a bomb of the game's own (Item_Bomb, the
// one Link sets down) under it, hidden and lit. Its blast and what the blast breaks are the game's; it went off 303 frames
// after it was lit (the run of 2026-12-25). Its fuse burns with a flame of its own, so it is kept 4 m under the ground until
// BOOM_UP frames, then put in front of the creature (v0.13.1: v0.13.0 stood it there from the start, and laid the creature
// on its back, its ExplosionSign). Link cannot be hurt from there until the blast is over. When it goes off the form ends
// and its Soul rests. B before that: turned back, the bomb taken away
// (v1.0.5) The ground is not empty: by the hidden grotto of Hyrule Field the bomb was gone in it 2 seconds after it was lit
// (twice, run of 2026-12-28 13:33), the creature with it, and nothing above was touched. Now it is in front of the creature from
// the start, its fuse's flame and smoke not played (gfx.particles; without that, under the ground as before). Should it still
// go before its time with nobody hit by a blast, another is lit in its place, once
// (v1.0.7) In front of the creature for its whole fuse it knocked against the ground, Link and the creature: a thud over and
// over, and the creature pushed about. It has a body of its own, and fell a little faster each frame between two placings. Now
// it waits out its fuse high over the creature, clear of everything (under a roof: just below it), its fall stopped each
// frame, and is in front of the creature for its last BOOM_UP frames only
let boom: { hi: boolean; over: number; key: string | null; actor: any; gone: boolean; n: number; lit: number; heard: boolean; failed: boolean; lived: boolean; up: boolean; again: boolean; dark: number; fuse: boolean } | null = null;
let lastX = false, invAfter = 0;
const FUSE_FX = ["Wpn_Bomb_Lit_Start_*", "Wpn_Bomb_Ignition_*"];   // (Item_Bomb's effect link: BombLit)
let fuseFx: any[] = [], fuseOff = -1;
function fuseHide(): boolean {
  fuseOff = -1;
  if (fuseFx.length) return true;
  const ps = (gfxNs as any).particles ?? (gfxNs as any).default?.particles;
  try { if (!ps?.hide) return false; for (const n of FUSE_FX) fuseFx.push(ps.hide(n)); return true; }
  catch (e) { fuseShow(); log.warn(`bryblee: a bomb's fuse cannot be hidden: ${e}`); return false; }
}
function fuseShow() { for (const r of fuseFx) { try { r.release(); } catch (e) { /* */ } } fuseFx = []; fuseOff = -1; }
const BOOM_UP = 284, BOOM_LAST = 420;   // (frames after it is lit; after the press: it goes off by itself, should the bomb not)
const BOOM_OVER = 7;   // (metres over the creature, until then)
function boomAt(link: any, where: "under" | "over" | "front", over = BOOM_OVER): V3 | null {
  const q = bodyAt(link), fw = forward(), d = where === "front" ? 0.75 : 0;
  return q ? { x: q.x + fw.x * d, y: q.y + (where === "front" ? 0.3 : where === "over" ? over : -4), z: q.z + fw.z * d } : null;
}
/** How high over the creature there is room for it (a roof), asked again as it walks. */
function boomRoof(B: NonNullable<typeof boom>, link: any) {
  const q = bodyAt(link);
  if (!q) return;
  void ray({ x: q.x, y: q.y + 1, z: q.z }, { x: q.x, y: q.y + 1.6 + BOOM_OVER, z: q.z }, { characters: false, water: false, ignore: B.key ?? undefined }).then((h: any) => {
    if (h) B.over = h.hit && !h.inside ? Math.max(2, Math.min(BOOM_OVER, 1 + h.distance - 0.6)) : BOOM_OVER;
  }).catch(() => { /* */ });
}
function boomStart(p: any, link: any) {
  if (!bodyAt(link)) return;
  const mine = { hi: false, over: BOOM_OVER, key: null as string | null, actor: null as any, gone: false, n: 0, lit: 0, heard: false, failed: false, lived: false, up: false, again: false, dark: 0, fuse: fuseHide() };
  boom = mine;
  queued = false; comboStep = 0;
  sfx("attack");
  log.info(`bryblee: form ${form}: X: about to blow up`);
  boomRoof(mine, link);
  boomLay(mine, boomAt(link, "under")!);
}
/** The bomb itself, made and hidden (lit by boomTick). */
function boomLay(mine: NonNullable<typeof boom>, at: V3) {
  const lost = (why: string) => { mine.failed = true; log.warn(`bryblee: form ${form}: no bomb: ${why}: the mod's own blast`); };
  try {
    void spawn({ type: "Item_Bomb", position: at }).then((key: any) => {
      if (!key) return lost("the game made none");
      if (mine.gone) { remove(key); return; }
      const a = list({ key, limit: 1 })[0];
      if (!a) { remove(key); return lost("gone at once"); }
      mine.key = key; mine.actor = a.actor;
      try { setVisible(a.actor, false); for (const m of (actorsNs as any).materials?.(a.actor) ?? []) (actorsNs as any).setMaterialVisible?.(a.actor, m.name, false); } catch (e) { /* */ }
    }).catch((e: any) => lost(String(e)));
  } catch (e) { lost(String(e)); }
}
function boomTick(p: any, link: any): boolean {
  const B = boom!;
  B.n++;
  if (B.actor && !B.lit) {
    try { if ((actorsNs as any).light?.(B.actor)) B.lit = frame; } catch (e) { /* */ }
    if (B.lit) log.info(`bryblee: form ${form}: its bomb lit, ${B.n} frames after the press`);
  }
  if ((B.lit && frame - B.lit >= BOOM_UP) || (B.failed && B.n >= 190)) B.up = true;
  const a = B.key ? list({ key: B.key, limit: 1 })[0] : null, where = B.up ? "front" : B.hi ? "over" : "under", at = boomAt(link, where, B.over);
  if (B.n % 10 === 0 && !B.up) boomRoof(B, link);
  // (v1.0.6: made 4 m down, and brought up only once it reads hidden, its materials too: it was seen for a few frames)
  if (a) {
    if (a.visible) { B.dark = 0; try { setVisible(B.actor, false); } catch (e) { /* */ } } else if (++B.dark === 4 && B.fuse) B.hi = true;
  }
  if (a && at) { try { setPosition(B.actor, at); (actorsNs as any).setVelocity?.(B.actor, { x: 0, y: 0, z: 0 }); } catch (e) { /* */ } }
  if (typeof a?.life === "number" && a.life > 0) B.lived = true;   // (its life counts only once it was seen to have one)
  if (B.n % (B.n < 120 ? 30 : B.n < 210 ? 20 : 13) === 1) flash();
  const real = !!B.key && !!B.lit && (!a || B.heard || (B.lived && a.life === 0));
  if (real && !a && !B.heard && !B.again && frame - B.lit < BOOM_UP - 15 && at) {   // (v1.0.5)
    log.warn(`bryblee: form ${form}: its bomb was gone ${frame - B.lit} frames after it was lit, at ${at.x.toFixed(1)} ${at.y.toFixed(1)} ${at.z.toFixed(1)}, and hit nobody: another`);
    B.up = false; B.hi = false; B.dark = 0;
    B.again = true; B.key = null; B.actor = null; B.lit = 0; B.lived = false; B.n = 1;
    boomLay(B, boomAt(link, "under")!);
    return true;
  }
  if (!real && B.n < (B.failed ? 200 : BOOM_LAST)) return true;
  if (!real) {
    log.warn(`bryblee: form ${form}: its bomb did not go off (${B.failed ? "none made" : B.lit ? "lit" : "not lit"}): the mod's own blast`);
    if (B.actor) { emitKeys(B.actor, ["Chemical_Explosion"], `form ${form}: its blast`); if (B.key) leftover.push({ key: B.key, at: frame + 60 }); B.key = null; }
  } else log.info(`bryblee: form ${form}: it blew up, ${B.n} frames after the press (${frame - B.lit} after it was lit)${B.up ? "" : `, still ${where} it`}${B.heard ? ", its blast hit something" : ""}`);
  const front = boomAt(link, "front");
  if ((!real || !B.up) && front) for (const e of list({ near: { position: front, within: 3.5 }, nearest: true, limit: 32 })) if (isEnemy(e)) e.actor.damage(4, link.actor);
  invAfter = frame + 60;
  const rest = FORMS[form!].bomb!.rest;
  if (real) B.key = null;   // (the game's to clear away)
  endResting(rest * 1000, `it blew itself up: ${form} rests ${rest} seconds`, "Boom!");
  return false;
}
function boomDrop() {
  if (!boom) return;
  boom.gone = true;
  fuseOff = frame + 30;   // (Link's own bombs burn as ever)
  if (boom.key) { try { remove(boom.key); } catch (e) { /* */ } }
  boom = null;
}
const leftover: { key: string; at: number }[] = [];
function leftoverTick() {
  for (let i = leftover.length - 1; i >= 0; i--) if (frame >= leftover[i].at) { try { remove(leftover[i].key); } catch (e) { /* */ } leftover.splice(i, 1); }
}

// ---- free flight (Keese, Guay) ---------------------------------------------------------------------------------------------
// X held it rises, A held it comes down, else it keeps its height; the stick flies it, and its swoop goes from the height
// it is at. Link's own body goes with it, `lift` metres under it, so where B turns it back is where Link is: over a ledge
// he drops onto it, unhurt however far. The mod moves him: his buttons and stick are kept from the game, his place set each
// frame. What is in the way is asked of the game's collision each frame, answered the next: a ball swept ahead at his
// knees and his head (walls: it slides along them), one over his head as it rises, a ray 60 m down (the ground). No higher
// than `top` over where it took off, nor more than 80 m out over nothing at all (past the edge of the map).
// (v0.13.1) It flies all the time, over the ground too (`low`): it follows the ground up and down, goes over what is no
// higher than its knees by itself, and off a ledge it keeps its height. Before, it walked on the ground as Link and the
// older crossing of walls took it: it was carried through a stone twice as high as the step it had measured, and changed
// between walking and flying at every bump
let air: { x: number; y: number; z: number; vx: number; vy: number; vz: number; base: number; n: number; floor: number | null; water: boolean;
           none: number; good: { x: number; z: number }; wall: { nx: number; nz: number; f: number } | null; roof: number;
           low: boolean; step: number; knee: number; head: number; over: number; edge: number; hug: boolean; line: number | null; ahead: number | null;
           ramp?: Ramp | null; slope?: number } | null = null;
let softFall = false, softAt = 0, airLogs = 0, airVel = true;
function airStart(at: V3, v: { x: number; z: number }, why: string, low = false) {
  const f = FORMS[form!].float!.fly!, k = Math.min(1, f.speed / Math.max(0.01, Math.hypot(v.x, v.z)));
  air = { x: at.x, y: at.y, z: at.z, vx: v.x * k, vy: 0, vz: v.z * k, base: at.y, n: 0, floor: null, water: false, none: 0,
          good: { x: at.x, z: at.z }, wall: null, roof: -100, low: low && !f.hover, step: -100, knee: -100, head: -100, over: -100, edge: -100, hug: low, line: null, ahead: null };
  glide = null; vault = null; climbHold = null; wall = null;
  if (airLogs++ < 20) log.info(`bryblee: form ${form}: flying (${why}) at ${at.y.toFixed(1)} m`);
}
function airTick(link: any) {
  if (sea) return seaTick(link);   // (v0.15.5)
  if (skate) return skateTick(link);   // (v0.16.0)
  const A = air!, f = FORMS[form!].float!.fly!;
  floatHeld = true; A.n++;
  if (carried()) {   // (its swoop places Link: it flies on from where that ends)
    const L = atk!.lunge as any;
    if (L?.dive) L.pos.y = L.dive.y0 + diveDrop(L.dive, atk!.n);
    const g = L && atk!.a.lunge && atk!.n >= atk!.a.lunge.from ? L.pos : atk!.base;
    if (g) {
      if (A.floor !== null && g.y < A.floor + 0.02) g.y = Math.min(A.floor + 0.02, g.y + 0.4);   // (over the ground it goes to)
      A.x = g.x; A.y = g.y; A.z = g.z;
    }
    A.vx = A.vy = A.vz = 0;
    airLook(A, L?.dir);
    return;
  }
  const breathing = !!(atk && !atk.ranged && atk.a.jet), busyNow = !!atk && !breathing;   // (v0.14.1: she flies on as she breathes, slower)
  const st = pad.state(), sx = st.left?.x ?? 0, sy = st.left?.y ?? 0, mag = Math.min(1, Math.hypot(sx, sy)) * (breathing ? 0.6 : 1), push = Math.hypot(sx, sy) > 0.2 && !busyNow;
  const up = f.rise > 0 && !!st.buttons.x && !st.buttons.a && !busyNow, down = !!st.buttons.a && !st.buttons.x && !busyNow;
  const w = push ? (breathing && aim ? aimStick(sx, sy) : stickWorld(sx, sy)) : { x: 0, z: 0 };
  if (up) A.low = false;
  if (up || down) A.over = -100;
  // (v1.0.2) stairs and slopes, close over them: along the line through them, not step by step
  const line = up || down || busyNow || frame - A.edge < 5 ? null : rampAt(A), along = line !== null && (A.low || A.y <= line + 0.08 + Math.max(0, A.ramp!.slope) * 0.6);   // (from above: it starts to climb a little before it is down to them)
  // over something no higher than its knees: up by itself while it is pushed at it, down again once it is past
  const kneeOnly = !f.hover && !along && push && frame - A.knee < 3 && frame - A.head > 5;
  if (kneeOnly && !down) { A.over = frame; A.low = false; }
  // (v0.13.2: only with ground close under it: once over a stone at the rim of a chasm it sank on into the chasm for good)
  const under = A.floor !== null ? A.y - A.floor : 1e9;
  const settling = !f.hover && !up && !down && !kneeOnly && (A.over > 0 ? frame - A.over > 8 && under < 3 : f.rise <= 0 && under < 4);
  A.vx += (w.x * mag * f.speed - A.vx) * 0.12; A.vz += (w.z * mag * f.speed - A.vz) * 0.12;
  if (Math.hypot(A.vx, A.vz) < 0.05) { A.vx = 0; A.vz = 0; }
  const capped = A.y >= A.base + f.top, roofed = frame - A.roof < 4;
  if (f.hover) airHover(A, f, up && !capped, down);   // (v0.14.2)
  else A.vy += ((up && !capped ? f.rise : down ? -(f.rise || 3) : kneeOnly ? 3 : settling ? -2.5 : 0) - A.vy) * (kneeOnly ? 0.4 : 0.15);
  if (Math.abs(A.vy) < 0.03) A.vy = 0;
  if (roofed) A.vy = Math.min(A.vy, 0);
  if (A.wall && frame - A.wall.f <= 3) {   // (into a wall: along it)
    const into = -(A.vx * A.wall.nx + A.vz * A.wall.nz);
    if (into > 0) { A.vx += A.wall.nx * into; A.vz += A.wall.nz * into; }
  }
  if (A.none > 10) {   // (nothing under it: not far out)
    const gx = A.good.x - A.x, gz = A.good.z - A.z;
    if (Math.hypot(gx, gz) > 80 && A.vx * gx + A.vz * gz < 0) { A.vx = 0; A.vz = 0; }
  }
  if (A.low && !push && A.vx === 0 && A.vz === 0 && link.position && Math.hypot(link.position.x - A.x, link.position.z - A.z) > 0.02) {
    A.x = link.position.x; A.z = link.position.z;   // (standing: where the game puts him, through a door or pushed aside)
  }
  if (along) return airAlong(link, A, line!);
  A.slope = 0;
  const y0 = A.y, rim = frame - A.edge < 5;   // (v0.13.2: the ground ends ahead: its height kept from here)
  if (rim && push) A.low = false;
  A.x += A.vx / 60; A.y += A.vy / 60; A.z += A.vz / 60;
  if (A.floor !== null) {
    const ground = A.floor + (f.hover ? 0.3 : 0.02), off = A.y - ground;
    if (off < 0) { A.y = Math.min(ground, A.y + 0.25); A.vy = Math.max(0, A.vy); }
    if (!f.hover && !up && !kneeOnly && (A.low || (!rim && A.vy <= 0 && off < 0.3 && A.n > 10))) {
      if (off > 0.6) A.low = false;                       // (off a ledge: its height kept)
      else {
        if (!A.low) { A.low = true; A.over = -100; if (st.buttons.a) aHold = true; if (airLogs++ < 40) log.info(`bryblee: form ${form}: down at ${A.floor.toFixed(1)} m`); }   // (the A that brought it down is not Link's)
        A.vy = 0; A.y = off > 0 ? Math.max(ground, y0 - Math.max(0.015, Math.min(0.12, off * 0.2))) : A.y;   // (v1.0.2: eased down, not dropped)
        A.base = A.y;
      }
    }
  } else if (A.low && A.none > 2) A.low = false;
  lastLevel = A.y; floorBelow = A.floor;
  if (A.low && !push && A.vx === 0 && A.vz === 0 && Math.abs(A.y - (link.position?.y ?? 1e9)) < 0.06) { airLook(A); return; }   // (standing on the ground: the game's)
  try { setPosition(link.actor, { x: A.x, y: A.y, z: A.z }); } catch (e) { /* */ }
  // (his fall stopped too, so nothing pulls him down between the frames)
  if (airVel) { try { (actorsNs as any).setVelocity?.(link.actor, { x: A.vx, y: A.vy, z: A.vz }); } catch (e) { airVel = false; log.info(`bryblee: form ${form}: Link's own speed is not set in flight: ${e}`); } }
  airLook(A);
}
// (v1.0.2) Keese, Guay and Peahat close over stairs: each step was a wall at their knees, so they were held at it, lifted over
// it and set down again, a step at a time. The ground is asked for at five places along the way it goes (airLook); while they
// lie one after another as stairs or a slope do, it flies along the straight line through them, a little over it
type Ramp = { x: number; z: number; dx: number; dz: number; y: number; slope: number; top: number; base: number; f: number };
type OnRamp = { x: number; y: number; z: number; ramp?: Ramp | null; slope?: number };
const RAMP = [-0.6, 0, 0.6, 1.2, 1.8], RAMP_STEP = 0.8, RAMP_OVER = 0.1;
function rampFit(ys: (number | null)[]): { y: number; slope: number; top: number; base: number } | null {
  const mid = RAMP.indexOf(0);
  if (ys[mid] === null) return null;
  let a = mid, b = mid;
  while (a > 0 && ys[a - 1] !== null && Math.abs(ys[a - 1]! - ys[a]!) <= RAMP_STEP) a--;
  while (b < ys.length - 1 && ys[b + 1] !== null && Math.abs(ys[b + 1]! - ys[b]!) <= RAMP_STEP) b++;
  const n = b - a + 1, at = ys.slice(a, b + 1) as number[], t = RAMP.slice(a, b + 1);
  if (n < 3 || b === mid || Math.max(...at) - Math.min(...at) < 0.05) return null;   // (level: as it always was)
  const mt = t.reduce((q, v) => q + v, 0) / n, my = at.reduce((q, v) => q + v, 0) / n;
  let up = 0, over = 0;
  for (let i = 0; i < n; i++) { up += (t[i] - mt) * (at[i] - my); over += (t[i] - mt) ** 2; }
  const slope = Math.max(-1.25, Math.min(1.25, up / over));
  // (`top`: how much higher the ground gets within reach: past the last step the line is flatter than the stairs still to come)
  return { y: my - slope * mt, slope, top: Math.max(0, ...at.filter((_, i) => t[i] > 0 && t[i] <= 1.2).map((v) => v - ys[mid]!)), base: ys[mid]! };
}
/** The ground asked for along `d` from where `A` is; its line is there the next frame. `there`: whether `A` still counts. */
function rampAsk(A: OnRamp, d: { x: number; z: number }, o: any, there: () => boolean) {
  const at = { x: A.x, y: A.y, z: A.z }, f0 = frame;
  void Promise.all(RAMP.map((t) => ray({ x: at.x + d.x * t, y: at.y + 1.0 + Math.max(0, t) * 0.9, z: at.z + d.z * t }, { x: at.x + d.x * t, y: at.y - 3, z: at.z + d.z * t }, o))).then((hs: any[]) => {
    if (!there() || (A.ramp && A.ramp.f > f0)) return;
    const fit = rampFit(hs.map((h) => (h?.hit && !h.inside && (h.normal?.y ?? 1) > 0.5 ? h.position.y : null)));
    A.ramp = fit ? { x: at.x, z: at.z, dx: d.x, dz: d.z, ...fit, f: f0 } : null;
  }).catch(() => { /* */ });
}
/** How far to look over the steps, and how much higher at the end of a reach of 0.8 m, for what is in the way on stairs. */
function rampClear(r: Ramp) {
  return { climb: r.slope > 0 ? Math.max(r.slope * 0.8, r.top) : r.slope * 0.8, over: Math.max(Math.abs(r.slope) * 0.4, Math.min(0.35, r.top * 0.45)) };
}
/** The line's height where it is now, or null: none, or an old one. */
function rampAt(A: OnRamp): number | null {
  const r = A.ramp;
  return r && frame - r.f <= 3 ? Math.max(r.base, r.y + r.slope * ((A.x - r.x) * r.dx + (A.z - r.z) * r.dz)) + RAMP_OVER : null;
}
function airAlong(link: any, A: NonNullable<typeof air>, line: number) {
  const r = A.ramp!, go = A.vx * r.dx + A.vz * r.dz;
  A.slope = (A.slope ?? 0) + (r.slope - (A.slope ?? 0)) * 0.2;
  const step = Math.max(r.slope * go > 0 ? 0 : -0.2, Math.min(0.2, A.slope * go / 60 + (line - A.y) * 0.15));
  A.low = true; A.over = -100; A.vy = 0;
  A.x += A.vx / 60; A.y += step; A.z += A.vz / 60; A.base = A.y;
  if (A.floor !== null && A.y < A.floor - 0.2) A.y = Math.min(A.floor - 0.2, A.y + 0.1);
  lastLevel = A.y; floorBelow = A.floor;
  try { setPosition(link.actor, { x: A.x, y: A.y, z: A.z }); } catch (e) { /* */ }
  if (airVel) { try { (actorsNs as any).setVelocity?.(link.actor, { x: A.vx, y: step * 60, z: A.vz }); } catch (e) { airVel = false; log.info(`bryblee: form ${form}: Link's own speed is not set in flight: ${e}`); } }
  airLook(A);
}
// (v0.14.2) Over the ground at `hover` metres, on an even line: the ground under it and three metres ahead, whichever is
// higher, followed slowly, so a staircase is a slope. X leaves the line, A down to it takes it up again; past a ledge of
// more than 2.5 m its height is kept
function airHover(A: NonNullable<typeof air>, f: { rise: number; hover?: number }, up: boolean, down: boolean) {
  const under = A.floor;
  if (under === null) A.line = null;
  else {
    const want = Math.max(under, A.ahead !== null && A.ahead - under < 3.5 ? A.ahead : under) + f.hover!;
    A.line = A.line === null || Math.abs(A.line - want) > 5 ? Math.min(want, Math.max(A.y, under + 0.5)) : A.line + Math.max(-0.11, Math.min(0.11, (want - A.line) * 0.08));
    if (A.hug && A.y - under > f.hover! + 2.5) A.hug = false;
  }
  if (up) A.hug = false;
  let vy = up ? f.rise : down ? -f.rise : 0;
  if (A.line !== null) {
    const d = A.line - A.y;
    if (down && d > -0.15) A.hug = true;
    if (d > 0) vy = Math.max(vy, Math.min(6, d * 5));
    else if (down || A.hug) vy = up ? vy : Math.max(-f.rise, d * 5);
    if (A.hug) A.base = A.y;
  }
  A.vy += (vy - A.vy) * 0.18;
}
// (the stick against the way it aims: ahead, and to its sides)
function aimStick(sx: number, sy: number) {
  const m = Math.max(0.01, Math.hypot(sx, sy)), r = rad(aim!.yaw), s = Math.sin(r), c = Math.cos(r);
  return { x: (s * sy - c * sx) / m, z: (c * sy + s * sx) / m };
}
// (v1.0.8) Close by a wall as it starts (into the lake straight down the bank), the ball it looks ahead with is in the wall
// already, and that was taken for a wall ahead whichever way it was pushed: it could go nowhere. Then a line from its middle
// tells whether the wall is that way
function touching(A: NonNullable<typeof air>, d: { x: number; z: number }, up: number, over: number, o: any) {
  try {
    void ray({ x: A.x, y: A.y + up + over, z: A.z }, { x: A.x + d.x * 0.6, y: A.y + up + over, z: A.z + d.z * 0.6 }, o).then((h: any) => {
      if (air !== A || !h?.hit || h.inside || (h.normal?.y ?? 0) > 0.6) return;
      const l = Math.hypot(h.normal?.x ?? 0, h.normal?.z ?? 0);
      if (l < 0.1) return;
      if (up > 1) A.head = frame; else A.knee = frame;
      A.wall = { nx: h.normal.x / l, nz: h.normal.z / l, f: frame };
    }).catch(() => { /* */ });
  } catch (e) { /* */ }
}
function airLook(A: NonNullable<typeof air>, way?: { x: number; z: number }) {
  const o = { characters: false, ignore: puppetKey ?? undefined }, dry = { ...o, water: false };
  const nothing = () => { /* */ };
  try {
    void ray({ x: A.x, y: A.y + 1.0, z: A.z }, { x: A.x, y: A.y - 60, z: A.z }, sea || skate ? dry : o).then((h: any) => {
      if (air !== A) return;
      if (h?.hit && !h.inside) { A.floor = h.position.y; A.water = h.kind === "water"; A.none = 0; A.good = { x: A.x, z: A.z }; }
      else { A.floor = null; A.none++; }
    }).catch(nothing);
    const sp = Math.hypot(A.vx, A.vz), st = pad.state(), sx = st.left?.x ?? 0, sy = st.left?.y ?? 0;
    // (the way it is pushed, not only the way it goes: against a wall it goes along it)
    const d = way ?? (Math.hypot(sx, sy) > 0.2 ? stickWorld(sx, sy) : sp > 0.3 ? { x: A.vx / sp, z: A.vz / sp } : null);
    const uphill = rampAt(A) !== null ? Math.max(0, A.ramp!.slope) * 1.7 : 0;   // (v1.0.2: steep stairs are higher there than where it looked from)
    if (d) void ray({ x: A.x + d.x * 1.7, y: A.y + 1.0 + uphill, z: A.z + d.z * 1.7 }, { x: A.x + d.x * 1.7, y: A.y - 3, z: A.z + d.z * 1.7 }, dry).then((h: any) => {
      if (air === A && !h?.hit) A.edge = frame;
    }).catch(nothing);
    if (FORMS[form!]?.float?.fly?.hover) {   // (v0.14.2)
      if (!d) A.ahead = null;
      else void ray({ x: A.x + d.x * 3, y: A.y + 2.6, z: A.z + d.z * 3 }, { x: A.x + d.x * 3, y: A.y - 9, z: A.z + d.z * 3 }, o).then((h: any) => {
        if (air === A) A.ahead = h?.hit && !h.inside && (h.normal?.y ?? 1) > 0.5 ? h.position.y : null;
      }).catch(nothing);
    }
    const fly = FORMS[form!]?.float?.fly;   // (v1.0.2: the ground along its way)
    let climb = 0, over = 0;
    if (!d || !fly || fly.hover || sea || skate) A.ramp = null;
    else {
      rampAsk(A, d, o, () => air === A);
      const line = way ? null : rampAt(A);
      if (line !== null && A.y < line + Math.max(0, A.ramp!.slope) * 0.8 + 0.5) ({ climb, over } = rampClear(A.ramp!));   // (what is in its way is looked for along the stairs, clear of their edges)
    }
    if (d) for (const up of [0.5, 1.35]) {
      void sweep({ x: A.x, y: A.y + up + over, z: A.z }, { x: A.x + d.x * 0.8, y: A.y + up + over + climb, z: A.z + d.z * 0.8 }, 0.33, dry).then((h: any) => {
        if (air !== A || !h?.hit) return;
        if (sea && (h.inside || (h.distance ?? 0) < 0.02)) return touching(A, d, up, over, dry);   // (v1.0.8)
        if ((h.normal?.y ?? 0) > 0.6 || (h.distance ?? 0) > 0.45) return;
        if (up > 1) A.head = frame; else A.knee = frame;
        const l = Math.hypot(h.normal?.x ?? 0, h.normal?.z ?? 0);
        A.wall = l > 0.1 && !h.inside ? { nx: h.normal.x / l, nz: h.normal.z / l, f: frame } : { nx: -d.x, nz: -d.z, f: frame };
      }).catch(nothing);
    }
    if (st.buttons.x || A.vy > 0) void sweep({ x: A.x, y: A.y + 1.2, z: A.z }, { x: A.x, y: A.y + 2.2, z: A.z }, 0.3, dry).then((h: any) => {
      if (air === A && h?.hit && (h.distance ?? 0) < 0.5) A.roof = frame;
    }).catch(nothing);
  } catch (e) { /* (no rays: no walls) */ }
}
// (v0.13.1) Its swoop goes at an enemy, down to it (or up) and back: the one ZL holds, else the nearest within 9 m of it
// ahead. It is there a little past half way through the swoop, then climbs to where it was by the attack's end. With none it
// goes straight ahead at its height, as before
function diveAim(a: Attack) {
  const A = air!, L = atk!.lunge as any, fw = forward(), seek = FORMS[form!].float!.fly!.seek ?? 9;   // (v0.14.0: seek)
  let m: any = zlTarget ? list({ key: zlTarget, limit: 1 })[0] ?? null : null, best = 1e9;
  if (m && !isEnemy(m)) m = null;
  if (!m) for (const e of list({ near: { position: { x: A.x, y: A.y, z: A.z }, within: seek + 6 }, nearest: true, limit: 64 })) {
    if (!isEnemy(e)) continue;
    const dx = e.position.x - A.x, dz = e.position.z - A.z, d = Math.hypot(dx, dz), c = d > 0.1 ? (dx * fw.x + dz * fw.z) / d : 1;
    if (d > seek || (d > 1 && c < 0.5) || e.position.y - A.y < -12 || e.position.y - A.y > 8) continue;
    const cost = d * (2 - c);
    if (cost < best) { best = cost; m = e; }
  }
  if (!m?.position) return;
  const dx = m.position.x - A.x, dz = m.position.z - A.z, d = Math.hypot(dx, dz), l = a.lunge!;
  if (d > seek + 5) return;
  if (d > 0.2) { yaw = Math.atan2(dx, dz) * 180 / Math.PI; L.dir = { x: dx / d, z: dz / d }; }
  const total = a.steps.reduce((n, x) => n + x[1], 0);
  L.max = d + 1.2;
  L.dive = { key: m.key, y0: A.y, drop: Math.max(-12, Math.min(8, m.position.y + 0.1 - A.y)), from: Math.max(0, l.from - 10), mid: Math.round(l.from + (l.to - l.from) * 0.55), to: l.to, end: total, d };
  if (diveLogs++ < 30) log.info(`bryblee: form ${form}: swoops at ${m.file || m.type}, ${d.toFixed(1)} m off and ${(-L.dive.drop).toFixed(1)} m down`);
}
let diveLogs = 0;
const ease01 = (u: number) => { const x = Math.max(0, Math.min(1, u)); return x * x * (3 - 2 * x); };
function diveDrop(D: any, n: number): number {
  return D.drop * (n <= D.mid ? ease01((n - D.from) / Math.max(1, D.mid - D.from)) : 1 - ease01((n - D.mid - 6) / Math.max(1, D.end - D.mid - 6)));
}
// How far along its way this frame: at its mark by `mid` (followed until then), on past it to the lunge's end
function diveStep(L: any, n: number): number {
  const D = L.dive;
  if (n <= D.mid) {
    const m = list({ key: D.key, limit: 1 })[0];
    if (m?.position && isEnemy(m)) {
      const dx = m.position.x - L.pos.x, dz = m.position.z - L.pos.z, d = Math.hypot(dx, dz);
      if (d > 0.3) { L.dir = { x: dx / d, z: dz / d }; yaw = Math.atan2(dx, dz) * 180 / Math.PI; }
      D.drop = Math.max(-12, Math.min(8, m.position.y + 0.1 - D.y0));
      return Math.min(0.35, d / Math.max(1, D.mid - n + 1));
    }
    return Math.min(0.35, Math.max(0, D.d - L.done) / Math.max(1, D.mid - n + 1));
  }
  return 1.2 / Math.max(1, D.to - D.mid);
}
// Turned back in the air: no harm from the fall, however far
function softFallTick() {
  const l = linkInfo();
  try { resetAirPeak(); } catch (e) { /* */ }
  if (!l || (l.onGround !== false && frame - softAt > 5) || frame - softAt > 1200) softFall = false;
}

// ==== v0.13.1 ======================================================================================================
// ---- Link turned with it (v0.16.1) ------------------------------------------------------------------------------------------
// One the stick turns on the spot (the Tektite), or that the mod moves (in the air, in or on water), turned alone: Link under
// it stood as he had. ZL with no enemy ahead brings the game's camera behind Link, and the creature took his facing: both
// swung round to where he had last looked. Now he is turned with it, each frame, so ZL goes the way it faces
let faceMiss = 0, faceSaid = false;
function faceLink(link: any) {
  if (!link.rotation) return;
  const d = Math.abs(((yaw - link.rotation.yaw + 540) % 360 + 360) % 360 - 180);
  if (d < 0.5) { faceMiss = 0; return; }
  try { setRotation(link.actor, { yaw, pitch: 0, roll: 0 }); } catch (e) { if (!faceSaid) { faceSaid = true; log.warn(`bryblee: Link cannot be turned: ${e}`); } return; }
  faceMiss = d > 25 ? faceMiss + 1 : 0;
  if (faceMiss === 40 && !faceSaid) { faceSaid = true; log.warn(`bryblee: form ${form}: Link does not turn with it: ${d.toFixed(0)} degrees off`); }
}
// ---- in deep water (v0.15.5) ------------------------------------------------------------------------------------------------
// The Stinger and the Biri swim in it, as the Guay flies in the air: X held goes up, A held goes down, else it keeps its
// depth; no higher than under the surface, no lower than the bed. Before, Link swam on the surface under them, with his Dive
// and Dash prompts, and dived. The mod moves him, as in free flight (`air`); where Link stands in it again it is over. Up a bank
// it swims against at the surface it climbs by itself, up to 1.7 m. Link does not drown: the game takes a heart's part from 7
// seconds under on, every 2 seconds; he is held invincible against it while no enemy is near, and given it back when one is
// (v1.0.4) The game's count of those seconds goes on through a change of Soul under water, where ours began again: the hearts
// went and came back, and Link's bubbles showed. Now a rule takes the want of air away before it touches his life (a hit of
// a quarter heart that no one dealt: nothing in the water hits so lightly), he is held invincible from the start while no
// enemy is near, and the bubbles, ripples and strokes of his own body, which is not seen, are not played (`breathTick`)
type Sea = { top: number; under: number; dry: number; bank: number; at: V3 | null; out: { from: V3; to: V3; n: number } | null };
let seaHeld = 0, seaFrom = { x: 0, z: 0 };
let sea: Sea | null = null, seaLogs = 0, seaNear = false, seaOutAt = -100;
const BREATH_FX = ["Ply_Bubble_*", "Ply_Guard_Bubble_UnderWater_00", "Ply_Equip_Bubble_00", "Ply_Ripple_Swim_*", "Ply_Ripple_Move_Water_00",
                   "RctFld_SwimDash_*", "RctFld_WaterFloatMove_*"];   // (Link's effect link, ELink2: SwimDive, SwimLand, SwimWait, SwimMove, DamageInWater, DrownInWater, DieInWater)
let airRule: any = null, airUntil = -1, breathFx: any[] = [], breathFailed = false;
function breathTick() {
  if (sea) airUntil = frame + 240;   // (and for 4 seconds after: B under water, Link on his way up)
  const wantRule = frame <= airUntil && airUntil >= 0, wantFx = !!form && FORMS[form].water === "own";
  if (wantRule !== !!airRule) {
    try {
      if (wantRule) airRule = (rules as any).damageTaken.add({ scale: 0, where: { sourceKind: "other", damage: { min: 1, max: 1 } } });
      else { (rules as any).remove(airRule); airRule = null; airUntil = -1; }
      if (seaLogs++ < 60) log.info(`bryblee: ${wantRule ? "under water: Link needs no air" : "Link breathes for himself again"}`);
    } catch (e) { if (!wantRule) { airRule = null; airUntil = -1; } else airUntil = -1; if (seaLogs++ < 60) log.warn(`bryblee: the want of air could not be ruled: ${e}`); }
  }
  if (wantFx !== breathFx.length > 0 && !breathFailed) {
    if (!wantFx) { for (const r of breathFx) { try { r.release(); } catch (e) { /* */ } } breathFx = []; return; }
    const p = (gfxNs as any).particles ?? (gfxNs as any).default?.particles;
    try {
      if (!p?.hide) throw new Error("this Longshot has no gfx.particles");
      for (const n of BREATH_FX) breathFx.push(p.hide(n));
      if (seaLogs++ < 60) log.info(`bryblee: form ${form}: Link's bubbles not shown (${breathFx.length} rules)`);
    } catch (e) { breathFailed = true; log.warn(`bryblee: Link's bubbles cannot be hidden: ${e}`); }
  }
}
const wading = () => !!form && FORMS[form].water === "own" && (!!sea || depth > 0.5);
function seaCheck(link: any, f: Form) {
  if (sea || air || vault || atk || f.water !== "own" || !f.swim || !link.position || depth < SWIM || frame - seaOutAt < 20) return;
  const p = link.position, g = glide?.drop ? glide : null, v = g ? { x: g.vx * 60, y: -(g.vy ?? 0), z: g.vz * 60 } : link.velocity ?? { x: 0, y: 0, z: 0 }, k = Math.min(1, f.swim.speed / Math.max(0.01, Math.hypot(v.x, v.z)));
  sea = { top: p.y + depth, under: 0, dry: 0, bank: 0, at: null, out: null };
  air = { x: p.x, y: p.y, z: p.z, vx: v.x * k, vy: Math.max(-4, Math.min(0, v.y)), vz: v.z * k, base: p.y, n: 0, floor: null, water: true, none: 0,
          good: { x: p.x, z: p.z }, wall: null, roof: -100, low: false, step: -100, knee: -100, head: -100, over: -100, edge: -100, hug: false, line: null, ahead: null };
  glide = null; vault = null; climbHold = null; wall = null; seaNear = false;
  if (seaLogs++ < 30) log.info(`bryblee: form ${form}: swimming, the surface at ${sea.top.toFixed(1)} m`);
}
function seaEnd(why: string) {
  if (!sea) return;
  if (seaLogs++ < 60) log.info(`bryblee: form ${form}: no longer swimming (${why})`);
  if (air) { lastLevel = air.y; floorBelow = air.y; }   // (a float that starts now starts from here)
  groundTrail.length = 0; glide = null;
  sea = null; air = null; depth = 0; lastAt = null; seaOutAt = frame; softFall = true; softAt = frame;
}
function seaTick(link: any) {
  const A = air!, S = sea!, f = FORMS[form!], sw = f.swim!, lift = f.float?.lift ?? 0;
  floatHeld = true; A.n++; S.under++;
  depth = Math.max(0.01, S.top - A.y);
  if (S.under % 10 === 1) seaNear = list({ near: { position: { x: A.x, y: A.y, z: A.z }, within: 12 }, nearest: true, limit: 16 }).some((e: any) => isEnemy(e));
  if (S.out) {   // (up a bank: first up, then over)
    const o = S.out, t = Math.min(1, ++o.n / 26), e = (x: number) => { const c = Math.max(0, Math.min(1, x)); return c * c * (3 - 2 * c); }, u = e(t / 0.65), w = e((t - 0.3) / 0.7);
    A.x = o.from.x + (o.to.x - o.from.x) * w; A.z = o.from.z + (o.to.z - o.from.z) * w; A.y = o.from.y + (o.to.y - o.from.y) * u; A.vx = A.vy = A.vz = 0;
    try { setPosition(link.actor, { x: A.x, y: A.y, z: A.z }); } catch (err) { /* */ }
    if (t >= 1) seaEnd("up the bank");
    return;
  }
  const bed = A.floor !== null ? A.floor + 0.02 : -1e9, high = Math.max(bed, S.top - lift - 0.3);   // (its own back under the surface, where that is deep enough)
  if (carried()) {
    const L = atk!.lunge as any, g = L && atk!.a.lunge && atk!.n >= atk!.a.lunge.from ? L.pos : atk!.base;
    if (g) { if (g.y < bed) g.y = Math.min(bed, g.y + 0.2); A.x = g.x; A.y = g.y; A.z = g.z; }
    A.vx = A.vy = A.vz = 0;
    seaLook(A, S, L?.dir ?? null); airLook(A, L?.dir);
    return;
  }
  const st = pad.state(), sx = st.left?.x ?? 0, sy = st.left?.y ?? 0, mag = Math.min(1, Math.hypot(sx, sy)), push = mag > 0.2 && !atk;
  const up = !!st.buttons.x && !st.buttons.a && !atk, down = !!st.buttons.a && !st.buttons.x && !atk, w = push ? stickWorld(sx, sy) : { x: 0, z: 0 };
  A.vx += (w.x * mag * sw.speed - A.vx) * 0.08; A.vz += (w.z * mag * sw.speed - A.vz) * 0.08;
  if (!push && Math.hypot(A.vx, A.vz) < 0.05) { A.vx = 0; A.vz = 0; }
  if (A.wall && frame - A.wall.f <= 3) {
    const into = -(A.vx * A.wall.nx + A.vz * A.wall.nz);
    if (into > 0) { A.vx += A.wall.nx * into; A.vz += A.wall.nz * into; }
  }
  // (v1.0.8: pushed for a second and a half and nowhere: what holds it, for the log)
  if (!push || Math.hypot(A.x - seaFrom.x, A.z - seaFrom.z) > 0.3) { seaHeld = 0; seaFrom = { x: A.x, z: A.z }; }
  else if (++seaHeld === 90 && seaLogs++ < 60) log.info(`bryblee: form ${form}: held in the water at ${A.x.toFixed(1)} ${A.y.toFixed(1)} ${A.z.toFixed(1)}: ${A.wall && frame - A.wall.f <= 3 ? `a wall (${A.wall.nx.toFixed(2)}, ${A.wall.nz.toFixed(2)})` : "no wall"}, pushed (${w.x.toFixed(2)}, ${w.z.toFixed(2)}), the bed ${A.floor?.toFixed(1) ?? "?"}, the surface ${S.top.toFixed(1)}, ${S.at ? "a bank" : "no bank"}`);
  const over = A.y - high;
  const want = over > 0.03 ? -Math.min(3, 0.4 + over * 3) : up && over < -0.02 ? Math.min(sw.rise, -over * 5) : down ? -sw.rise : 0;
  A.vy += (want - A.vy) * 0.12;
  if (Math.abs(A.vy) < 0.03) A.vy = 0;
  if (frame - A.roof < 4) A.vy = Math.min(A.vy, 0);
  A.x += A.vx / 60; A.y += A.vy / 60; A.z += A.vz / 60;
  if (A.y < bed) { A.y = Math.min(bed, A.y + 0.12); A.vy = Math.max(0, A.vy); }
  A.base = A.y; lastLevel = A.y; floorBelow = A.floor;
  try { setPosition(link.actor, { x: A.x, y: A.y, z: A.z }); } catch (e) { /* */ }
  if (airVel) { try { (actorsNs as any).setVelocity?.(link.actor, { x: A.vx, y: A.vy, z: A.vz }); } catch (e) { airVel = false; } }
  // (where Link stands in it: on the bed, the water no higher than he wades)
  if (A.floor !== null && A.n > 5 && S.top - A.floor < SWIM - 0.1 && A.y - A.floor < 0.3) return seaEnd("the water is shallow");
  if (S.dry > 3) return seaEnd("out of the water");
  if (S.bank >= 3 && S.at) { S.out = { from: { x: A.x, y: A.y, z: A.z }, to: S.at, n: 0 }; return; }
  seaLook(A, S, push ? w : null, over > -0.35); airLook(A);
}
// Where the surface is now, asked from 2 m over where it was (a ray that starts under it does not see it), and at the surface
// against a wall: the bank's top, a metre ahead
function seaLook(A: NonNullable<typeof air>, S: Sea, d: { x: number; z: number } | null, atTop = false) {
  const nothing = () => { /* */ }, o = { characters: false, ignore: puppetKey ?? undefined };
  try {
    if (frame % 3 === 0) void ray({ x: A.x, y: S.top + 2, z: A.z }, { x: A.x, y: S.top - 14, z: A.z }, o).then((h: any) => {
      if (sea !== S || h?.inside) return;
      if (h?.hit && h.kind === "water") { S.top = h.position.y; S.dry = 0; }
      else if (h?.hit && h.position.y < S.top - 0.2) S.dry++;   // (the ground, no water over it. Above the surface it is a roof or a bridge)
    }).catch(nothing);
    if (!d || !atTop || !A.wall || frame - A.wall.f > 3) { S.bank = 0; return; }
    if (frame % 3 !== 1) return;
    const x = A.x + d.x * 1.15, z = A.z + d.z * 1.15;
    void ray({ x, y: S.top + 2.6, z }, { x, y: S.top - 0.7, z }, { ...o, water: false }).then((h: any) => {
      if (sea !== S || S.out) return;
      if (h?.hit && !h.inside && (h.normal?.y ?? 1) > 0.6 && h.position.y < S.top + 1.7) { S.bank++; S.at = { x, y: h.position.y + 0.05, z }; }
      else S.bank = 0;
    }).catch(nothing);
  } catch (e) { /* */ }
}
// ==== v0.16.0 ======================================================================================================
// ---- the blue Tektite -------------------------------------------------------------------------------------------------------
// The game's two Tektites share their bones, clips and moves; the blue one's own are its body, its effects and that it stands
// on water (Wait_Water, Turn_Water, Finding_Water; WaterFloatMove its sound as it skates). ZR gives the form the other body in
// place: the same transformation, its hearts and its Soul's rest go on. On land the blue one is the red one: the stick turns
// it, stick ahead and A its leap. Down on water, or off a low shore with the stick held ahead, it skates: the stick is its way,
// as the camera looks, up to its own dash (MovementParam's DashSpeed, 8.4 m/s) and long to stop; A with the stick, or with ZL,
// its leap from the water. The mod moves it, as in free flight (`air`), so Link neither swims nor dives.
// (Wait_Water_2, the enemy's own skating about, goes up to 2.5 m off its place within the clip: not for a body he steers.
// Wait_RapidsWater is its paddling against a stream, in place)
const TEKTITE_RED = FORMS.Tektite;
const TEKTITE_BLUE: Form = { ...TEKTITE_RED, skates: 8.4 };
const TEKTITE_LAKE: Form = { ...TEKTITE_BLUE, skating: true, tank: undefined, walkSpeed: undefined,
  roles: { ...TEKTITE_RED.roles, idle: ["Wait_Water"], walk: ["Wait_RapidsWater"], run: ["Wait_RapidsWater"], turn: ["Turn_Water"], guard: ["Wait_Water"] },
  track: { state: "Turn_Water", angle: 90 }, flap: { per: 0.2, min: 0.8, max: 1.7 } };
let blue = false, bedUnder = 0, waterAt = 0;   // (bedUnder: how deep the water is where it stands, bed to surface; 99 no bed in reach)
type Skate = { top: number; dry: number; shore: number | null; launch: number; bank: number; at: V3 | null; hum: any; rings: GameBall | null;
               hold: { x: number; y: number; d: { x: number; z: number } } | null;   // (the stick as it came onto the water, and its way then, until it is moved)
               out: { from: V3; to: V3; n: number } | null };
let skate: Skate | null = null, skateLogs = 0, skateOutAt = -100, pushOff = 0;
const onLake = () => !!skate;
const stickPush = () => { const l = pad.state().left; return Math.hypot(l?.x ?? 0, l?.y ?? 0); };
function coat(soul: string) { if (soul === "Tektite") FORMS.Tektite = skate ? TEKTITE_LAKE : blue ? TEKTITE_BLUE : TEKTITE_RED; }
// How deep the water is over a point (0: none)
async function waterOver(at: V3): Promise<number> {
  try {
    for (const up of [1.7, 25]) {
      const h: any = await ray({ x: at.x, y: at.y + up, z: at.z }, { x: at.x, y: at.y - 0.4, z: at.z }, { characters: false });
      if (h?.hit && h.kind === "water") return h.position.y - at.y;
    }
  } catch (e) { /* */ }
  return 0;
}
// Its other colour: that stand-in made unseen where it is; once its animations are up (20 frames at most) it takes the
// first one's place and its state, and the first is removed. On the water it stays blue: a red one cannot stand there
let colour: { key: string | null; actor: any; born: number; to: boolean; failed: boolean } | null = null, colourWant = 0, colourLogs = 0;
function colourAsk(p: any) {
  const f = FORMS[form!], to = !blue, at = placed ?? p.position, mine = form;
  if (skate && !to) { if (colourLogs++ < 30) log.info(`bryblee: form ${form}: on the water it stays blue`); return; }
  const c = { key: null as string | null, actor: null as any, born: frame, to, failed: false };
  colour = c;
  const lost = (why: string) => { c.failed = true; log.warn(`bryblee: form ${form}: no ${to ? "blue" : "red"} one: ${why}`); };
  try {
    void spawn({ type: to ? f.blue! : f.puppets[0], position: { ...at }, rotation: { yaw: drawnYaw } }).then((key: any) => {
      if (!key) return lost("the game made none");
      if (colour !== c || form !== mine) { remove(key); return; }
      const a = list({ key, limit: 1 })[0];
      if (!a) { remove(key); return lost("gone at once"); }
      c.key = key; c.actor = a.actor; c.born = frame;
      try { setVisible(a.actor, false); } catch (e) { /* */ }
    }).catch((e: any) => lost(String(e)));
  } catch (e) { lost(String(e)); }
}
function colourTick(): boolean {   // (true: changed this frame)
  const c = colour!;
  if (c.failed || (!c.key && frame - c.born > 180)) { c.failed = true; colour = null; return false; }
  if (!c.key) return false;
  const a = list({ key: c.key, limit: 1 })[0];
  if (!a) { colour = null; return false; }
  if (placed) { try { setPosition(a.actor, placed); setRotation(a.actor, { yaw: drawnYaw, pitch: 0, roll: 0 }); } catch (e) { /* */ } }
  let up = false;
  try { up = !!animation(a.actor)?.length; } catch (e) { /* */ }
  if (atk || frame - c.born < 2 || (!up && frame - c.born < 20)) return false;
  const old = puppetKey;
  puppetKey = c.key; blue = c.to; plainPuppet = false; colour = null; pending = null;
  coat(form!);
  cancelOwn(); hitAreaClear(); bladeNow = null; bladePrev = null; bladeChain = null;
  try { if (showing) play(a.actor, 0, showing, { blend: 0 }); } catch (e) { /* */ }
  try { setVisible(a.actor, true); } catch (e) { /* */ }
  if (old) remove(old);
  role = null; damageRulesTick();
  sfx("appear");
  emitKeys(a.actor, ["\u30dc\u30d5\u30f3\u7159"], `form ${form}: its colour`);   // (ボフン煙: a puff of smoke, both have it)
  if (colourLogs++ < 30) log.info(`bryblee: form ${form}: ${blue ? "blue: it can stand on water" : "red"} (key ${puppetKey})`);
  return true;
}
// Onto the water: where there is more than a hand of it under a blue one that stands, falls or has come down on it; or off
// the shore, with the stick held ahead and water 1.3 m on
function skateCheck(link: any, f: Form) {
  if (skate || air || vault || !link.position || frame - skateOutAt < 20) { pushOff = 0; return; }
  const p = link.position, L = atk?.lunge as any;
  if (carried() && !(L && atk!.a.lunge && atk!.n >= atk!.a.lunge.to)) return;   // (in its leap)
  if (bedUnder > 0.12 && depth > 0) return skateOn({ x: p.x, y: p.y, z: p.z }, waterAt, link.velocity ?? { x: 0, z: 0 }, 0, L && (pad.state().left?.y ?? 0) > 0.5 ? L.dir : null);
  const st = pad.state();
  if (atk || link.onGround === false || stickPush() < 0.7) { pushOff = 0; return; }
  if (frame % 3 !== 0) return;
  // (the way the stick points, or with the stick ahead the way it faces: on land that is how it goes)
  const fw = forward(), sw = stickWorld(st.left?.x ?? 0, st.left?.y ?? 0), l = Math.hypot(sw.x, sw.z) || 1, o = { characters: false, ignore: puppetKey ?? undefined }, mine = form;
  const ways = [{ x: sw.x / l, z: sw.z / l }, ...((st.left?.y ?? 0) > 0.7 ? [{ x: fw.x, z: fw.z }] : [])];
  try {
    void Promise.all(ways.map(async (d) => {
      const x = p.x + d.x * 1.3, z = p.z + d.z * 1.3;
      const [w, bed, way]: any[] = await Promise.all([ray({ x, y: p.y + 1, z }, { x, y: p.y - 1.8, z }, o), ray({ x, y: p.y + 1, z }, { x, y: p.y - 4, z }, { ...o, water: false }),
        ray({ x: p.x, y: p.y + 0.6, z: p.z }, { x, y: p.y + 0.6, z }, { ...o, water: false })]);
      return w?.hit && w.kind === "water" && !w.inside && !way?.hit && (!bed?.hit || w.position.y - bed.position.y > 0.05) ? { d, top: w.position.y as number } : null;
    })).then((found) => {
      if (form !== mine || skate || air || atk || !FORMS[form!]?.skates) return;
      const go = found.find((x) => x);
      pushOff = go ? pushOff + 1 : 0;
      const now = linkInfo();
      if (go && pushOff >= 2 && now?.position) skateOn({ ...now.position }, go.top, { x: go.d.x * 3.5, z: go.d.z * 3.5 }, 50, go.d);
    }).catch(() => { /* */ });
  } catch (e) { /* */ }
}
function skateOn(at: V3, top: number, v: { x: number; z: number }, launch: number, way: { x: number; z: number } | null) {
  const l0 = pad.state().left;
  const k = Math.min(1, FORMS[form!].skates! / Math.max(0.01, Math.hypot(v.x, v.z)));
  skate = { top, dry: 0, shore: null, launch, bank: 0, at: null, hum: null, rings: null, out: null, hold: way ? { x: l0?.x ?? 0, y: l0?.y ?? 0, d: { ...way } } : null };
  air = { x: at.x, y: at.y, z: at.z, vx: v.x * k, vy: 0, vz: v.z * k, base: at.y, n: 0, floor: null, water: true, none: 0,
          good: { x: at.x, z: at.z }, wall: null, roof: -100, low: false, step: -100, knee: -100, head: -100, over: -100, edge: -100, hug: false, line: null, ahead: null };
  glide = null; vault = null; climbHold = null; wall = null; pushOff = 0;
  coat(form!); if (!atk) role = null;
  // (波紋: the rings round it, on an unseen one of its own that goes with it: an effect that goes on ends only with its actor)
  skate.rings = gameBallNew({ x: at.x, y: top, z: at.z }, FORMS[form!].blue!, ["\u6ce2\u7d0b"]);
  if (skate.rings) { skate.rings.hide = true; skate.rings.emitAt = [30]; }   // (once: it goes on by itself)
  if (skateLogs++ < 30) log.info(`bryblee: form ${form}: on the water${launch ? ", off the shore" : ""}, its surface at ${top.toFixed(1)} m`);
}
function skateDrop() {
  if (!skate) return;
  try { skate.hum?.stop(); } catch (e) { /* */ }
  gameBallDrop(skate.rings);
  skate = null; skateOutAt = frame; bedUnder = 0; depth = 0; pushOff = 0;
}
function skateEnd(link: any, why: string, y: number | null) {
  const A = air!;
  if (skateLogs++ < 60) log.info(`bryblee: form ${form}: off the water (${why})`);
  if (y !== null) { try { setPosition(link.actor, { x: A.x, y: y + 0.03, z: A.z }); } catch (e) { /* */ } A.y = y + 0.03; }
  lastLevel = A.y; floorBelow = y; groundTrail.length = 0; glide = null; lastAt = null; carryUntil = Math.max(carryUntil, frame + 2);
  air = null; skateDrop(); coat(form!); if (!atk) role = null;
}
function skateTick(link: any) {
  const A = air!, S = skate!, f = FORMS[form!];
  floatHeld = true; A.n++; depth = 0;
  gameBallMove(S.rings, { x: A.x, y: S.top + 0.02, z: A.z });
  if (S.out) {   // (up a bank: first up, then over)
    const o = S.out, t = Math.min(1, ++o.n / 26), e = (x: number) => { const c = Math.max(0, Math.min(1, x)); return c * c * (3 - 2 * c); }, u = e(t / 0.65), w = e((t - 0.3) / 0.7);
    A.x = o.from.x + (o.to.x - o.from.x) * w; A.z = o.from.z + (o.to.z - o.from.z) * w; A.y = o.from.y + (o.to.y - o.from.y) * u; A.vx = A.vy = A.vz = 0;
    try { setPosition(link.actor, { x: A.x, y: A.y, z: A.z }); } catch (err) { /* */ }
    if (t >= 1) skateEnd(link, "up the bank", o.to.y);
    return;
  }
  if (carried()) {   // (its leap: on from where that comes down, some of its way kept)
    const L = atk!.lunge as any, g = L && atk!.a.lunge && atk!.n >= atk!.a.lunge.from ? L.pos : atk!.base;
    if (g) { A.x = g.x; A.y = g.y; A.z = g.z; }
    const k = L && stickPush() > 0.2 ? 4 : 0;
    A.vx = L ? L.dir.x * k : 0; A.vz = L ? L.dir.z * k : 0; A.vy = 0; S.launch = 0;
    skateLook(A, S, null); airLook(A, L?.dir);
    return;
  }
  const st = pad.state(), sx = st.left?.x ?? 0, sy = st.left?.y ?? 0, mag = Math.min(1, Math.hypot(sx, sy));
  if (S.hold && (mag < 0.2 || Math.hypot(sx - S.hold.x, sy - S.hold.y) > 0.4)) S.hold = null;
  const push = mag > 0.2 && !atk && !S.launch, w = push ? S.hold?.d ?? stickWorld(sx, sy) : { x: 0, z: 0 }, k = push ? 0.05 : S.launch ? 0 : 0.022;
  A.vx += (w.x * mag * f.skates! - A.vx) * k; A.vz += (w.z * mag * f.skates! - A.vz) * k;
  if (!push && Math.hypot(A.vx, A.vz) < 0.05) { A.vx = 0; A.vz = 0; }
  if (A.wall && frame - A.wall.f <= 3) {
    const into = -(A.vx * A.wall.nx + A.vz * A.wall.nz);
    if (into > 0) { A.vx += A.wall.nx * into; A.vz += A.wall.nz * into; }
  }
  A.x += A.vx / 60; A.z += A.vz / 60;
  // (its height the surface's: up from under it as a cork, down onto it as it falls)
  const dy = S.top + 0.02 - A.y;
  if (dy >= 0) { A.y += Math.min(dy, 0.03 + dy * 0.16); A.vy = 0; } else { A.vy = Math.max(-9, A.vy - 0.4); A.y = Math.max(S.top + 0.02, A.y + A.vy / 60); }
  if (S.launch) { S.launch--; if (A.floor !== null && A.y < A.floor + 0.02) { A.y = Math.min(A.floor + 0.02, A.y + 0.15); A.vy = 0; } }
  A.base = A.y; lastLevel = A.y;
  try { setPosition(link.actor, { x: A.x, y: A.y, z: A.z }); } catch (e) { /* */ }
  if (airVel) { try { (actorsNs as any).setVelocity?.(link.actor, { x: A.vx, y: 0, z: A.vz }); } catch (e) { airVel = false; } }
  if (S.shore !== null && !atk) return skateEnd(link, S.shore > A.y - 0.6 ? "ashore" : "over an edge", S.shore > A.y - 0.6 ? S.shore : null);
  if (S.bank >= 3 && S.at && !atk) { S.out = { from: { x: A.x, y: A.y, z: A.z }, to: S.at, n: 0 }; sfx("jump"); return; }
  skateLook(A, S, push ? w : null); airLook(A);
}
// What is under it, each frame, from over its head: the water's surface as it is now, or the shore (two frames), or
// nothing (a fall's edge); and pushed against a wall, the bank's top a metre ahead, up to 1.7 m
function skateLook(A: NonNullable<typeof air>, S: Skate, d: { x: number; z: number } | null) {
  const nothing = () => { /* */ }, o = { characters: false, ignore: puppetKey ?? undefined };
  try {
    void ray({ x: A.x, y: S.top + 1.2, z: A.z }, { x: A.x, y: S.top - 1.5, z: A.z }, o).then((h: any) => {
      if (skate !== S || h?.inside) return;
      if (h?.hit && h.kind === "water") { S.top = h.position.y; S.dry = 0; S.shore = null; S.launch = 0; return; }
      if (h?.hit && h.position.y > S.top + 0.6) return;   // (something over it)
      if (S.launch > 1) return;
      S.dry++;
      S.shore = S.dry >= (h?.hit ? 2 : 4) ? (h?.hit ? h.position.y : -1e9) : null;
    }).catch(nothing);
    if (!d || !A.wall || frame - A.wall.f > 3) { S.bank = 0; return; }
    if (frame % 3 !== 1) return;
    const x = A.x + d.x * 1.15, z = A.z + d.z * 1.15;
    void ray({ x, y: S.top + 2.6, z }, { x, y: S.top - 0.1, z }, { ...o, water: false }).then((h: any) => {
      if (skate !== S || S.out) return;
      if (h?.hit && !h.inside && (h.normal?.y ?? 1) > 0.6 && h.position.y < S.top + 1.7) { S.bank++; S.at = { x, y: h.position.y + 0.05, z }; }
      else S.bank = 0;
    }).catch(nothing);
  } catch (e) { /* */ }
}
// Its skating heard while it goes (the game's WaterFloatMove, 6.7 s, round and round), a stroke as it turns on the spot
function skateSound(speed: number, turning: boolean) {
  const S = skate;
  if (!S) return;
  if (!S.hum && speed > 1.2) S.hum = sfx("skate", { loop: true, volume: 0.7 });
  else if (S.hum && speed < 0.5) { try { S.hum.stop(); } catch (e) { /* */ } S.hum = null; }
  if (turning && frame % 40 === 0) sfx("stroke", { volume: 0.7 });
}
// ---- water ----------------------------------------------------------------------------------------------------------------
// Only the Stinger and the Biri are at home in it (`water: "own"`). A flier, and a creature of fire (`water: "touch"`), is
// turned back to Link as soon as it touches any; the others where it is deep enough that Link swims. How deep it is where he
// stands is asked every third frame: a ray from over his head down, which stops at a water's surface
let depth = 0, wetFor = 0;
const SWIM = 0.85;   // (metres over his feet: from there on he swims, a child or grown)
const swimming = () => !!form && FORMS[form].water === "own" && depth >= SWIM;
function waterTick(link: any, f: Form): boolean {
  if (sea || skate) { wetFor = 0; return false; }   // (v0.15.5: it knows how deep it is)
  if (!link.position || goneNow()) return false;
  const at = air ?? link.position;
  if (frame % 3 === 0) {
    const y = at.y, mine = form;
    try {
      const o = { characters: false, ignore: puppetKey ?? undefined }, from = (up: number) => ray({ x: at.x, y: y + up, z: at.z }, { x: at.x, y: y - 0.4, z: at.z }, o);
      // (v0.15.5: one at home in water may be deep under: a ray that starts there does not see the surface. From 25 m up too)
      // (v0.16.0: under one that skates, the bed too)
      void Promise.all([from(1.7), f.water === "own" || f.skates ? from(25) : null,
                        f.skates ? ray({ x: at.x, y: y + 1, z: at.z }, { x: at.x, y: y - 3, z: at.z }, { ...o, water: false }) : null]).then(([low, tall, bed]: any[]) => {
        if (form !== mine || sea || skate) return;
        const h = low?.hit && low.kind === "water" ? low : tall?.hit && tall.kind === "water" ? tall : null;
        depth = h ? Math.max(0.01, h.position.y - y) : 0;
        bedUnder = !h || !f.skates ? 0 : bed?.hit && !bed.inside ? h.position.y - bed.position.y : 99; if (h) waterAt = h.position.y;
      }).catch(() => { /* */ });
    } catch (e) { /* */ }
  }
  if (f.water === "own" || f.skates || vault || atk?.lunge || (colour?.to && colour.key)) { wetFor = 0; return false; }
  const hov = f.float?.fly?.hover;   // (v0.14.2: one that hovers: when it is held down onto it)
  const wet = air && hov ? air.water && air.floor !== null && air.y - air.floor < hov + 0.2 && !!pad.state().buttons.a : air ? depth > 0 && air.water && air.y - (air.floor ?? -1e9) < 0.2 : f.float || f.water === "touch" ? depth > 0.12 : depth >= SWIM;
  wetFor = wet ? wetFor + 1 : 0;
  if (wetFor < 6) return false;   // (two answers alike)
  end(`${form} in the water${depth > 0.02 ? ` (${depth.toFixed(1)} m deep)` : ""}`);
  return true;
}

// ---- the wings' beat (Keese, Guay) --------------------------------------------------------------------------------------------
// v0.13.0 played a flier's beat by the metres it went, two or three times as often as its wings came down. Its outer wing
// bone against its shoulder, read from its pose every other frame: the sound as it passes its middle on the way down
let beat: { key: string; idx: number[]; mid: number; dev: number; last: number; at: number } | null = null;
function wingBeat(p: any) {
  if (frame % 2 !== 0 || !puppetKey) return;
  let bones: any[] | null = null;
  try { bones = pose(p.actor); } catch (e) { return; }
  if (!bones?.length) return;
  if (!beat || beat.key !== puppetKey) {
    const i = bones.findIndex((b: any) => b.name === "Arm_2_L"), idx: number[] = [];
    if (i < 0) return;
    for (let j = i; j >= 0 && idx.length < 32; j = bones[j].parent) idx.unshift(j);
    beat = { key: puppetKey, idx, mid: NaN, dev: 0, last: 0, at: frame };
  }
  let M = xf(rot3(0, 0, 0), { x: 0, y: 0, z: 0 }), prev = 0;
  for (const j of beat.idx) {
    const b = bones[j];
    if (!b?.rotation || !b?.translation) return;
    prev = M[7];
    M = xmul(M, xf(rot3(b.rotation.yaw, b.rotation.pitch, b.rotation.roll), b.translation, b.scale));
  }
  const y = M[7] - prev;
  if (Number.isNaN(beat.mid)) { beat.mid = y; beat.last = y; return; }
  beat.mid += (y - beat.mid) * 0.06; beat.dev += (Math.abs(y - beat.mid) - beat.dev) * 0.06;
  if (beat.last >= beat.mid && y < beat.mid && beat.dev > 0.008 && frame - beat.at >= 12) { beat.at = frame; sfx("step", { volume: 0.8 }); }
  beat.last = y;
}

// ---- the Peahat's larvae ------------------------------------------------------------------------------------------------------
// Three at a time, let go together: each after an enemy of its own (the nearest in sight of Link, shared when there are
// fewer), hurting it as it touches it, away and at it again, for `secs` seconds; with none it circles the Peahat
const bitten = new Map<string, number>();   // (each enemy, when a larva last bit it)
const larvae: { spin: number; dressed: boolean; g: GameBall; pos: V3; vel: V3; until: number; mark: string | null; away: number; i: number }[] = [];
let swarmLogs = 0;
function swarmShoot(link: any, s: NonNullable<Attack["swarm"]>) {
  const at = placed ?? link.position;
  if (!at) return;
  for (let i = 0; i < s.count; i++) {
    const a = (yaw + (i - (s.count - 1) / 2) * 50) * Math.PI / 180, d = { x: Math.sin(a), z: Math.cos(a) };
    const pos = { x: at.x + d.x * 1.8, y: at.y + 1.4, z: at.z + d.z * 1.8 };
    const g = gameBallNew(pos, s.actor);
    if (!g) continue;
    g.state = s.state; g.face = a * 180 / Math.PI;
    larvae.push({ spin: 0, dressed: false, g, pos, vel: { x: d.x * s.speed, y: 1.5, z: d.z * s.speed }, until: frame + s.secs * 60, mark: null, away: frame + 20, i });
  }
  log.info(`bryblee: form ${form}: ${larvae.length} larvae let go, for ${s.secs} seconds`);
}
function swarmTick(link: any) {
  const s = form ? FORMS[form].zrAttack?.swarm : undefined, home = placed ?? link.position;
  if (!s || !home) { swarmDrop(); return; }
  for (let i = larvae.length - 1; i >= 0; i--) {
    const v = larvae[i];
    if (frame >= v.until) { gameBallDrop(v.g); larvae.splice(i, 1); if (!larvae.length) log.info(`bryblee: form ${form}: its larvae gone: ready again`); continue; }
    let m: any = v.mark ? list({ key: v.mark, limit: 1 })[0] ?? null : null;
    if (m && (!isEnemy(m) || Math.hypot(m.position.x - link.position.x, m.position.z - link.position.z) > s.seek + 6)) m = null;
    if (!m) {
      v.mark = null;
      if ((frame + v.i * 5) % 15 === 0) {
        const near = list({ near: { position: link.position, within: s.seek }, nearest: true, limit: 48 }).filter((e: any) => isEnemy(e) && inSight(link, e) !== false);
        m = near.find((e: any) => !larvae.some((o) => o !== v && o.mark === e.key)) ?? near[0] ?? null;
        v.mark = m?.key ?? null;
        if (m && swarmLogs++ < 30) log.info(`bryblee: form ${form}: larva ${v.i + 1} after ${m.file || m.type}`);
      }
    }
    // the way it wants: at its mark's body; off it for a moment after a bite; or round the Peahat
    const t = frame / 40 + v.i * 2.1;
    const to = m ? { x: m.position.x, y: m.position.y + 0.6, z: m.position.z } : { x: home.x + Math.sin(t) * 3.2, y: home.y + 1.5 + Math.sin(t * 1.7) * 0.4, z: home.z + Math.cos(t) * 3.2 };
    let dx = to.x - v.pos.x, dy = to.y - v.pos.y, dz = to.z - v.pos.z;
    const d = Math.hypot(dx, dy, dz);
    if (m && frame < v.away) { dx = v.vel.x; dz = v.vel.z; dy = 2.5; }
    const rush = !!m && frame >= v.away && d < 3;   // (v0.13.2: the last of the way at a dash, spinning faster)
    const l = Math.max(0.01, Math.hypot(dx, dy, dz)), k = Math.min(1, m ? 1 : d / 1.5) * s.speed * (rush ? 1.6 : 1);
    v.vel.x += (dx / l * k - v.vel.x) * 0.09; v.vel.y += (dy / l * k - v.vel.y) * 0.09; v.vel.z += (dz / l * k - v.vel.z) * 0.09;
    v.pos = { x: v.pos.x + v.vel.x / 60, y: v.pos.y + v.vel.y / 60, z: v.pos.z + v.vel.z / 60 };
    // (v0.13.2: one bite on an enemy in 32 frames, whichever larva's: an enemy just hurt takes none, and three at once
    // counted as one)
    if (m && frame >= v.away && d < 1.1 && frame - (bitten.get(m.key) ?? -999) >= 32) {
      bitten.set(m.key, frame);
      if (v.g.actor) emitKeys(v.g.actor, ["\u5e7c\u751f\u30d4\u30fc\u30cf\u30c3\u30c8\u306b\u30d2\u30c3\u30c8"], `form ${form}: a larva's hit`);
      const ok = m.actor.damage(s.power, link.actor);
      v.away = frame + s.every;
      sfx("swing", {}, v.pos);
      if (swarmLogs++ < 30) log.info(`bryblee: form ${form}: larva ${v.i + 1} hit ${m.file || m.type}${ok ? "" : " (the game refused the hit)"}`);
    }
    gameBallMove(v.g, v.pos);
    // (v0.13.2: it spins, as the Peahat does, its roots with it on their own slot, Leaf)
    v.spin = (v.spin + (rush ? 30 : 16)) % 360;
    if (v.g.actor && !v.dressed) { v.dressed = true; try { play(v.g.actor, 1, "RootsRotate", { blend: 0 }); } catch (e) { log.warn(`bryblee: a larva's roots: ${e}`); } }
    if (v.g.actor) { try { setRotation(v.g.actor, { yaw: v.spin, pitch: 0, roll: 0 }); } catch (e) { /* */ } }
  }
}
function swarmDrop() { for (const v of larvae) gameBallDrop(v.g); larvae.length = 0; }

// ==== v0.13.2 ======================================================================================================
// ---- held by a ReDead or a Gibdo ------------------------------------------------------------------------------------------
// Their gaze holds Link still (his state Paralysis) and then they climb on him: all of it is done to Link, whom the form
// hides, so its effects showed on the creature. Now either turns him back, at once and with no rest for the Soul
// (v0.13.3: their hold's damage names nobody ("took 2 from ?"), so v0.13.2 missed it. Read from them now: Attack_Loop is a
// ReDead or a Gibdo on his back, Attack_Start its reach for him; and Link's own states while he is held)
const SEIZED = /^(Paralysis|Grab|GrabEd|Eaten)$/, BINDERS = /ReDead|Gibdo/;
function holder(link: any, how: RegExp): any {
  if (!link?.position) return null;
  for (const a of list({ near: { position: link.position, within: 2.5 }, nearest: true, limit: 16 })) {
    if (!BINDERS.test(`${a.file || ""} ${a.type || ""}`) || (a.life ?? 1) <= 0) continue;
    try { if (how.test(animation(a.actor)?.[0]?.name ?? "")) return a; } catch (e) { /* */ }
  }
  return null;
}
let bound = false;
function linkState(link: any): string { try { return animation(link.actor)?.[0]?.name ?? ""; } catch (e) { return ""; } }
function seized(link: any): boolean {
  const state = linkState(link), held = SEIZED.test(state), by = held || bound || frame % 2 !== 0 ? null : holder(link, /^Attack_Loop$/);
  if (!held && !bound && !by) return false;
  bound = false;
  end(held ? `held: Link's state ${state}` : `seized by ${by ? by.file || by.type : "a ReDead"}`);
  return true;
}
// ---- moved by the game ----------------------------------------------------------------------------------------------------
// Put back on his feet after a fall, or through a door, Link is somewhere else at once: what the mod carries him by starts
// again from there. (In flight v0.13.1 put him back over the chasm he had just been brought up from, again and again)
function movedByGame(link: any) {
  const at = link.position, was = air ?? glide;
  if (!at || !was || vault || Math.hypot(at.x - was.x, at.y - was.y, at.z - was.z) < 5) return;
  log.info(`bryblee: form ${form}: the game moved Link ${Math.hypot(at.x - was.x, at.y - was.y, at.z - was.z).toFixed(1)} m: on from there`);
  if (atk) stopAttack(false);
  air = null; sea = null; glide = null; lastAt = null; lastLevel = null; wasCarried = false; climbHold = null; wall = null; groundTrail.length = 0;
  if (skate) { skateDrop(); coat(form!); role = null; }   // (v0.16.0)
}
// ---- a fall without an end ---------------------------------------------------------------------------------------------------
// The game takes Link for fallen where its map of the playable space (its voxels) has none within 8 metres of him, level:
// out over a chasm, whatever his height. A flier was brought back from there each time, unless it kept to the way of a
// bridge. patches/Player/long-flight.json switches that search off for Link (IsSearchAroundVoxel). (v0.13.2 took
// InvalidFallTime for it: that is 4 frames of grace at a ledge, not seconds; it is the game's own again.) A pit's own
// boxes still bring him back; a fall with none is caught here: falling fast for 4.5 seconds, Link (or a creature that
// cannot fly) is put where he last stood
let stood: V3 | null = null, falling = 0;
function fallTick() {
  if (frame % 5 !== 0) return;
  const link = linkInfo();
  if (!link?.position) return;
  if (link.onGround) { falling = 0; if (frame % 30 === 0) stood = { ...link.position }; return; }
  // (a creature that flies is never brought back; one that sinks slowly, after 15 seconds of it)
  if (air || vault || (!glide && (link.velocity?.y ?? 0) > -6)) { falling = 0; return; }
  falling += 5;
  if (falling < (glide ? 900 : 270) || !stood) return;
  falling = 0; softFall = true; softAt = frame;
  log.info(`bryblee: Link has fallen without an end: back to where he stood`);
  try { setPosition(link.actor, { x: stood.x, y: stood.y + 0.1, z: stood.z }); } catch (e) { log.warn(`bryblee: Link could not be put back: ${e}`); }
}

// ==== v0.14.0 ======================================================================================================
// ---- a long body after its head (Volvagia) ----------------------------------------------------------------------------------
// Her body's bend is the game's own physics (TailBone), which a stand-in has not: held as her clip has it, 24 metres of her
// swung round stiff with every turn. So each bone of it follows the one before, as a rope pulled along: a point for each,
// `gap` metres behind the last, drawn after it; a bone is turned from the one before by no more than `bend` degrees, over her
// clip's own waves. Her body tilts with her climb (Skl_Root), and her neck to where she breathes.
// The bones' axes (her model): along the body X goes to the tail, Y down, Z to her right; up her neck X goes ahead, Y down,
// Z to her left
let tail: { at: V3[]; climb: number; neck: number; front: number; floors: (number | null)[]; next: number } | null = null, tailLogs = 0;
const wrap180 = (d: number) => ((d + 540) % 360) - 180;
// (between two turns, `w` of the way: their axes mixed and squared up again)
function turnBetween(a: number[], b: number[], w: number) {
  const A = rot3(a[0], a[1], a[2]), B = rot3(b[0], b[1], b[2]), m = A.map((v, i) => v + (B[i] - v) * w), deg = 180 / Math.PI;
  const z = unit3([m[2], m[5], m[8]]), y0 = [m[1], m[4], m[7]], d = y0[0] * z[0] + y0[1] * z[1] + y0[2] * z[2];
  const y = unit3([y0[0] - z[0] * d, y0[1] - z[1] * d, y0[2] - z[2] * d]), x = [y[1] * z[2] - y[2] * z[1], y[2] * z[0] - y[0] * z[2], y[0] * z[1] - y[1] * z[0]];
  return { yaw: Math.atan2(z[0], z[2]) * deg, pitch: Math.asin(Math.max(-1, Math.min(1, z[1]))) * deg, roll: Math.atan2(x[1], y[1]) * deg };
}
function unit3(v: number[]) { const l = Math.max(1e-6, Math.hypot(v[0], v[1], v[2])); return [v[0] / l, v[1] / l, v[2] / l]; }
// (the turn from one way to another, as a turn of a tail bone in its own axes: X back, Y down, Z right)
function tailTurn(A: number[], B: number[]) {
  const m = (i: number, j: number) => A[i] * B[j] + A[3 + i] * B[3 + j] + A[6 + i] * B[6 + j];   // (A turned back, then B)
  const k = [2, 1, 0], R = (i: number, j: number) => m(k[i], k[j]), deg = 180 / Math.PI;
  return { yaw: Math.atan2(R(0, 2), R(2, 2)) * deg, pitch: Math.asin(Math.max(-1, Math.min(1, R(1, 2)))) * deg, roll: Math.atan2(R(1, 0), R(1, 1)) * deg };
}
function tailTick(p: any, T: NonNullable<Form["tail"]>) {
  if (!placed) return;
  const n = T.bones.length;
  const vy = air?.vy ?? 0, sp = air ? Math.hypot(air.vx, air.vz) : 0;
  let wantClimb = Math.max(-32, Math.min(32, Math.atan2(vy, Math.max(4, sp)) * 180 / Math.PI));
  const D = (atk?.lunge as any)?.dive;
  if (D && atk) wantClimb = Math.max(-40, Math.min(40, Math.atan2((diveDrop(D, atk.n + 1) - diveDrop(D, atk.n)) * 60, 12) * 180 / Math.PI));
  const wantNeck = aim ? Math.max(-35, Math.min(55, aim.pitch + 21)) : 0;   // (held as she breathes, her head looks 21 degrees down)
  if (!tail) tail = { at: [], climb: 0, neck: 0, front: 0, floors: [], next: 0 };
  const breathing = !!(atk && !atk.ranged && atk.a.jet);
  tail.front = Math.max(0, Math.min(1, tail.front + (breathing ? 1 / 14 : -1 / 18)));   // (v0.14.2: how far her front is held)
  tailFloor(tail, T);
  tail.climb += (wantClimb - tail.climb) * 0.08; tail.neck += (wantNeck - tail.neck) * 0.12;
  const ry = drawnYaw * Math.PI / 180, rc = tail.climb * Math.PI / 180;
  const fw = { x: Math.sin(ry) * Math.cos(rc), y: Math.sin(rc), z: Math.cos(ry) * Math.cos(rc) };
  const first = { x: placed.x - fw.x * T.from, y: placed.y - fw.y * T.from, z: placed.z - fw.z * T.from };
  const was = tail.at[0];
  if (tail.at.length !== n + 1 || !was || Math.hypot(first.x - was.x, first.y - was.y, first.z - was.z) > 6) {   // (new, or put somewhere else: straight behind her)
    tail.at = [];
    for (let i = 0; i <= n; i++) tail.at.push({ x: first.x - fw.x * T.gap * i, y: first.y - fw.y * T.gap * i, z: first.z - fw.z * T.gap * i });
  }
  const at = tail.at, bones: any[] = [];
  at[0] = first;
  let h = drawnYaw, c = tail.climb;
  for (let i = 1; i <= n; i++) {
    const fl = tail.floors[i];   // (over the ground there: the clip's own sway reaches 1.3 m under each)
    if (fl !== null && fl !== undefined) at[i].y = Math.max(at[i].y, fl + Math.min(2.6, 1.2 + i * 0.3));
    const a = at[i - 1], b = at[i], dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z, flat = Math.hypot(dx, dz);
    // (v0.14.2: as she breathes her body draws out behind her and a little down, out of the way of the view over her)
    const k = breathing ? 0.045 : 0;
    const aH = wrap180(Math.atan2(dx, dz) * 180 / Math.PI + wrap180(drawnYaw - Math.atan2(dx, dz) * 180 / Math.PI) * k);
    const aC = Math.atan2(dy, Math.max(0.05, flat)) * 180 / Math.PI;
    const dh = flat > 0.05 ? Math.max(-T.bend, Math.min(T.bend, wrap180(aH - h))) : 0;
    const dc = Math.max(-T.bend, Math.min(T.bend, Math.max(-60, Math.min(60, aC + (14 - aC) * k)) - c));
    const from = rot3(h, c, 0);
    h = wrap180(h + dh); c += dc;
    const r = h * Math.PI / 180, q = c * Math.PI / 180;
    at[i] = { x: a.x - Math.sin(r) * Math.cos(q) * T.gap, y: a.y - Math.sin(q) * T.gap, z: a.z - Math.cos(r) * Math.cos(q) * T.gap };
    const turn = tailTurn(from, rot3(h, c, 0));
    bones.push({ bone: T.bones[i - 1], mode: "add", rotation: turn });
  }
  bones.push({ bone: "Skl_Root", mode: "add", rotation: { yaw: 0, pitch: tail.climb, roll: 0 } });
  if (T.breath && tail.front > 0) {   // (v0.14.2: from where her flight has them to where her breath does, and back)
    const w = ease01(tail.front), now = w < 1 ? pose(p.actor) : null;
    if (w >= 1 || now?.length) for (const [name, to] of Object.entries(T.breath)) {
      const b: any = now?.find((x: any) => x.name === name), r = b?.rotation && w < 1 ? turnBetween([b.rotation.yaw, b.rotation.pitch, b.rotation.roll], to, w) : { yaw: to[0], pitch: to[1], roll: to[2] };
      if (name.startsWith("Neck")) r.roll -= w * tail.neck / 3;
      bones.push({ bone: name, mode: "set", rotation: r });
    }
  }
  try { const ok = setPose(p.actor, bones); if (tailLogs++ === 0) log.info(`bryblee: form ${form}: its body follows its head (${n} bones${ok ? "" : ": not taken yet"})`); }
  catch (e) { if (tailLogs++ < 4) log.warn(`bryblee: form ${form}: its body cannot be bent: ${e}`); }
}
// (v0.14.1) The ground under each part of her body: one asked a frame, each answered again every 17
function tailFloor(t: NonNullable<typeof tail>, T: NonNullable<Form["tail"]>) {
  if (t.at.length < 2 || !placed) return;
  t.next = t.next % T.bones.length + 1;
  const i = t.next, q = t.at[i], top = Math.max(q.y, placed.y) + 1;
  try {
    void ray({ x: q.x, y: top, z: q.z }, { x: q.x, y: q.y - 5, z: q.z }, { characters: false, ignore: puppetKey ?? undefined }).then((h: any) => {
      if (tail === t) t.floors[i] = h?.hit && !h.inside && (h.normal?.y ?? 1) > 0.4 ? h.position.y : null;
    }).catch(() => { /* */ });
  } catch (e) { /* */ }
}
// What her body passes through as she charges: hurt once, half of what her head does
function tailHits(link: any, T: NonNullable<Form["tail"]>) {
  if (!tail || tail.at.length < 2 || !atk?.a.hits.length) return;
  const mid = tail.at[Math.floor(tail.at.length / 2)], reach = tail.at.length * T.gap / 2 + 3;
  for (const e of list({ near: { position: mid, within: reach }, nearest: true, limit: 64 })) {
    if (!isEnemy(e) || hitKeys.has(e.key)) continue;
    const q = { x: e.position.x, y: e.position.y + 0.6, z: e.position.z };
    if (!tail.at.some((a) => Math.hypot(a.x - q.x, a.z - q.z) < T.radius + 0.5 && Math.abs(a.y - q.y) < T.radius + 1)) continue;
    hitKeys.add(e.key);
    const ok = e.actor.damage(Math.max(1, Math.round(FORMS[form!].power / 2)), link.actor);
    log.info(`bryblee: form ${form}: its body hit ${e.file || e.type}${ok ? "" : " (the game refused the hit)"}`);
  }
}

// ==== v0.14.1 ======================================================================================================
// ---- a stream from its mouth (Volvagia) --------------------------------------------------------------------------------------
// Shots of fire from her mouth to where she aims, each its own actor flown there by the mod, its fire behind it. Where her
// mouth is: one shot held on the bone of it (the game puts it there each frame, its place read back), which is also the fire
// at her lips. Each kind of shot is made once out of sight as she is, so its effect is loaded by the first breath
let mouth: { g: GameBall; bound: boolean; tries: number } | null = null, jetSeen = false, jetN = 0, jetLogs = 0;
const jets: { g: GameBall; pos: V3; dir: V3; left: number; speed: number; land: boolean; t: number }[] = [];
function mouthAt(J: NonNullable<Attack["jet"]>): V3 {
  const q = placed ?? { x: 0, y: 0, z: 0 }, r = drawnYaw * Math.PI / 180;
  const guess = { x: q.x + Math.sin(r) * J.at.ahead, y: q.y + J.at.up, z: q.z + Math.cos(r) * J.at.ahead };
  const a = mouth?.bound && mouth.g.key ? list({ key: mouth.g.key, limit: 1 })[0]?.position : null;
  return a && Math.hypot(a.x - guess.x, a.y - guess.y, a.z - guess.z) < 5 ? { x: a.x, y: a.y, z: a.z } : guess;
}
function jetLine(J: NonNullable<Attack["jet"]>): { from: V3; dir: V3; far: number } {
  const from = mouthAt(J), fw = forward();
  const to = aim ? aimPoint() : { x: from.x + fw.x * J.range, y: from.y - J.range * 0.2, z: from.z + fw.z * J.range };
  const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z, d = Math.max(0.01, Math.hypot(dx, dy, dz));
  if (d < 2 && aim) return { from, dir: aim.dir, far: 2 };
  return { from, dir: { x: dx / d, y: dy / d, z: dz / d }, far: d };
}
function jetFace(g: GameBall, d: V3) {
  if (g.actor) { try { setRotation(g.actor, { yaw: Math.atan2(d.x, d.z) * 180 / Math.PI, pitch: Math.asin(Math.max(-1, Math.min(1, d.y))) * 180 / Math.PI, roll: 0 }); } catch (e) { /* */ } }
}
function jetTick(p: any, link: any) {
  const J = atk && !atk.ranged ? atk.a.jet : undefined, all = FORMS[form!].zrAttack?.jet?.shots ?? [], kinds = all.filter((x) => !refusedFx.has(x[0]));   // (v0.14.2: only those the game makes)
  if (!jetSeen && placed && detected) {
    jetSeen = true;
    const at = { x: placed.x, y: placed.y - 25, z: placed.z };
    for (const [type, keys] of kinds) { const g = gameBallNew(at, type, keys); if (g) fxActors.push({ g, at, until: frame + 70 }); }
  }
  if (mouth?.g.gone) mouth = null;
  if (J && placed && kinds.length) {
    if (!mouth) {
      const g = gameBallNew({ x: placed.x, y: placed.y - 6, z: placed.z }, kinds[0][0], kinds[0][1]);
      if (g) { g.emitAt = [12]; mouth = { g, bound: false, tries: 0 }; jetN = 0; }
    }
    const L = jetLine(J);
    if (mouth?.g.actor) {
      if (!mouth.bound && mouth.tries < 12) {
        mouth.tries++;
        let why = "refused";
        try { mouth.bound = !!(actorsNs as any).attach?.(mouth.g.actor, p.actor, { bone: J.bone }); } catch (e) { why = String(e); }
        if (mouth.bound) mouth.g.bound = true;
        if ((mouth.bound || mouth.tries === 12) && jetLogs++ < 6) log.info(`bryblee: form ${form}: its fire ${mouth.bound ? `held at its mouth (${J.bone})` : `not held on ${J.bone} (${why}): kept there by the mod`}`);
      }
      gameBallMove(mouth.g, L.from);
      if (!mouth.bound) jetFace(mouth.g, L.dir);
    }
    if (atk!.n >= J.from && atk!.n <= J.to && atk!.n % J.every === 0) {
      const [type, keys] = kinds[jetN++ % kinds.length];
      const g = gameBallNew(L.from, type, keys);
      if (g) {
        g.emitAt = [2];
        jets.push({ g, pos: L.from, dir: L.dir, left: Math.min(J.range, L.far), speed: J.speed, land: L.far <= J.range, t: frame });
        if (jetLogs++ < 12) log.info(`bryblee: form ${form}: fire from its mouth (${L.from.x.toFixed(1)}, ${L.from.y.toFixed(1)}, ${L.from.z.toFixed(1)}), ${(L.from.y - (link.position?.y ?? 0)).toFixed(1)} m over Link, ${L.far.toFixed(1)} m to go; ${breathState(p)}`);
      }
    }
  } else if (mouth) { gameBallDrop(mouth.g); mouth = null; }
  for (let i = jets.length - 1; i >= 0; i--) {
    const v = jets[i];
    if (v.left <= 0) {
      if (v.land) fireLight(v.pos, 1.6, "its breath");
      fxActors.push({ g: v.g, at: v.pos, until: frame + (v.land ? 8 : 3) }); jets.splice(i, 1);   // (its fire burns on a moment where it lands)
      continue;
    }
    if (v.g.gone || (!v.g.actor && frame - v.t > 40)) { gameBallDrop(v.g); jets.splice(i, 1); continue; }   // (never made)
    const step = Math.min(v.left, v.speed / 60);
    if (v.g.actor) { v.pos = { x: v.pos.x + v.dir.x * step, y: v.pos.y + v.dir.y * step, z: v.pos.z + v.dir.z * step }; v.left = v.left - step < 0.01 ? 0 : v.left - step; }   // (from her mouth once the game has made it)
    gameBallMove(v.g, v.pos); jetFace(v.g, v.dir);
    if (i % 3 === 0 && frame % 9 === 0) fireLight(v.pos, 1.4, "its breath");
  }
}
// (what her body slot plays as she breathes, for the log: does it hold still?)
function breathState(p: any): string {
  try { const a = animation(p.actor)?.[0]; return `${a?.name ?? "nothing"} at ${typeof a?.rate === "number" ? a.rate.toFixed(2) : "?"}x, frame ${atk?.n ?? "?"}`; } catch (e) { return "its state not read"; }
}
function jetsDrop() { for (const v of jets) gameBallDrop(v.g); jets.length = 0; if (mouth) gameBallDrop(mouth.g); mouth = null; jetSeen = false; }

// ---- eggs, and what comes out of them (Gohma) ------------------------------------------------------------------------------
// Three eggs thrown up off her tail come down in front of her, lie a moment, swell (Spawn 60) and burst, and a larva comes out
// of each: it hunts the nearest enemy in sight on foot for `secs` seconds and leaps at it as Link's own larva form does (its
// states, GohmaLarvaParam's leap); with none it keeps by her. It walks on the ground, not through walls nor off ledges
const EGG = "Enemy_GohmaEgg_BrybleeForm", HATCHED = "Enemy_GohmaLarva_BrybleeFormP", EGG_FALL = 16;
type Young = { egg: boolean; g: GameBall; pos: V3; vel: V3; born: number; landed: number; own: boolean; state: string; at: number; floor: number | null; ledge: boolean;
               wall: { x: number; z: number; f: number } | null; yaw: number; mark: string | null; leap: number; dir: { x: number; z: number; step: number }; bit: boolean; next: number; until: number; i: number };
const brood: Young[] = [];
let broodLogs = 0;
function broodKeys(): string[] { return brood.flatMap((b) => (b.g.key ? [b.g.key] : [])); }
function broodThrow(link: any, B: NonNullable<Attack["brood"]>, i: number) {
  const q = placed ?? link.position, fw = forward();
  if (!q) return;
  const from = { x: q.x - fw.x * 1.7, y: q.y + 5.5, z: q.z - fw.z * 1.7 }, a = (yaw + [42, -42, 0][i % 3]) * Math.PI / 180, d = i % 3 === 2 ? 6.5 : 5, t = 1.15;
  const to = { x: q.x + Math.sin(a) * d, y: q.y, z: q.z + Math.cos(a) * d };
  const g = gameBallNew(from, EGG);
  if (!g) return;
  g.state = "Wait"; g.face = a * 180 / Math.PI;
  brood.push({ egg: true, g, pos: from, vel: { x: (to.x - from.x) / t, y: (to.y - from.y) / t + EGG_FALL * t / 2, z: (to.z - from.z) / t }, born: frame, landed: 0, own: false, state: "Wait",
               at: frame, floor: null, ledge: false, wall: null, yaw: g.face, mark: null, leap: 0, dir: { x: 0, z: 0, step: 0 }, bit: false, next: 0, until: frame + 3600, i });
  if (i === 0) log.info(`bryblee: form ${form}: she lays`);
}
function youngPlay(v: Young, state: string, rate = 1, blend = 5) {
  if (v.state === state && frame - v.at > 1) return;
  v.state = state; v.at = frame;
  if (!v.g.actor) { v.g.state = state; return; }
  try { play(v.g.actor, 0, state, { blend }); if (rate !== 1) setAnimRate(v.g.actor, 0, rate); else clearAnimRate(v.g.actor, { slot: 0 }); }
  catch (e) { if (broodLogs++ < 10) log.warn(`bryblee: form ${form}: ${v.egg ? "an egg" : "a larva"}'s ${state}: ${e}`); }
}
function broodTick(link: any) {
  const B = form ? FORMS[form].zrAttack?.brood : undefined, home = placed ?? link.position;
  if (!B || !home) { broodDrop(); return; }
  for (let i = brood.length - 1; i >= 0; i--) {
    const v = brood[i];
    if (v.g.actor && !v.own) { v.own = true; cancelOwn(); const s = v.state; v.state = ""; youngPlay(v, s, 1, 0); }
    if (v.egg ? !eggTick(v, B) : !larvaTick(v, B, link, home)) { gameBallDrop(v.g); brood.splice(i, 1); if (!brood.length) log.info(`bryblee: form ${form}: her young are gone: she can lay again`); continue; }
    gameBallMove(v.g, v.pos);
    if (v.g.actor) { try { setRotation(v.g.actor, { yaw: v.yaw, pitch: v.egg && !v.landed ? wrap180((frame - v.born) * 5) : 0, roll: 0 }); } catch (e) { /* */ } }
  }
}
function youngFloor(v: Young, x: number, z: number, down: number) {
  try {
    void ray({ x, y: v.pos.y + 0.9, z }, { x, y: v.pos.y - down, z }, { characters: false, water: false, ignore: puppetKey ?? undefined }).then((h: any) => {
      if (h?.hit && !h.inside && (h.normal?.y ?? 1) > 0.5) { v.floor = h.position.y; v.ledge = false; } else { v.ledge = true; if (v.egg) v.floor = null; }
    }).catch(() => { /* */ });
  } catch (e) { /* */ }
}
function eggTick(v: Young, B: NonNullable<Attack["brood"]>): boolean {
  if (!v.landed) {
    v.vel.y -= EGG_FALL / 60;
    v.pos = { x: v.pos.x + v.vel.x / 60, y: v.pos.y + v.vel.y / 60, z: v.pos.z + v.vel.z / 60 };
    if (v.vel.y < 0) {
      youngFloor(v, v.pos.x, v.pos.z, 1.2);
      if (v.floor !== null && v.pos.y <= v.floor + 0.05) { v.pos.y = v.floor; v.landed = frame; youngPlay(v, "Bounce"); sfx("eggland", {}, v.pos); }
    }
    return frame - v.born < 300;   // (into a pit: gone)
  }
  const t = frame - v.landed;
  if (t === 34) youngPlay(v, "Spawn", 1.5, 3);
  if (t < 72) return true;
  sfx("hatch", {}, v.pos);
  const g = gameBallNew(v.pos, HATCHED);
  if (g) {
    g.state = "Wait"; g.face = v.yaw;
    brood.push({ ...v, egg: false, g, vel: { x: 0, y: 0, z: 0 }, own: false, state: "Wait", at: frame, born: frame, next: frame + 24, until: frame + B.secs * 60, mark: null, leap: 0, wall: null, ledge: false });
    if (broodLogs++ < 30) log.info(`bryblee: form ${form}: an egg hatched`);
  }
  return false;
}
function larvaTick(v: Young, B: NonNullable<Attack["brood"]>, link: any, home: V3): boolean {
  if (frame >= v.until && !v.leap) return false;
  let m: any = v.mark ? list({ key: v.mark, limit: 1 })[0] ?? null : null;
  if (m && (!isEnemy(m) || Math.hypot(m.position.x - home.x, m.position.z - home.z) > B.seek + 8)) m = null;
  if (!m && !v.leap) {
    v.mark = null;
    if ((frame + v.i * 5) % 15 === 0) {
      const near = list({ near: { position: v.pos, within: B.seek }, nearest: true, limit: 48 }).filter((e: any) => isEnemy(e) && Math.abs(e.position.y - v.pos.y) < 4 && inSight(link, e) !== false);
      m = near.find((e: any) => !brood.some((o) => o !== v && o.mark === e.key)) ?? near[0] ?? null;
      v.mark = m?.key ?? null;
      if (m && broodLogs++ < 30) log.info(`bryblee: form ${form}: larva ${v.i + 1} after ${m.file || m.type}`);
    }
  }
  // its leap: crouched 16 frames, 24 in the air at its mark, down, up again
  if (v.leap) {
    const t = frame - v.leap;
    if (t === 16) {
      youngPlay(v, "Attack_Start", 1, 2); v.bit = false;
      const dx = m ? m.position.x - v.pos.x : Math.sin(v.yaw * Math.PI / 180), dz = m ? m.position.z - v.pos.z : Math.cos(v.yaw * Math.PI / 180), d = Math.max(0.01, Math.hypot(dx, dz));
      v.dir = { x: dx / d, z: dz / d, step: Math.min(3.2, m ? d + 0.2 : 2) / 24 };
      v.yaw = Math.atan2(dx, dz) * 180 / Math.PI;
      sfx("spawn", { volume: 0.35 }, v.pos);
    }
    if (t === 23) youngPlay(v, "Attack_Loop", 1, 2);
    if (t >= 16 && t < 40) {
      const u = (t - 15) / 24, g0 = v.floor ?? v.pos.y;
      if (!(v.wall && frame - v.wall.f < 4) && !v.ledge) { v.pos.x += v.dir.x * v.dir.step; v.pos.z += v.dir.z * v.dir.step; }
      v.pos.y = g0 + 0.7 * 4 * u * (1 - u);
      if (t % 3 === 0) youngLook(v, v.dir);
      if (m && !v.bit && Math.hypot(m.position.x - v.pos.x, m.position.z - v.pos.z) < 1.1 && Math.abs(m.position.y - v.pos.y) < 2.2) {
        v.bit = true;
        const ok = m.actor.damage(B.power, link.actor);
        if (broodLogs++ < 30) log.info(`bryblee: form ${form}: larva ${v.i + 1} hit ${m.file || m.type}${ok ? "" : " (the game refused the hit)"}`);
      }
    }
    if (t === 40) { v.pos.y = v.floor ?? v.pos.y; youngPlay(v, "AfterAttack", 1.3, 3); }
    if (t >= 66) { v.leap = 0; v.next = frame + 30; }
    return true;
  }
  const spot = m ? m.position : { x: home.x + Math.sin((yaw + v.i * 120 + 60) * Math.PI / 180) * 5, y: home.y, z: home.z + Math.cos((yaw + v.i * 120 + 60) * Math.PI / 180) * 5 };
  let dx = spot.x - v.pos.x, dz = spot.z - v.pos.z;
  const d = Math.hypot(dx, dz);
  if (m && d < 2.6 && frame >= v.next && Math.abs(m.position.y - v.pos.y) < 2) { v.leap = frame; v.yaw = Math.atan2(dx, dz) * 180 / Math.PI; youngPlay(v, "Attack_Hit_Anticipation", 1.8, 4); return true; }
  const go = m ? d > 1.4 : d > (v.state === "Wait" ? 1.6 : 0.7);
  if (!go || d < 0.01) { youngPlay(v, "Wait"); return true; }
  dx /= d; dz /= d;
  if (v.wall && frame - v.wall.f < 8) { const into = -(dx * v.wall.x + dz * v.wall.z); if (into > 0) { dx += v.wall.x * into; dz += v.wall.z * into; } }   // (along a wall)
  const turn = wrap180(Math.atan2(dx, dz) * 180 / Math.PI - v.yaw);
  v.yaw = wrap180(v.yaw + Math.max(-9, Math.min(9, turn)));
  const r = v.yaw * Math.PI / 180, way = { x: Math.sin(r), z: Math.cos(r) }, sp = (m ? B.speed : Math.min(B.speed, 1 + d)) * (Math.abs(turn) > 60 ? 0.3 : 1);
  youngLook(v, way);
  youngPlay(v, "Run");
  if (!v.ledge) { v.pos.x += way.x * sp / 60; v.pos.z += way.z * sp / 60; }
  if (v.floor !== null) v.pos.y += Math.max(-0.2, Math.min(0.2, v.floor - v.pos.y));
  if (frame % 24 === v.i * 8) sfx("rattle", { volume: 0.15 }, v.pos);
  return true;
}
function youngLook(v: Young, way: { x: number; z: number }) {
  if ((frame + v.i) % 2 === 0) youngFloor(v, v.pos.x + way.x * 0.35, v.pos.z + way.z * 0.35, 1.6);
  else {
    try {
      void ray({ x: v.pos.x, y: v.pos.y + 0.45, z: v.pos.z }, { x: v.pos.x + way.x * 0.9, y: v.pos.y + 0.45, z: v.pos.z + way.z * 0.9 }, { characters: false, water: false, ignore: puppetKey ?? undefined }).then((h: any) => {
        if (!h?.hit || h.inside || (h.normal?.y ?? 0) > 0.5) return;
        const l = Math.max(0.01, Math.hypot(h.normal.x, h.normal.z));
        v.wall = { x: h.normal.x / l, z: h.normal.z / l, f: frame };
      }).catch(() => { /* */ });
    } catch (e) { /* */ }
  }
}
function broodDrop() { for (const v of brood) gameBallDrop(v.g); brood.length = 0; }

// ---- once a frame, in play ----------------------------------------------------------------------------------------
// `maskWorn`: the Bryblee mask is on; `chosen`: the Soul chosen in Quick Select, or null.
export function tick(maskWorn: boolean, chosen: string | null) {
  frame++;
  if (leftover.length) leftoverTick();   // (v0.13.0)
  if (flashes.length) flashesTick();
  if (fuseOff >= 0 && frame >= fuseOff) fuseShow();   // (v1.0.5)
  fallTick();   // (v0.13.2)
  burnOn();   // (v0.13.3)
  if (loose) looseTick();   // (v0.13.8)
  const b0 = pad.state().buttons;
  const b = form && FORMS[form]?.noZL ? { ...b0, zl: false } : b0;   // (v0.10.22: ZL not the form's)
  if (form && FORMS[form].moveRateZL !== undefined && !!b.zl !== zlNow) { zlNow = !!b.zl; if (!atk) formSpeed(); }   // (v0.10.24)
  const zr = b.zr && !lastZR, yPress = b.y && !lastY, bPress = b.b && !lastB;
  lastZR = b.zr; lastY = b.y; lastB = b.b;
  const xPress = !!b.x && !lastX; lastX = !!b.x;   // (v0.13.0)
  zrDown = !!b.zr; zlDown = !!b.zl;
  const aPress = b.a && !lastA;
  lastA = b.a;
  if (aHold && !b.a) aHold = false;
  if (holdUntilUp && !b.y && !b.b) holdUntilUp = false;
  if (!form && !holdUntilUp && padSub) padHold(false);   // (the controller the game's own again)

  breathTick();   // (v1.0.4)
  lookTick(maskWorn);   // (v1.0.9)
  if (!form) {
    mpWatchTick();   // (v0.10.41)
    if (softFall) softFallTick();   // (v0.13.0)
    if (invOn && frame >= invAfter) invincibleEnd();   // (v0.13.0: its own blast over)
    if (zr && maskWorn && chosen && FORMS[chosen]) { sceneSoul = null; void start(chosen); }
    else if (sceneSoul) sceneTick(maskWorn, chosen);   // (v1.0.6)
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
  if (wornOut) return endResting(REST_MS, `two hearts taken: ${form} rests three minutes`, "Too much damage!");
  if (FORMS[form].use && useTick(form)) return endResting(FORMS[form].use!.rest * 1000, `${form}'s time is up: it rests ${FORMS[form].use!.rest / 60} minutes`, "Time is up!");   // (v0.13.0)

  if (shot?.hit) { const core = coreAhead(shot); if (core) return looseStart(core); }   // (v0.13.8)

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
  if (roomTick(link)) { const id = form; end(`too small a place for ${id}`); roomTell(id); return; }   // (v1.0.4)
  if (fearTick(frame, link.position, air ? Math.hypot(air.vx, air.vz) : Math.hypot(link.velocity?.x ?? 0, link.velocity?.z ?? 0), !!atk, isBig(form))) cancelOwn();   // (v1.0.4)
  veilTick(link);   // (v1.0.6)

  // the way it faces: what Link targets while ZL is held (he faces it), else the way he moves, kept while he stands
  if (seized(link)) return;   // (v0.13.2)
  movedByGame(link);   // (v0.13.2)
  if (waterTick(link, FORMS[form])) return;   // (v0.13.1)
  seaCheck(link, FORMS[form]);   // (v0.15.5)
  if (FORMS[form].skates) skateCheck(link, FORMS[form]);   // (v0.16.0)
  if (FORMS[form].float?.fly && !air && !atk && link.position)   // (v0.13.1: it flies all the time, over the ground too)
    airStart({ ...link.position }, { x: link.velocity?.x ?? 0, z: link.velocity?.z ?? 0 }, "from the start", link.onGround !== false);
  const v = air ? { x: air.vx, y: air.vy, z: air.vz } : link.velocity, speed = v && !(glide && GROUP2.has(form)) ? Math.hypot(v.x, v.z) : 0;   // (v0.13.0: in free flight, the mod's own)
  const before = yaw;
  const sinking = !!glide && GROUP2.has(form);   // (v0.13.2: it cannot steer as it sinks, so it does not turn)
  if (form && FORMS[form].tank && !atk && !b.zl) {   // (v0.10.30: the stick turns it; right turns it right)
    const sx = pad.state().left?.x ?? 0;
    if (Math.abs(sx) > 0.2) yaw -= sx * FORMS[form].tank!.turn;
  }
  // ZL: the creature locks on itself (Link's own lock-on is not seen while he is hidden): the nearest enemy within 15 m,
  // the one in front first, kept while ZL is held and it lives; it faces it, walking or standing. No enemy: Link's facing.
  if (b.zl) {
    let t = zlTarget ? list({ key: zlTarget, limit: 1 })[0] : null;
    // (v1.0.6: the game says whom it holds (player.target, Longshot 4.3). Navi's place, taken for it before, was measured on
    // the ground: a larva high over the Peahat was "nearest" her, and the shot went to it)
    const own = gameTarget();
    if (own && own.key !== t?.key) { t = own; zlTarget = own.key; if (zlLogs++ < 60) log.info(`bryblee: form ${form}: ZL on ${own.file || own.type} (the game's lock-on)`); }
    if (!own && t && inSight(link, t) === false) { log.info(`bryblee: form ${form}: ZL let go of ${t.file || t.type}: out of sight`); t = null; zlTarget = null; }
    if (!t || !isEnemy(t)) { t = pickTarget(link); zlTarget = t?.key ?? null; if (t) log.info(`bryblee: form ${form}: ZL on ${t.file || t.type}`); }
    // the game's own lock-on, as Navi shows it: she flies to the enemy it holds (Longshot 4.1 does not give its target);
    // the enemy nearest her is the mark when it is not ours (v0.8.3 took the nearest in front: two Wolfos, the wrong one)
    if (!hasTarget && frame % 6 === 0) { const g = naviTarget(link); if (g && g.key !== zlTarget) { t = g; zlTarget = g.key; log.info(`bryblee: form ${form}: ZL on ${g.file || g.type} (the game's lock-on, by Navi)`); } }
    const flying = !!(atk && !atk.ranged && atk.a.leap?.behind !== undefined && atk.n < atk.a.leap.to);   // (v0.10.23: held over its mark)
    if (flying) { /* (its facing held until it lands behind) */ }
    else if (t && link.position) yaw = Math.atan2(t.position.x - link.position.x, t.position.z - link.position.z) * 180 / Math.PI;
    else if (link.rotation && !(FORMS[form].tank || air)) yaw = link.rotation.yaw;   // (v0.16.1: those face as they were turned, not as Link stood)
  } else {
    zlTarget = null;
    // (v0.10.29: a flier's facing held 30 frames after its attack: its lunge left Link drifting, and it turned to his drift)
    if (v && speed > 0.3 && !atk && !hop && frame - lastHopEnd > 10 && !(FORMS[form!]?.float && frame - lastAttackEnd < 30)) yaw = Math.atan2(v.x, v.z) * 180 / Math.PI;   // (and through a hop: it hops sideways or back)   // (kept through an attack: a lunge's moves turned it)
  }
  if (sinking) yaw = before;   // (v0.13.2)
  if (FORMS[form].tank || air) faceLink(link);   // (v0.16.1)
  treadTick(link);   // (v1.0.3)
  wallWatch(link);
  grabWatch(link);
  // a climb undone (not in a carried attack, which places Link itself): the fallback, if one begins all the same
  const vaulting = vaultTick(link);   // (v0.10.32)
  if (air) {   // (v0.13.0: a ledge or a wall Link would take hold of as he passes: let go at once)
    let now: string | null = null;
    try { now = animation(link.actor)?.[0]?.name ?? null; } catch (e) { /* */ }
    if (now && CLIMB.test(now) && frame - letGoAt > 16) letGoAt = frame;
    climbHold = null;
  }
  if (!vaulting && !carried() && !air && link.position && !(FORMS[form].water === "own" && depth > 0.3)) {   // (v0.13.1: out of the water he climbs)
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
  if (frame <= carryUntil || floatHeld || climbHold || air) { try { resetAirPeak(); } catch (e) { /* */ } }   // (no fall damage from a carry's or float's height)
  if (body) {
    const lift = !carried() ? FORMS[form].float?.lift ?? 0 : 0;   // (a flier drawn floating; a carried attack sets its own height)
    placedLift = lift;
    placed = lift ? { x: body.x, y: (tread && !carried() ? treadLevel(link, body.y) : body.y) + lift, z: body.z } : body;   // (v1.0.3)
    setPosition(p.actor, placed);
  }
  let spinOff = 0;   // (v0.10.19: an attack's spin, eased in and out)
  spinNow = 0;
  const sp = atk && !atk.ranged ? atk.a.spin : undefined;
  if (sp && atk!.n >= sp.from) { const u = Math.min(1, (atk!.n - sp.from) / Math.max(1, sp.to - sp.from)); spinOff = sp.degrees * (u * u * (3 - 2 * u)); }
  spinNow = spinOff;
  whirlTick(link, FORMS[form], speed);   // (v0.13.0)
  const turnMax = FORMS[form].turnRate;   // (v0.14.0: a very large body turns no faster than this as it is drawn; aiming or at a mark, twice that)
  if (turnMax && drawnFor === form) {
    const k = aim || atk?.lunge ? turnMax * 2.5 : turnMax, dy = ((yaw + spinOff - drawnYaw + 540) % 360) - 180;
    drawnYaw = Math.abs(dy) <= k ? yaw + spinOff : ((drawnYaw + Math.sign(dy) * k + 540) % 360) - 180;
  } else drawnYaw = yaw + spinOff + whirlYaw + (FORMS[form].yawOffset ?? 0);
  drawnFor = form;
  setRotation(p.actor, { yaw: drawnYaw, pitch: 0, roll: 0 });
  copyTick(p, FORMS[form], speed); mateTick(p, FORMS[form]); burnTick(link, FORMS[form]);   // (v0.13.0)
  if (FORMS[form].tail) tailTick(p, FORMS[form].tail!);   // (v0.14.0)
  if (jets.length || mouth || (atk && !atk.ranged && atk.a.jet) || (FORMS[form].zrAttack?.jet && !jetSeen)) jetTick(p, link);   // (v0.14.1)
  if (FORMS[form].float) naviFloatTick(link, placedLift);   // (v0.10.5: Navi up with a flier)
  invincibleTick();   // (v0.10.8: a flier high up cannot be hit)
  goneTick(p); auraTick(p, FORMS[form]);   // (v0.12.0)
  if (touched.size) touchedTick(link);     // (v0.12.0)
  bladePrev = bladeNow; bladeNow = bladeWorld(p); tipSpeed = tipSpeedNow(); if (tipSpeed >= SWING_SPEED) tipHot = frame;
  hitAreaTick(p);

  const f = FORMS[form];
  viewTick();
  if (frame % 30 === 0) linkSounds(true);   // (the setting changed while transformed)
  const grounded = !!air || link.onGround !== false || swimming();   // (v0.13.0: free flight is no fall)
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
  if (larvae.length) swarmTick(link);   // (v0.13.1)
  if (brood.length) broodTick(link);   // (v0.14.0)
  lingerTick();

  if (xPress && f.bomb && !atk && !boom && grounded) boomStart(p, link);   // (v0.13.0)
  if (boom && !boomTick(p, link)) return;   // (v0.13.1: it walks on meanwhile)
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
  if (f.blue) {   // (v0.16.0: ZR: red or blue)
    if (zr) colourWant = frame;
    if (colour) { if (colourTick()) return; }
    else if (colourWant && !atk) { if (frame - colourWant < 90) colourAsk(p); colourWant = 0; }
  }
  if (!boom && aPress && (b.zl || f.tank || f.skating) && li >= 0 && (f.tank ? (pad.state().left?.y ?? 0) > 0.5 : f.skating ? b.zl || stickPush() > 0.4 : leapStick(pad.state()))) {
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
  if (!atk && !boom) {
    if (yPress && attacksOf(f).length && !f.tank) {
      const list = attacksOf(f);
      attackIndex = 0;   // (a press with no attack under way starts the combo from its first attack, as Link's CutS1)
      comboStep = 1;
      beginAttack(p, list[attackIndex++], false);
    }
    else if (zr && f.zrAttack && !(f.zrAttack.swarm && larvae.length) && !(f.zrAttack.brood && brood.length) && !(f.zrAttack.gone && swimming()) && mpHas(f.zrAttack.mp)) {   // (v0.13.1: one swarm at a time; no digging in deep water)   // (v0.10.19: a breath; v0.10.41: its magic)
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
  if (air && want === "run" && Math.abs(air.vy) > 1) want = "walk";   // (v0.13.0: up and down it beats its wings)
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
  else if (want === "guard" && f.guardHold === undefined && !f.slotAs && frame % 20 === 0) showRole(p, want);   // (v0.14.2: not over a guard that goes round by itself: Gohma)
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
  if (f.float?.fly?.rise) { if (!bank.fly) wingBeat(p); else if (bank.rattle && frame % 420 === 200) sfx("rattle", { volume: 0.7 }); }   // (v0.14.0: the dragon has no wings: her voice now and then)   // (v0.13.1: a beat's sound as its wings come down)
  else if (f.skating) skateSound(speed, want === "track");   // (v0.16.0)
  else if (stride && grounded && (want === "walk" || want === "run" || want === "track")) {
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
    if (f.flap) {   // (v0.13.0: its fins as fast as it goes)
      const pr = Math.min(f.flap.max, Math.max(f.flap.min, speed * f.flap.per));
      try { setAnimRate(p.actor, 0, pr); } catch (e) { /* */ }
      if (paceLogs++ < 12 && frame % 60 === 0) log.info(`bryblee: form ${form}: ${showing} paced ${pr.toFixed(2)}x (${speed.toFixed(1)} m/s)`);
    }
    else if (nat) {
      const pr = Math.min(f.paceMax ?? 2.5, Math.max(0.4, (speed / nat) * (f.paceScale ?? 1)));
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
// (v0.12.0) `actor`: another shot's look in its place (Twinrova's ice ball's: the Freezard's breath)
function flameJet(from: number, to: number, every: number, near: number, far: number, up: number, actor = "Bryblee_TwinrovaFire"): SpawnAt[] {
  const out: SpawnAt[] = [];
  const steps = Math.max(2, Math.round((far - near) / 0.7) + 1);
  for (let t = from, i = 0; t <= to; t += every, i++)
    out.push({ at: t, actor, keys: ["\u9b54\u6cd5\u5f3e"], linger: 24, emitAt: [3, 12],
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
// (v0.17.0: no setting any more. To study one while a new form is made, call it once with the creature's actor from main.ts's
// update, and with null in every frame after)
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
