# Making the Bryblee release

The mod's own folder and the profile's are only read by everything here.

| Folder | What it is | Share it? |
|---|---|---|
| `package/` | What players get: installer, builder, recipe, the mod's code, pictures and mask (3 MB), Longshot's source (87 MB) | Yes, once the open points below are settled |
| `author/` | Makes `package/` again from the mod, and proves it | Not needed by players |
| `scratch/`, `release/`, `exe-*` | Made by the commands below. `scratch/` holds game files | `release/` only |

## How it works

The recipe says what each of the mod's game files is: which of the game's own files it starts from, and the changes.
The builder applies it to the player's game, straight from the `.nup` through the index Longshot's builder leaves in the
game folder (nothing is unpacked), or from an unpacked `romfs` folder. `recipe/own.bin` is the Bryblee Mask's own mesh and pictures, made by
the mod's `tools/mask/`: nothing of the game's (no run of 24 bytes in it is in the game's mask files).

## Commands (PowerShell)

```powershell
cd D:\LongShot4.0\Bryblee-Complete\Dev\Bryblee-Release

# 1. make the .exe, test that it opens, and make the zip to upload, release\Bryblee-v<version>.zip (once needs the internet;
#    also makes exe-tools, a Python with what the others need)
& ".\Make Installer.bat"     # (or double-click it; what it said is in make_installer.log)

# 2. try the one build command: makes the mod's files in a new folder, installs nothing
.\exe-tools\Scripts\python.exe package\builder\build.py --game D:\LongShot4.0\Bryblee-Complete\Longshot\builds\default --out scratch\try

# 3. after the mod changes: make the package again and compare every file with the mod's
$romfs = "D:\LongShot4.0\Bryblee-Complete\Dev\game-files\romfs"      # make it first, once (25 GB): .\exe-tools\Scripts\python.exe ..\unpack_game_files.py
.\exe-tools\Scripts\python.exe author\remake.py --game $romfs --mod D:\LongShot4.0\Bryblee-Complete\Dev\Bryblee --longshot D:\LongShot4.0\Bryblee-Complete\Dev\Longshot-4.3.1 --work scratch\remake

# 4. the installer against made-up profiles (15 checks; needs Developer Mode for the last one's links)
.\exe-tools\Scripts\python.exe author\test_install.py $romfs scratch\test
```

The installer's window is `package/window.py`; the work is `package/install.py`, which also takes a command line
(`--game`, `--profile`, `--yes`, `--check`, `--uninstall`). `author/test_window.py` works the window as a player would
(31 checks); it moves nothing outside its scratch folder. `author/make_icon.py` draws the icon.

The installer has no update of any kind, by the maker's wish: it does not go online, does not compare the Bryblee in a profile with
its own, and names no page of its own. Only Longshot's own builder downloads (its build tools), when the player says yes to it.

## What was compared (v1.0.0, and the same in v1.0.1)

- 395 of the 430 game files made and all 601 sounds are the same, byte for byte, as the mod's (unpacked).
- 32 grey icons are made another way (the picture's colours changed in place): on average half a step of 255 apart.
- 3 tables differ only by what is left out: `author/check_refs.py` lists every row.
- Nothing kept names anything left out (every archive, table and the mod's code searched).
- The whole build from the `.nup`: 1,031 files made and checked in 13 seconds.
- The Bongo Bongo's Soul item is kept, as the Great Moblin's: a v0.14.0 save may hold it. The mod takes the Soul away.

## What was compared at v1.1.0

- The recipe is v1.0.3's: of the mod's game files only the 96 pictures of the 32 Souls have changed since. A build from the `.nup`: 1,031 files,
  each checked against v1.0.3's fingerprints (the pictures: the plain ones under them), 38 seconds on four cores.
- The pictures are drawn on the player's PC (`package/builder/icons.py`, numpy and Pillow; no compiler): each creature's face from its own model
  and textures, over the game's bottled Poe. 48 of the 96 come out as the mod's byte for byte, the others less than 2 steps of 255 away
  (`author/compare.py`). One that can't be drawn keeps the plain icon, and the installer goes on.
- **The mod's own pictures must never get into the recipe** (they hold the drawing): `make_recipe.py` keeps the plain icons' recipe for them.
- `install.py` against made-up profiles: 14 checks; the Longshot step with a made-up builder: 26.

## Left out of the release

| What | Why |
|---|---|
| 14 `Player_Child_Soul_*` and `Player_Child_Bryblee` models, 9 hidden weapons | 3.0 leftovers: never opened by the game in 15 logs, not named by the code |
| 21 archives, `Player_Child` | The same as the game's own |
| `Npc_Bryblee` and its winged model and textures | Never made in the game; where its art is from is not known |
| Great Moblin's stand-ins and sounds, the Stalfos `L` stand-in | Forms taken out of the mod. The Great Moblin's Soul item is kept: saves may hold it |
| Saria's changed event | From Majora's Mask v1.0.2, no licence found (45 bytes differ): she is not frightened by the mask any more |
| About 50 entries of the size table | That mod's, for files Bryblee never had |

Two pictures were drawn anew: the aiming mark (it was the game's bow sight) and the plain energy ball.

## Open before sharing

1. **Longshot for Bryblee, on another PC**: made by the installer from the official 4.3.1 and played, on the maker's own PC (v1.0.1 to v1.0.3).
2. **A PC that never had the mod**: not tried yet.
3. **A licence** for the mod's own code: there is none in the repository yet.

## Longshot for Bryblee: the installer makes it

`package/longshot.py`. When the player's game has the official Longshot (its program holds the words it refuses an animation
with), the installer warns, asks, and on a yes has the player's own `Longshot.exe` make a second Longshot:

    Longshot.exe from-source --archive source.tar.gz --commit <its commit> --out <folder> --name bryblee-4.3.1 --output json

`from-source` is Longshot's own command (docs/dev/reference/build.md, "A builder from source"). The launcher's version is not
changed. `package/longshot-source/source.tar.gz` is Longshot v4.3.1 (`d5018a96`) with the patches of `longshot-patches/4.3.1`, whole, as its licence asks;
`author/make_longshot.py` makes it from the patches, in a clone. "Play Bryblee" starts `Longshot.exe play --profile <the profile>`.

**With each new Longshot, look at this again.** Its builder refuses source older than its own list of tools (4.3.1 refused
4.1.0's: "tools.lock names no openxr"), so a new release may need the patches moved onto it: clone its tag, port, put them in
`longshot-patches/<version>`, set `ON` and `BASE` in `author/make_longshot.py`, run command 3.

`author/test_longshot.py` tries the step with a made-up builder (26 checks), `author/test_window.py` the window.
**`old-4.1\Test Longshot Step.bat` tried it for real on 4.1 (its paths are the old ones)**: the installer, with the builder of your checkout.

## Longshot's 9 changes: what a player without them loses

Read from the code, not tried on an unchanged Longshot. **Corrected at v0.14.2: worse than was written here before.**
Longshot's list of a creature's states is read 192 bytes a step (`STATE_STRIDE`, `game/crates/game-core/src/layout/anim.rs`)
where a state's record is 48 (0x30): it finds two of every four, and `play` refuses the others. Worked out so for every
form from the game's graphs, it agrees with every state tried in the game on the Stalfos, Lizalfos and Phantom Ganon. The
other creatures' forms were written for the opened check: where the first state asked is refused (Volvagia, Keese,
Tektite, King Dodongo, Poe and others) nothing plays at all; the rest lose their walk or an attack. Until Longshot has
0001, or reads that list whole, Bryblee needs the Longshot that the installer makes.

| Patch | Without it |
|---|---|
| 0001 animation names, ZL kept | About half of every creature's animations are refused, and some forms do not move at all; no ZL lock-on while a Soul is chosen. **Needed. The smallest, too** |
| 0002 silent sounds | Link's voice and steps are heard while transformed |
| 0003 effects | Energy balls and shockwaves lose the game's glow |
| 0004 red flash, tile icon | No red flash when hit; a resting Soul's tile is not grey |
| 0005 Quick Select filter | Quick Select lists every item, not only Souls; with one Soul it does not open |
| 0006 action ring | "Pick Up" and "Open" show while transformed |
| 0007 camera distance | Large forms use a wide view instead |
| 0008 invincible | A flier high up can be hit from the ground |
| 0009 a Soul's look | Too-big Souls have the grey icon of a resting one, and the water ones stay dim in water |

Suggested order to offer them: 0001 (two small fixes), 0007, 0002, 0006, then 0003, 0004, 0005, 0008, which add to the
mod API and need more talk.
