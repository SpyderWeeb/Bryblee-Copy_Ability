# Bryblee handoff: adding a Soul (v0.9.28)

> **Moved on 2026-12-28.** Everything is in `D:\LongShot4.0\Bryblee-Complete` now, on Longshot 4.3.1. Where this file or an older note names
> another folder, read: the mod `Dev\Bryblee`; the installed copy `Profile\mods\bryblee`; the old 3.0 tools `Dev\from-3.0`; the
> clean game files `Dev\game-files\romfs` (made by `Dev\unpack_game_files.py`); Longshot's source `Dev\Longshot-4.3.1` with the
> patches of `longshot-patches\4.3.1`; the run `Play Bryblee.bat`; its log `Longshot\builds\default\diagnostics\logs\longshot_log.txt`.
> The build and run commands below that use `mise` and `D:\LongShot4.0\Longshot` are the old 4.1 ones.

How a Soul (a transformation) is put together in Bryblee, and what a new one needs, so that it gets everything the
current three have: Stalfos, Lizalfos and Phantom Ganon. That covers the Quick Select tile and icons, the stand-in,
animations, inputs, the game's own weapon hits, sounds, the red flash, the two-heart limit with its three-minute
rest (grey icon, HUD timer, saves and Try Again), effects, and blocking.

Most of it is shared code that any Soul gets for free once it has its game files and an entry in `FORMS`. The
"per Soul" column in each table below says what has to be written for a new one.

- Mod: `D:\LongShot4.0\mods\Bryblee` (git, branch `master`, the user's remote `bryblee-private` only, pushed only on request)
- Installed copy: `D:\LongShot4.0\profile\mods\bryblee` (every changed file copied there too)
- Longshot: `D:\LongShot4.0\Longshot`, branch `bryblee-4.1-port`, commit `4d8bf12d` holds patches 0002 to 0004
- Last mod commit: `08a5c78` (v0.9.28)

---

## 1. The pieces of a Soul

| Layer | What it is | Where | Per Soul |
|---|---|---|---|
| Soul item | A content item `Item_M034d9bfb_Soul<Id>` copied from the Boomerang, on its own Quick Select row | `src/souls.ts` (`USABLE_SOULS`), `src/content.ts` | One line in `USABLE_SOULS` |
| Ownership | GameDataList entries (pouch counter, IsGet...) | `romfs/GameData/GameDataList...`, made by `tools/usable_souls.py` | Run the tool with the new id |
| Tile icon | `UI/Tex/Icon[Sh]/Item_M034d9bfb_Soul<Id>[_Sh].bntx.zs` | `tools/usable_souls.py` (the 3.0 Soul icon, renamed) | Same run |
| Grey icon (resting) | `UI/Tex/Icon[Sh]/Item_M034d9bfb_Grey<Id>[_Sh].bntx.zs` | `tools/rest_icons.py`, then `tools/grey_souls.py` on Windows | Run both with the new id |
| Stand-in actor | `Pack/Actor/Enemy_<Id>_BrybleeForm.pack.zs` plus its RSDB rows | `tools/gen_forms.py` | Add to its `FORMS` |
| Real weapon hits | The creature's attack sensors, AttackParam, sword trail, XLink in the stand-in | `tools/form_weapons.py` | Add to its `FORMS` |
| Behaviour | Animations, attacks, hops, tracking, blocking, flight, camera | `src/transform.ts` `FORMS.<Id>` | The main work (section 3) |
| Sounds | WAVs decoded from the game, `sounds/<Id>/<group>_<n>.wav` | `tools/gen_form_sounds.py` `SOUNDS`, `src/transform.ts` `SFX`/`STRIDE` | A sound map (section 6) |
| Red flash | The game's damage red on the stand-in | `src/transform.ts` `flash()`/`flashTick()`, Longshot `actors.tint` | Nothing |
| Two-heart limit, rest | `FORM_LIFE`, `REST_MS`, grey icon, HUD, saved with the game | `src/transform.ts`, `src/restHud.tsx`, `src/main.ts` | Nothing (only the grey icon files) |
| Link hidden and silent | Link's model and gear hidden, his sounds routed "silent" | `src/transform.ts` (`setLinkShown`, `linkSounds`) | Nothing |
| Special effects | The creature's own effect keys (e.g. Phantom Ganon's ball) | `actors.emitEffect` (patch 0003), `tools/gen_pg_effects.py` | Only if it has some |

Ids are letters and digits only, at most 24 characters (`usableRef` makes `:Soul<Id>`).

---

## 2. Checklist for a new Soul

Use `<Id>` for the Soul (e.g. `Moblin`) and `<Actor>` for the real enemy's actor (e.g. `Enemy_Moblin`).

1. **Study the real creature** (game files, read-only, never committed):
   - Its pack `Pack/Actor/<Actor>.pack.zs`: the ActorParam components and their `$parent` chain, ModelInfo,
     GameParameterTable (AttackParam, BSA/MovementParam `WalkSpeed`/`RunSpeed`, any `<Creature>Param` such as `LizalfosParam`).
   - Its animation graph `AS/<...>.root.asb`: the state (node) names Longshot's `play` takes, and which clips each plays.
     **`tools/graph.py <game romfs> <Actor>`** (v0.12.0) prints every state's clips, their lengths and their hit frames.
   - Its heights: `tools/poses.py <game romfs> <Actor> [clips]`; its effect-link keys: `tools/keys.py <game romfs> <user>`.
   - Clip lengths: `Enemy_<creature>_Animation.anim.bfres`.
   - Hit frames: `AnimationEvent/AsNode/<graph>.baev`, the `AtCollision` events.
   - Weapon shape: `Phive/ShapeParam/<Actor>_Atk_*` and the bone its `RigidBodyControllerSensorParam` names.
   - Sounds: `Sound/Resource/Stream/*.bwav` (`SE_<Actor>_*`).
   - `studyTick` (`src/transform.ts`; a setting until v0.17.0, now called from `src/main.ts` while it is needed) logs a real one's states, frames and heights in play. Add the actor to its list.
2. **Soul item and icons**: add `{ id, name, article }` to `USABLE_SOULS` (`src/souls.ts`), then run
   `tools/usable_souls.py <tree romfs> <Souls overlay romfs> <out romfs> <Id>`.
3. **Grey icon**: `tools/rest_icons.py <tree romfs> <mod romfs> <profile romfs> <Id>` (bottle stand-in, and
   unpacks into `work/grey/`). Then on Windows add `<Id>` to `SOULS` in `tools/grey_souls.py` and run
   `python D:\LongShot4.0\mods\Bryblee\tools\grey_souls.py` (plain `python`, not `-I`).
4. **Stand-in**: add `'<Id>':('<Actor>',None)` to `FORMS` in `tools/gen_forms.py`. If the creature holds its weapon
   in its right hand and should get a left-hand variant, also add it to `MIRROR`. Run it into a scratch romfs, then copy
   the pack and RSDB tables into `romfs/` and the profile.
5. **Weapon**: add `'<Id>':'<Actor>'` to `FORMS` in `tools/form_weapons.py` and run it (into a scratch copy first, see
   section 9).
