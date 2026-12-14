# Link Sword Log (Longshot 4.x mod)

Read-only logger for tuning the Bryblee forms' combos against Link's own sword. Each Y/B press opens a 150-frame
window; inside it the log (`logs\run-latest.txt`, lines starting `swordlog:`) gets the presses, every animation play of
Link's body slots 0-3, every change of what those slots read, and every hit or block his sword makes, each stamped
`[+frames since the window opened / +frames since the last press]`. A summary line closes each window.

Settings (F1 > Mods > Link Sword Log): **Log Link's sword** (on), **Log his body animations without a press too** (off).
Install: copy this folder's `mod.toml`, `README.md` and `src\` to `D:\LongShot4.0\profile\mods\link-sword-log\`.
