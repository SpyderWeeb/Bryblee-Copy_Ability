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
