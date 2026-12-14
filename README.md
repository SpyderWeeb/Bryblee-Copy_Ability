# Bryblee (Longshot 4.1 mod)

A Longshot 4.1 mod for the Ocarina of Time remake. With the Bryblee mask worn and a Soul chosen in Quick Select, ZR
turns Link into that creature (Stalfos, Lizalfos or Phantom Ganon) with its own idle, moves, attacks and guard; B, taking
the mask off, another item or a map change turns him back. It installs as a folder in your profile's mods
(`profile\mods\bryblee\`: `mod.toml`, `README.md`, `src\`, `romfs\`).

## Needs a patched Longshot 4.1

Bryblee is built for Longshot 4.1 with two small local changes to Longshot's own source (branch `bryblee-4.1-port`,
based on Longshot commit `0c8e4125`; the change is commit `521698f2` there):

| Longshot file | Change | Why Bryblee needs it |
|---|---|---|
| `game/crates/api/src/services/animations.rs` | `play()` no longer refuses a state name missing from the list Longshot reads from the creature's graph | That list misses `Wait`, `WeaponAttack` and other states; without it the creatures fall back to stand-in idles and swings |
| `host/pad_mods.c` | While a registered usable item (a Soul) is selected, only ZR is reserved from the game, not ZL | ZR is the transform; ZL stays the game's, so lock-on, Navi and the camera work while transformed |

Both are in `longshot-patches/0001-bryblee-local-changes.patch`; `longshot-patches/README.md` says how to apply it to a
Longshot checkout (`git am`) and rebuild. On an unpatched Longshot 4.1 the mod still loads, with the reduced animation
set and no ZL lock-on while a Soul is selected.

Also in this repository:

- `longshot-patches/`: the patch above, with how to apply it.
- `extras/LinkSwordLog/`: Link Sword Log, a small read-only mod that logs Link's sword and ZL lock-on frame by frame
  (install: its `mod.toml`, `README.md` and `src\` to `profile\mods\link-sword-log\`).

History: Bryblee began inside a Longshot 3.0 build (branch `Bryblee-sp2-Zora_Replace_Majora`, commit `edd31b8d` plus
the uncommitted Souls work), as changes to the game's code at its hook sites. This repository is its port to Longshot
4.x as a mod; below: what the port's v0.1 had, then each version's changes, newest first.

## What v0.1 has

| Part | Where | State |
|---|---|---|
| Bryblee mask in the Zora mask's slot (name, icon, worn model, Saria's reaction) | `romfs/` (34 files from the 3.0 mask test tree) | Same files as 3.0 |
| 24 Soul items: actors, pouch rows, Quick Select slot entries, icons, texts in 16 languages, drop tables | `romfs/` (187 files, `Souls-staging\out-souls24b`) | Same files as 3.0 |
| 14 Soul bodies, hidden mask and hidden gear models | `romfs/Model/` | Shipped, unused until the transform is ported |
| Test Soul grant (Off / Set A / Set B / All 24) | `src/main.ts`, setting **Test Souls** | New: replaces `HOS_SOULS_TEST_GRANT` |
| Mask worn, hand item and Souls held, logged | `src/main.ts`, setting **Log mask and hand changes** | New: replaces the SP1 state shell |

`romfs-manifest.txt` lists every game file with its size and SHA-256.

## v0.7.9

- ZL found, for good: every failed lock-on had a Soul selected (`chosen usable Soul`), every working one the Deku Nut.
  Longshot's host keeps ZL and ZR from the game while a registered usable item is selected (`items.registerUsable`:
  "the host reserves ZL/ZR from native item use"; `host/pad_mods.c`, bits 8 and 9). The local Longshot change reserves
  ZR only (the Souls' transform), so ZL reaches the game: its lock-on, Navi and the camera. Needs a Longshot rebuild.
- The v0.7.8 mask lowering was not the cause: off by default (setting kept as an old test).

## v0.7.8

- ZL found: the game's own lock-on does not take while the Bryblee mask is worn, transformed or not (run 2026-12-14
  17:52: plain Link, mask on: LockOnWait, Navi never locked; mask off: LockOnMove, Navi LockOn). The worn mask's pack
  is the game's Zora mask's, byte for byte but its model: the game's own rule. Transformed, the mask is lowered in the
  game's state (`PlayerStatus.IsActiveHeadArmor` 0, setting **Lower the mask while transformed**, on) and put back on
  when Link turns back; the form counts it as worn meanwhile. D-pad up while transformed takes it off for good.
- Walls (v0.7.7) confirmed: no climbing.

## v0.7.7

- Walls: the stick's way in the world (its angle from the camera's facing; the sign of its x learned from how Link
  moves while free) is probed by a ray at waist height 1.2 m each frame; while a wall is within 1 m that way, the
  controller filter takes out the part of the stick that pushes into it (along the wall and away stay). Link stops
  short, turns and slides along walls, and does not touch vines (v0.7.5/0.7.6 probed along his movement: stopped, he
  probed nothing, crept on and climbed). `a wall N m ahead: the stick kept from it` logged.
- ZL: lifting the creature 4 m did not let the game lock on (Link took LockOnWait, Navi never locked). Next tests:
  plain Link with the mask on (no transform), and the new test setting **ZL test: no controller filter while
  transformed** (takes effect at the next transform).

## v0.7.6

- Climbing (run 2026-12-14 17:34, Show Link on): Link hung on vines with the game's Let Go (B) / Jump (X) prompt:
  `press()` did not reach the game. The let-go's B is now held by the controller filter itself (8 frames, every 16
  while he climbs), and a climbing Link never starts a float (v0.7.5 floated him: `landed after floating 0.0 m` over
  and over). The 1 m wall ray stopped him once only: the vines do not seem to be in a ray's collision.
- The float after a spear charge that ends over a gap sinks at once, 0.12 m a frame; past its 8 m (or 30 frames
  still) 0.08 m a frame (was 0.05 after 60).
- ZL: with Link shown, he takes LockOnWait (ZL held, no target) and Navi never locks: the stand-in's body around him
  is the suspect. Test setting **ZL test: lift the creature while ZL is held** (4 m up).

## v0.7.5

- Climbing never begins: each frame a ray at waist height 1 m along the way Link moves; while he moves toward a wall
  (a surface that is not a floor; walls, vines, ledges, objects; not creatures or water) the controller filter keeps
  the left stick from the game, so he stops short and no climb, ledge grab or climb prompt starts. Steering away moves
  him on. (`a wall N m ahead: stopped short` logged.) The v0.7.4 hold and let-go stay as the fallback.
- ZL (Link Sword Log v0.2): plain Link locks on (LockOnMove; Navi LockOn, LockOnEnemy). Transformed, Navi reaches
  AttentionEnemy and no lock-on starts. The run had Show Link off; next: the same with Show Link on.

## v0.7.4

- No climbing at all: while Link is in a climbing state (and 10 frames after) he and the creature are held where he
  stood on the ground the frame before it began, as he lets go (B). The creature stops at the wall (v0.7.3 let it
  start up it before letting go).

## v0.7.3

- Climbing: moving Link did not end a climb (v0.7.1 put him back 49 times while he climbed on, and put a floating or
  lunging creature back where it had started when Link grabbed a ledge). Now a climbing state makes Link let go
  himself: B pressed for him (let through the controller filter, and not turning the form back). `no climbing (<state>):
  let go` logged.
- The float glides on its own point (v0.7.2 put Link at his snapshot, a frame behind, and pinned him at the edge): at
  the level it left the ground, on its way (its last step on the ground; still after a lunge), 8 m (or 2 s still),
  then sinking 0.05 m a frame to the ground; a ray below lands it, a ray ahead stops it at a wall. No fall damage
  while floating, landing included. `floating off the ground`, `landed after floating N m` logged.
- Test setting **Show Link while transformed**: Link stays drawn under the creature, to see whether the game's own ZL
  lock-on (the camera and the target mark) needs him visible. The creature's own ZL facing works (`ZL on Enemy_Wolfos`).

## v0.7.2

- Phantom Ganon floats (`float`): drawn 0.8 m above Link; when the ground goes from under Link he is held at the
  level he left it from for up to 8 m across (a ray down below him each frame: where ground is right under that level he
  lands on it; past 8 m he falls), with no fall damage while held. Link himself stays on the ground otherwise: held in
  the air all the time he would walk as a falling Link (no control). His spear lunge goes on over gaps at its level
  (v0.7.0 stopped it at a ledge: `lunged 2.8 m (stopped at a ledge)`), and his attacks start and end at 0.8 m.
- Cuttable plants (`Land_...`, which have health) are no longer ZL or energy ball targets (v0.7.0 shot a plant).

## v0.7.1

- No climbing while transformed. Link's body slot is read each frame; a climbing state of his graph
  (`Player_Child.root.asb`: ClimbSt, ClimbWait, ClimbMove, ClimbJump, CliffHold..., Ladder..., SwimHangClimb,
  SwimToClimb) puts him back where he stood on the ground a third of a second before, 0.3 m back from the wall
  (`no climbing (<state>)` logged). Not during a carried attack (it places Link itself).

## v0.7.0

- Link's body goes with the creature's. A stand-in has no body of its own that enemies aim at or can hit (the game's
  enemies track and hit Link only), so through an attack that moves the creature (Phantom Ganon's lunge and his flights
  in the spear charge and the energy ball) Link himself is put at the creature's point each frame, in the air too:
  enemies aim there, the ground's attacks pass under him, and the camera rises with him. His fall is measured from
  where he lands (`player.resetAirPeak` each frame of the carry and 30 after): no fall damage from 4.6 m.
- Not possible with Longshot's API: a hitbox the size of the creature (a Stalfos's height on a child Link's body), or
  enemies targeting the stand-in itself.

## v0.6.9

From the Phantom Ganon study in his room (2026-12-14: 4 energy ball rounds, 2 spear charges, his parries and downs):
- Spear charge (Y), 412 frames: SpearAttack_Ready 110 (rising to 4.4 m and hovering), SpearAttack 91 (diving to
  0.3 m over 45 frames while carried 15 m ahead), SpearAttack_Turn 52 (low), SpearAttack_Return 99 (rising back to
  4.4 m where the charge ended; the real one flies 22 m back), SpearAttack_End 60 of 135 (coming down). Hits from
  frame 135 to 250, while he is low. Heights are `alt` points eased between.
- Energy ball (ZR), 195 frames: BasicAttack_Start 30 (rising to 4.6 m), BasicAttack_Loop 60, BasicAttack_Shoot 105
  (thrown at frame 104, down at the target or 45 degrees), coming down over its last 30.
- His guard stays Parry_Ready held (he parries with Parry_Ready > Parry, StrongParry_Ready > StrongParry).

## v0.6.8

- Phantom Ganon throws his energy ball down, as in his fight: at the target (the ZL one first, else the nearest enemy
  in front), or with none ahead and down at 45 degrees to the ground (as far ahead as his hand is high, about 5.5 m).
  Where it lands it bursts: each enemy within 2 m takes the hit. (v0.6.7 flew it level from his hand.)

## v0.6.7

- On the opened Longshot every state plays (v0.6.6 held it to `accepted` + `extra` and skipped BasicAttack_Loop and
  BasicAttack_Shoot: no energy ball charge or throw).
- ZL: the creature locks on by itself: the nearest enemy within 15 m (the one in front first), kept while ZL is held,
  faced walking or standing (`ZL on ...` logged). Standing with ZL held, its guard is braced and held (Stalfos
  GuardShock at frame 8, Phantom Ganon Parry_Ready at 20, speed 0), not played once.
- Study: an enemy of that kind already within 120 m is watched, not made (Phantom Ganon fighting in his room, for three
  minutes, never removed); its hits on Link and Link's on it are logged. v0.6.6 made a second, frozen one beside him.

## v0.6.6

- The controller filter (Y, B and X kept from Link while transformed) is on only while he is transformed, and until
  the buttons that turned him back are let go. v0.3 to v0.6.5 kept a filter on all the time; a filter stands between
  the game and the pad (a frame late), the suspect for ZL lock-on not working, transformed or not.
- The lunge follows the ground: each frame a ray down two steps ahead sets its height; a rise of more than 0.6 m in a
  step or no ground within 2.5 m (a ledge) ends it there. The creature keeps its facing through an attack.
- Phantom Ganon rises 2.75 m for his energy ball: the real one floats 2.76 m above Link (study, 2026-12-14). The study
  found him in the forest invisible and stuck in Run: a boss outside his arena does not start his fight.

## v0.6.5

- The lunge moves from its own point (Link's snapshot is a frame behind a position write, and v0.6.4 set the creature
  to both in turn: the stutter). Its ray is at 1.2 m and a floor or slope it meets (normal up) no longer shortens it.
- Phantom Ganon rises 1.8 m through his energy ball attack (eased up over 30 frames, down over the last 30); the held
  ball follows him (offsets, moved by the game), the thrown one starts where it was.
- Study setting **Phantom Ganon** (Enemy_DungeonBoss_PhantomGanon in front of Link for a minute): his own plays, and
  every 15 frames his height above Link, how far he went and the state he is in.

## v0.6.4

- Phantom Ganon's lunge is 10.5 m (three times v0.6.3's), over the same 45 frames.
- ZR is his whole energy ball attack: BasicAttack_Start 30 (the arm raised), BasicAttack_Loop 60 (the ball made in his
  hand and grown from a fifth of its size to the whole, `hold` 2.9 m up, 0.4 m ahead), BasicAttack_Shoot 75 (thrown at
  frame 104 of the attack, the held ball flying on). A hit or a turn back before the throw takes the ball away.

## v0.6.3

- Phantom Ganon's spear charge lunges: through SpearAttack (45 frames) Link and the creature are moved 3.5 m straight
  ahead, fast at first and easing to a stop, and stay where the charge ends. A ray at chest height along the way (walls
  and objects, not creatures) shortens it to 0.6 m short of what it meets. v0.6.2's velocity write did not move him (his
  controller sets his speed every frame). Logged: `lunged N m`, `the lunge stops short at N m`.

## v0.6.2

From the game files (romfs `AS/<creature>.root.asb` state names, `Model/<creature>_Animation.anim.bfres` clip lengths):
- Attack steps last as long as their clips: Lizalfos WeaponAttack 58 (was 80), JumpWeaponAttack 33 (was 67), the
  stall after its attacks (the last pose held); Stalfos leap 145 (was 175).
- Stalfos WeaponTripleAttackChance (Attack_1 + Attack_2 + Attack_3 + Attack_3_Ed, three cuts) is segmented: each cut
  needs its own press, and the attack stops after a cut no press came for. The combo is five swings, as Link's.
- Phantom Ganon: Y is his spear charge, one long attack: SpearAttack_Ready 50, SpearAttack 45 (Link carried forward at
  14 m/s, everything in front hit once), SpearAttack_End 60. He flies when moving (Fly_F). His view is 1.35x wider
  (permission `camera.write`, new: the game asks once).

## v0.6.1

Combo timing from Link Sword Log (2026-12-13): Link's sword is a 5-cut combo (CutS1 to CutS5), each cut after a short
ChargeWait; the cut's hit lands 3-5 frames in, the next cut starts 20-33 frames in when a press came during the cut (up
to about 25 frames in); a press 30 or more frames in starts CutS1 again; extra presses are dropped. The forms now do the
same: one press from an attack's start to 20 frames after its last hit chains the next attack, which cuts in 4 frames
after that hit (the recovery skipped); a press with no attack under way always starts the first attack (v0.6.0 went on
from the last one within 30 frames, so a fresh press could start a Stalfos on its leap).

## v0.6.0

- Needs the local Longshot change for its full moves: `game/crates/api/src/services/animations.rs` (branch
  `bryblee-4.1-port`) no longer refuses a `play` name missing from the list Longshot reads from the graph (that list
  misses `Wait` and `WeaponAttack` of the Stalfos and Lizalfos). At each transform the form tries its first extra state;
  when it plays, the form uses its own `Wait`, `Run`/`Walk`, slash and whole leap (`extra`, `fullAttacks`), else the
  v0.5.3 idle cycle and substitutes.
- Y works as Link's sword combo: a press starts the first attack, one press in an attack's combo window (from 6 frames
  before its first hit) chains the next, presses before the window are dropped, the combo ends after the last attack,
  and a press more than 30 frames after an attack ends starts a new combo. Mashing gives one combo, not a swing a press.
- Link's own sword is logged by the separate mod `D:\LongShot4.0\mods\LinkSwordLog` (spyderweeb/link-sword-log).

## v0.5.3

- Idle: the real idle (`Wait`) is not in Longshot's list of states `play` takes for the Stalfos and Lizalfos graphs
  (`game/crates/api/src/services/animations.rs` checks the name against `game_core::anim::names`, which misses it), and
  the stand-in never asks for one itself. Standing, a form now moves through `idleCycle`: Stalfos NoGuardWait >
  DictionaryPose1 > NoGuardWait > DictionaryPose2; Lizalfos WaitBeforeProvoke > WaitBeforeEscapeRun > WaitBeforeProvoke >
  Uproar (its taunt). Each restarts (a one-shot plays again) and cross-fades over 15 frames.
- Y: every press during an attack is kept (up to 6) and each plays as its own swing, in turn (was: one press kept).

## v0.5.2

- An attack (or attack step) whose state is already in the slot starts again: the slot is emptied and the state played
  the next frame (the game ignores a play of the state already playing). Fixes every other Lizalfos slash being lost
  when Y is pressed right after its leap (both end in JumpWeaponAttack).
- Hits skip actors of type `Default` and files ending `Drop` (the Deku Baba's `Enemy_Dekubaba_DekuStickDrop`, which
  took every second hit in v0.5.1).

## v0.5.1: animation and hit fixes

- Each form plays only the states Longshot's `play` takes on its stand-in (`accepted` in `src/transform.ts`). v0.5.0
  also tried the others through the stand-in's own Wait and an animation rule, but the stand-in asks for nothing once its
  slot is emptied, so those never played and the creature froze (Lizalfos idle and walk, Stalfos idle and run, the
  Stalfos air pose mid-backflip, the Lizalfos slash, the Stalfos slash and leap).
- Stalfos: idle NoGuardWait, run = Walk at 1.5x, jump JumpAttack_St, air Jump_Ed, slash WeaponAttack, leap
  JumpAttack_St > Jump_Ed > BackStep_Ed. Lizalfos: idle WaitBeforeProvoke, walk = Run at 0.6x, slash JumpWeaponAttack.
- No more probe burst at the first transform (every state played in one frame).
- A state that ends is played again (the body slot is read every 10 frames; logged `slot 0 reads ...`).
- Hit targets: anything with health but Link, the stand-in, characters and gear (was: actor files named Enemy_*).
  Logged: `near the attack: ...` (first 15 attacks), `... took N (life left ...)` from the game's damaged event.
- Flinch: Link hit while transformed plays Stalfos BigDamageBack or Lizalfos Repelled.

## v0.3: the ZR transform (route 2, a puppet)

`src/transform.ts`. With the mask worn and a usable Soul chosen, **ZR** transforms: Link (and the gear on him) is
hidden, and the creature's own display actor (the monster record's `Enemy_<creature>_Dictionary`, falling back to the
Soul's `Pouch_Soul_<id>`) is spawned and bound to his hips bone, playing the creature's own animations: idle, walk, run,
in the air. While transformed: **Y** attacks with the creature's own swings (its weapon's reach in front of it hits each enemy once per swing), **X** jumps (only for a creature that jumps), **A** sprint/roll and **ZL** target/shield stay Link's own (the creature follows: its jump, its guard, facing the target), **ZR** fires a ranged attack when the creature has one (Phantom Ganon's energy ball), **B** turns back, as do taking the mask off, another item or a map change. The states
that took are logged (`bryblee: form <Soul>: <role> = <state>`).

## v0.2: route 1 test (Stalfos, Phantom Ganon, Lizalfos)

`src/content.ts` makes each a content item (`Item_M034d9bfb_Soul<id>`, copied from the Boomerang, as the 3.0 Souls were) with its own
Quick Select row, its native equip off (`AssignableItem: None`). `src/main.ts` registers them with
`items.registerUsable`, gives them (setting **Usable Souls test**) and logs which one `items.isSelected` reports.
Their ownership (GameDataList) and icons are made by `tools/usable_souls.py` into `romfs/`. They show as
"<name> Soul" next to the 3.0-style Souls, so both kinds can be compared in one Quick Select.

## What v0.1 does not have yet (the 3.0 build's native hooks)

The 3.0 build changed the game's code at 50+ hook sites in `game/oot_sites.c`. A 4.x script mod cannot do those the
same way: its own hook sites (`sites.toml`, `hooks.unsafe`) can only change registers, only on the game's main
thread, and its calls into the game's functions run a frame later. So these are missing in v0.1:

- **ZR transform** (the body swap and the player rebuild): the 3.0 build rewrote model paths as the game built them.
- **Souls only while the mask is worn**, the recent-sort filter, the cursor fix, the icon-size fix and the item-type
  resolvers. Without them the Souls show in Quick Select all the time, and choosing one selects the shared carrier
  item (SheikahWarp), as in the 3.0 build before those fixes.
- **Hand restore** when the mask comes off.

## Routes for the rest (to test, in this order)

1. **Quick Select, the upstream way**: make each Soul a content item (`longshot/content` `item()`) and register it
   with `items.registerUsable`. Longshot 4.x's own sites then handle the cursor, the HUD and the icon layout, and
   `items.isSelected` tells the script which Soul is chosen.
2. **Transform as a puppet**: hide Link (`actors.setVisible`) and show the Soul's creature at his place
   (`actors.spawn`, `actors.attach`, `actors.play`), the approach Squadala's puppets use.
3. **Native code**, if 1 and 2 fall short: ExeFS patches plus a code module (`exefs/subsdk9`, permission `exefs`),
   the route emulator mods use, which runs the 3.0 logic as AArch64 code inside the game.

## Not for sharing

`romfs/` is made from your own game files and from a third-party mod's mask assets. Keep it on your PC; don't publish
or commit it (`.gitignore` leaves it out).
