# Bryblee (Longshot 4.1 mod)

A Longshot 4.1 mod for the Ocarina of Time remake. With the Bryblee mask worn and a Soul chosen in Quick Select, ZR
turns Link into that creature (Stalfos, Lizalfos or Phantom Ganon) with its own idle, moves, attacks and guard; B, taking
the mask off, another item or a map change turns him back. It installs as a folder in your profile's mods
(`profile\mods\bryblee\`: `mod.toml`, `README.md`, `src\`, `romfs\`).

## Install (from this repository)

What this repository has, and what it cannot have:

- **The mod's code and settings** (`mod.toml`, `src\`, `README.md`): copy them to `profile\mods\bryblee\`.
- **Longshot's changed files** (`longshot-files\`): copy them over a Longshot checkout at commit `0c8e4125` and rebuild
  Longshot (`longshot-files\README.md` has the commands). `longshot-patches\` holds the same changes as patches.
- **Not here: the game files** the mod uses (`romfs\`, `sounds\`). The Soul items, icons and texts, the mask, the
  creatures' stand-ins, their sounds and the grey icons are all made from the game's own files. They are never put in
  this repository, because they are Nintendo's. The `tools\` make them from your own dump of the game, and
  `romfs-manifest.txt` lists every one with its size and SHA-256, so you can check yours match.

So the steps are:
1. Build Longshot with `longshot-files\`.
2. Copy the mod into the profile.
3. Make `romfs\` and `sounds\` from your own game.

Step 3 is not one command yet. The tools were written for the author's folders, and some read the Longshot 3.0
build's Soul files (`Souls-staging`), so for now someone else cannot rebuild `romfs\` from this repository alone.

## Needs a patched Longshot 4.1

Bryblee is built for Longshot 4.1 with two small local changes to Longshot's own source (branch `bryblee-4.1-port`,
based on Longshot commit `0c8e4125`; the change is commit `521698f2` there):

| Longshot file | Change | Why Bryblee needs it |
|---|---|---|
| `game/crates/api/src/services/animations.rs` | `play()` no longer refuses a state name missing from the list Longshot reads from the creature's graph | That list misses `Wait`, `WeaponAttack` and other states; without it the creatures fall back to stand-in idles and swings |
| `host/pad_mods.c` | While a registered usable item (a Soul) is selected, only ZR is reserved from the game, not ZL | ZR is the transform; ZL stays the game's, so lock-on, Navi and the camera work while transformed |

Both are in `longshot-patches/0001-bryblee-local-changes.patch`; `longshot-patches/README.md` says how to apply it to a
Longshot checkout (`git am`) and rebuild. On an unpatched Longshot 4.1 the mod still loads, with the reduced animation
set and no ZL lock-on while a Soul is selected.

Later versions use five more Longshot changes, `longshot-patches/0002` to `0006` (commits `4d8bf12d` and `2adf70fa` on
the same branch): Link's sounds made silent while transformed (0002), a creature's own effects (`actors.emitEffect`, 0003), and
the red flash and the grey resting icon (`actors.tint`, `items.setUsableIcon`, 0004). Without them the mod logs once and
goes on without those parts.

Also in this repository:

- `docs/adding-souls.md`: the handoff for adding a Soul, so that it gets every shared part (icons, rest timer,
  animations, inputs, sounds, flash, hits).
- `longshot-patches/`: the patches above, with how to apply them.
- `longshot-files/`: the same Longshot changes as whole files, to copy over a Longshot checkout (GPL v3, as Longshot).
- `extras/LinkSwordLog/`: Link Sword Log, a small read-only mod that logs Link's sword and ZL lock-on frame by frame
  (install: its `mod.toml`, `README.md` and `src\` to `profile\mods\link-sword-log\`).

History: Bryblee began inside a Longshot 3.0 build (branch `Bryblee-sp2-Zora_Replace_Majora`, commit `edd31b8d` plus
the uncommitted Souls work), as changes to the game's code at its hook sites. This repository is its port to Longshot
4.x as a mod; below: what the port's v0.1 had, then each version's changes, newest first.

## What v0.1 has

| Part | Where | State |
|---|---|---|
| Bryblee mask in the Zora mask's slot (name, icon, worn model, Saria's reaction) | `romfs/` (34 files from the 3.0 mask test tree) | Same files as 3.0 |
| 24 Soul items: actors, pouch rows, Quick Select slot entries, icons, texts in 16 languages, drop tables | `romfs/` (187 files, `Souls-staging\out-souls24b`) | Same files as 3.0 |
| 14 Soul bodies, hidden mask and hidden gear models | `romfs/Model/` | Shipped, unused until the transform is ported |
| Test Soul grant (Off / Set A / Set B / All 24) | `src/main.ts`, setting **Test Souls** | New: replaces `HOS_SOULS_TEST_GRANT` |
| Mask worn, hand item and Souls held, logged | `src/main.ts`, setting **Log mask and hand changes** | New: replaces the SP1 state shell |

`romfs-manifest.txt` lists every game file with its size and SHA-256.

## v0.10.0: sixteen new Souls (untested in game)

Every Soul of the 3.0 list now has a form, except the Business Scrub, the grabbers (Gibdo, ReDead, Dead Hand: later)
and the creatures fixed to one spot (Deku Baba, the spiders, the Deku Scrub). New: **Moblin, Great Moblin, Dinolfos,
Skull Kid, Wolfos, Dark Link, Gerudo Thief, Iron Knuckle, Kotake, Twinrova, Ganondorf, Ganon, Stalchild, King
Dodongo, Dodongo, Tektite**. Each has:

- its stand-in (`Enemy_<id>_BrybleeForm`, its own model and animations), and its usable item, icons and grey icon;
- its sounds (`tools/gen_form_sounds.py` `PATTERNS`), its drop (`DROPS`), or its owed Soul for a boss (`BOSS_SOULS`);
- a `FORMS` entry built from the game files alone: its states, clip lengths and hit frames, guessed where the graph
  says nothing (marked "(guess)" in `src/transform.ts`). All of them need the opened name check (`accepted` is empty).

The game's own weapon hits (`gameWeapon`) are on for the Moblin, Great Moblin, Dinolfos, Wolfos, Stalchild and Tektite;
the others hit by script. The `study` setting lists the sixteen creatures, to correct the frames.

The status and the test list for each are in `docs/adding-souls.md` section 12.

## v0.9.37: fewer settings

Made permanent and removed from the settings: Phantom Ganon's energy ball (the game's own, the dark green orb), Silence
Link while transformed, The forms' own sounds, Weapon hit thickness (+0.3 m), Log mask and hand changes (always
logged), and the 3.0 Test Souls grant (Off / Set A / Set B / All) with its Remove the 3.0-style Souls: it gave the old
3.0 items, of which only the three with a form ever became usable. **Every usable Soul at once (test)** is the grant to
use. Left: that, Take the usable Souls away (test), Show the hit areas (test), Study a real enemy's animations.

## v0.9.36

- **Every Soul drops as a bottle.** The other 20 Souls' pickups and got-item models were still the 3.0 placeholder, the
  Deku Nut: `tools/soul_bottles.py` run for them (not the Business Scrub, which gets no Soul). Their pouch actors and
  the 3.0 Soul bodies were checked: each uses its own creature's model.
- **The rules every Soul follows, R1 to R20**, are written down in `docs/adding-souls.md` section 11, with which
  creatures get a Soul (none for creatures fixed to one spot, none for the Business Scrub). R17's wider camera is now
  for large creatures as well as fliers: each form's `view`, Phantom Ganon's 1.8 set there instead of in code.

## v0.9.35

- **ZL takes only an enemy Link can see.** A ray from his chest to the enemy, against the world's own collision, must be
  clear but for its last 0.6 m (a Skullwalltula flat on a wall). A Skullwalltula in the next room, through the hallway's
  wall, turned the Stalfos to the wall. A held target that goes out of sight is let go. The game's own lock-on (by Navi)
  is checked the same way.

## v0.9.34

- **ZL with no enemy ahead keeps the creature's facing.** Its own lock-on takes only an enemy within 60 degrees of the
  way it faces and 12 m (the game's, by Navi, one in front of Link within 15 m). It took the nearest anywhere within
  15 m, so a Skullwalltula on a side wall turned the Stalfos away from the chest it faced.
- **The Stalfos's guard shuffles.** ZL standing: `GuardShock` braces the shield for 8 frames, then its own `Wait`
  loops (its weight shifting foot to foot) instead of `GuardShock` held still. A blocked hit braces again
  (`GuardShockQuick`). New form field `guardIdle`.
- A got-item message (a new item picked up while transformed) can be gone through with A again. The form's tick runs
  only in play, so A kept from the game by a heart or a pot nearby stayed kept through the message; out of play the
  controller is now wholly the game's.

## v0.9.33

- **No action ring at all by pots and chests** while transformed. Longshot patch 0006: `showActionPrompt("none", ...)`
  hides the game's ring while held (its opens skipped, an open one closed). v0.9.33's first try, the ring's L place,
  left a dark pane and let the game's "Pick Up" / "Open" through for a moment.
- The ring is hidden from a little further out (2.5 m for something liftable, 3 m for a chest, looked for every 2
  frames) and kept hidden until Link is further away (3.5 m, 4 m), so neither its open nor its close shows.

## v0.9.32

- **No "Lift" or "Open" on the action ring** while transformed: with a pot or chest near (A kept from the game since
  v0.9.31), the ring's A shows the game's empty command (`showActionPrompt("A", "Empty")`).
- **A Soul on ZR by the mask** (v0.9.31's last change, patch 0005's `items.selectUsable`): Quick Select opens only with
  two items or more, so the mod puts the last chosen Soul (or the first held) on ZR when the mask goes on, and takes it
  off when the mask comes off.
- **Every kind of the creature drops its Soul**: `Enemy_Stalfos`, `_Weak`, `_AlwaysRespawn`, `_ForChild`;
  `Enemy_Lizalfos` and `Enemy_MiddleBoss_Lizalfos` (Dodongo's Cavern).

## v0.9.31

- **A Soul is a bottle with a soul in it.** The dropped Soul and its got-item model are now the game's bottled Poe (a
  purple soul in a jar) instead of a Deku Nut, for the Stalfos, Lizalfos and Phantom Ganon Souls
  (`tools/soul_bottles.py`: their packs and their `RSDB/ActorInfo` rows).
- **Quick Select follows the mask.** Worn: only the Souls are listed. Off: Link's own items, no Souls. This uses a new
  Longshot change, `longshot-patches/0005` (`items.setSelectorOnly`, `items.setSelectorShown`: Quick Select's own question
  whether each item goes in, the same place the 3.0 build filtered). Without it the mod logs once and lists everything.
- **A creature lifts nothing and opens no chest.** While a pot, box, rock or bomb (anything liftable, lying free) is
  within 1.8 m of Link, or a treasure box within 2.6 m, A is kept from the game while transformed.

## v0.9.30

v0.9.29's run: no Stalfos dropped its Soul, and the test's take-away took none of the usable Souls.

- **The mod drops the Soul itself.** When a Stalfos (`Enemy_Stalfos`, `Enemy_Stalfos_Weak`) or a Lizalfos
  (`Enemy_Lizalfos`) dies and Link does not have its Soul, `Obj_Soul_<id>` is spawned where it fell, 20 frames later,
  unless the game's own drop made one meanwhile. In v0.9.29 the game never dropped it: the pickup's pack was never
  even loaded.
- **The take-away writes the game's ownership flags.** `items.remove` takes none of an item made from the Boomerang
  ("took 0"), so the test now sets `IsGet.<item>` and `PouchData.<item>.StockNum` to 0. What Link holds a second later
  is logged.

## v0.9.29: the Souls are found

The usable Souls are no longer given at the start. Each creature with a form drops its own Soul until Link has it
(`src/drops.ts`):

- The drop is the game's own: the creatures' drop tables from the 3.0 Souls work drop `Obj_Soul_<id>`. Picking it up
  gives the 3.0 item (`Item_Soul_<id>`, with the game's "got" message), which the mod turns into the usable Soul and
  takes back.
- A drop of a Soul Link already has is taken away as it appears (`actors.despawn`, permission `actors.remove`), so a
  Stalfos stops dropping its Soul once it is unlocked. A drop of a Soul with no form yet is taken away too, while Test
  Souls is Off.
- Phantom Ganon's own drop has no Soul. Beating him leaves it owed: it appears before Link once he is back in play, and
  again until he picks it up. What is owed is kept with the save.
- Settings: **Usable Souls test** is gone. **Every usable Soul at once (test)** gives them all. **Take the usable Souls
  away (test)** takes them away to find again; turn it off afterwards.

## v0.9.28

The Lizalfos form is its stand-in again as it was before v0.9.24's test (from `romfs-backup/v0.9.23`): the parts that test
added (condition, chemistry, ragdoll reactions, EnemyCommonParam) had no part in the red flash, which runs on the model
colour component the game gives every actor. `tools/form_flash.py` is gone.

## v0.9.27: the red flash

A form hit now flashes red as the game's enemies do. The enemies' damage colour is not a colour set on their models but a
strength given to the model colour component every actor has (components +0x260; Longshot patch 0004, `actors.tint`):
the red is the game's own, stepped by the enemies' curve over 12 frames (0.723, 1, 1, 0.25, 0). v0.9.25's diagnostic
is gone.

## v0.9.26 (a test)

The red flash now goes through the game's own model colour (Longshot patch 0004, local: the component at the actors'
components +0x260 that the AI node `ExecuteSetAndCountModelDamageColor` colours). For this test it is a full red held
for 45 frames, so it cannot be missed.

## v0.9.25 (a diagnostic)

v0.9.24's components did not bring the Lizalfos form its model set: still no red flash. Longshot (patch 0004, a local
diagnostic) now logs, for each actor asked for a colour (at most eight), every pointer along the ways the game's damage
colour reaches its models; Bryblee asks it of the first three enemies the form hits (with no colour), so the log holds a
real enemy's chain beside the stand-in's.

## v0.9.24 (a test: the Lizalfos form only)

The red flash still did not show (v0.9.23): Longshot found none of the stand-in's models for it. The game's damage colour
works on a model set (the model info's +0x168) that the stand-ins do not have, and that the real enemies do: the
stand-ins are the Dinolfos cutscene stand-in with 27 of the real creature's 47 components.

- `tools/form_flash.py` adds to a form's stand-in, from the real creature's pack: `ConditionRef`, `ChemicalRef`,
  `RagdollReactionControllerRef` (with their own files and parents), and its parameter table's `EnemyCommonParam` and
  `RagdollReactionParam`. No AI, perception, target, life or drops. Run for the Lizalfos only, to see whether its model
  set and red flash come with them.

## v0.9.23 (needs Longshot with longshot-patches/0004 as now: `actors.tint`)

- **The red flash, again**: v0.9.21 asked the game's enemy component for its flash, and the stand-ins have none
  (refused). The flash is now made as the game makes it, on the stand-in's models: the colour added to them, 2 x red x
  the enemies' `DamageColorIntensityCurve`, over their `DamageColorTime` (12 frames), a frame at a time through
  Longshot's new `actors.tint` (patch 0004, which replaces `actors.damageFlash`), then taken away.

## v0.9.22

- **Rests follow the save**: a resting Soul's time left is kept in the save's own data (`storage.save`, committed with
  the game's save; the new permission `storage`). Loading a slot brings back its rests as they were at that save, with
  the time left then; a save made before one began has none.
- **Try Again ends them**: a death (as Link or as a creature) is noted, and the save read again after it, or Link back in
  play alive, clears every rest: its tile's own icon and no timer. The title screen in between makes it a load.
- (v0.9.21's run: the grey tile works. The red flash was refused: the stand-ins have no enemy component, the one the
  game's flash runs on.)

## v0.9.21 (needs Longshot with longshot-patches/0004)

- **A resting Soul's tile turns grey**: `items.setUsableIcon` (patch 0004) shows `Item_M034d9bfb_Grey<id>` in its tile
  while it rests, its own icon again when it is ready. Those icons are the game's empty bottle at first
  (`tools/rest_icons.py`, which also unpacks the Souls' icons into `work/grey/`); `tools/grey_souls.py`, run on Windows,
  makes each Soul's own icon grey in their place.
- **The red flash**: when Link is hit while transformed (a hit, or a block the form cannot make), the stand-in gets the
  game's own damage flash (`actors.damageFlash`, patch 0004: the enemy component's damage colour, run from the enemy's
  data), as the enemies flash.
- Without patch 0004 both are skipped, logged once.

## v0.9.20

- **A resting Soul's time on the HUD**: its own icon, greyed, with the time left (m:ss) across it, top right, until it is
  ready (`src/restHud.tsx`; the new permission `ui.hud`). The quick menu's tile cannot show it: the Souls are made from
  the Boomerang, whose tile has no count, so the number Longshot gives it (set without error: v0.9.19's log) is never
  drawn. The tile's number is still set. The Mods tab's HUD layout page can move or hide it ("Resting Souls").
- (v0.9.19's run: dying as Phantom Ganon now ends the form first: "back to Link (Link fell)".)

## v0.9.19

v0.9.18's run: two hearts turned him back and ZR refused the resting Soul, but its tile showed no number, and dying as
Phantom Ganon left his stand-in and his flight's hum.

- **Dying**: Link's life is checked every frame in any mode (v0.9.18 checked only in play, and the game's death is not
  play), and a hit that leaves him at 0 ends the form at once, before the game's death takes over.
- **The tile's number**: each call and its answer are logged (an error was swallowed before), and the game's mode while
  transformed, to see what the next run shows.

## v0.9.18

- **A form takes two hearts at most**: hits that land on Link while he is a creature, and blocks it cannot make, are
  counted; at two hearts he is turned back by force and that Soul rests five minutes. Its quick-menu tile and HUD show the
  time left (minutes rounded up while more than a minute is left, then the seconds), ZR does nothing with it meanwhile,
  and the number goes away when it is ready. Turning back otherwise (B, the mask, another Soul) leaves no rest. The rest
  counts in real time, menus included, and is not kept past a restart of the game. (The icon cannot be greyed from a
  mod: Longshot offers the tile's number only.)
- **Dying as a creature**: the form ends as Link's life reaches 0, before the game's defeat: its sounds (Phantom Ganon's
  flight) stop and the game's death camera finds Link.

## v0.9.17

- **Phantom Ganon's view fixed at 1.8x**; its setting removed.
- **No block without a shield or a block**: a form marks whether it can block (`blocks`: the Stalfos's shield, Phantom
  Ganon's spear parry; the Lizalfos has neither, only dodges; a new form cannot unless marked). ZL still tracks and locks
  on; while it is held standing still, a form that cannot block plays no guard pose. Link's own block (ZL raises his
  shield, and ZL is the lock-on too, so it cannot be kept from the game; his shield cannot be unequipped from a mod) is
  undone when the game tells it: the hit's damage is taken from his life (what that enemy's hits took when they landed,
  one heart before any has), with the creature's flinch; at 0 the game's own defeat. Nayru's Love still blocks.

## v0.9.16

- **No hop after Phantom Ganon's attacks**: through an attack Link's own body is carried below the creature by its float
  (0.8 m), as when it is not attacking; the energy ball ended with him 0.8 m up for a frame and the creature drawn 0.8 m
  above that.
- **No teleport after a spear charge**: the no-climbing guard put Link back at the newest point of his ground trail,
  which a carried attack does not add to: after a charge into a slope that was where the charge began. Now only a point
  under a second old and within 3 m is used, else he is held where he is, a step back; the trail is cleared as a carried
  attack ends.
- (v0.9.15's run: the spear charge's hits were 0.3 to 4.7 m from him, the spear's own reach.)

## v0.9.15

The settings menu trimmed: seven old tests removed, each kept at what it did by default.

- Gone: Weapons in the left hand (the Stalfos's weapons stay in its right hand), ZL test: lift the creature, ZL test: no
  controller filter (the filter is always on while transformed), Lower the mask while transformed (never lowered), Show
  Link while transformed (always hidden), What a swing hits with (the weapon) and Who makes the hits (the game, with the
  creature's own weapon).
- The left-handed Stalfos stand-in (`Enemy_Stalfos_BrybleeFormL`) is no longer used.

## v0.9.14

- **The game's own energy ball by default**: Phantom Ganon's energy ball defaults to the game's ball and effects, the dark
  green orb (without Longshot's patch 0003 it is drawn, as before).
- **No hop after his energy ball**: an attack's ground was the stand-in's point, which Phantom Ganon is drawn 0.8 m above;
  his attacks were carried 0.8 m too high and ended with Link in the air, floating and landing by turns. The ground is
  now that point less the float, and just after a landing near the floor no new float begins.
- **His spear charge hits only when it reaches**: its hits begin at frame 150 (down low), not 135 (still high, halfway);
  the reach is measured from where his body is that frame, not the stand-in's point a frame behind, with 0.6 m to spare,
  not 1.2. Each hit logs how far the enemy was.

## v0.9.13

The ball study (v0.9.12) showed the game's own effects on Bryblee's ball: its effect file loads, given a moment.

- What showed: the finishing ball (邪悪光弾（決め球）), a dark green swirling orb with a gold rim that stays; the light
  ball (`LightBall_Light`), a yellow-white glowing orb; bursts for the shot (光弾発射), the guard branch, the hits and
  the ground hit (地面着弾). `LightBall_Dark` gives only light and shadow, the evil ball key (邪悪光弾) alone nothing new.
- **Phantom Ganon's ball: the game's effects** now defaults to the dark green orb, its choices named for what shows.

## v0.9.12

The game's own energy ball (v0.9.11 run): its dark glow's light and shadow showed, its particles did not.

- Light and shadow need no effect file; particles come from the ball's effect file, which is most likely still loading
  when the ball is 3 frames old. The keys are now emitted twice: at 3 frames and again at 40, while it is still in his
  hand.

## v0.9.11

Phantom Ganon's energy ball with the game's own effects, through a Longshot patch (`longshot-patches/0003`).

- Longshot gains `actors.emitEffect(actor, key)`: one key of an actor's effect link emitted at its next update, the way
  the game's own `OneShotXLinkSearchAndEmit` behaviour node does it (read from the game's code).
- Setting **Phantom Ganon's energy ball**, new last choice "The game's own ball and effects": the ball actor is made as
  before and its own effects are emitted on it, with no drawn ball. Which effects: the new setting **Phantom Ganon's
  ball: the game's effects** (its dark glow, the evil ball, the finishing ball, the light ball). Without the patch the
  ball is drawn as before, and the log says so once.
- The studies of a ball (the game's and Bryblee's) emit each of the ball's 25 effect keys in turn, one every 3 seconds,
  and log each name: whatever lights up names its key.

## v0.9.10

Phantom Ganon's energy ball, another try with the game's own effect (setting **Phantom Ganon's ball**: "Drawn, with the
game's ball actor (test)").

- The ball actor (`Bryblee_PhantomGanonBall`) now runs the real ball's every-frame tree after its own: the game's
  `DungeonBossGanondrof_Bullet_LightBall_PostCalcAI`, which sets the ball's dark/light switches and travel ratios each
  frame, the way the real one does in the fight. The ball's effect link reacts to those sets; the starting values alone
  (v0.9.5 to v0.9.9) showed nothing.
- Its switches are back to the game's own kind (true/false), as the real ball has them.
- Nothing else changed. If this shows no glow either, the next step is the Longshot patch (an effect call for mods).

## v0.9.9

- Phantom Ganon with ZL: he drifts to the side he turns to while he turns on the spot (his `Fly`, blending
  `Fly_L` / `Fly_R` by DirectionAngle, as the Lizalfos's side-walk), and his guard is no longer frozen (`Parry_Ready`
  plays on into its own loop; `guardHold` 20 held it still).
- The game's ball copy (`Bryblee_PhantomGanonBall`): its effect link's switches (`..._IsDark`, `_IsLight`, `_IsStrong`,
  `_IsGuarded`) are whole numbers in its blackboard now, not true/false: the aura's switch, which shows, is a whole
  number; the ball's, which did not, were bools. A test: the study's "energy ball (the mod's copy)" shows whether it
  glows now.

## v0.9.8

- Phantom Ganon's energy ball drawn as the boss's looks: a pulsing white core, its shell's glowing rim, a haze and
  flickering teal sparks, coming up as it charges and flying whole. Layers of the mod's own pictures
  (`assets/pgball_*.png`, made by `tools/make_ball_art.py`: original, none of the game's), billboards tinted and faded
  each frame. The game's own ball could not be used: the study showed the game removes its ball at once unless the
  boss fires it, and the mod's copy (`Bryblee_PhantomGanonBall`) showed none of its effects even standing still.
  Setting: drawn (default), the old picture, or drawn with that copy (a test).

## v0.9.7

- The forms' own sounds. The game's sound links play nothing on the stand-ins (their action triggers do not sound there,
  though the same effect-link triggers show), so the mod plays them: the creature's own assets, decoded from the game
  (`Sound/Resource/<archive>.bars.zs`, the whole of a prefetch wave from `Sound/Resource/Stream/`; DSP-ADPCM to
  16-bit WAV) by `tools/gen_form_sounds.py` into `sounds/<Soul>/` (game-derived: not committed, `.gitignore`).
  - Stalfos: steps and bone rattle, swings (the third cut's big one), attack and jump-attack voices, take-off and the
    sword's ground hit, jumps, hops, landings, hurt and guard voices, its laugh as it appears.
  - Lizalfos: steps, runs and its chain, its slash, attack and pre-leap voices, the leap, jumps, the step-jump, landings,
    hurt and repelled voices, its cry as it appears.
  - Phantom Ganon: his flight's hum (a loop), his swings, the spear charge (its build-up, voice, dash and end), the
    energy ball (its start, charge, his throw, its shot, its flight's hum moving with it, its burst), parry and hurt
    voices, his laugh as he appears.
  - Setting "The forms' own sounds". Permission `audio`.

## v0.9.6

- Link's sounds: v0.9.5's silent route marked only part of them: Longshot's sound table held 2048 sounds and was
  full ("route 15: 1203 ... the table is full"). The local Longshot change now also makes it 32768
  (`host/audio_source.h`, in `longshot-patches/0002-...`): rebuild the game.
- The energy ball: the game's own (v0.9.5) was made and moved but showed no glow. The picture is shown with it now
  (setting: both, the picture only, the game's only), and the study setting can make the boss's real ball or the
  mod's copy in front of Link, standing still, to see which glows.

## v0.9.5

- Phantom Ganon's aura: his effect link (ELink2 user `Enemy_DungeonBoss_PhantomGanon`) plays his barrier aura (key
  `バリア`: the stage-1 barrier auras, the miasma aura and four lights) while the blackboard value
  `Ganondorf_Common_CurrentDarknessAuraType` is 2. His AI sets it; the form's stand-in now has it at 2 from the start
  (a blackboard of its own: the template's table and `Bryblee_PhantomGanonAura`).
- His energy ball: a new actor, `Bryblee_PhantomGanonBall` (the cutscene stand-in with the boss's ball's model, effect
  and sound links and its blackboard, `..._IsDark` true from the start), moved by the mod as the picture was. Setting
  "Phantom Ganon's energy ball"; the picture shows until the actor is made, and stays if the game makes none.
- `tools/gen_pg_effects.py` makes both (and the ball's rows in ActorInfo / GameActorInfo); the v0.9.4 files are in
  `romfs-backup/v0.9.4/`.

## v0.9.4

- Link silent while transformed: his sound archives (`Player`, `Player_Child`, `Player_Adult`, `Weapon_Sword_*`,
  `Weapon_Shield_*`) routed with `audio.routeToPad(..., { mode: "silent" })`, set back to `"tv"` on turning back. The
  low-health beep stays (Longshot's controller-speaker mod routes it first). Setting "Silence Link while transformed".
- Needs a second local Longshot change: the `silent` route mode (`PadMode`), heard nowhere with or without a
  DualSense (`host/nn_audio.c`, `host/pad_speaker.c`, the schema). A Longshot without it: logged, Link heard as before.

## v0.9.3

- Lizalfos (and Stalfos) stand-ins: no cloth. v0.9.0's weapon physics was parented on the Dinolfos stand-in's, which
  carries the Dinolfos's waist-chain cloth and bone modifier: on the Lizalfos a strand of it stayed pinned where the
  form appeared and stretched as it moved away. Now parented on the dummy's, as before v0.9.0 (`tools/form_weapons.py`
  fixed too; the v0.9.2 packs are in `romfs-backup/v0.9.2/`).
- Phantom Ganon's view: a setting, 1.35x / 1.6x / 1.8x (default) / 2.0x wider, applied at once. The log gives the
  angle the game draws.

## v0.9.2

- Hops: Link's side hops and back flip (ZL + A with the stick sideways or back) play the creature's own hops.
  - Stalfos: `BackStep` (Step_L / Step_B / Step_R, picked by DirectionAngle -90 / 0 / 90), landing `BackStep_Ed`.
  - Lizalfos: side hops `SideStepDodge_St` > `_Lp` > `_Ed` (mirrored for the right); back flip `DodgeJump`, its jump away.
  - Phantom Ganon has no hops in his graph: he floats through Link's as before.
  - Each hop is paced to Link's last hop that way (the log: "down after N frames in the air").

## v0.9.1

- Stalfos leap: lands on its mark (0.3 m short), as the real one does. Its jump attack hits with its landing's stomp,
  the `Kick` sensor alone (`Atk_AtkFeet`, a cylinder 0.5 m round at its feet: its AttackParam's sixth attack), not its
  sword; v0.9.0 landed 1.7 m short, so the game's stomp never reached the Wolfos.

## v0.9.0

- Real hits: the Stalfos and Lizalfos stand-ins carry their creature's own weapon (`tools/form_weapons.py`): its attack
  sensor unit (Stalfos `Punch_R` on `Weapon_R`, `Kick`, `Punch_Upper_R`; Lizalfos `Body` on `Item`, `Elbow_R`), its sensors
  on Link's layer (`PlayerAttack`), their shapes, its `AttackParam` with the player's affiliation, its sword trail and
  XLink. Its own graph's `AtCollision` events turn them on, so the game hits: the enemy flinches, is knocked back, can
  block, with the hit's effects and sounds. v0.8's script hits reached the game as internal damage (life only: the
  Wolfos showed nothing until the third hit killed it).
- Setting **Who makes the hits (test)**: the game (default) or the mod's blade test, to compare. Hits are logged with
  who dealt them; blocks of the stand-in's blows too.
- The packs as they were are in `romfs-backup/v0.8.9/` (not committed): copy them into `romfs/` to roll back.

## v0.8.9

- Hit frames from the game itself: each attack's `AtCollision` events in `AnimationEvent/AsNode/Enemy_<creature>.root.baev`
  (the frames the game turns its weapon's hit shape on). Stalfos slash 35-42; triple cut 35-42, 77-88, 186-192; leap
  63-69 (its landing). Lizalfos slash 32-41; leap 69-78 (JumpWeaponAttack 9-18). The old windows were study guesses
  (triple cut's second 110-132: 22 frames late). 2 frames' slack before, 3 after; the v0.8.7 speed guess is dropped.
- Read with the BFFH layout in OoT Character Select's NOTES.md; the nodes matched to clips by their frame counts.

## v0.8.8

- The missed hits: every lookup for enemies (swings, the blade, the leap's mark, the energy ball, the drawings) now asks
  for the nearest first, with room for 64. `actors.list` gives actors in the order they appeared unless asked for the
  nearest, and Link's hidden gear, Navi, the cameras, grass and rupees filled the 16 places first: the Wolfos was not
  looked at while the blade went through it. (Every version since v0.5 had it.)
- A swing still hurts for 6 frames after its tip was last fast (a touch just after the fastest moment was lost).

## v0.8.7

- A swing hurts while its blade swings: the tip moving faster than 0.10 m a frame (6 m/s) against the creature's body,
  within its attack's hit window widened 15 frames before and 12 after. v0.8.6 used the windows alone, from the old
  studies: a blade that went through a Wolfos outside them did nothing (video 58 s), and one already resting on it when
  a window opened hit before the swing (hits all at frames 36-38). Show the hit areas: red while it can hurt.
- Each attack logs the blade's top speed and how near it came to the nearest enemy, when, and whether it could hurt then.

## v0.8.6

- Stalfos weapon shape from the grip (`Weapon_R`'s origin) to the tip, 1.9 m: the game's box also runs 0.68 m back past
  the hilt, which reached into the arm.
- Setting **Weapon hit thickness (test)**: the reach round the blade's line, added to the game's own radius (0.15 m
  Stalfos, 0.08 m Lizalfos, too thin: bodies the swing met were passed). +0.3 m by default; drawn as three rings on the
  blade.

## v0.8.5

- Swings hit with the weapon's own hit shape, as the game gives it each creature (`Phive/ShapeParam/Enemy_<creature>_Atk_0`
  on the bone its sensor names): Stalfos, its sword, a box 2.6 m along `Weapon_R`; Lizalfos, its blade, a capsule
  0.9 m along `Item`. Its place each frame from the stand-in's bones (`actors.pose`). A hit is the blade within its
  radius plus 0.5 m of an enemy's body (feet 0.2 m to 1.6 m up), tested between frames. The v0.8.4 area ahead hit in
  mid-air (Lizalfos) and before or after the blade got there (Stalfos). Stalfos leap's window from frame 56: the
  blade decides the moment. Setting **What a swing hits with (test)** brings the old area back to compare.
- **Show the hit areas** draws the blade (red on the hit frames) and each enemy's body, green when the blade reaches it.

## v0.8.4

- Setting **Show the hit areas (test)**: draws what a swing tests, a cylinder (`radius` + 1.2 m round a point `reach`
  ahead, 1.5 m under to 3 m over the feet), gold, red on the hit frames, and a ring on each enemy near it at the point
  tested (green inside). For tuning each form's `reach` and `radius` to its weapon.
- ZL's mark follows the game's own lock-on, by Navi (she flies to the enemy it holds); v0.8.3 took the nearest enemy
  in front, which with two Wolfos could be the other one: a leap and its slash at the wrong Wolfos.
- Every A that is not a leap is logged with why (no ZL, stick sideways or back, no leap): to find the missing slashes.

## v0.8.3

- Turning on the spot (ZL held on an enemy that moves round it): the Stalfos and the Lizalfos step to the side they
  turn to (their side-step clips: Stalfos `Walk` as SideWalk_L/R, Lizalfos `SideWalk`), paced by how fast they turn,
  then back to their guard; before, the guard pose just spun. Their Turn clips turn the Root 270 degrees themselves,
  so they are not used (the facing is set every frame). Phantom Ganon floats: unchanged.
- Stalfos leap: follows its mark through the air (a Wolfos springing at it after take-off was landed on); its hit
  from the blade's impact, frames 65-87 (was 63, in the air); ZL + A during an attack is kept and the leap cuts in
  once that attack's hit is done (was lost); a hit on Link no longer cancels a leap (a bite in the crouch did).

## v0.8.2

- Stalfos leap: aimed again as it leaves the ground, after its 24-frame crouch, at where its mark is then (a Wolfos
  hops back during the crouch: v0.8.1 landed where it had been and missed, 2 leaps in 10). No least distance now: an
  enemy already in reach is slashed where it stands, not jumped onto (v0.8.1 leapt at least 1.5 m, landing on it).
- Stalfos walk: its steps' pace follows Link's speed over the Stalfos's own walk speed (3.0 m/s, `WalkSpeed`) through
  its graph's `MoveSpeedRate`; v0.8.1 always played full pace, too quick when Link walks slowly.

## v0.8.1

- ZL + A (Link's jump attack) is now the form's own leap for the Stalfos and the Lizalfos, at the enemy ZL holds.
  v0.8.0 left ZL + A to the game: Link's jump attack (sword out) or roll, with the creature only showing its jump pose
  (`JumpAttack_St`, `PreAttackJump`) and its guard. The A is kept from the game while held, so it works with the sword
  away and never rolls. With the stick sideways or back, ZL + A is still Link's side hop or back flip.

## v0.8.0

- The Stalfos's and the Lizalfos's leaps (Y, the last attack of each combo) now go where the real ones go: up in an arc
  and forward to their mark (the enemy ZL holds, else the nearest one ahead), landing their reach short of it; with no
  enemy ahead, a set distance. Their clips are animated in place (the Root bone never moves: the real creatures' AI moves
  them), so the form carries Link's body and the creature along the arc itself.
- Lizalfos: 2.5 m up (`JumpYHeight`), lands 2.0 m from its mark (`JumpAttackingDistance`), 1.5 to 8 m; 5 m with no mark.
- Stalfos: in the air 38 frames as in the study (v0.7.9 played 24), about 1.0 m up (no game value found yet; worked
  out from the Lizalfos's arc), lands 1.7 m from its mark, 1.5 to 7 m; 4 m with no mark. Its hit window moves to
  frames 63-85, as it lands.
- A wall in the way or a ledge ends the forward travel there, as the charge does.
- Study: logs every frame while the real creature's state is a jump, with its height, to check the leaps against.

## v0.7.9

- ZL found, for good: every failed lock-on had a Soul selected (`chosen usable Soul`), every working one the Deku Nut.
  Longshot's host keeps ZL and ZR from the game while a registered usable item is selected (`items.registerUsable`:
  "the host reserves ZL/ZR from native item use"; `host/pad_mods.c`, bits 8 and 9). The local Longshot change reserves
  ZR only (the Souls' transform), so ZL reaches the game: its lock-on, Navi and the camera. Needs a Longshot rebuild.
- The v0.7.8 mask lowering was not the cause: off by default (setting kept as an old test).

## v0.7.8

- ZL found: the game's own lock-on does not take while the Bryblee mask is worn, transformed or not (run 2026-12-14
  17:52: plain Link, mask on: LockOnWait, Navi never locked; mask off: LockOnMove, Navi LockOn). The worn mask's pack
  is the game's Zora mask's, byte for byte but its model: the game's own rule. Transformed, the mask is lowered in the
  game's state (`PlayerStatus.IsActiveHeadArmor` 0, setting **Lower the mask while transformed**, on) and put back on
  when Link turns back; the form counts it as worn meanwhile. D-pad up while transformed takes it off for good.
- Walls (v0.7.7) confirmed: no climbing.

## v0.7.7

- Walls: the stick's way in the world (its angle from the camera's facing; the sign of its x learned from how Link
  moves while free) is probed by a ray at waist height 1.2 m each frame; while a wall is within 1 m that way, the
  controller filter takes out the part of the stick that pushes into it (along the wall and away stay). Link stops
  short, turns and slides along walls, and does not touch vines (v0.7.5/0.7.6 probed along his movement: stopped, he
  probed nothing, crept on and climbed). `a wall N m ahead: the stick kept from it` logged.
- ZL: lifting the creature 4 m did not let the game lock on (Link took LockOnWait, Navi never locked). Next tests:
  plain Link with the mask on (no transform), and the new test setting **ZL test: no controller filter while
  transformed** (takes effect at the next transform).

## v0.7.6

- Climbing (run 2026-12-14 17:34, Show Link on): Link hung on vines with the game's Let Go (B) / Jump (X) prompt:
  `press()` did not reach the game. The let-go's B is now held by the controller filter itself (8 frames, every 16
  while he climbs), and a climbing Link never starts a float (v0.7.5 floated him: `landed after floating 0.0 m` over
  and over). The 1 m wall ray stopped him once only: the vines do not seem to be in a ray's collision.
- The float after a spear charge that ends over a gap sinks at once, 0.12 m a frame; past its 8 m (or 30 frames
  still) 0.08 m a frame (was 0.05 after 60).
- ZL: with Link shown, he takes LockOnWait (ZL held, no target) and Navi never locks: the stand-in's body around him
  is the suspect. Test setting **ZL test: lift the creature while ZL is held** (4 m up).

## v0.7.5

- Climbing never begins: each frame a ray at waist height 1 m along the way Link moves; while he moves toward a wall
  (a surface that is not a floor; walls, vines, ledges, objects; not creatures or water) the controller filter keeps
  the left stick from the game, so he stops short and no climb, ledge grab or climb prompt starts. Steering away moves
  him on. (`a wall N m ahead: stopped short` logged.) The v0.7.4 hold and let-go stay as the fallback.
- ZL (Link Sword Log v0.2): plain Link locks on (LockOnMove; Navi LockOn, LockOnEnemy). Transformed, Navi reaches
  AttentionEnemy and no lock-on starts. The run had Show Link off; next: the same with Show Link on.

## v0.7.4

- No climbing at all: while Link is in a climbing state (and 10 frames after) he and the creature are held where he
  stood on the ground the frame before it began, as he lets go (B). The creature stops at the wall (v0.7.3 let it
  start up it before letting go).

## v0.7.3

- Climbing: moving Link did not end a climb (v0.7.1 put him back 49 times while he climbed on, and put a floating or
  lunging creature back where it had started when Link grabbed a ledge). Now a climbing state makes Link let go
  himself: B pressed for him (let through the controller filter, and not turning the form back). `no climbing (<state>):
  let go` logged.
- The float glides on its own point (v0.7.2 put Link at his snapshot, a frame behind, and pinned him at the edge): at
  the level it left the ground, on its way (its last step on the ground; still after a lunge), 8 m (or 2 s still),
  then sinking 0.05 m a frame to the ground; a ray below lands it, a ray ahead stops it at a wall. No fall damage
  while floating, landing included. `floating off the ground`, `landed after floating N m` logged.
- Test setting **Show Link while transformed**: Link stays drawn under the creature, to see whether the game's own ZL
  lock-on (the camera and the target mark) needs him visible. The creature's own ZL facing works (`ZL on Enemy_Wolfos`).

## v0.7.2

- Phantom Ganon floats (`float`): drawn 0.8 m above Link; when the ground goes from under Link he is held at the
  level he left it from for up to 8 m across (a ray down below him each frame: where ground is right under that level he
  lands on it; past 8 m he falls), with no fall damage while held. Link himself stays on the ground otherwise: held in
  the air all the time he would walk as a falling Link (no control). His spear lunge goes on over gaps at its level
  (v0.7.0 stopped it at a ledge: `lunged 2.8 m (stopped at a ledge)`), and his attacks start and end at 0.8 m.
- Cuttable plants (`Land_...`, which have health) are no longer ZL or energy ball targets (v0.7.0 shot a plant).

## v0.7.1

- No climbing while transformed. Link's body slot is read each frame; a climbing state of his graph
  (`Player_Child.root.asb`: ClimbSt, ClimbWait, ClimbMove, ClimbJump, CliffHold..., Ladder..., SwimHangClimb,
  SwimToClimb) puts him back where he stood on the ground a third of a second before, 0.3 m back from the wall
  (`no climbing (<state>)` logged). Not during a carried attack (it places Link itself).

## v0.7.0

- Link's body goes with the creature's. A stand-in has no body of its own that enemies aim at or can hit (the game's
  enemies track and hit Link only), so through an attack that moves the creature (Phantom Ganon's lunge and his flights
  in the spear charge and the energy ball) Link himself is put at the creature's point each frame, in the air too:
  enemies aim there, the ground's attacks pass under him, and the camera rises with him. His fall is measured from
  where he lands (`player.resetAirPeak` each frame of the carry and 30 after): no fall damage from 4.6 m.
- Not possible with Longshot's API: a hitbox the size of the creature (a Stalfos's height on a child Link's body), or
  enemies targeting the stand-in itself.

## v0.6.9

From the Phantom Ganon study in his room (2026-12-14: 4 energy ball rounds, 2 spear charges, his parries and downs):
- Spear charge (Y), 412 frames: SpearAttack_Ready 110 (rising to 4.4 m and hovering), SpearAttack 91 (diving to
  0.3 m over 45 frames while carried 15 m ahead), SpearAttack_Turn 52 (low), SpearAttack_Return 99 (rising back to
  4.4 m where the charge ended; the real one flies 22 m back), SpearAttack_End 60 of 135 (coming down). Hits from
  frame 135 to 250, while he is low. Heights are `alt` points eased between.
- Energy ball (ZR), 195 frames: BasicAttack_Start 30 (rising to 4.6 m), BasicAttack_Loop 60, BasicAttack_Shoot 105
  (thrown at frame 104, down at the target or 45 degrees), coming down over its last 30.
- His guard stays Parry_Ready held (he parries with Parry_Ready > Parry, StrongParry_Ready > StrongParry).

## v0.6.8

- Phantom Ganon throws his energy ball down, as in his fight: at the target (the ZL one first, else the nearest enemy
  in front), or with none ahead and down at 45 degrees to the ground (as far ahead as his hand is high, about 5.5 m).
  Where it lands it bursts: each enemy within 2 m takes the hit. (v0.6.7 flew it level from his hand.)

## v0.6.7

- On the opened Longshot every state plays (v0.6.6 held it to `accepted` + `extra` and skipped BasicAttack_Loop and
  BasicAttack_Shoot: no energy ball charge or throw).
- ZL: the creature locks on by itself: the nearest enemy within 15 m (the one in front first), kept while ZL is held,
  faced walking or standing (`ZL on ...` logged). Standing with ZL held, its guard is braced and held (Stalfos
  GuardShock at frame 8, Phantom Ganon Parry_Ready at 20, speed 0), not played once.
- Study: an enemy of that kind already within 120 m is watched, not made (Phantom Ganon fighting in his room, for three
  minutes, never removed); its hits on Link and Link's on it are logged. v0.6.6 made a second, frozen one beside him.

## v0.6.6

- The controller filter (Y, B and X kept from Link while transformed) is on only while he is transformed, and until
  the buttons that turned him back are let go. v0.3 to v0.6.5 kept a filter on all the time; a filter stands between
  the game and the pad (a frame late), the suspect for ZL lock-on not working, transformed or not.
- The lunge follows the ground: each frame a ray down two steps ahead sets its height; a rise of more than 0.6 m in a
  step or no ground within 2.5 m (a ledge) ends it there. The creature keeps its facing through an attack.
- Phantom Ganon rises 2.75 m for his energy ball: the real one floats 2.76 m above Link (study, 2026-12-14). The study
  found him in the forest invisible and stuck in Run: a boss outside his arena does not start his fight.

## v0.6.5

- The lunge moves from its own point (Link's snapshot is a frame behind a position write, and v0.6.4 set the creature
  to both in turn: the stutter). Its ray is at 1.2 m and a floor or slope it meets (normal up) no longer shortens it.
- Phantom Ganon rises 1.8 m through his energy ball attack (eased up over 30 frames, down over the last 30); the held
  ball follows him (offsets, moved by the game), the thrown one starts where it was.
- Study setting **Phantom Ganon** (Enemy_DungeonBoss_PhantomGanon in front of Link for a minute): his own plays, and
  every 15 frames his height above Link, how far he went and the state he is in.

## v0.6.4

- Phantom Ganon's lunge is 10.5 m (three times v0.6.3's), over the same 45 frames.
- ZR is his whole energy ball attack: BasicAttack_Start 30 (the arm raised), BasicAttack_Loop 60 (the ball made in his
  hand and grown from a fifth of its size to the whole, `hold` 2.9 m up, 0.4 m ahead), BasicAttack_Shoot 75 (thrown at
  frame 104 of the attack, the held ball flying on). A hit or a turn back before the throw takes the ball away.

## v0.6.3

- Phantom Ganon's spear charge lunges: through SpearAttack (45 frames) Link and the creature are moved 3.5 m straight
  ahead, fast at first and easing to a stop, and stay where the charge ends. A ray at chest height along the way (walls
  and objects, not creatures) shortens it to 0.6 m short of what it meets. v0.6.2's velocity write did not move him (his
  controller sets his speed every frame). Logged: `lunged N m`, `the lunge stops short at N m`.

## v0.6.2

From the game files (romfs `AS/<creature>.root.asb` state names, `Model/<creature>_Animation.anim.bfres` clip lengths):
- Attack steps last as long as their clips: Lizalfos WeaponAttack 58 (was 80), JumpWeaponAttack 33 (was 67), the
  stall after its attacks (the last pose held); Stalfos leap 145 (was 175).
- Stalfos WeaponTripleAttackChance (Attack_1 + Attack_2 + Attack_3 + Attack_3_Ed, three cuts) is segmented: each cut
  needs its own press, and the attack stops after a cut no press came for. The combo is five swings, as Link's.
- Phantom Ganon: Y is his spear charge, one long attack: SpearAttack_Ready 50, SpearAttack 45 (Link carried forward at
  14 m/s, everything in front hit once), SpearAttack_End 60. He flies when moving (Fly_F). His view is 1.35x wider
  (permission `camera.write`, new: the game asks once).

## v0.6.1

Combo timing from Link Sword Log (2026-12-13): Link's sword is a 5-cut combo (CutS1 to CutS5), each cut after a short
ChargeWait; the cut's hit lands 3-5 frames in, the next cut starts 20-33 frames in when a press came during the cut (up
to about 25 frames in); a press 30 or more frames in starts CutS1 again; extra presses are dropped. The forms now do the
same: one press from an attack's start to 20 frames after its last hit chains the next attack, which cuts in 4 frames
after that hit (the recovery skipped); a press with no attack under way always starts the first attack (v0.6.0 went on
from the last one within 30 frames, so a fresh press could start a Stalfos on its leap).

## v0.6.0

- Needs the local Longshot change for its full moves: `game/crates/api/src/services/animations.rs` (branch
  `bryblee-4.1-port`) no longer refuses a `play` name missing from the list Longshot reads from the graph (that list
  misses `Wait` and `WeaponAttack` of the Stalfos and Lizalfos). At each transform the form tries its first extra state;
  when it plays, the form uses its own `Wait`, `Run`/`Walk`, slash and whole leap (`extra`, `fullAttacks`), else the
  v0.5.3 idle cycle and substitutes.
- Y works as Link's sword combo: a press starts the first attack, one press in an attack's combo window (from 6 frames
  before its first hit) chains the next, presses before the window are dropped, the combo ends after the last attack,
  and a press more than 30 frames after an attack ends starts a new combo. Mashing gives one combo, not a swing a press.
- Link's own sword is logged by the separate mod `D:\LongShot4.0\mods\LinkSwordLog` (spyderweeb/link-sword-log).

## v0.5.3

- Idle: the real idle (`Wait`) is not in Longshot's list of states `play` takes for the Stalfos and Lizalfos graphs
  (`game/crates/api/src/services/animations.rs` checks the name against `game_core::anim::names`, which misses it), and
  the stand-in never asks for one itself. Standing, a form now moves through `idleCycle`: Stalfos NoGuardWait >
  DictionaryPose1 > NoGuardWait > DictionaryPose2; Lizalfos WaitBeforeProvoke > WaitBeforeEscapeRun > WaitBeforeProvoke >
  Uproar (its taunt). Each restarts (a one-shot plays again) and cross-fades over 15 frames.
- Y: every press during an attack is kept (up to 6) and each plays as its own swing, in turn (was: one press kept).

## v0.5.2

- An attack (or attack step) whose state is already in the slot starts again: the slot is emptied and the state played
  the next frame (the game ignores a play of the state already playing). Fixes every other Lizalfos slash being lost
  when Y is pressed right after its leap (both end in JumpWeaponAttack).
- Hits skip actors of type `Default` and files ending `Drop` (the Deku Baba's `Enemy_Dekubaba_DekuStickDrop`, which
  took every second hit in v0.5.1).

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
