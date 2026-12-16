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
`gameBall*`, settings `pgBall`/`pgBallLook`), needs its own code. Keep it keyed by the Soul and gated the way the ball is.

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
  setting `muteLink`). Nothing per Soul.
- **Setting `formSounds`** turns the forms' sounds off.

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
- **Some tools still point at the old `~/mnt/Souls-staging` path** for their `sys.path`: `gen_forms.py` and `usable_souls.py`.
  The tools now live at `~/mnt/LongShot3.0/New_Ivan_Build/work/Souls-staging/tools`, and `rest_icons.py` and
  `form_weapons.py` already use that path.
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
