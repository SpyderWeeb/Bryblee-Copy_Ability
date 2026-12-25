# Longshot files changed for Bryblee

These are whole Longshot source files, already changed for Bryblee. To use them, copy this folder's contents over a
Longshot checkout and rebuild Longshot. They are the same changes as `../longshot-patches/0001` to `0008`, in another
form: use one or the other, not both.

Longshot is free software under the GNU GPL v3 (`LICENSE`, here as Longshot ships it). These files are modified
versions of Longshot's own files and stay under that licence. Every change is marked "Bryblee local change" in the code
and described in `../longshot-patches/README.md`. Longshot's own repository: https://git.magicbean.dev/MagicBeanDev/Longshot

## Which Longshot

The files fit Longshot at commit **`0c8e4125`** (Longshot 4.1). Over any other commit they would undo or break that
commit's own changes to the same files, so check out exactly that one:

```powershell
git clone https://git.magicbean.dev/MagicBeanDev/Longshot.git D:\LongShot4.0\Longshot
cd D:\LongShot4.0\Longshot
git checkout -b bryblee-4.1-port 0c8e4125
```

## Install

1. Copy everything in this folder except `README.md` and `LICENSE` into the Longshot folder, replacing the files there
   (the paths match: `game\...`, `host\...`, `docs\...`):

   ```powershell
   robocopy D:\path\to\Bryblee\longshot-files D:\LongShot4.0\Longshot /E /XF README.md LICENSE
   ```

2. Build Longshot against your own copy of the game (Longshot's own requirements apply: `mise`, its toolchain):

   ```powershell
   cd D:\LongShot4.0\Longshot
   $nup = "D:\path\to\The Legend of Zelda Ocarina of Time [0400486024DEC000][v131072].nup"
   cmd /c "mise run build -- dev build --game `"$nup`" --out D:\LongShot4.0\build\clean-4.1.0 2>&1" | Tee-Object build-latest.txt
   ```

3. Run it with your profile:

   ```powershell
   $env:LONGSHOT_PROFILE = "D:\LongShot4.0\profile"
   cmd /c "mise run build -- game D:\LongShot4.0\build\clean-4.1.0\longshot-game.exe 2>&1" | Tee-Object run-latest.txt
   ```

## What changed (by patch)

| Patch | Files | Gives |
|---|---|---|
| 0001 | `game/crates/api/src/services/animations.rs`, `host/pad_mods.c` | `play()` takes the creature's own states; a selected Soul reserves only ZR |
| 0002 | `host/audio_source.h`, `host/nn_audio.c`, `host/pad_speaker.c`, `host/pad_speaker.h`, `game/crates/api/src/services/pad_routes.rs`, `game/crates/modtool/src/testing_game/hooks.rs`, `game/modapi/schema/types.toml`, `game/modapi/testing/longshot-testing.d.ts`, `docs/modding/audio.md`, `docs/modding/reference.md` | A "silent" sound route: Link makes no sound while transformed |
| 0003 | `game/crates/game-core/src/{anim,locations}.rs`, `layout/anim.rs`, `game/sites/sites.toml`, `game/modapi/schema/actors.toml`, `game/crates/api/src/services/{actors,animations,features}.rs`, docs | `actors.emitEffect`: a creature's own effects (Phantom Ganon's energy ball) |
| 0004 | `game/crates/game-core/src/{anim,equipment,locations}.rs`, `layout/anim.rs`, `game/sites/sites.toml`, `game/modapi/schema/{actors,items}.toml`, `game/crates/api/src/services/{actors,animations,items,features}.rs`, docs | `actors.tint` (the red flash when a form is hit), `items.setUsableIcon` (the grey Soul while it rests) |

| 0005 | `game/sites/sites.toml`, `game/crates/game-core/src/{equipment,engine}.rs`, `game/crates/api/src/services/{items,features}.rs`, `game/modapi/schema/items.toml`, `builder/crates/sites/tests/site_owners.txt`, `docs/modding/items.md` | `items.setSelectorOnly`, `items.setSelectorShown` (Quick Select by the mask), `items.selectUsable` (a Soul put on ZR) |
| 0006 | `game/crates/game-core/src/{action_prompt,locations}.rs`, `game/sites/sites.toml`, `game/modapi/ui/longshot-ui.d.ts`, `docs/modding/ui.md`, `builder/crates/sites/tests/site_owners.txt` | `showActionPrompt("none", ...)`: the action ring hidden (no "Pick Up" or "Open" by pots and chests while transformed) |
| 0007 | `game/crates/game-core/src/camera.rs`, `game/crates/api/src/services/{camera,features}.rs`, `game/modapi/schema/camera.toml`, `docs/modding/camera.md` | `camera.setDistanceScale(scale, lift)`: the gameplay view drawn from further back, its look point raised (the large forms) |
| 0008 | `game/crates/game-core/src/invincible.rs`, `game/crates/api/src/services/{actors,game,features}.rs`, `game/modapi/schema/player.toml`, `docs/modding/writes.md` | `player.setInvincible(invincible)`: the game's own invincibility for Link (no damage, no knockback) while a flier is high |

These files contain no game code and no game files. The game addresses they name are from build `e0f3ccfa` of the
game, the one Longshot 4.1 runs.
