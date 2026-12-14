# Bryblee (Longshot 4.x mod)

A standalone Longshot mod: a folder in your profile's `mods\`, no change to Longshot's source. Ported from the
Longshot 3.0 build (branch `Bryblee-sp2-Zora_Replace_Majora`, commit `edd31b8d` plus the uncommitted Souls work).

## What v0.1 has

| Part | Where | State |
|---|---|---|
| Bryblee mask in the Zora mask's slot (name, icon, worn model, Saria's reaction) | `romfs/` (34 files from the 3.0 mask test tree) | Same files as 3.0 |
| 24 Soul items: actors, pouch rows, Quick Select slot entries, icons, texts in 16 languages, drop tables | `romfs/` (187 files, `Souls-staging\out-souls24b`) | Same files as 3.0 |
| 14 Soul bodies, hidden mask and hidden gear models | `romfs/Model/` | Shipped, unused until the transform is ported |
| Test Soul grant (Off / Set A / Set B / All 24) | `src/main.ts`, setting **Test Souls** | New: replaces `HOS_SOULS_TEST_GRANT` |
| Mask worn, hand item and Souls held, logged | `src/main.ts`, setting **Log mask and hand changes** | New: replaces the SP1 state shell |

`romfs-manifest.txt` lists every game file with its size and SHA-256.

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
