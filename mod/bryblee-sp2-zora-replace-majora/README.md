# Bryblee SP2: Zora slot replaced by a Majora-style mask

Work-in-progress notes and tooling for the Bryblee mask proof. It is NOT a finished mod and the Child/Adult runtime proof has not passed yet.

## What this branch contains
- `scripts/`: PowerShell used to build the isolated developer build (`build_sp2_2a.ps1`) and launch it with the proof overlay (`run_sp2_2a_proof.ps1`). They expect the author's `D:\LongShot3.0\New_Ivan_Build` layout.
- `patch-tools/`: Python used to edit the game data (written in a helper VM, so they use its paths; reference code, not a one-command installer).
  - `zora.py`, `zora2.py`: point the Zora mask item and worn actor at the Amiibo2 (Majora-style) mask identity and fix the ResourceSizeTable.
  - `names2.py`: menu name/description text and the menu icons.
  - `patch_saria.py`, `patch_saria2.py`: Saria's event flow (emotion face, or "Hey!" plus an animation name that does not visibly play).
  - `evfl.py`, `zs.py`, `byml.py`, `msbt2.py`: small readers/writers for BFEVFL, zstd archives, BYML and MSBT.
- `manifest.csv`: the 25 overlay files (path, size, SHA-256) so you can check you rebuilt the same set. Hashes only, no contents.

## What is deliberately NOT here
No game data and no third-party mod assets: no romfs files, models, textures, icons, event flows, size tables, text archives, Majora Mask mod files, or zstd dictionaries. Rebuild them from your own legally dumped copy of the game and your own copy of the reference mod.

## Known state
- Menu name, description, icon and worn model work in game.
- Saria's emotion-face reaction works; the animation-name variant shows text only.
- Automatic NPC terror reactions are not solved (the Majora Player AI mask check is not decoded).
- The source changes are in `game/` and `tests/`; `game/oot_tools.c` still holds proof diagnostics to remove before merging.
