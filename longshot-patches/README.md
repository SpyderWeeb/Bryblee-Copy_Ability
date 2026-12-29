# Local Longshot changes Bryblee needs

Bryblee is a standalone Longshot 4.x mod, but two of its features need small changes to Longshot itself. They are
kept here as a patch, so a fresh Longshot checkout can be brought to the same state. Nothing here is pushed to
Longshot's own repository.

`0001-bryblee-local-changes.patch`: Longshot commit `521698f2` on the local branch `bryblee-4.1-port`, made on top of
`0c8e4125` (v4.1.0-1).

| File | Change | Why |
|---|---|---|
| `game/crates/api/src/services/animations.rs` | `play()` no longer refuses a state name missing from the list Longshot reads from the animation graph | That list misses `Wait`, `WeaponAttack`, `BasicAttack_Loop` and others of the Stalfos, Lizalfos and Phantom Ganon graphs: the forms' real idle and attacks. The request path does nothing for a name the game's own lookup does not find. |
| `host/pad_mods.c` | A registered usable item reserves only ZR from the game, not ZL and ZR | While a Soul (a usable item) was selected, ZL never reached the game: no lock-on, no Navi, no camera tracking, transformed or not. |

Apply to a Longshot checkout (from its folder), then rebuild the game:

```powershell
git am D:\LongShot4.0\mods\Bryblee\longshot-patches\0001-bryblee-local-changes.patch
$nup = "D:\LongShot3.0\The Legend of Zelda Ocarina of Time [0400486024DEC000][v131072].nup"
cmd /c "mise run build -- dev build --game `"$nup`" --out D:\LongShot4.0\build\clean-4.1.0 2>&1"
```

`0002-bryblee-silent-sound-route.patch` (v0.9.4, uncommitted in the Longshot checkout: a `git diff`, apply with
`git apply`): a `silent` mode for `audio.routeToPad`.

| File | Change | Why |
|---|---|---|
| `game/modapi/schema/types.toml`, `game/crates/api/src/services/pad_routes.rs` | `PadMode` gains `silent` (host code 3) | A mod can silence one kind of the game's own sounds for a while: Bryblee silences Link's archives (`Player*`, `Weapon_Sword_*`, `Weapon_Shield_*`) while transformed. |
| `host/pad_speaker.c`, `host/pad_speaker.h`, `host/nn_audio.c` | While a route is silent, each sound's route is found with no DualSense too, and the silent ones are left out of the game's mixes (and the pad's) | Stock routes do nothing without a cabled DualSense: every sound stays on the TV. A silent route alone never opens the pad's endpoint. |
| `host/audio_source.h` | The sound table holds 32768 sounds (65536 slots), not 2048 | Link's archives alone are a few thousand sounds: at 2048 the table was full and the rest of his sounds still played (v0.9.5 test). |
| `game/crates/modtool/src/testing_game/hooks.rs`, `game/modapi/testing/longshot-testing.d.ts`, `docs/modding/audio.md`, `docs/modding/reference.md` | The fake game and the docs know `silent` | |

```powershell
git apply D:\LongShot4.0\mods\Bryblee\longshot-patches\0002-bryblee-silent-sound-route.patch
```

`0003-bryblee-emit-effect.patch` (v0.9.11, uncommitted in the Longshot checkout: a `git diff`, apply with `git apply`):
`actors.emitEffect(actor, key)`, one key of an actor's effect link emitted the game's own way.

| File | Change | Why |
|---|---|---|
| `game/crates/game-core/src/anim.rs`, `game/crates/game-core/src/layout/anim.rs` | A fourth ask of the animation queue (`OpKind::Effect`), made at the actor's update: the actor's effect link (components +0x68, +0x70), the key found by name, then emitted | What the game's `OneShotXLinkSearchAndEmit` behaviour node does. Phantom Ganon's energy ball glows from its effect link's keys (`LightBall_Dark`, 邪悪光弾...), which a stand-in ball never fires by itself. |
| `game/crates/game-core/src/locations.rs`, `game/sites/sites.toml` | Two named functions: `effects.search` (f_8045db00) and `effects.emit` (f_80460630) | The two calls that node makes. |
| `game/modapi/schema/actors.toml`, `game/crates/api/src/services/{actors,animations,features}.rs` | `actors.emitEffect`, under `actors.animate`; names may be UTF-8 | Many keys are Japanese. |
| `docs/modding/actors.md`, `docs/dev/reference/actors.md` | The function and how it was read | |

```powershell
git apply D:\LongShot4.0\mods\Bryblee\longshot-patches\0003-bryblee-emit-effect.patch
```

`0004-bryblee-damage-flash-and-usable-icon.patch` (v0.9.21, uncommitted in the Longshot checkout, on top of 0003: apply
with `git apply` after 0003): the game's damage red on an actor's model (the red flash), and another icon for a usable item's tile.

| File | Change | Why |
|---|---|---|
| `game/crates/game-core/src/anim.rs`, `layout/anim.rs`, `locations.rs`, `game/sites/sites.toml` | A fifth ask of the animation queue (`OpKind::Tint`): at the actor's update, the strength of the game's damage red on its model colour component (components +0x260: +0x90 and +0x98, bit 21 of +0x128 cleared, bit 14 of +0x120 set), as the enemies' `ExecuteSetEnemyDamageColorAndLight` node gives it (f_8064fd50, f_806523d0). (`effects.modelColor`, f_80d930d0, is named but no longer used: the v0.9.21 to v0.9.25 attempts.) | The enemies' red flash is that strength stepped over 12 frames by their AI; the forms' stand-ins have the component but not the AI, so the mod steps it (v0.9.27: confirmed). |
| `game/crates/game-core/src/equipment.rs` | A registered item may name another icon; the site `items.usableVisual` hands the game's icon loader that name; the item is found by either name | A resting Soul's tile shows a grey Soul. |
| `game/modapi/schema/{actors,items}.toml`, `game/crates/api/src/services/{actors,animations,items,features}.rs` | `actors.tint(actor, r, g, b)` (`actors.animate`), `items.setUsableIcon(item, icon)` (`input.write`) | |
| `docs/modding/actors.md`, `docs/dev/reference/actors.md` | The functions and how they were read | |

```powershell
git apply D:\LongShot4.0\mods\Bryblee\longshot-patches\0004-bryblee-damage-flash-and-usable-icon.patch
```

## 0005: Quick Select's filter (Bryblee v0.9.31)

`0005-bryblee-quick-select-filter.patch` (uncommitted in the Longshot checkout, on top of 0004: apply with `git apply`
after it): `items.setSelectorOnly(on)` and `items.setSelectorShown(item, shown)`, so the mod lists only the Souls in
Quick Select while the Bryblee mask is worn, and no Soul while it is off.

| Files | Change | Why |
|---|---|---|
| `game/sites/sites.toml`, `builder/crates/sites/tests/site_owners.txt` | Four sites in Quick Select's list (`f_80a8e0d0`): `items.selectorName` (+0x114) and `items.selectorKeep` (+0x118) at its question whether a slot's item goes in (`f_805b6af0`), and the same for its By Recently Selected sort (`items.selectorRecentName` +0xbe8, `items.selectorRecentKeep` +0xbec) | The place the 3.0 build's `souls.listName`/`listKeep`/`recentName`/`recentKeep` filtered, at the same game build |
| `game/crates/game-core/src/equipment.rs`, `engine.rs` | The filter: items left out by name, or only registered usable items; the name read at the first site, the answer made 0 at the second | |
| `game/modapi/schema/items.toml`, `game/crates/api/src/services/{items,features}.rs`, `docs/modding/items.md` | The two functions (`input.write`), and `items.selectUsable(item)`: a registered item put on ZR (or taken off with `""`) | Quick Select opens only with two items or more (`f_806a3e20`, `f_80a95770`: the list's count below 2, no strip): with one Soul it never opens |

```powershell
cd D:\LongShot4.0\Longshot
git apply D:\LongShot4.0\mods\Bryblee\longshot-patches\0005-bryblee-quick-select-filter.patch
```

## 0006: hiding the action ring (Bryblee v0.9.33)

`0006-bryblee-action-prompt-none.patch` (uncommitted, on top of 0005): `showActionPrompt("none", command)` hides the
game's action ring while held: the game's open (`f_8342bdf0`, OneShotOpenDoCommand's) is skipped at a new jump site,
`ring.open` (+0x24 to its epilogue, +0x534), and a ring open now is closed through the game's own close
(`f_80464a90`, OneShotCloseDoCommand's, location `ring.closeNode`). While hidden, `ring.close` no longer keeps the ring
open. Bryblee uses it so "Pick Up" and "Open" never show by pots and chests while transformed.

| Files | Change |
|---|---|
| `game/sites/sites.toml`, `game/crates/game-core/src/locations.rs`, `builder/crates/sites/tests/site_owners.txt` | The `ring.open` site, the `ring.closeNode` location |
| `game/crates/game-core/src/action_prompt.rs` | `"none"`: `hide(true)`; any other prompt or none held: `hide(false)` |
| `game/modapi/ui/longshot-ui.d.ts`, `docs/modding/ui.md` | `ActionButton` has `"none"` |

## 0007: the camera further back (Bryblee v0.10.2)

`0007-bryblee-camera-distance.patch` (uncommitted in the Longshot checkout, on top of 0006): `camera.setDistanceScale(scale,
lift)` draws the gameplay view from `scale` times the game's distance from its look point, along the same line, with the
look point and the eye raised `lift` metres. The game's own camera (turning, lock-on, collision) keeps working; only the
view matrix the frame is drawn with changes, at the existing view site (`camera.view`, `debug.rs` `mod_view`), so no new
site. Not in events; an override wins over it. Bryblee uses it for the large forms instead of a very wide field of view,
which stretched the picture's edges (v0.10.1).

| Files | Change |
|---|---|
| `game/crates/game-core/src/camera.rs` | The dolly (`set_dolly`, `dollied`, `dolly_view`): applied in `view_hook` when no override is on; it keeps the view site active |
| `game/modapi/schema/camera.toml`, `game/crates/api/src/services/{camera,features}.rs`, `docs/modding/camera.md` | `camera.setDistanceScale` (`camera.write`): scale 0.5 to 4, lift -5 to 5; every mod's scales multiply and lifts add; a live effect, undone when the mod stops |

```powershell
cd D:\LongShot4.0\Longshot
git apply D:\LongShot4.0\mods\Bryblee\longshot-patches\0007-bryblee-camera-distance.patch
```

(Already applied in `D:\LongShot4.0\Longshot`: rebuild only.)

## 0008: Link invincible for a mod (Bryblee v0.10.8)

`0008-bryblee-player-invincible.patch` (uncommitted in the Longshot checkout, on top of 0007): `player.setInvincible(invincible)`
holds Link in the game's own invincibility, the one the Cheats mod's Invincible row uses (`game_core::invincible`: the
row's name in his life component's no-reaction list, put in at his update through the game's own function): every hit
on him turned away by the game, no damage and no knockback, while enemies still see him and swing. He is invincible while
any mod holds it or the row is on. Bryblee holds it while a flier is 2 m up or more, and lets go below 1.5 m.

| Files | Change |
|---|---|
| `game/crates/game-core/src/invincible.rs` | A mod's hold (`set_mod`, `mod_on`), or'd with the row at Link's update |
| `game/modapi/schema/player.toml`, `game/crates/api/src/services/{actors,game,features}.rs`, `docs/modding/writes.md` | `player.setInvincible` (`state.write`): any number of mods, a live effect each, taken in play only |

```powershell
cd D:\LongShot4.0\Longshot
git apply D:\LongShot4.0\mods\Bryblee\longshot-patches\0008-bryblee-player-invincible.patch
```

(Already applied in `D:\LongShot4.0\Longshot`: rebuild only.)

## 0009: a Soul's icon dimmed or lit as the mod asks (Bryblee v1.0.9; 4.3.1 only)

`4.3.1/0009-bryblee-usable-look.patch`: `items.setUsableLook(item, "lit" | "dimmed" | "")`. The game dims and lights an item's icon in one
place, `f_80f40400` (Quick Select's tiles as they are made and at a confirmation, the HUD's icon each tick), and asks for dim
for every item while Link swims, whatever the item's row says. The site `items.usableDimmed` there gives the mod's answer for its own
items. Presentation only.

| Files | Change |
|---|---|
| `game/sites/sites.toml`, `builder/crates/sites/tests/site_owners.txt` | The site |
| `game/crates/game-core/src/{equipment,engine}.rs` | The item's `dimmed`, `set_dimmed`, the site's answer |
| `game/modapi/schema/items.toml`, `game/crates/api/src/services/{items,features}.rs`, `docs/modding/items.md` | The function (`input.write`) |

`Dev\Longshot-build\Build Longshot.bat` makes Longshot with all nine and puts it in `Bryblee-Complete\Longshot` (the one before is kept in
`Longshot\before`; `"Build Longshot.bat" -Undo` puts it back). Its `source.tar.gz` is made by `Bryblee-Release/author/make_longshot.py`.

## `4.3.1/`: the first eight on Longshot 4.3.1 (Bryblee v1.0.1)

Made on tag `v4.3.1` (`d5018a96`), each on top of the one before; apply in order with `git apply` in a 4.3.1 checkout. The patches
beside this folder are for 4.1 and do not fit 4.3.1. What is not the same:

| Patch | On 4.3.1 |
|---|---|
| 0002 | `host/nn_audio.c` has a second path (the vector kernels, whole runs of samples at once) that finds a sound's route by itself: it asks for the silent ones too. |
| 0005 | 4.3 has a wheel filter of its own (`quick_select.rs`, `items.setQuickSelectHidden`) at the very place ours was. Our four sites are gone; `setSelectorOnly` and `setSelectorShown` add to its answer. A hidden item in Link's hand stays there as the wheel opens, as 4.3 has it. |
| 0008 | Ends its hold the way 4.3's own `setSpeedRate` does. |
