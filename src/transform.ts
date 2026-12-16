// Bryblee v0.10.0: the ZR transform as a puppet, its moves taken from the real creatures.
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
  setAnimationRules, setPosition, setRotation, setVisible, spawn, stopAnimation,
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
import { setUsableCount } from "longshot/items";
import * as itemsNs from "longshot/items";
import { save } from "longshot/storage";
import { USABLE_SOULS, usableRef } from "./souls";
import settings from "longshot/settings";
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
type Leap = { from: number; to: number; height: number; gap: number; min: number; max: number; none: number; reaim?: boolean };
// A hop of its own for Link's side hop or back flip (ZL + A with the stick sideways or back, v0.9.2): `air` played as he
// leaves the ground (each step for its frames, the last held until he lands), `land` as he comes down; `angle` is
// DirectionAngle, which its graph's hop picks its side by (the Stalfos's BackStep: below -1 Step_L, -1 to 1 Step_B,
// above 1 Step_R; the Lizalfos's SideStepDodge: below 0 its SideStep, above 0 the same mirrored)
type Hop = { air: Step[]; land?: Step; angle: number };
type Attack = { steps: Step[]; hits: [number, number][]; segments?: boolean;
                lunge?: { from: number; to: number; distance: number; even?: boolean }; alt?: [number, number][];
                leap?: Leap };