6. **Behaviour**: write `FORMS.<Id>` in `src/transform.ts` (section 3). Use the three existing forms as models:
   Stalfos (sword and shield, combo, leap), Lizalfos (no shield, dodges, leap), Phantom Ganon (flier, charge, ranged ball).
7. **Sounds**: add the creature to `SOUNDS` in `tools/gen_form_sounds.py`, run
   `gen_form_sounds.py <game romfs> <mod folder> <profile mod folder>`, and add the group counts to `SFX` (and `STRIDE`
   for a walker) in `src/transform.ts`.
8. **Manifest**: add the new romfs files to `romfs-manifest.txt` (path, size, SHA-256).
9. **Version**: bump `mod.toml` `version`, the `vX loaded` log line in `src/main.ts`, the header of `src/transform.ts`,
   and add a README section.
10. **Install, type check, test** (section 8). Commit only after a major update, local only.

---

## 3. `FORMS.<Id>`: the behaviour (src/transform.ts)

`type Form` is documented line by line in the source. The fields:

| Field | Meaning | Notes |
|---|---|---|
| `puppets` | Stand-in actors, best first | `["Enemy_<Id>_BrybleeForm", <a fallback stand-in>]` |
| `accepted` | States stock Longshot's `play` takes on the stand-in | Probed (v0.4). With the name check open (Longshot local change in `animations.rs`), `extra` plays too |
| `extra` | The creature's own states beyond `accepted` | The first one tests whether the name check is open (logged once per form) |
| `roles` | States per role: `idle walk run turn air jump guard`, best first | The first that plays is used |
| `rates` | Slot speed for a role that borrows another's state | e.g. Lizalfos walk = its Run at 0.6 |
| `idleCycle` | States cycled while standing when its real idle does not play | `[state, frames]` |
| `attacks` / `fullAttacks` | Y presses, each the next. `full*` used when `extra` plays | See "Attacks" below |
| `ranged` / `fullRanged` | ZR while transformed | `fireAt`, `range`, `power`, `speed`, `chargeFrom`, `hold`, `alt` |
| `hurt` | Played when Link (under the creature) is hit | `[state, frames]` |
| `hops` | Its own `left` / `right` / `back` for ZL + A with the stick sideways or back | `air` steps, `land`, `angle` (DirectionAngle) |
| `track` | Turning on the spot while ZL holds an enemy | `{ state, angle }`, a side-walk or fly blend |
| `guardHold` | Its guard state frozen this many frames in while ZL is held | Stalfos 8 |
| `guardIdle` | After `guardHold`, this state loops instead of the frozen guard (its idle's weight shift); a blocked hit braces again | Stalfos `Wait` (v0.9.34) |
| `blocks` | It has a shield or a block | Without it, a hit Link blocks is taken as if he had no shield (`unblock`) |
| `gameWeapon` | Its stand-in carries the creature's weapon (`form_weapons.py`): the game makes the hits | Real blows: flinch, knockback, guard, effects |
| `blade` | The weapon's hit shape: `bone`, segment `a`-`b`, radius `r` | For the hit-box drawing and fallback hits |
| `reach`, `radius`, `power` | Fallback sweep (scripted hits) and damage in quarter hearts | |
| `jumps` | It has a jump of its own (X) | False: X is kept from Link |
| `walkSpeed` | Its walk speed (BSA/MovementParam), m/s | Its walk played at Link's speed over it |
| `float` | A flier: `lift` metres up, held over gaps up to `gap` metres | Phantom Ganon |
| `rangedLift` | Metres it rises through its ranged attack | |
| `view` | Camera field-of-view scale while in this form | Phantom Ganon is fixed at 1.8 in `viewOf` |

**Attacks** (`type Attack`):

- `steps`: `[state, frames]` with the clip's own lengths.
- `hits`: the `[from, to]` frames the weapon hurts. Use the baev `AtCollision` frames, offset by the steps before.
- `segments`: each hit window is a press of its own (Stalfos's three cuts).
- `lunge`: carried `distance` metres between `from` and `to` (a charge).
- `alt`: `[frame, metres]` height points (a flier's dive).
- `leap`: a jump attack at the marked enemy (`from`, `to`, `height`, `gap`, `min`, `max`, `none`, `reaim`). It becomes a lunge and an `alt` when it starts.

Shared machinery, nothing per Soul:

- Link is carried through attacks (`placedLift`, `bodyAt`) and the climb guard.
- The hit window (`inWindow`, `SWING_*`).
- Chaining (`CHAIN_GRACE`, `CANCEL_AFTER`).
- Hop handling (`hopTick`), lock-on (ZL, Navi's target), wall watch, footstep timing.
- The hit-box drawing (`SHOW_HITBOX` in `src/transform.ts`, a setting until v0.17.0).

A Soul with something unique, such as Phantom Ganon's energy ball (`BALL_TYPE`, `PG_BALL_KEYS`/`PG_BALL_LOOKS`,
`gameBall*`), needs its own code. Keep it keyed by the Soul.

---

## 4. Inputs while transformed (shared)

| Input | Does | Code |
|---|---|---|
| ZR (mask worn, a Soul chosen) | Transform. While transformed: the ranged attack, if any | `tick`, `start`, `fire` |
| Y | The next attack in `attacks` / `fullAttacks` | `beginAttack`, `attackTick` |
| X | Its jump (only if `jumps`) | the pad intercept keeps X from Link otherwise |
| ZL | Lock-on: faces the nearest enemy, or the game's lock-on target by Navi. Standing: `guard` role, or `track` while it turns | `pickTarget`, `naviTarget` |
| ZL + A, stick forward | Its leap attack, if one of its attacks has `leap` | `leapStick` |
| ZL + A, stick sideways or back | Its hop (`hops`) | `hopTick` |
| B | Back to Link | `end("B")` |
| D-pad up | The mask taken off for good | `end("D-pad up")` |

Link's own Y, B, X and A are kept from the game while transformed by `pad.intercept` in `padHold`. A new Soul needs
nothing here unless it adds a new kind of input.

---

## 5. Hits, blocking, the red flash and the two-heart limit (shared)

- **Damage taken** (`damaged` handler): a hit on Link while transformed counts toward `FORM_LIFE` (8 quarter hearts,
  two hearts) through `takeHit`. It plays `hurt`, the `hurt` sound and the red flash.
- **No block** (`blocks` unset): Link's shield block is undone. The learned damage of that enemy is taken from
  `PlayerStatus.Life` (`unblock`, default 4).
- **Red flash**: `flash()` starts it. `flashTick()` steps the game's own enemy curve (`FLASH_CURVE`, 12 frames)
  through `actors.tint` (Longshot patch 0004). That sets the damage-red strength on the stand-in's model colour
  component, components +0x260, the one every actor has. A new Soul's stand-in needs nothing; all three were confirmed.
  `FLASH_TEST = true` holds a full red for 45 frames, for checking a new one.
- **Worn out**: at 8, `end()` turns Link back and the Soul rests `REST_MS` (3 minutes):
  - `restUntil`; the tile icon becomes `Item_M034d9bfb_Grey<Id>` (`restIcon`, `items.setUsableIcon`, patch 0004);
  - the HUD (`src/restHud.tsx`) shows the grey icon and the m:ss left;
  - ZR will not transform into it until the rest ends.
- **Saves**: `restSave` stores the time left with the game save (`storage.save`, key `restLeft`), and `save.loaded`
  restores it. A save from before the rest has none.
- **Death**:
  - Link falling ends the form at once (`linkFell`, any mode), stopping its sounds and model.
  - Try Again clears all rests (`noteDeath`, `aliveAgain`).

Everything here is keyed by the Soul id. A new Soul only needs its grey icon files.

---

## 6. Sounds

- **The game's own sound links play nothing on the stand-ins**, so the mod plays the creature's sounds from WAVs:
  - `tools/gen_form_sounds.py` decodes the game's streams;
  - `SOUNDS[<Id>][<group>] = (<bank>, [<stream names>])` writes `sounds/<Id>/<group>_<n>.wav` to the mod and the profile;
  - `sounds/` is never committed.
- **`SFX[<Id>]`** in `src/transform.ts` must give each group's variant count, the same as the tool's list lengths.
  They are loaded when the form begins and released when it ends.
- **Groups the shared code plays when present**:

| Group | When |
|---|---|
| `appear` | The form begins |
| `fly` | Looped while a flier is the form |
| `step`, `run`, `rattle` | Footsteps by `STRIDE[<Id>]` (walk and run metres); `run` replaces `step` when running; `rattle` sometimes with a step |
| `attack` | An attack begins (a leap uses `leapvoice` if there is one) |
| `swing`, `swingbig` | Just before each hit window (`swingbig` for the last of three or more) |
| `jump`, `leap`, `land`, `slam` | Leaving and reaching the ground, in a jump or a leap (`leap`/`slam` if present) |
| `hop` | A hop |
| `guard` | Link blocked a hit (only for a form that `blocks`) |
| `hurt` | Link was hit |
| `charge`, `chargevoice`, `dash`, `dashend` | A lunge (charge) attack |
| `ballstart`, `ballcharge`, `throwvoice`, `shoot`, `ballloop`, `burst` | A ranged attack: charging, throwing, the flight, the hit |

- **Link's own sounds** (voice, steps, sword, shield) are routed "silent" while transformed (`linkSounds`, patch 0002;
  always, since v0.9.37). Nothing per Soul.

---

## 7. Longshot changes the mod needs

The patch files live in `longshot-patches/`, and are committed in the Longshot checkout on `bryblee-4.1-port`:

| Patch | Gives | Used for |
|---|---|---|
| 0001 | Local changes (play's name check, ZR reserved for a usable item...) | `extra` states, the Soul tile on ZR |
| 0002 | `audio.routeToPad(..., { mode: "silent" })` | Link silent while transformed |
| 0003 | `actors.emitEffect(actor, key)` | The creature's own effects (Phantom Ganon's ball) |
| 0004 | `actors.tint(actor, r, g, b)`, `items.setUsableIcon(item, icon)` | The red flash, the grey resting icon |

The mod reads 0004's functions through the module namespaces. If they are missing it logs once ("no ... (longshot-patches/0004)")
and goes on without them. Rebuild Longshot after any change to it (section 8).

---

## 8. Install, build, run, check

- **Install** every changed file to both the mod and the profile:
  - `cat` each file across, then check with `cmp`, or `diff -rq src` for the whole folder.
  - Type check in a staging copy: `tsc -p tsconfig.check.json` with a shim declaring `longshot` and `longshot/*`.
- **Mod-only change**:

```powershell
cd D:\LongShot4.0\Longshot
$env:LONGSHOT_PROFILE = "D:\LongShot4.0\profile"
cmd /c "mise run build -- game D:\LongShot4.0\build\clean-4.1.0\longshot-game.exe 2>&1" | Tee-Object D:\LongShot4.0\logs\run-latest.txt
```

- **Longshot change** (rebuild, then run):

```powershell
cd D:\LongShot4.0\Longshot
$nup = "D:\LongShot3.0\The Legend of Zelda Ocarina of Time [0400486024DEC000][v131072].nup"
cmd /c "mise run build -- dev build --game `"$nup`" --out D:\LongShot4.0\build\clean-4.1.0 2>&1" | Tee-Object D:\LongShot4.0\logs\build-latest.txt
$env:LONGSHOT_PROFILE = "D:\LongShot4.0\profile"
cmd /c "mise run build -- game D:\LongShot4.0\build\clean-4.1.0\longshot-game.exe 2>&1" | Tee-Object D:\LongShot4.0\logs\run-latest.txt
```

- **Logs** are UTF-16. From the VM use `iconv -f UTF-16LE -t UTF-8`; from PowerShell use `Select-String ... -Encoding Unicode`.
- **Useful lines**:

| Log line | Tells you |
|---|---|
| `bryblee: vX loaded` | Which mod version is running |
| `transformed into <Id> (<stand-in>...)` | The form began |
| `form <Id>: its own states play` / `only the states in Longshot's list play` | Whether `extra` plays |
| `slot 0 <state> (played)` | A role or attack state played |
| `took N from <enemy> (x of 8)` | A hit counted toward the limit |
| `its red flash begun` | The flash ran |
| `two hearts taken: <Id> rests three minutes` | The rest began |
| `Soul <Id>: grey icon` | The tile icon swapped |
| `sound <group>: ...` | A missing WAV |

- **Test a new Soul**:
  - every role (stand, walk, run, turn, jump), each attack and the leap;
  - hops, ZL tracking and guard;
  - a hit (flash, hurt, sound) and two hearts (rest, grey tile, HUD timer, ZR refused);
  - save and load mid-rest, and dying then Try Again (rests cleared);
  - B and D-pad up to turn back.

---

## 9. Gotchas

- **Game files never leave the PC or get committed**: `romfs/`, `sounds/`, `assets/`, `work/`, `types/`,
  `node_modules`, game-derived files, Longshot RE output. Function names and addresses in docs and patches are fine.
- **Protected 3.0 baselines** must not be touched without asking: `work\SP2.2A-Bryblee-Mask-Proof`,
  `work\SP2.2A-Bryblee-Mask-Proof-TestBuild`, `build\SP2.2A-Bryblee-Mask-Proof-Build`.
- **`gamefs.compress` writes temp files beside its output**, which the connected folders refuse to delete. Compress
  into a scratch folder in the VM home, then `cat` the result into `romfs/` and the profile.
- **Tool paths**: every tool now uses `~/mnt/LongShot3.0/New_Ivan_Build/work/Souls-staging/tools` for its `sys.path`
  (v0.10.0 fixed `gen_forms.py` and `usable_souls.py`).
- **Batches** (v0.10.0): `gen_forms.py <tree> <mod romfs> <out> [<id> ...]` makes only the ids given, and reads the
  RSDB tables from `<out>` when an earlier run wrote them there, so a batch adds to them. `form_weapons.py` takes
  `BRYBLEE_ONLY=<id>,<id>` and the scratch romfs as its mod romfs; a creature with no attack sensor unit is skipped,
  logged. `gen_form_sounds.py` takes `BRYBLEE_ONLY` too and prints the `SFX` lines.
- **`usable_souls.py`** reads the GameDataList from its second argument: give it the mod's own `romfs/`, which holds
  the current list and the 3.0 `Item_Soul_<id>` icons, not the 3.0 overlay (it would lose the Souls already made).
- **No number on the tile**: the Souls are made from the Boomerang, whose tile draws no count, so the rest time is on
  the HUD instead.
- **The stand-ins have no AI**: anything enemies do through their AI (the damage flash, light, reactions) the mod has
  to step itself. Before adding components to a stand-in, check whether the game already gives every actor the part
  (the v0.9.24 test added components that turned out not to matter). Components a stand-in should not get: AI,
  perception, targeting, life, drops.
- **Effects** (`actors.emitEffect`): an effect file may still be loading on the first frames. Emit again a little later
  (Phantom Ganon's ball uses `EMIT_AT = [3, 40]`).
- **Commit rules**:
  - only after major updates (animation tweaks and bug fixes alone are not committed);
  - local only;
  - the Longshot checkout's `mise.lock` change is the tool's own, not ours: leave it out;
  - its pre-commit hook does not run from the VM (CRLF), so commits made there are `--no-verify`.
- **Candidate Souls**: the 3.0 build's 24 Souls are listed in `src/main.ts` (`SET_A`, `SET_B`). Their 3.0 items and
  icons (`Item_Soul_<id>`) are the source `usable_souls.py` renames for a usable Soul.

---

## 10. Souls found in the world (v0.9.29 to v0.9.32), and what a new Soul needs for it

The Souls are no longer handed out at the start. Each form's creature drops its own Soul until Link has it, and the
mask decides what Quick Select shows. Everything below is shared code; a new Soul only needs the per-Soul entries listed
at the end of this section.

**Drops** (`src/drops.ts`):
- **Owning a Soul is `IsGet.<item>`** (`hasSoul`), never `items.held`: the count comes back when a save is loaded (v0.11.4).
  Give one only through `giveSoul`.
- When a creature in `DROPS` dies (matched by its actor file) and Link does not hold that Soul's usable item, the mod
  spawns the Soul pickup `Obj_Soul_<Id>` where it fell, 20 frames later. The 3.0 drop tables in the creatures' packs fired
  too (v0.11.4: put back to the game's own; never add a Soul to a creature's drop table). A drop of a Soul Link already has (or of a Soul with no form yet) is despawned as it appears
  (`actors.despawn`, permission `actors.remove`).
- A boss is listed in `BOSS_SOULS` and leaves none to find (v0.11.2): its Soul is owed at its death and put on Link as
  its bottle once he is back in play (`giveOwed`, v0.11.5), so it needs a pickup too (`tools/soul_pickups.py`). What is owed is kept with the save
  (`storage.save`, key `soulsOwed`). Ganondorf's and Ganon's are owed by the Great Fairy's gift of halved damage
  (`FAIRY_FLAG`, `FAIRY_SOULS`; her event is `Dm_FairyFountain_Courage`, placed in the GanonCastle map), not by a defeat.
- Picking up the pickup gives the 3.0 item `Item_Soul_<Id>` with the game's "got" message. A scan four times a second
  then grants the usable Soul `:Soul<Id>`. The game's remove takes none of a Boomerang-based item, so the 3.0 item is
  cleared by its flags instead (`clearOld`, v0.11.3), and Quick Select never lists it. The game plays its own "You got"
  scene for it each time (v0.11.5: `PlayGetEventManyTimes` in its `PouchContentParam`, `tools/soul_get_event.py`: run it
  after making a new pickup); if it shows none, the mod's own notice does.
- **Unlock every Soul** gives them all. To find one again, use a save from before it.

**Look**: `tools/soul_bottles.py` makes the pickup and the got-item model the game's bottled Poe (`Item_Bottle_Poe`:
model, colour animation, animations, effect link). It does this in both packs and in their `RSDB/ActorInfo` rows,
because the rows keep the model too.

**Quick Select by the mask** (`src/main.ts`, Longshot patch 0005):
- Mask worn: `items.setSelectorOnly(true)`, so only registered usable items, the Souls, are listed.
- Mask off: every Soul is hidden with `items.setSelectorShown(:Soul<Id>, false)`.
- Quick Select opens only with two items or more. So with the mask on and no Soul on ZR, the mod puts the last chosen
  Soul (else the first held) on ZR with `items.selectUsable`, and takes it off with `selectUsable("")` when the mask
  comes off, so ZR uses Link's own item again.
- The patch's sites are at Quick Select's own question whether each item goes in: `f_80a8e0d0` +0x114/+0x118 and the
  recent sort's +0xbe8/+0xbec, the same places the 3.0 build filtered. The log line "Quick Select asked about ..."
  names each item it asked about, with the answer.

**A creature lifts nothing and opens no chest** (`grabWatch` in `src/transform.ts`): while anything liftable lies free
within 1.8 m (`ActorInfo.lift === "free"`), or a treasure box (`Obj_*TBox_A_*`) is within 2.6 m, A is kept from the game
and the action ring shows nothing: `showActionPrompt("none", "Empty")`, Longshot patch 0006 (v0.9.33). This applies to
every form.

**What a new Soul needs for all of this**:
1. Add its creature's actor files to `DROPS` in `src/drops.ts`, every placed kind (`_Weak`, `_MiddleBoss_`... but not
   `_Dictionary`). A boss goes in `BOSS_SOULS` instead.
2. Check that `Obj_Soul_<Id>` and `Item_Soul_<Id>` exist in `romfs/`; the 3.0 work made all 24. Then run
   `tools/soul_bottles.py <tree romfs> <mod romfs> <profile romfs> <Id>` so it drops as a bottle, and update
   `romfs-manifest.txt`.
3. Nothing else: Quick Select, ZR, the take-away test, the pickup and its conversion all go by `USABLE_SOULS`.

**Status at v0.9.32**: tested with the Stalfos (drop, pickup, bottle, Quick Select, ZR by the mask, no pots or
chests). Not yet run: the Lizalfos drop (`Enemy_MiddleBoss_Lizalfos` in Dodongo's Cavern, `Enemy_Lizalfos`), Phantom
Ganon's owed Soul (that his `died` fires, and where his Soul appears after the defeat cutscene), and the hidden ring
(patch 0006). Patches 0005 and 0006 are uncommitted in the Longshot checkout (their files are in `longshot-patches/`),
and `longshot-files/` does not have them yet: copy their files there at the next commit.

---

## 11. The rules every Soul follows (R1 to R20), and which creatures get one

Agreed on 2026-12-16 before building more Souls. "Per Soul" marks a rule that needs the creature's own data; the rest is
shared code a new Soul gets for free. Check a new Soul against every rule before calling it done.

**A. Getting and using a Soul**
- **R1 Finding**: each creature drops its Soul, a bottle with a soul in it, until Link has it; only a boss's is given
  straight to him, after its defeat, and Ganondorf's and Ganon's by the Great Fairy near Ganon's castle (v0.11.2). *Per Soul*: `DROPS` / `BOSS_SOULS` (section 10).
- **R2 Quick Select**: mask on, only Souls listed and one put on ZR; mask off, only Link's items.
- **R3 Transforming**: mask on, a Soul on ZR, ZR. Back to Link on B, mask off, another Soul, a map change, or death.
- **R4 Limit**: two hearts per form, then Link is turned back and the Soul rests three minutes (grey icon, HUD timer,
  kept in the save, cleared by Try Again).

**B. Looking and sounding like the creature**
- **R5 Body**: its own model; Link and his gear hidden; Link silent.
- **R6 Animations**: its own idle, walk, run, turn, jump and fall, at its own walk speed; an idle cycle when its idle
  cannot play. *Per Soul.*
- **R7 Sounds**: its own steps, voice, swings, hits, hurt. *Per Soul.*
- **R8 Effects**: its own effects, if it has any. *Per Soul.*

**C. Fighting**
- **R9 Attacks**: Y plays its attacks in turn, hits on the game's own frames, its real weapon (real blows). *Per Soul.*
- **R10 Leap**: ZL + A, stick forward: its jump attack, if it has one. *Per Soul.*
- **R11 Ranged**: ZR while transformed: its ranged attack, if it has one. *Per Soul.*
- **R12 Dodges**: ZL + A, stick sideways or back: its own side-step or back-step. *Per Soul.*
- **R13 Getting hit**: it flashes red as the game's enemies do, and plays its hurt animation.
- **R14 Blocking**: only a creature with a shield or a parry blocks (`blocks`); for any other, a hit Link blocks lands
  anyway. *Per Soul.*

**D. ZL**
- **R15 Lock-on**: only an enemy in front (within 60 degrees), within 12 m, and in sight (a ray against the world's
  collision); none: it keeps its facing.
- **R16 Holding ZL**: an idle animation always plays. A creature with a shield raises it, then shifts its weight foot
  to foot (`guardHold`, `guardIdle`); one without turns on the spot with its side-step (`track`). *Per Soul.*

**E. Moving through the world**
- **R17 Camera**: a flier (`float`: drawn up, Link held over gaps) **or a large creature** gets a wider view (`view`,
  e.g. Phantom Ganon 1.8). Large: Great Moblin, Iron Knuckle, King Dodongo, Ganon, and any creature whose head leaves
  the picture. *Per Soul.*
- **R18 Climbing and walls**: a creature never climbs; the stick is kept from walls.
- **R19 No objects**: it lifts nothing and opens no chest; the action ring is hidden by them; game messages go through.

**F. Dying**
- **R20 Death**: if Link dies as a creature, its model and sounds go at once and the game's death plays.

**Which creatures get a Soul.** Not built: creatures fixed to one spot that cannot move (a Deku Baba, for one), and
the Business Scrub (it only stands and shoots, as the Deku Scrub does: the Deku Scrub's Soul covers it). The 3.0 list
of 24 (`SET_A`, `SET_B` in `src/main.ts`) still names the Business Scrub; its drop is taken away as any Soul without a
form. Left out for now, to come back to later: those that only grab (Gibdo, ReDead, Dead Hand).

**Models (checked v0.9.36).** Every Soul's pickup (`Obj_Soul_<id>`) and got-item model (`Item_Soul_<id>`) is the
bottled soul; until v0.9.36, 20 of them still dropped as the 3.0 placeholder, the Deku Nut. The pouch actors
(`Pouch_Soul_<id>`) and the 3.0 Soul bodies (`romfs/Model/Player_Child_Soul_<id>`, unused by 4.1) each use their own
creature's model. A form's body is its stand-in (`Enemy_<id>_BrybleeForm`, `tools/gen_forms.py`), which takes the
creature's own `ModelInfoRef`.

**Settings (v0.17.0).** Two: **Transformation damage** and **Unlock every Soul** (every Soul with a form). Those for testing are
gone; what two of them did is still in the code: `SHOW_HITBOX` draws where a swing hits, and `studyTick(actor)` logs a real
enemy's animations (both in `src/transform.ts`; call the second from `src/main.ts` while a new Soul is made).

---

## 12. The v0.10.0 Souls: status and what to test

Built on 2026-12-16 from the game files alone, while the user was away; nothing of it has run in the game yet.

**How each was made.** `gen_forms.py` (stand-in), `form_weapons.py` (weapon, where the creature has an attack sensor
unit), `usable_souls.py` (item, icons), `rest_icons.py` (grey placeholder), `gen_form_sounds.py` `PATTERNS` (sounds),
`soul_bottles.py` (the bottle, already done for all of them in v0.9.36). The states are each graph's AS commands;
the frame counts its clips' lengths; the hit windows its baev `AtCollision` frames where one matched the clip, else a
guess. The tools that read them: `survey.py` / `survey_all.py` in the VM home (a state list, clip lengths and
AtCollision frames per creature; not in the repo: they print game data).

| Soul | Actor(s) that drop it | Weapon | Blocks | Camera (R17) | Flier | Notes |
|---|---|---|---|---|---|---|
| Moblin | Enemy_Moblin | game | no | 1.3 | | spear thrust (Discover), charge |
| ~~Great Moblin~~ | (taken out in v0.10.3: it does not walk) | | | | | `RETIRED_SOULS` takes it from a save |
| Dinolfos | Enemy_Dinolfos | game | no | | | slash, step rush, leap; Lizalfos-like dodges; no land sound |
| Skull Kid | Enemy_SkullKid | script | no | | | attacks guessed (no AtCollision in its graph) |
| Wolfos | Enemy_Wolfos, _White | game | yes (Guard) | | | claw, pounce (guess) |
| ~~Dark Link~~ | Enemy_MiddleBoss_DarkLink | | | | | retired in v0.10.18 (the user's choice): a stand-in in Link's pose had no sword or shield, took Link's hits, floated under ZL |
| Gerudo Thief | Enemy_MiddleBoss_GerudoThief (_02 to _04) | script | yes (Guard) | | | double cut, cut, spin |
| Iron Knuckle | Enemy_IronKnuckle_Silver / Black / White, Nabooru | script | no | 1.4 | | its pack's sensor is its body only |
| Kotake | boss: owed | script | no | 1.6 | yes | beam as a sweep in front; her ice shot not yet |
| Twinrova | boss: owed | script | no | 1.8 | yes | blasts as sweeps, rush |
| Ganondorf | boss: owed | script | yes (Parry) | 1.6 | yes | ZR: the light ball (Phantom Ganon's ball); dives |
| Ganon | boss: owed (both halves) | script | no | 2.2 | | blades, sweep, rush, jump attack (guess) |
| Stalchild | Enemy_Stalchild, _Big | game | no | | | one swipe |
| King Dodongo | boss: owed | script | no | 2.2 | | fire as a sweep in front, roll |
| Dodongo | Enemy_Dodongo | script | no | 1.3 | | fire as a sweep, tail spin |
| Tektite | Enemy_Tektite_Red, _Blue | game | no | | | leap; ZR its other colour (tektite_blue.py), blue skates on water |

**To test, each Soul** (grant them with **Unlock every Soul**):

1. ZR with the mask: the form appears with its own model, Link hidden and silent (R5). Log: `transformed into <id>`,
   then `its own states play`.
2. Standing: its idle plays (R6). Walking and running: its walk and run, footsteps (R7). Stand still with ZL: an idle
   still plays (R16).
3. Y: each attack in turn; the hit lands on an enemy (R9). For a `game` weapon, watch the log: if no blow lands,
   set `gameWeapon: false` in its `FORMS` entry (the script's hits then).
4. ZL + A with the stick forward (where it has a leap), sideways and back (where it has hops) (R10, R12).
5. Get hit: red flash and its hurt state (R13). Block with ZL: only Wolfos, Dark Link, Gerudo Thief and Ganondorf
   block (R14).
6. The camera: wider for the large ones and the fliers (R17).
7. Kill one of the creature in the world (with Link not owning its Soul): it drops the bottled Soul (R1).
8. Anything wrong: turn on `studyTick` with that creature, and send the log: the frames and
   states are corrected from it.

**Not yet**: Kotake's, Twinrova's and King Dodongo's ranged attacks (each needs its own shot, not Phantom Ganon's
ball); the grey icons (run `tools/grey_souls.py` on Windows: the sixteen are in its `SOULS`).

---

## 13. Group 2: the smaller enemies (built in v0.12.0)

Listed in `GROUP2_SOULS` (`src/souls.ts`). Built from the game files alone, none seen in play yet: test each, and correct
its frames, speeds and camera by what the game shows. "Weapon": armed by `form_weapons.py` (its graph has AtCollision
events in its attack); the others' own blow is their AI's, so the script hits.

| Soul | Actor | Size w x h x l (m) | Speed | Attack sensor in its pack | Started from | Main states | Watch for |
|---|---|---|---|---|---|---|---|
| Keese | Enemy_Keese | 0.4 x 0.3 x 0.6 | 1.8 / 6 | yes | Kotake | Wait_Flap, Glide, Attack_Start/Loop/End | tiny: camera close, small reach; fire and ice kinds share its graph |
| Gohma Larva | Enemy_Gohma_Larva | 1.4 x 1.7 x 0.8 | 3 / 8.8 | yes | Stalchild | Wait, Walk, Run, Turn, PreAttack_*, Attack_Start/Loop | its attack is a pounce |
| Baby Dodongo | Enemy_BabyDodongo | 0.9 x 0.7 x 2 | 3 / 8.4 | yes | Dodongo | Wait, Walk, AttackSign, Attack, Dive | not FORMS.Dodongo (Enemy_Dodongo, the small one already made, once called "baby Dodongo"): never reuse its id or files |
| Torch Slug | Enemy_TorchSlug | 0.7 x 0.5 x 1.4 | 3 / 2 | yes | Dodongo | Wait, Walk, Run, AttackRushSt/Lp, AttackRushJump* | its fire is material states (MtBodyIgnited*) |
| Freezard | Enemy_Freezard | 1.2 x 2 x 1.1 | 6 / 6 | yes | Dodongo | Wait, Run, Turn, Attack | ice breath: a stream, with `iceHold` |
| Floormaster | Enemy_Floormaster | 1.4 x 1.6 x 1.8 | 1 / 3.5 | yes | Stalchild | Battle_Wait, Battle_Walk, Attack_Start/Loop/End | its lunge only: its grab is left out |
| Guay | Enemy_Guay | 1 x 0.6 x 1.1 | 3 / 4.5 | yes | Kotake | Wait, Walk, Run, Attack_Start/Loop/End | |
| Poe | Enemy_Poe | 1.9 x 1.4 x 1.8 | 1.4 / 3.5 | yes | Phantom Ganon | Wait, Walk, BackWalk, Attack, Disappear | |
| Biri | Enemy_Biri | 0.6 x 1 x 0.6 | 0.3 / 1 | yes | Kotake | Walk, Attack | shock; no Wait state; very slow |
| Peahat | Enemy_Peahat | 4.8 x 7.6 x 4.9 | 4 (PeahatParam) | yes | Twinrova | GroundWait, TakeOff, Fly, FlyAir, LandSt | not small: camera further back |
| Leever | Enemy_Leever | 1.4 x 1.8 x 1.4 | 3 / 6.5 | no | Stalchild | Wait, Run, Attack, Disappear, Appear | burrows: needs a rule |
| Stinger | Enemy_Stinger | 1.4 x 1 x 1.2 | 1 / 8.4 | yes | Stalchild | Wait, Walk, Attack_Flip, Attack_Assault, Dig | burrows and swims: needs a rule |

**How they hit and what is a guess**

| Soul | Blow | Test first |
|---|---|---|
| Keese | script | swoop height (0.4 m), camera (0.6x) |
| Gohma Larva | weapon (Body, Head), backup | the pounce lands on its mark |
| Baby Dodongo | weapon (Body), backup; burrow by script | its pace (0.55x is a guess), nothing seen while it is under |
| Torch Slug | weapon (Body), backup | its flames (slots 1 and 2, `aura` Fire), its pace (0.6x is a guess) |
| Freezard | script | the breath is seen from its mouth; the enemies freeze |
| Floormaster | weapon (Body), backup | its fist's flight (8 m is a guess) |
| Guay | weapon (Body), backup | both swoops reach the ground's enemies |
| Poe | weapon (Punch_R, the lantern), backup | it comes back behind its mark; its turn as it does |
| Biri | script, all round 1.7 m | its shock's effect; its pace (0.45x is a guess) |
| Peahat | script, all round 3.6 m | the drill turns (slot 2), the larva flies, the camera (2.4x) |
| Leever | script | it is hidden from Disappear's end to Appear |
| Stinger | script | its dig sinks it (`sink`), its flip's frames (a guess) |

**New on an attack** (v0.12.0): `gone` [from, to] (not drawn, Link untouchable: a burrow, a vanish), `element` (ice freezes
what the script hits, fire lights what it passes), `scriptBackup` (the script's hit where the game's own did not land in six
frames), `sounds` ([frame, group]). On a form: `aura` (effect keys asked again and again). On a ranged attack: `shotState`
(the state a thrown creature plays). A `leap` keeps an attack's own `alt` (a flier's heights). A burrow is a `leap` of height 0
with `gone`, on `zrAttack`.

**Effects made at a place** (v0.12.0): `tools/gen_light_fx.py` makes one with no model and no body (54 kB, against 390 kB for
those of `gen_twinrova_balls.py`), which the mod cannot move. `SPARE` in transform.ts names the light one to make when the
game refuses a heavy one: seen as adult Link by Ganon's castle.

**A graph's slots** are in its .asb in their order (offset 0x5c, names in its string pool): the Torch Slug's Main, Material,
MaterialEye; the Freezard's Main, Material, Damage, Eye; the Peahat's Body, Leaf, Tail. Ganon's are Upper, Lower, Tail,
Visibility, ThirdEye, Arm: `FORMS.Ganon.layers` plays Visibility_Default on 2 and Arm_Wait on 3, which should be 3 and 5 (the
run's log shows both slots empty). Left as it is: he looks right as he is played.

**Known, left as it is**: a sweep with no blade of a group 1 form hits each enemy twice as it opens (Ganondorf's pound 8 and
8): its damage was set by play with that. Group 2's hit once.

**Left out** (the user's choice, v0.11.1): anything that stays still: **Octorok**, **Beamos**, **Skulltula**, **Bari** (no
walk of its own: it moves only through its spin); only grab: **Like Like**, **Wallmaster**; and **Armos**, **Bubble**,
**Anubis**, **Shabom**, **Tailpasaran**, **Shell Blade**, **Skullwalltula**, **Spike**.

**Pickups** (v0.11.2): made for all 12, with `tools/soul_pickups.py` (`Obj_Soul_<Id>`, `Item_Soul_<Id>`, `Pouch_Soul_<Id>`),
and their creatures are in `DROPS`; nothing more to do for them. Their usable items' ownership and
icons are made too (v0.12.0, `usable_souls.py` and `rest_icons.py`).

**Group 3** (built in v0.14.0, section 20: Gohma and Volvagia; the user left out Morpha and Barinade, and took Bongo Bongo out again). Given, never dropped: a
line each in `BOSS_SOULS`, and a pickup each for the scene.

**Limits checked in Longshot**: 64 registered usable items of all mods (`CAP`, game-core `equipment.rs`): group 1 and
group 2 make 30. 64 options in a setting: the study list has 35.

## 14. Effects that end, things carried, and the rest of v0.13.0

**An effect that must end.** `actors.emitEffect` gives no handle, and a looping effect goes on for as long as the actor it
was asked on is there. A group 2 form's attack `fx` are asked on a hidden copy of the creature (its stand-in with no weapon),
which follows it and plays what it plays; the copy is removed at the entry's `until`, at the attack's end, on a flinch and as
`gone` begins, and another is made at once. `auraCopy` puts a form's `aura` on it too (the Poe's glow, off while it is gone).
In the log: "its effect copy made", "on its copy, frame N". "its copy was not ready" means it was asked for too soon after the last.

**On a form**

| Field | What it does |
|---|---|
| `float.fly` | free flight: `speed`, `rise` (m/s), `top` (m over the take-off) |
| `animRate`, `flap` | every state's pace; a walk paced by speed times `per` |
| `noGuard` | ZL kept from the game (no shield), the form's own lock-on kept |
| `mates` | actors held on its bones (`actors.attach`), `hideAt` an attack frame |
| `burns` | what it walks into is hurt and set on fire |
| `whirl`, `use` | the spin and its touch; seconds of use, then seconds of rest |
| `shock` | an enemy with metal that hits it is hurt and held (`METAL`, by name) |
| `bomb` | X: a real `Item_Bomb` lit by `actors.light` (it went off 303 frames later), the rest after |

On an attack: `beam` (hits along the aim), `until` on an `fx` entry.

**`tools/gen_mates.py`** makes what they carry. `Bryblee_PoeLantern`: the cutscene lantern (`Npc_Equipment_018`) without its
behaviour and bodies; its row's `IsAppearWithGlassTruth` taken out (with it, it shows through the Lens of Truth only).
`Bryblee_SlugFlame`: `Dodongo_Bullet_Fire` without its shot and attack: a burning body of the game's fire rules, in a capsule
as high as a torch's. Link's own rules say he cannot burn, but his **wooden shield can**: the flame is held 1 m ahead of him.

**Test first**: that a torch lights from the slug; that the bomb goes off and breaks a rock (the log says how long after the
press, or that the mod's own blast took its place); that Link is where the Keese was on B; the lantern's place in the hand.

## 15. What the second test taught (v0.13.1)

- **A form with an effect copy carries no weapon.** The copy has a body, and the stand-in's weapon hits it: sparks on the
  creature itself. `puppets` names the plain twin (`...FormP`) alone, and the script hits.
- **An effect link starts effects by itself**: its action table names states (slot `AS[0]`) and what each starts (the
  Leever's Run starts Run_Trail, its sand, for as long as it plays). To be rid of one, play a state that is not in that table.
- **A bomb's fuse is seen** though the bomb is hidden: `BOOM_UP` keeps it under the ground until just before it goes off.
- `float.fly` flies from the start (`air.low` over the ground); `diveAim` turns its lunge at an enemy, down and back.
- New fields: `idleRate`; `water` ("own": may swim, "touch": any water turns it back; none: where Link swims);
  `swarm` on an attack (small creatures that chase).
- `stickSign` starts at -1 (the stick's right is -x of the way the camera faces); a form that walks still learns it.

## 16. Long flights, and an effect link of its own (v0.13.2)

- **After the game moves Link** (a respawn, a door), `movedByGame` starts the flight or float again from where he is.
- `float.fly` with `rise: 0`: it keeps its height over gaps and cannot rise (the Peahat).
- **`fxActor`**: an actor with the creature's effect link and model, no graph and no body, hidden and held on the stand-in's
  Root. Only the keys asked on it show, and they end with it. For a creature whose first state (`Wait`) starts a lasting effect
  (the Leever's Appearance_Sign); its stand-in (`...FormQ`) has no effect link. `trail`: keys shown while it moves.
  Both are made by `tools/gen_mates.py`.
- **An enemy just hurt takes no hit**: blows from several small creatures must be spaced (`bitten`, 32 frames).
- `seized`: Link's state `Paralysis`, or a blow owned by a ReDead or a Gibdo, ends the form with no rest.

## 17. When the game takes Link for fallen (v0.13.3)

Read in the game's own code (4.1's data, the 1.x program): each frame Link is in the "abyss" when one of these holds:

- an area box says so (logic `Gimmick_AreaContact_FallDown*`; the Ganon's Castle one reaches up to y 53, its ground is at 85);
- he touches ground of an abyss kind, or is under water too long;
- **no voxel of the map's volume data is under him and the nearest is 8 m away or more, level.** That search is
  `IsSearchAroundVoxel` in Player.game__component__WorldInfoParam; `patches/Player/long-flight.json` sets it false.

`InvalidFallTime` (4.0) counts down one a frame: the frames after a ledge before his Fall state begins. Leave it alone.

- **A hold's damage has no owner and no source.** `holder` reads the ReDead's or Gibdo's slot 0: Attack_Start (it reaches),
  Attack_Loop (it is on him), Attack_Fail, Attack_End.
- **Fire on an enemy**: its own effect key `Chemical_Fire`. It cannot be put out, so what burns with it burns to its end.
- `paceMax`: the fastest a walk is played.

## 18. The save table (v0.13.4)

After anything is added to `GameDataList` (a Soul's StockNum, IsGet and Struct684 entries), its MetaData must follow, or saves
break: `tools/save_table.py`, which `usable_souls.py` and `soul_pickups.py` call.

- A save: 32 bytes (its third word: where the table ends), the table, the data. The table is 8 bytes for each saved entry,
  8 for each of 33 kinds, 8 for the 64-bit keys: `SaveDataOffsetPos[file] = 40 + 8 * (entries + 33)`; the game's own numbers
  are exactly that. `SaveDataSize[file]`, `AllDataSaveOffset` and `AllDataSaveSize` grow by as much.
- The game writes the data from that number on, and reads the table up to the one in the file.
- The crash: `SeqExecuteBancBasedResourceMgrRequestLoadCurrentScene`, null + 0x150, x2 = 0x1d6189da (the map's entry).

## 19. Effects that loop, things that break, a light arrow's blow (v0.13.7)

- An effect link's keys, which end by themselves: a key that a state starts (the user's action slots `AS[0]`, `Skl[0]`) ends
  with it or is played once, and need not be asked. The others are the creature's AI's (Ganondorf's 闇の波動 and 闇の波動_予兆):
  asked with `emitEffect` they may loop until their actor is gone. Give such a form `fxCopy: true` and its `fx` an `until`.
- What has a life of its own among the game's objects takes `actor.damage`: Pot 1, Plant_Grass 1, LiftRock 1, BrokenBox 5,
  WallCrack 6, the cores (`Obj_InsideGanonCastle_Core_*`) 1. Switches struck by a blow (`SwitchHit`: `Obj_EyeSwitch_*`,
  `Obj_SwitchHit_*`) have none to lose: they read the blow itself, so only a real one (an AS AtCollision on a sensor) works.
- `Bryblee_LightHit` is one that follows what the mod moves: a stand-in with one attack sensor on through a looping state, its
  AttackParam's DamageType, DamageAttributres, DamageElements changed (names are Murmur3 hashes: `gamefs.mm3('Light')`).
- What breaks something that starts a cutscene must turn the form back before it breaks (`looseStart`): in a cutscene
  `setVisible` is refused, and `camera.override` stays over the cutscene's own camera until it is released (v0.13.8).
- What must never be lost belongs in the game's own data (`IsGet.<item>`), not in `storage.save`: that is written with the copy
  of the game's last save request, which a manual save may not have renewed (v0.13.9).

## 20. Group 3: very large creatures, and one made of three (v0.14.0)

Gohma, Bongo Bongo and Volvagia. Everything here is read from the game files; what a run must confirm is marked (?).

**Size.** An actor is drawn at another size by `DebugModelScale {X,Y,Z}` in its ModelInfo component and its `ActorInfo` row
(the game's own dogs 0.85, boulders 0.8). `gen_forms.py` `SCALE` sets it (Bongo Bongo's body and hands had 0.35 in v0.14.0). Longshot has
no call for it. Clip positions are times that size too: his head is 6.9 m up in his clips, 2.4 m here.

**What shows of a model.** Volvagia's model has her mask, her bare face, her skeleton and her breath body all in it, shown and
hidden by bone visibility clips on slots 1 and 2 of her graph: `layers: [[1, "MaskOn"], [2, "Body"]]` (?). A model with bones
named `..._GP` needs this: `nupx.anim.parse_vis_anims` lists the clips.

**A long body** (`tail`): her bend is the game's TailBone physics, which a stand-in has not. `tailTick` keeps a point for each
of her 17 tail bones, each 1.45 m behind the last (a rope pulled along), and turns each bone from the one before with one
`setPose` a frame (at most 64 bones an actor), on top of the clip. Bone axes along her tail: X back, Y down, Z right; up her
neck: X ahead, Y down, Z left; Skl_Root as the actor's. Checked against the model's own skeleton: within the clip's sway (1 to
4 m at the tip).

**Clips that begin in a turn.** FireAttackLoop and FireAttackShortEnd begin curled out of FlyTurn and are straight from their
45th frame: played at 16 times their pace for three frames, faded in over 14 (`blendIn`), then at their own.

**Hands of its own** (Bongo Bongo's, v0.14.0 only: the code is in `romfs-backup/v0.14.1/src`): two more stand-ins put beside the form each frame, each with its states and its
path through an attack: side, up, and the way to the mark (0 at home, 1 at it). Hits are taken from where the hand is. The
hands' clips move their Skl_Root a lot (the punch draws back 14 m); only what is left at the clip's end is added to the path.
ClapSt and ClapToLp swing both hands to the same side in the data (the game turns the right one), so they are not used.

**Eggs and larvae** (`brood`): the egg's own graph (Bounce, Spawn, Die), then the larva's stand-in without a weapon
(`Enemy_GohmaLarva_BrybleeFormP`) walking by rays: one down ahead of it (the floor, a ledge), one ahead (a wall).

**A stand-in's own plays**: each extra stand-in is in the `setAnimationRules` list too (`broodKeys`), else its own
behaviour plays Wait over the mod's states.

**Tools**: `soul_pickups.py` now works from an untouched game; `grey_icons.py` makes the grey icons here (no Windows step);
`byml5.py` (needed by `form_cloth.py`) is in `tools/` now; Volvagia has her cloth (brows and whiskers), Bongo Bongo not (his is
made for his full size).

**Room left in the size table**: GameDataList is 1,483,220 bytes and its entry in ResourceSizeTable 1,483,776 (the game keeps
about 300 more than the file). The next Soul needs that entry raised.

**What the first test taught (v0.14.1)**

- **A graph may keep some bones on a slot of its own.** Gohma's has Body, GuardArm (Arm_1_L, Arm_1_R), Eyelids and
  MaterialAnim. A slot with nothing on it leaves its bones in the model's rest pose, whatever the body's clip says. The slots'
  names and first bones are the last strings of `AS/<creature>.root.asb`; play the body's states on them too (`bodySlots`).
- **An effect is drawn only while the model it is asked on is shown**, unless its asset says `ModelDispLinkOff` (the Keese's
  Attack does; Volvagia's RootFlamethrower_Air, Burn_Hair_Tail and Gohma's Attack do not). So those cannot be asked on the hidden
  effect copy. `ELink2/elink2...belnk` has it: a key's children are the entries whose parent index is the key's own, each
  with its asset's parameters (AssetName, RuntimeAssetName, Bone, ModelDispLinkOff...), in the order the define table names.
- **A boss's breath may be an actor** shot from its mouth: look for `<creature>_FireBreath` and the like in `Pack/Actor`.
  `gen_twinrova_balls.py` makes one the mod can fly (`jet`); its mouth is found by holding one shot on the bone and reading
  its place back.

**What the second test taught (v0.14.2)**

- **Seconds of a clip cannot be skipped**: a pace of 16 for three frames did not get past the first 45 of FireAttackLoop. A clip
  that begins in a turn is better not played: hold the bones that matter as it has them (`tail.breath`: `set`, eased in from
  what `actors.pose` reads, which is the clip's own pose, not the mod's) over a clip that goes round.
- **A stand-in with no animation graph is not made** as adult Link (Bryblee_VolvagiaFire of v0.14.1, Bryblee_GanondorfShockwave):
  "was not made (the game gave it up)". Start from an actor that is made (Bryblee_TwinrovaFire) and change its effect link.
  A type refused once is not asked again until the next change (`refusedFx`).
- **A flier over stairs**: `fly.hover`. **A guard that is one still pose**: `slotAs`, on the slots that need it only.

**What v1.0.4 to v1.0.7 needed**

- **A new Soul's icon**: add its creature to `B` and its framing to `faces.py` in `tools/soul_icons`, and run `soul_icons.py`.
- **A new big creature** gets a line in `ROOM` (transform.ts): from about 5 m, its width with some room round it, and its height.
- **A new stand-in** must be named in the scenes' lists, or it stands about in them: run `tools/gen_scenes.py`.
- **The game's "You got" scene** is the event GetPouchContent: once an item (its flag `HavePlayedGetEvent.<item>`), or each time
  where its PouchContentParam says PlayGetEventManyTimes (heart pieces, keys, masks, shields, Souls).
- **What people can play**: 304 of 379 `Npc_` actors have Stagger, Act_Surprise_Wait and Crouch. The game's own play of the
  body comes back at the next update, so a rule must keep it out (sixteen rules in all, shared with the stand-in).
