# Bryblee handoff: adding a Soul (v0.9.28)

How a Soul (a transformation) is put together in Bryblee, and what a new one needs, so that it gets everything the
current three have: Stalfos, Lizalfos and Phantom Ganon. That covers the Quick Select tile and icons, the stand-in,
animations, inputs, the game's own weapon hits, sounds, the red flash, the two-heart limit with its five-minute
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
   - Clip lengths: `Enemy_<creature>_Animation.anim.bfres`.
   - Hit frames: `AnimationEvent/AsNode/<graph>.baev`, the `AtCollision` events.
   - Weapon shape: `Phive/ShapeParam/<Actor>_Atk_*` and the bone its `RigidBodyControllerSensorParam` names.
   - Sounds: `Sound/Resource/Stream/*.bwav` (`SE_<Actor>_*`).
   - The `study` setting (mod.toml, `src/main.ts` `studyTick`) logs a real one's states, frames and heights in play. Add the actor to its list.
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
- The hit-box drawing (setting `showHitbox`).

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
- **Worn out**: at 8, `end()` turns Link back and the Soul rests `REST_MS` (5 minutes):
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
| `two hearts taken: <Id> rests five minutes` | The rest began |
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
- When a creature in `DROPS` dies (matched by its actor file) and Link does not hold that Soul's usable item, the mod
  spawns the Soul pickup `Obj_Soul_<Id>` where it fell, 20 frames later. The game's own 3.0 drop tables never fired in
  Longshot 4.1. A drop of a Soul Link already has (or of a Soul with no form yet) is despawned as it appears
  (`actors.despawn`, permission `actors.remove`).
- A boss whose drop has no Soul is listed in `BOSS_SOULS`. Its Soul is owed at its death, placed before Link once he is
  back in play, and placed again until he picks it up. What is owed is kept with the save (`storage.save`, key `soulsOwed`).
- Picking up the pickup gives the 3.0 item `Item_Soul_<Id>` with the game's "got" message. A scan four times a second
  then grants the usable Soul `:Soul<Id>`. The 3.0 item cannot be taken back: the game's remove takes none of a
  Boomerang-based item, so the mod asks once and leaves it, and it is listed nowhere.
- Test settings: **Every usable Soul at once (test)** gives them all. **Take the usable Souls away (test)** sets the
  game's ownership flags `IsGet.<item>` and `PouchData.<item>.StockNum` to 0, because `items.remove` takes none. Turn it
  off afterwards.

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
- **R1 Finding**: each creature drops its Soul, a bottle with a soul in it, until Link has it; a boss leaves it before
  Link after its defeat. *Per Soul*: `DROPS` / `BOSS_SOULS` (section 10).
- **R2 Quick Select**: mask on, only Souls listed and one put on ZR; mask off, only Link's items.
- **R3 Transforming**: mask on, a Soul on ZR, ZR. Back to Link on B, mask off, another Soul, a map change, or death.
- **R4 Limit**: two hearts per form, then Link is turned back and the Soul rests five minutes (grey icon, HUD timer,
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

**Settings (v0.9.37).** Only the test and study settings are left: **Every usable Soul at once (test)** (every Soul
with a form), **Take the usable Souls away (test)**, **Show the hit areas (test)**, and **Study a real enemy's
animations** (add a new creature to its list, `src/main.ts` `studyTick`, when building its Soul). Made permanent and
removed: the energy ball's kind and look, Link silenced, the forms' own sounds, the weapon hit thickness (+0.3 m), the
state log, the 3.0 Test Souls grant (Set A / Set B / All) and its Remove the 3.0-style Souls.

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
| Tektite | Enemy_Tektite_Red, _Blue | game | no | | | hops; jump blow |

**To test, each Soul** (grant them with **Every usable Soul at once (test)**):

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
8. Anything wrong: turn on **Study a real enemy's animations** with that creature, and send the log: the frames and
   states are corrected from it.

**Not yet**: Kotake's, Twinrova's and King Dodongo's ranged attacks (each needs its own shot, not Phantom Ganon's
ball); the grey icons (run `tools/grey_souls.py` on Windows: the sixteen are in its `SOULS`).

