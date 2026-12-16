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