// A ranged attack: its states, the frame the shot leaves, and from `chargeFrom` (when given) the ball held overhead,
// growing, until then (`hold`: metres up and ahead of the creature's feet)
type Ranged = { steps: Step[]; fireAt: number; range: number; power: number; speed: number;
                chargeFrom?: number; hold?: { up: number; ahead: number }; alt?: [number, number][] };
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
    gameWeapon: true,
    track: { state: "Walk", angle: 90 },   // (its Walk graph: SideWalk_L / SideWalk_R by DirectionAngle)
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
      { steps: [["SpearAttack_Ready", 110], ["SpearAttack", 91], ["SpearAttack_Turn", 52], ["SpearAttack_Return", 99],
                ["SpearAttack_End", 60]],
        hits: [[150, 250]],   // (v0.9.14: from 150, when he is down; at 135 he was still high and halfway, and hit far)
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
    view: 1.8,    // (R17: a flier. v0.9.3's 1.35 left his head and shoulders above the picture; 1.8 since v0.9.17)
    ranged: { steps: [["BasicAttack_Start", 18], ["BasicAttack", 52]], fireAt: 24, range: 15, power: 6, speed: 18 },
    reach: 2.2, radius: 2.0, power: 8, jumps: false,
  },
  // ---- v0.10.0: the rest of the 3.0 list (docs/adding-souls.md section 11). Built while the user was away, from the
  // game files alone (no study yet): the states are the creatures' own AS commands (AS/<graph>.root.asb), the frames
  // their clips' lengths (Enemy_<creature>_Animation.anim.bfres), the hits their AtCollision frames
  // (AnimationEvent/AsNode/<graph>.baev) where the graph has them, else a guess marked "(guess)". They need the
  // opened name check (fullPlay): `accepted` is empty, stock Longshot's list never probed for them. Test each and
  // correct the frames by the study (setting "Study a real enemy's animations").
  Moblin: {
    // (the spear Moblin: Wait, Walk, Run; its spear thrust at Discover (AtCollision 25-45), its charge (Run); no shield)
    puppets: ["Enemy_Moblin_BrybleeForm"],
    accepted: [],
    extra: ["Wait", "Walk", "Run", "Discover", "AttackHit"],
    roles: { idle: ["Wait"], walk: ["Walk"], run: ["Run", "Walk"], turn: ["TurnL90", "Wait"], air: ["Wait"], jump: [],
             guard: ["Wait"] },
    attacks: [
      { steps: [["Discover", 50]], hits: [[25, 45]] },   // (Discover 50: its spear thrust, AtCollision 25-45)
      // (its charge: Run_St 14, Run_Lp looped (guess 50), Stop (guess 40); the Body sensor hurts as it runs)
      { steps: [["Run_St", 14], ["Run", 50], ["Stop", 40]], hits: [[14, 64]], lunge: { from: 14, to: 64, distance: 9 } },
    ],
    hurt: ["Stun_St", 12],
    track: { state: "Walk", angle: 90 },
    walkSpeed: 1.4,   // (BSA/MovementParam: WalkSpeed 1.4, RunSpeed 11.6)
    view: 1.3,        // (R17: large)
    gameWeapon: true, // (sensors Punch_R, Punch_Upper_R, Body)
    reach: 1.8, radius: 1.5, power: 4, jumps: false,
  },
  GreatMoblin: {
    // (the club Moblin: its graph has no walk or turn of its own, only Wait, Search and its club slam: it walks with
    // its Wait, sliding (R6 not met: flagged))
    puppets: ["Enemy_GreatMoblin_BrybleeForm"],
    accepted: [],
    extra: ["Wait", "Attack", "AttackSuccess", "Search"],
    roles: { idle: ["Wait"], walk: ["Wait"], run: ["Wait"], turn: ["Wait"], air: ["Wait"], jump: [], guard: ["Wait"] },
    idleCycle: [["Wait", 118], ["Search", 350]],
    attacks: [
      { steps: [["Attack", 75]], hits: [[51, 57]] },   // (Attack_MM 75: the club down, AtCollision 51-57)
      { steps: [["Attack", 75], ["AttackSuccess", 60]], hits: [[51, 57]] },   // (and its laugh after)
    ],
    hurt: ["Stun_Start", 12],
    view: 1.6,        // (R17: large)
    gameWeapon: true, // (sensors Head, Body, Kick; shapes AtkHead, Weapon: its club)
    reach: 2.4, radius: 2.0, power: 8, jumps: false,
  },
  Dinolfos: {
    // (a Lizalfos's bigger kin: the same graph's shape. WeaponAttack 65 (AtCollision 32-40), its step attack (the
    // Attack_Step clips), its leap; dodges; no shield)
    puppets: ["Enemy_Dinolfos_BrybleeForm", "Enemy_Dinolfos_Haribote"],
    accepted: [],
    extra: ["Wait", "Walk", "Run", "WeaponAttack", "Uproar_Wait"],
    roles: { idle: ["Wait"], walk: ["Walk"], run: ["Run"], turn: ["QuickWaitTurn"], air: ["AttackJump"],
             jump: ["PreAttackJump", "AttackJump"], guard: ["Uproar_Wait", "Wait"] },
    attacks: [
      { steps: [["WeaponAttack", 65]], hits: [[32, 40]] },
      // (ForwardStepAttack: Attack_Step_St 55, Attack_Step_Lp 15 looped (AtCollision through it), Attack_Step_Ed 66)
      { steps: [["ForwardStepAttack", 85], ["ForwardStepAttack_Ed", 66]], hits: [[55, 85]], lunge: { from: 55, to: 85, distance: 5 } },
      // (its leap: PreAttackJump 10, Attack_Jump_St 35, Attack_Jump_Lp (guess 20), Attack_Jump_Ed 76; hit on landing (guess))
      { steps: [["PreAttackJump", 10], ["AttackJump_St", 35], ["AttackJump", 20], ["AttackJump_Ed", 40]], hits: [[65, 75]],
        leap: { from: 10, to: 65, height: 2.5, gap: 2.0, min: 1.5, max: 8, none: 5 } },
    ],
    hurt: ["DamageWhileAttacking", 20],
    hops: { left: { air: [["SideStepDodge_St", 20], ["SideStepDodge_Lp", 1]], land: ["SideStepDodge_Ed", 5], angle: -90 },
            right: { air: [["SideStepDodge_St", 20], ["SideStepDodge_Lp", 1]], land: ["SideStepDodge_Ed", 5], angle: 90 },
            back: { air: [["BackStep", 32]], angle: 0 } },
    track: { state: "SideWalk", angle: 90 },
    walkSpeed: 4.0,
    gameWeapon: true, // (sensors Elbow_R (shape Atk_Weapon), Kick (Atk_Rush), Body)
    reach: 1.7, radius: 1.5, power: 4, jumps: true,
  },
  SkullKid: {
    // (no weapon sensor: its hits are the script's. AttackOnce / Twice / Thrice: Attack_St 24 then Attack_Ed (guess);
    // Dodge picks its side by DirectionAngle; a back flip; no block)
    puppets: ["Enemy_SkullKid_BrybleeForm"],
    accepted: [],
    extra: ["Battle_Wait", "Wait", "Walk", "AttackOnce"],
    roles: { idle: ["Battle_Wait", "Wait"], walk: ["Walk"], run: ["Walk"], turn: ["Walk"], air: ["Jump_Start"],
             jump: ["Jump_Start"], guard: ["Battle_Wait"] },
    rates: { run: 1.6 },
    attacks: [
      { steps: [["AttackOnce", 60]], hits: [[18, 34]] },   // (guess)
      { steps: [["AttackThrice", 120]], hits: [[18, 34], [48, 64], [78, 94]], segments: true },   // (guess)
    ],
    hurt: ["SmallDamage", 36],
    hops: { left: { air: [["Dodge", 40]], angle: -90 }, right: { air: [["Dodge", 40]], angle: 90 },
            back: { air: [["Backflip_Start", 36], ["Backflip_Loop", 1]], land: ["Backflip_End", 21], angle: 0 } },
    track: { state: "Walk", angle: 90 },   // (its Walk: Walk_F / _L / _R / _B by direction)
    walkSpeed: 3.0,
    reach: 1.2, radius: 1.2, power: 2, jumps: true,
  },
  Wolfos: {
    blocks: true,   // (its arms' guard: Guard, GuardShock)
    puppets: ["Enemy_Wolfos_BrybleeForm"],
    accepted: [],
    extra: ["Wait", "Walk", "Run", "NoWeaponAttack", "Guard"],
    roles: { idle: ["Wait"], walk: ["Walk"], run: ["Run"], turn: ["Turn", "QuickTurn"], air: ["Jump_Lp"],
             jump: ["Jump_St"], guard: ["Guard", "GuardShock"] },
    attacks: [
      { steps: [["NoWeaponAttack", 55]], hits: [[38, 55]] },   // (Attack_01 55, AtCollision 38-55)
      // (its pounce (guess): Jump_St 41, Jump_Lp, Jump_Ed 28)
      { steps: [["Jump_St", 41], ["Jump_Lp", 20], ["Jump_Ed", 28]], hits: [[50, 66]],
        leap: { from: 30, to: 61, height: 1.2, gap: 1.0, min: 1, max: 7, none: 4 } },
    ],
    hurt: ["SmallDamage", 40],
    hops: { left: { air: [["BackStep_St", 27], ["BackStep_Lp", 1]], land: ["BackStep_Ed", 42], angle: -90 },
            right: { air: [["BackStep_St", 27], ["BackStep_Lp", 1]], land: ["BackStep_Ed", 42], angle: 90 },
            back: { air: [["BackFlip", 36]], land: ["BackStep_Ed", 37], angle: 0 } },
    track: { state: "Walk", angle: 90 },   // (SideWalk 40 is its walk's side blend)
    walkSpeed: 5.5,
    gameWeapon: true, // (sensors Punch_L, Punch_R: its claws)
    reach: 1.4, radius: 1.3, power: 4, jumps: true,
  },
  DarkLink: {
    blocks: true,   // (his shield)
    // (his graph is the player's own (Player_Adult_Dark, the player's AnimationParam): Wait, Move, Jump, CutS1 to S5,
    // the jump cut, SideStep, BackFlip, CrouchGuard. The player's graph reads many variables: test whether it walks)
    puppets: ["Enemy_DarkLink_BrybleeForm"],
    accepted: [],
    extra: ["Wait", "Move", "CutS1", "LockOnWait"],
    roles: { idle: ["Wait", "DarkWait"], walk: ["Move"], run: ["Move"], turn: ["Move"], air: ["Jump", "Fall"], jump: ["Jump"],
             guard: ["CrouchGuard", "LockOnWait"] },
    attacks: [   // (Sword_Attack_Horizontal 37 / 37 / 43, AtCollision 1-7 of each, after its 5-frame Pre)
      { steps: [["CutS1", 37], ["CutS2", 37], ["CutS3", 43]], hits: [[6, 12], [43, 49], [80, 88]], segments: true },
      // (his jump cut: Sword_Attack_Jump_St 12, Sword_Attack_Jump 20, Sword_Attack_Jump_Land 60)
      { steps: [["CutJumpSt", 12], ["CutJumpEd", 20], ["CutJumpLand", 40]], hits: [[30, 38]],
        leap: { from: 6, to: 32, height: 1.0, gap: 1.2, min: 1, max: 6, none: 3 } },
    ],
    hurt: ["DamageS", 30],
    hops: { left: { air: [["SideStep", 20]], land: ["SideStepLand", 10], angle: -90 },
            right: { air: [["SideStep", 20]], land: ["SideStepLand", 10], angle: 90 },
            back: { air: [["BackFlip", 30]], angle: 0 } },
    track: { state: "Move", angle: 90 },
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
      { steps: [["DoubleAttack_v1", 150]], hits: [[37, 53], [97, 110]], segments: true },
      { steps: [["DoubleAttack_v2", 115]], hits: [[34, 60]] },   // (Attack 115, AtCollision 34-60)
      // (her spin: SpinAttack_St 143, SpinAttack 26 looped (AtCollision through it), SpinAttack_Ed 33)
      { steps: [["SpinAttack", 200]], hits: [[143, 190]], lunge: { from: 143, to: 190, distance: 5 } },
    ],
    hurt: ["SmallDamage", 25],
    hops: { left: { air: [["BackStep", 32]], angle: -90 }, right: { air: [["BackStep", 32]], angle: 90 },
            back: { air: [["BackFlip", 45]], angle: 0 } },
    track: { state: "Walk", angle: 90 },   // (Walk_L / Walk_R / Walk_B)
    walkSpeed: 6.0,
    reach: 1.5, radius: 1.5, power: 4, jumps: true,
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
    view: 1.4,      // (R17: large)
    reach: 2.2, radius: 2.0, power: 8, jumps: false,
  },
  Kotake: {
    // (a flier on her broom: Fly; her ice beam (BeamAttack_Start 79, _Loop, _End 43) as a sweep in front, her
    // charge (Move_Attack_Charge). Her ranged ice is not the energy ball: later)
    puppets: ["Enemy_Kotake_BrybleeForm"],
    accepted: [],
    extra: ["Wait", "Fly"],
    roles: { idle: ["Wait", "Fly"], walk: ["Fly"], run: ["Fly"], turn: ["Fly_Turn", "Fly"], air: ["Fly"], jump: [], guard: ["Wait"] },
    attacks: [
      { steps: [["BeamAttack_Start", 79], ["BeamAttack_Loop", 60], ["BeamAttack_End", 43]], hits: [[79, 139]] },
      { steps: [["Move_Attack_Charge", 170]], hits: [[130, 170]], lunge: { from: 130, to: 170, distance: 10 } },
    ],
    hurt: ["SmallDamage", 40],
    track: { state: "Fly", angle: 90 },
    float: { lift: 1.2, gap: 8 },
    view: 1.6,      // (R17: a flier)
    reach: 3.0, radius: 2.0, power: 4, jumps: false,
  },
  Twinrova: {
    // (a flier: Fly; her blast (PreAttack 130, Attack_L 142) and her rush (RushAttack_Start 198, _Loop, _End 90, the
    // rush's AtCollision through its loop); fire or ice as the sounds')
    puppets: ["Enemy_Twinrova_BrybleeForm"],
    accepted: [],
    extra: ["Wait", "Fly"],
    roles: { idle: ["Wait", "Fly"], walk: ["Fly"], run: ["Fly"], turn: ["TurnWait", "Fly"], air: ["Fly"], jump: [], guard: ["Wait"] },
    attacks: [
      { steps: [["PreAttack", 60], ["Attack_L", 142]], hits: [[90, 130]] },
      { steps: [["PreAttack", 60], ["Attack_R", 142]], hits: [[90, 130]] },
      { steps: [["RushAttack_Start", 198], ["RushAttack_Loop", 52], ["RushAttack_End", 90]], hits: [[198, 250]],
        lunge: { from: 198, to: 250, distance: 14 } },
    ],
    hurt: ["Down_Damage", 48],
    track: { state: "Fly", angle: 90 },
    float: { lift: 1.5, gap: 8 },
    view: 1.8,      // (R17: a flier, large)
    reach: 3.0, radius: 2.5, power: 6, jumps: false,
  },
  Ganondorf: {
    blocks: true,   // (his parry: Parry_Ready, Parry)
    // (he floats as Phantom Ganon does; his light ball is the same ball (BasicAttack_Start 30, _Loop 60, _Shoot 80);
    // Y: his dive and ground blow (SpecialAttack: Attack_Ground_St 40, _Lp, _Ed 55), and the strong one)
    puppets: ["Enemy_Ganondorf_BrybleeForm"],
    accepted: [],
    extra: ["Wait", "Fly"],
    roles: { idle: ["Wait"], walk: ["Fly", "Wait"], run: ["Fly", "Wait"], turn: ["Turn", "Wait"], air: ["Wait"], jump: [],
             guard: ["Parry_Ready", "Parry"] },
    attacks: [
      { steps: [["SpecialAttack_Start", 40], ["SpecialAttack_Loop", 20], ["SpecialAttack_End", 55]], hits: [[58, 70]],
        alt: [[0, 0.8], [30, 3.0], [50, 0], [115, 0.8]] },
      { steps: [["SpecialAttackStrong_Start", 154], ["SpecialAttackStrong_Loop", 20], ["SpecialAttackStrong_End", 80]],
        hits: [[172, 186]], alt: [[0, 0.8], [140, 3.5], [170, 0], [254, 0.8]] },
    ],
    ranged: { steps: [["BasicAttack_Start", 30], ["BasicAttack_Loop", 60], ["BasicAttack_Shoot", 80]],
              chargeFrom: 30, fireAt: 100, hold: { up: 2.6, ahead: 0.4 }, range: 15, power: 6, speed: 18 },
    hurt: ["LightBallDamage_Start", 30],
    track: { state: "Fly", angle: 90 },   // (Move_F / _B / _L / _R)
    float: { lift: 0.8, gap: 8 },
    view: 1.6,      // (R17: a flier)
    reach: 0.5, radius: 3.0, power: 8, jumps: false,
  },
  Ganon: {
    // (the beast: Move, his blades (Left/RightHandWeaponAttack), his area sweep (AtCollision 10-22 of its end, from 58:
    // 68-80), his rush (Rush_Ed's AtCollision 14-119), his jump attack)
    puppets: ["Enemy_Ganon_BrybleeForm"],
    accepted: [],
    extra: ["Wait", "Move"],
    roles: { idle: ["Wait"], walk: ["Move"], run: ["Move"], turn: ["Turn", "Wait"], air: ["Wait"], jump: [], guard: ["Wait"] },
    rates: { run: 1.5 },
    attacks: [
      { steps: [["LeftHandWeaponAttack", 155]], hits: [[95, 115]] },   // (guess: Attack_L_St 90, _Lp 20, _Ed 45)
      { steps: [["LeftAreaAttack", 174]], hits: [[68, 80]] },
      { steps: [["RushAttack", 200]], hits: [[30, 150]], lunge: { from: 30, to: 150, distance: 12 } },
      { steps: [["JumpAttack_Start", 40], ["JumpAttack_Loop", 30], ["JumpAttack_End", 60]], hits: [[70, 82]],
        leap: { from: 30, to: 70, height: 3.0, gap: 2.0, min: 2, max: 10, none: 6 } },
    ],
    hurt: ["Tail_NearDamage", 40],
    track: { state: "Move", angle: 90 },
    walkSpeed: 1.9,
    view: 2.2,      // (R17: very large)
    reach: 3.0, radius: 3.0, power: 8, jumps: false,
  },
  Stalchild: {
    puppets: ["Enemy_Stalchild_BrybleeForm"],
    accepted: [],
    extra: ["Wait", "Walk", "NoWeaponAttack"],
    roles: { idle: ["Wait"], walk: ["Walk"], run: ["Walk"], turn: ["Walk"], air: ["Wait"], jump: [], guard: ["Wait"] },
    rates: { run: 1.8 },
    attacks: [{ steps: [["NoWeaponAttack", 72]], hits: [[27, 40]] }],   // (Attack 72, AtCollision 27-40)
    hurt: ["SmallDamage", 30],
    track: { state: "Walk", angle: 90 },   // (Walk_L30 / Walk_R30)
    walkSpeed: 1.3,
    gameWeapon: true, // (sensors Punch_L, Punch_R)
    reach: 1.0, radius: 1.0, power: 2, jumps: false,
  },
  KingDodongo: {
    // (his fire breath (Inhale_Start 70, Attack_Fire_Start 50, Attack_Fire_End 80) as a sweep in front, his roll
    // (Rolling_St 155, AtCollision 138-146, then Rolling looped and its end); no jump, no block)
    puppets: ["Enemy_KingDodongo_BrybleeForm"],
    accepted: [],
    extra: ["Wait", "Walk_Loop"],
    roles: { idle: ["Wait"], walk: ["Walk_Loop"], run: ["Walk_Loop"], turn: ["Walk_Loop"], air: ["Wait"], jump: [], guard: ["Wait"] },
    rates: { run: 1.5 },
    attacks: [
      { steps: [["Inhale_Start", 70], ["Attack_Fire_Start", 50], ["Attack_Fire_End", 80]], hits: [[110, 170]] },
      { steps: [["Rolling_Start", 155], ["Rolling_Loop", 100], ["Rolling_End", 50]], hits: [[138, 255]],
        lunge: { from: 138, to: 255, distance: 16 } },
    ],
    hurt: ["Damage", 30],
    track: { state: "Walk_Loop", angle: 90 },
    walkSpeed: 3.5,
    view: 2.2,      // (R17: very large)
    reach: 4.0, radius: 2.5, power: 6, jumps: false,
  },
  Dodongo: {
    // (its fire (Attack_Start_Upper: Fire_St 75, Fire 60, Fire_Ed 45) as a sweep in front, its tail spin (SpinSign 62,
    // AtCollision 57-62, then Spin 72, AtCollision 0-30))
    puppets: ["Enemy_Dodongo_BrybleeForm"],
    accepted: [],
    extra: ["Wait", "Walk"],
    roles: { idle: ["Wait"], walk: ["Walk"], run: ["Walk"], turn: ["Turn", "Walk"], air: ["Wait"], jump: [], guard: ["Wait"] },
    rates: { run: 1.6 },
    attacks: [
      { steps: [["Attack_Start_Upper", 75], ["Attack_Loop", 60], ["Attack_End", 45]], hits: [[75, 135]] },
      { steps: [["SpinAttack", 134]], hits: [[57, 92]] },
    ],
    hurt: ["Damage", 28],
    track: { state: "Walk", angle: 90 },   // (Walk_L30 / L60 / R30 / R60)
    walkSpeed: 1.5,
    view: 1.3,      // (R17: large)
    reach: 2.5, radius: 2.0, power: 4, jumps: false,
  },
  Tektite: {
    // (it hops: its jump (PreJump 10, Jump_St, Jump_Lp 31) and its landing blow (Attack 33, AtCollision from 3)
    puppets: ["Enemy_Tektite_BrybleeForm"],
    accepted: [],
    extra: ["Wait", "Walk", "Jump_Start"],
    roles: { idle: ["Wait"], walk: ["Walk"], run: ["Walk"], turn: ["Turn", "Walk"], air: ["Jump_Start"],
             jump: ["PreJump", "Jump_Start"], guard: ["Wait"] },
    rates: { run: 1.5 },
    attacks: [
      { steps: [["AttackHit", 26]], hits: [[3, 20]] },
      { steps: [["PreJump", 10], ["Jump_Start", 31], ["AttackHit", 26]], hits: [[41, 52]],
        leap: { from: 10, to: 41, height: 2.0, gap: 0.3, min: 1, max: 7, none: 4 } },
    ],
    hurt: ["SmallDamage", 28],
    hops: { left: { air: [["JumpSmall", 22]], land: ["JumpSmallEnd", 25], angle: -90 },
            right: { air: [["JumpSmall", 22]], land: ["JumpSmallEnd", 25], angle: 90 },
            back: { air: [["JumpSmall", 22]], land: ["JumpSmallEnd", 25], angle: 0 } },
    track: { state: "Walk", angle: 90 },
    walkSpeed: 3.0,
    gameWeapon: true, // (sensors Body, Punch_L, Punch_R)
    reach: 1.2, radius: 1.2, power: 2, jumps: true,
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
type HopNow = { dir: "left" | "right" | "back"; h: Hop; at: number; step: number; stepAt: number; landAt: number; rate: number };
let hopArmed = 0, hop: HopNow | null = null, hopLogs = 0;
// Link's time in the air, frames, by hop (the last one's): the creature's hop is paced to it (first guesses here)
const hopAir: Record<string, number> = { left: 18, right: 18, back: 24 };                // ZL + A pressed during an attack: the leap cuts in once its last hit is done
let turnSm = 0, trackHold = 0;         // how fast the creature turns (degrees a frame, smoothed, + left) and the frames tracking holds
let lastA = false, aHold = false, aLogs = 0;      // A kept from the game while held: a press that was the form's jump attack (ZL + A)
let airFrames = 0;                     // frames Link has been off the ground (a slope or a step flickers it)
let guardFrames = 0, guardIdled = false, braceNow = false;
let holdUntilUp = false;               // B and Y kept from the game after turning back, until they are let go
// the attack under way: which, its frame, its step
let atk: { a: Attack; n: number; step: number; stepAt: number; ranged: boolean; base?: { x: number; y: number; z: number };
           lunge?: { dir: { x: number; z: number }; max: number; done: number; pos: { x: number; y: number; z: number };
                     ground: number | null; noGround: boolean; stopped: string | null; wall?: number } } | null = null;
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
type Shot = { ball: any; fx: BallFx | null; game: GameBall | null; hum?: any; target: any; from: any; to: any; travelled: number; length: number; frames: number };
let shot: Shot | null = null;
let charge: { ball: any; fx: BallFx | null; size: number; game: GameBall | null } | null = null;   // the ball held while it grows
const rangedOf = (f: Form) => (fullPlay && f.fullRanged ? f.fullRanged : f.ranged);
// The held ball's offset from the creature (it follows the creature: the game moves it, no lag); a billboard stands on
// its point, so half its height lower puts its middle at the hand
function holdOffset(r: Ranged, size: number) {
  const fw = forward(), h = r.hold ?? { up: 2.0, ahead: 1.2 };
  return { x: fw.x * h.ahead, y: h.up - size / 2, z: fw.z * h.ahead };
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
type GameBall = { key: string | null; actor: any; gone: boolean; born: number; emits: number };
// (v0.9.8: the setting's choices: 0 the ball drawn, 1 the old picture (v0.9.4), 2 the ball drawn and the game's ball
// actor with it (a test: in v0.9.5 to v0.9.7 it showed nothing, moving or standing still))
const ballMode = () => 3;   // (v0.9.37: the game's own ball, the setting "Phantom Ganon's energy ball" removed: its default since v0.9.13)
function gameBallNew(at: V3): GameBall | null {
  if (!gameBallOk || (ballMode() !== 2 && ballMode() !== 3)) return null;
  const g: GameBall = { key: null, actor: null, gone: false, born: 0, emits: 0 };
  try {
    void spawn({ type: BALL_TYPE, position: at }).then((key: any) => {
      if (!key) { gameBallOk = false; log.warn(`bryblee: the game made no ${BALL_TYPE}: the mod's picture of the ball from now on`); return; }
      if (g.gone) { remove(key); return; }
      const a = list({ key, limit: 1 })[0];
      if (!a) { remove(key); return; }
      g.key = key; g.actor = a.actor; g.born = frame;
      if (ballLogs++ < 10) log.info(`bryblee: form ${form}: the game's own energy ball (key ${key})`);
    }).catch((e: any) => { gameBallOk = false; log.warn(`bryblee: ${BALL_TYPE}: ${e}`); });
  } catch (e) { gameBallOk = false; log.warn(`bryblee: ${BALL_TYPE}: ${e}`); return null; }
  return g;
}
let ballLogs = 0;
function gameBallMove(g: GameBall | null, at: V3) {
  if (!g?.actor) return;
  try { setPosition(g.actor, at); } catch (e) { /* */ }
  // (v0.9.12: emitted twice. At 3 frames its light and shadow showed but no particles (v0.9.11 run): the particles come
  // from its effect file, likely still loading for a ball just made; at 40 frames, still in his hand, again)
  if (ballMode() === 3 && g.emits < EMIT_AT.length && frame >= g.born + EMIT_AT[g.emits]) {
    emitKeys(g.actor, PG_BALL_LOOKS[2]   /* (v0.9.37: the dark green orb, the setting removed) */,
             `form ${form}: the game's ball, ${frame - g.born} frames old`);
    g.emits++;
  }
}
function gameBallDrop(g: GameBall | null) {
  if (!g) return;
  g.gone = true;
  if (g.key) { try { remove(g.key); } catch (e) { /* */ } }
  g.key = null; g.actor = null;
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
        d.buttons.y = false;
        // (a let-go: B held for the game by the filter itself, 8 frames; v0.7.5's press() never reached the game: Link
        // hung on the vines with the Let Go prompt up)
        d.buttons.b = !!form && frame - letGoAt <= 8;
        stickOffWall(d);   // (a wall ahead: no stick into it)
        if (form && !FORMS[form].jumps) d.buttons.x = false;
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
      puppetKey = key; form = soul; playsLogged = 0; role = null; atk = null; queued = false; comboStep = 0; hop = null; hopArmed = 0;
      cancelOwn();
      setLinkShown(now, false);
      fullPlay = false; detected = false;   // (asked once its animation controller is up: tick)
      groundTrail.length = 0; climbLogs = 0; climbHold = null; glide = null; lastAt = null; lastLevel = null; wasCarried = false;
      if (FORMS[soul].view) applyView(soul);
      linkSounds(true);
      padHold(true);
      log.info(`bryblee: transformed into ${soul} (${type}, key ${key})`);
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
  GreatMoblin: { step: 3, rattle: 3, swing: 1, slam: 1, attack: 4, land: 2, hurt: 1, appear: 2 },
  Dinolfos: { step: 3, rattle: 3, swing: 3, attack: 3, leapvoice: 2, leap: 1, slam: 1, jump: 3, hop: 3, guard: 2, hurt: 2, appear: 3 },
  SkullKid: { step: 4, attack: 3, hop: 3, jump: 2, land: 2, hurt: 3, appear: 3 },
  Wolfos: { step: 3, run: 3, rattle: 4, swing: 3, attack: 4, jump: 3, hop: 1, land: 2, guard: 3, hurt: 2, appear: 3 },
  DarkLink: { step: 4, run: 4, swing: 1, attack: 4, leapvoice: 2, slam: 2, hop: 4, land: 2, guard: 3, hurt: 3, appear: 3 },
  GerudoThief: { step: 4, swing: 2, attack: 4, hop: 3, jump: 2, land: 1, guard: 2, hurt: 3, appear: 1 },
  IronKnuckle: { step: 3, rattle: 4, swing: 2, swingbig: 1, attack: 4, hurt: 2, guard: 2, appear: 1 },
  Kotake: { fly: 1, attack: 1, swing: 1, hurt: 1, appear: 2 },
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
  Moblin: { walk: 1.3, run: 2.2 }, GreatMoblin: { walk: 1.6, run: 2.4 }, Dinolfos: { walk: 1.0, run: 1.6 },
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
function viewOf(soul: string): number {
  const f = FORMS[soul];
  if (!f.view) return 1;
  return f.view;   // (v0.9.36: each form's own, R17: a flier's or a large creature's; Phantom Ganon's 1.8x, fixed since v0.9.17)
}
function applyView(soul: string) {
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
    log.info(`bryblee: form ${form}: the view widened ${viewNow}x (the game draws ${fov === null ? "?" : fov.toFixed(1)} degrees high)`);
  }
}

export function end(why: string) {
  if (!form) return;
  grabNear = false; grabPrompt(false);
  raiseMask(why !== "the mask came off" && why !== "D-pad up");
  if (puppetKey) remove(puppetKey);
  if (shot) { try { shot.ball?.release(); } catch (e) { /* */ } try { shot.hum?.stop(); } catch (e) { /* */ } ballFxDrop(shot.fx); gameBallDrop(shot.game); shot = null; }
  dropCharge();
  clearAnimationRules();
  try { clearSpeedRate(); } catch (e) { /* */ }
  if (FORMS[form].view) { try { camera.setFovScale(1); } catch (e) { /* */ } viewNow = 1; }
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
    distance = Math.min(l.max, Math.max(l.min, d - l.gap));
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
    if (FORMS[form].blocks || e.nayrusLove) { sfx("guard"); if (FORMS[form].blocks && role === "guard") braceNow = true; }   // (v0.9.7: Link blocked: the creature's guard voice; v0.9.34: and its brace)
    else unblock(e);
  }
  if (!form || !puppetKey || blockLogs >= 40) return;
  if (e.sourceKey !== puppetKey && e.ownerKey !== puppetKey) return;
  blockLogs++;
  log.info(`bryblee: form ${form}: ${e.type || e.file} blocked its blow (${e.reaction ?? "a block"})`);
});
// Through a sweep's frames, each enemy whose body is within the weapon's reach in front of the creature takes one hit
function swingHits(p: any, link: any) {
  const f = FORMS[form!];
  // (v0.9.0: its stand-in's own weapon hits through the game; the script's hit is the test setting's, to compare)
  if (f.gameWeapon) return;
  if (bladeNow && f.blade) { bladeHits(f, link); return; }
  // (v0.9.14: from where its body is this frame, not the stand-in's point, a frame behind and lagging a lunge; 0.6 m
  // past the reach's circle, not 1.2: the spear charge killed a Wolfos he was far from)
  const at = bodyAt(link) ?? p.position ?? link.position, fw = forward();
  if (!at) return;
  const c = { x: at.x + fw.x * f.reach, y: at.y, z: at.z + fw.z * f.reach };
  for (const a of list({ near: { position: c, within: f.radius + 0.6 }, nearest: true, limit: 64 })) {
    if (!isEnemy(a) || hitKeys.has(a.key)) continue;
    const dy = a.position.y - at.y;
    if (dy < -1.5 || dy > 3) continue;
    hitKeys.add(a.key);
    const d = Math.hypot(a.position.x - at.x, a.position.z - at.z);
    if (a.actor.damage(f.power, link.actor)) log.info(`bryblee: form ${form}: the swing hit ${a.file || a.type} ${d.toFixed(1)} m from it (attack frame ${atk?.n ?? "?"})`);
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
  if (!target) for (const a of list({ near: { position: at, within: r.range }, nearest: true, limit: 64 })) {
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
  // (the game's ball, made or still being made, goes on as the thrown one; the picture only without it there)
  const game = charge?.game ?? null;
  if (charge) charge.game = null;
  dropCharge();
  let ball: any = null, fx: BallFx | null = null;
  if (ballMode() === 1) {
    try { ball = world.billboard(from, { image: "assets/energyball.png", size: 1.6 }); }
    catch (e) { log.warn(`bryblee: form ${form}: the energy ball cannot be drawn: ${e}`); }
  } else if (!(gameOnly() && game)) fx = ballFxNew({ x: from.x, y: from.y + 0.8, z: from.z });
  shot = { ball, fx, game, target, from, to, travelled: 0, length: Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z), frames: 0 };
  sfx("throwvoice"); sfx("shoot");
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
  gameBallMove(s.game, { x: at.x, y: at.y + 0.8, z: at.z });
  ballFxSet(s.fx, { x: at.x, y: at.y + 0.8, z: at.z }, 1);
  try { s.hum?.moveTo(at); } catch (e) { /* */ }
  try { s.ball?.moveTo(at); } catch (e) { s.ball = null; }
  if (t >= 1 || s.frames > 180) {
    if (s.target && s.target.actor.alive() && r && s.target.actor.damage(r.power, link.actor))
      log.info(`bryblee: form ${form}: the shot hit ${s.target.file || s.target.type}`);
    // its burst where it lands: each enemy within 2 m of it takes the hit too (once)
    if (r) for (const a of list({ near: { position: s.to, within: 2 }, nearest: true, limit: 64 })) {
      if (!isEnemy(a) || a.key === s.target?.key) continue;
      if (a.actor.damage(r.power, link.actor)) log.info(`bryblee: form ${form}: the shot's burst hit ${a.file || a.type}`);
    }
    try { s.ball?.release(); } catch (e) { /* */ }
    ballFxDrop(s.fx);
    gameBallDrop(s.game);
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
    }
  }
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
    if (atk.step < a.steps.length) show(p, a.steps[atk.step][0], 3, undefined, true);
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
        const game = mid ? gameBallNew(mid) : null;
        let ball: any = null, fx: BallFx | null = null;
        if (ballMode() === 1) {
          try { ball = world.billboard(off, { image: "assets/energyball.png", size: 1.6 }); ball.follow(p.actor); }
          catch (e) { log.warn(`bryblee: form ${form}: the energy ball cannot be drawn: ${e}`); }
        } else if (!gameOnly()) fx = ballFxNew(cOff, p.actor);
        charge = { ball, fx, size: grow, game };
      }
      if (mid) gameBallMove(charge.game, mid);
      try { charge.ball?.moveTo(off); } catch (e) { /* */ }
      ballFxSet(charge.fx, cOff, 0.25 + 0.75 * grow);
    }
    if (atk.n === r.fireAt) fire(p, link);
  }
  for (const [h0] of a.hits) if (atk.n === h0 - (bladeNow ? SWING_EARLY : 0)) hitKeys.clear();
  if (hurting()) swingHits(p, link);
  atkLogFrame();
  atk.n++;
  if (atk.step >= a.steps.length) return stopAttack(false);
  return true;
}
// The attack over (played through, or `early`: stopped after a sweep, its rest cut): the combo with it
function stopAttack(early: boolean): boolean {
  atkLogEnd();
  if (carried()) groundTrail.length = 0;   // (v0.9.16: its points are from before the attack carried him away)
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
  const aPress = b.a && !lastA;
  lastA = b.a;
  if (aHold && !b.a) aHold = false;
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
    if (link.visible) setVisible(link.actor, false);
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
    if (t && inSight(link, t) === false) { log.info(`bryblee: form ${form}: ZL let go of ${t.file || t.type}: out of sight`); t = null; zlTarget = null; }
    if (!t || !isEnemy(t)) { t = pickTarget(link); zlTarget = t?.key ?? null; if (t) log.info(`bryblee: form ${form}: ZL on ${t.file || t.type}`); }
    // the game's own lock-on, as Navi shows it: she flies to the enemy it holds (Longshot 4.1 does not give its target);
    // the enemy nearest her is the mark when it is not ours (v0.8.3 took the nearest in front: two Wolfos, the wrong one)
    if (frame % 6 === 0) { const g = naviTarget(link); if (g && g.key !== zlTarget) { t = g; zlTarget = g.key; log.info(`bryblee: form ${form}: ZL on ${g.file || g.type} (the game's lock-on, by Navi)`); } }
    if (t && link.position) yaw = Math.atan2(t.position.x - link.position.x, t.position.z - link.position.z) * 180 / Math.PI;
    else if (link.rotation) yaw = link.rotation.yaw;
  } else {
    zlTarget = null;
    if (v && speed > 0.3 && !atk && !hop) yaw = Math.atan2(v.x, v.z) * 180 / Math.PI;   // (and through a hop: it hops sideways or back)   // (kept through an attack: a lunge's moves turned it)
  }
  wallWatch(link);
  grabWatch(link);
  // a climb undone (not in a carried attack, which places Link itself): the fallback, if one begins all the same
  if (!carried() && link.position) {
    let now: string | null = null;
    try { now = animation(link.actor)?.[0]?.name ?? null; } catch (e) { /* */ }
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
  setRotation(p.actor, { yaw, pitch: 0, roll: 0 });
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

  // Link hit: the creature's flinch (any melee attack under way stops), and its red flash, a frame at a time
  if (hurtPending) {
    hurtPending = false;
    sfx("hurt");
    flash();   // (v0.9.21: the game's own red, as its enemies flash)
    // (a leap goes on through a hit, as the real ones' do: v0.8.2 lost a leap to a Wolfos's bite in its crouch)
    if (f.hurt && !(atk && (atk.ranged || atk.a.leap))) { atk = null; queued = false; comboStep = 0; beginAttack(p, { steps: [f.hurt], hits: [] }, false); }
  }
  flashTick(p);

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
  if (aPress && b.zl && li >= 0 && leapStick(pad.state())) {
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
    if (yPress) {
      const list = attacksOf(f);
      attackIndex = 0;   // (a press with no attack under way starts the combo from its first attack, as Link's CutS1)
      comboStep = 1;
      beginAttack(p, list[attackIndex++], false);
    }
    else if (zr && rangedOf(f) && !shot) beginAttack(p, { steps: rangedOf(f)!.steps, hits: [] }, true);
  }
  if (attackTick(p, link)) return;
  if (hopTick(p, f, grounded, v)) return;

  // turning on the spot: how fast (smoothed), held 12 frames after it slows, so a target circling it keeps its feet going
  const dyaw = ((yaw - before + 540) % 360) - 180;
  turnSm = turnSm * 0.8 + dyaw * 0.2;
  if (speed < 0.3 && Math.abs(turnSm) > 0.5) trackHold = 12; else if (trackHold > 0) trackHold--;
  let want: Role;
  if (f.jumps && (rising || (role === "jump" && !grounded))) want = "jump";
  else if (airFrames > 12 && (v?.y ?? 0) < -2) want = "air";   // (falling for real, not a slope's flicker)
  else if (f.track && trackHold > 0 && speed < 0.3) want = "track";
  else if (guardFrames > 0 && f.blocks) want = "guard";   // (a form with no block only tracks: v0.9.17)
  else if (speed < 0.3) {
    let turn = Math.abs(((yaw - before + 540) % 360) - 180);
    want = turn > 25 ? "turn" : "idle";
  } else want = speed < 3 ? "walk" : "run";
  if (want === "turn" && role === "idle") want = "idle";   // (a turn on the spot: the idle stays, the creature turns)
  if (want !== role) showRole(p, want);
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
  else if (frame % 10 === 0 && frame - shownAt >= 10) keepAlive(p, want);   // (a state that ended: played again)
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
    setAnimVar(p.actor, "DirectionAngle", 0);
    setAnimVar(p.actor, "SideSpeed", 0);
    setAnimVar(p.actor, "ForwardSpeed", speed);
    setAnimVar(p.actor, "MoveSpeed", speed);
    // (its walk's pace: Link's speed over its own walk speed, so its steps match how fast it goes; v0.8.1 played it at
    // full pace however slowly Link walked)
    setAnimVar(p.actor, "MoveSpeedRate", want === "walk" && f.walkSpeed ? Math.min(1.2, Math.max(0.3, speed / f.walkSpeed)) : 1);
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
    const rate = Math.min(1.8, Math.max(0.8, len / hopAir[dir]));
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
    if (!grounded || frame - hop.at < 3) {   // (in the air; his first frame or two may still read as on the ground)
      const cur = hop.h.air[hop.step];
      if (hop.step < hop.h.air.length - 1 && (frame - hop.stepAt) * hop.rate >= cur[1]) {
        hop.step++; hop.stepAt = frame;
        show(p, hop.h.air[hop.step][0], 3, hop.rate);
      }
      return true;
    }
    const t = frame - hop.at;
    hopAir[hop.dir] = Math.max(8, t);
    if (hopLogs < 60) { hopLogs++; log.info(`bryblee: form ${form}: down after ${t} frames in the air (its next ${hop.dir} hop paced to it)`); }
    if (!hop.h.land) { hop = null; role = null; return false; }
    hop.landAt = frame;
    try { setAnimVar(p.actor, "DirectionAngle", hop.h.angle); } catch (e) { /* */ }
    show(p, hop.h.land[0], 3);
    return true;
  }
  if (frame - hop.landAt < hop.h.land![1]) return true;
  hop = null; role = null;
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
