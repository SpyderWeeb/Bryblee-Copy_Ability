# Bryblee 1.1.0 (Longshot 4.3 mod)

A Longshot 4.1 to 4.3 mod for the Ocarina of Time remake (game 1.1.1). With the Bryblee Mask worn and an enemy's Soul chosen in Quick
Select, ZR turns Link into that enemy, with its own idle, moves and attacks; B turns him back. There are 32 Souls, found in play:
beaten enemies drop theirs, beaten bosses give theirs to Link. What each can do is told as it is found, and in the pause menu
(System, Bryblee Souls). The mask is in a chest in Mido's house.

## Install, as a player

Download `Bryblee-v1.1.0.zip`, take out `Install Bryblee.exe` and run it. It makes the mod on your PC from your own copy of the
game and puts it in your Longshot profile. `installer/package/README.txt` says all of it.

It is a download and nothing more: neither the installer nor the mod goes online, looks for updates or sends anything. One step
does, and only on a yes: "Longshot for Bryblee", for which Longshot's own builder downloads its build tools.

## Build, from this repository

- **`installer/`** is the whole of it: the installer's code, the recipe that makes the mod's game files from the game's own, the
  mod's code, pictures and mask, and the source of Longshot with Bryblee's changes. `installer/Make Installer.bat` makes
  `Install Bryblee.exe` and the zip (Windows, Python 3.10 or later). `installer/MAKING.md` has the rest.
- Without the .exe: `python installer/package/builder/build.py --game <your game folder> --out <a new folder>` makes the mod's
  folder; put it in your profile as `mods/bryblee`.
- **Not here: anything of the game.** `romfs/` and `sounds/` are made from your own copy, and are not to be shared.
  `romfs-manifest.txt` lists the author's, with size and SHA-256.
- `src/`, `patches/`, `mod.toml` are the mod itself; `tools/` are what its game files were first made with, written for the
  author's folders; `docs/adding-souls.md` tells how a Soul is added.

## Version numbers

`1.1.0`: the first number is a full release, the second a feature release (a revision), the third a bug-fix release. Each set of changes put into the
game gets the next number.

## v1.1.0, the feature release after v1.0.3 (made on the author's PC as v1.0.4 to v1.0.9)

- **Under water** (Stinger, Biri): Link needs no air and loses no hearts, his bubbles are not drawn, and the two Souls are
  lit in Quick Select there (from v1.0.9: `IsUsableSelectItemInWater` alone did not do it).
- **A first find under water** ("You got the ...") is carried along unseen and put on Link once he is himself again, where the
  game shows it (`src/later.ts`). It is taken then, not before: leave the place first and it lies where it lay.
- **Soul icons show their creature**, over the game's bottled Poe (`tools/soul_icons`, from the player's own game).
- **People are frightened** of a creature that comes by (`src/fear.ts`).
- **The big ones need room** (`src/room.ts`; the sizes are `ROOM` in `src/transform.ts`): Volvagia 18 m, King Dodongo, Gohma,
  Ganon and Twinrova 15, the Peahat 14, the Moblin 10, the Dodongo 6, each with a height; three fifths of that under open sky.
- **The mask is on the D-pad's up** as soon as Link has it, once for each save (`src/maskSlot.ts`).
- **The Baby Dodongo's blast** (v1.0.5): its bomb is in front of it from the start, the fuse's flame hidden, no longer
  4 m under the ground, where it was lost by the hidden grotto of Hyrule Field; one lost early is replaced once.
- **v1.0.6**: the bomb is never seen (hidden before it is brought up); ZL shots go to whom the game's own lock-on holds
  (`player.target`), hand-aimed ones to the very point the reticle shows; tall enemies are hit by their whole body (`TALL`), the
  Peahat's root for double, and an enemy a shot hits flashes red. In a scene Link is there and seen: his materials are hidden, not
  his model (`veil`), and the creature makes way; after a short scene he is the creature again. Ruto's bottle waits too.
- **v1.0.7**: the creature is not seen in a scene (a first look at a place, the owl, a first find): the game hides its
  stand-in itself (`patches/Scenes`, made by `tools/gen_scenes.py`; keys only). The Baby Dodongo's bomb waits out its fuse high
  over it and no longer knocks against it and the ground. Under water Deku Sticks, Nuts, bombs and arrows new to Link wait too
  (their mark is the item's, `Item_DekuStick`), and Ruto's bottle is taken away with its bubbles.
- **v1.0.8**: over water, or turned into in the middle of a jump, the Biri and Stinger drop as Link falls (they glided, and took the
  water's surface for ground); down along a bank they swim off (the wall beside them was taken for one all round); a first find under
  water is taken when touched: within the game's own reach under water, 1.2 m for the child, 1.4 for the adult (it was 4 m).
- **v1.0.9**: in Quick Select a Soul too big for the place Link is in is dimmed as the game dims an item (`lookTick`: the place measured as
  he goes, by the numbers of `ROOM`), and in water the Biri's, Stinger's and Tektite's (v1.1.0: blue there, it stands on the water) are lit there and on ZR's icon. The game dims every item
  as he swims before it looks at the item's own row, so this takes Longshot patch 0009 (`items.setUsableLook`); without it the big ones
  have the grey icon of a resting Soul and the three stay dim. **The D-pad's picture** is on the HUD as soon as Link has the mask:
  the game leaves it off until Navi's lesson on it is over (`ActionGuide_IsEnd.Navi`), so that lesson counts as over from then on.
- **The installer** draws the Souls' faces on the player's own PC (`installer/package/builder/icons.py`), makes Longshot with all nine
  changes, and offers it again to whoever has one made for an older Bryblee.
- New permissions: `gfx.particles` (hides the bubbles) and `actors.sound` (people's own cries).

## Needs a patched Longshot

The installer makes it, from Longshot 4.3.1 with `longshot-patches/4.3.1/0001` to `0009`.
On the author's PC: `Dev\Longshot-build\Build Longshot.bat`. What follows was written for 4.1; the
changes are the same, but for the Quick Select filter, which in 4.3 works through Longshot's own.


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

## v1.0.3: stairs, for the rest that float

- Phantom Ganon, Ganondorf, Twinrova, Kotake, Koume, the Poe, Biri and Stinger float over Link as he walks. Up stairs they were
  jerked up at every step, and steep steps were flown over as walls, one hop after another; down stairs they floated out at the
  height of the first step and dropped. They are drawn along the line through the stairs now, no step is a wall to them, and no
  float begins while the stairs go on. Walls, ledges, gaps and level ground are as they were.

## v1.0.2: nobody to talk to, and stairs

- A creature talks to nobody. Near someone who does (3.5 m, or whom Navi points out), A is kept from the game and "Talk" is not
  shown, as near a pot or a chest. A door ahead of Link still opens.
- The Keese, Guay and Peahat fly evenly up and down stairs. Each step was a wall at their knees: held there, lifted over it, set
  down, and again. They follow a line through the ground at five places along their way.

## v1.0.1: Longshot 4.3.1

- The installer's changed Longshot is made from 4.3.1. A 4.3.1 builder refused the 4.1.0 source of v1.0.0 ("too old to build: its
  tools.lock names no openxr").
- The eight Longshot changes are in `longshot-patches/4.3.1/`. Two are not as they were: Link's sounds are left out on Longshot's
  new, faster mixing path too, and the Quick Select filter goes through Longshot's own filter, at the same place in the game.
- The mod runs on 4.1 and 4.3: `sphereCast` of `longshot/world` is gone in 4.3 (`cast` took its place), and its import alone would
  have kept the mod from starting.
- The installer: the third button says "Press Install first" until Bryblee is installed, and a Longshot newer than the installer
  knows is told so.

## v1.0.0: the first release

- The mod is v0.17.0's. The installer and the builder are in the repository, in `installer/`.
- **The installer looks for no updates**: it no longer compares the Bryblee in a profile with its own, has no Update button, and
  keeps no copy of the one before. It installs what is in it.

## v0.17.0: made for players

- **The settings for testing are gone**: the Souls of one group at once, the Souls taken away, the hit areas drawn, a real enemy
  studied. Two are left: **Transformation damage** and **Unlock every Soul**, which gives Link every Soul he does not have (also
  when it is turned on before a save is loaded).
- For whoever adds a form: `SHOW_HITBOX` and `studyTick` in `src/transform.ts` do what the two settings did.

## v0.16.5: a rest runs in play only

- **A Soul's rest went on in the pause menu**: it was timed by the clock on the wall. It has a clock of its own now
  (`playClock` in `src/transform.ts`), which runs only while the game does with Link in it: not in the pause menu, Quick Select,
  a cutscene or a loading. The same for the time after which an unused Peahat or Leever is whole again.

## v0.16.4: a Soul that must rest

- **A notice as a Soul must rest**, top middle for five seconds: why (too much damage, its time up, the Baby Dodongo's blast) and
  the time until it is ready, counting down. The same when ZR is pressed with a Soul that still rests (`src/restNotice.tsx`).
- **Three minutes of rest** after two hearts taken, five before. The Peahat's and Leever's two minutes and the Baby Dodongo's 30
  seconds are as they were.
- The controls are no longer shown as a Soul is chosen, nor in the mod's own "You got" notice: they are on the Bryblee Souls page
  and in the game's "You got" box.

## v0.16.3: the Souls to read in the game

- **Bryblee Souls**, a button on the pause menu's System page, opens a list of the Souls Link has with their controls
  (`src/soulBook.tsx`). They have no slot on the Items page: its slots are the game's own layout's, so v0.16.2's descriptions
  could be read nowhere but in the "You got" box.
- As another Soul is chosen, its controls are shown for eight seconds (setting "Show a Soul's controls when it is chosen").
- Two more permissions: `ui.pausemenu` (the button) and `ui.window` (the list).

## v0.16.2: each Soul tells its controls

- The box under "You got the ... Soul!" and the mod's own notice say what the form can
  do: its attacks, its ranged attack and its magic, flight, block, dodges, what turns it back. For the Tektite, that ZR changes
  its colour and that the blue one skates. One list, `CONTROLS` in `src/souls.ts`; `tools/soul_texts.py` writes it into the
  picked-up items' texts, `src/content.ts` into the usable Souls'. Up to three lines of 44 characters, as wide as the game's.
- The Bryblee Mask's own box says that B turns back into Link.

## v0.16.1: ZL keeps the way it faces

- **ZL with no enemy ahead swung the Tektite, and the camera, back to where Link had last looked.** The stick turned the creature
  alone; Link under it stood as he had, and ZL goes by him. He is turned with it now, each frame (`faceLink` in
  `src/transform.ts`). The same for the fliers, the swimmers and the blue Tektite on water, which the mod moves.

## v0.16.0: the blue Tektite

- **ZR turns the Tektite blue, and red again** (`blue`, `colourAsk` in `src/transform.ts`): the same transformation, its hearts and
  its Soul's rest go on. The other stand-in is made unseen and takes the first one's place once its animations are up.
- **The blue one stands on water and skates over it** (`skates`, `skateTick`), as the game's own: the stick is its way, up to 8.4 m/s
  (its MovementParam's DashSpeed), and it glides on when let go. A with the stick, or ZL + A, its leap from the water. It gets onto
  it by a leap, by the stick held toward water at a low shore, or by turning blue in it; off it at a shore, or up a bank of up to
  1.7 m. On land it is as the red one. ZR does nothing on the water. The red one is turned back to Link in deep water, as before.
  Transformed while Link swims, it is blue at once.
- Its stand-in, `Enemy_TektiteBlue_BrybleeForm`, is the red one's with the blue one's model and effects:
  `tools/tektite_blue.py <game romfs> <mod romfs> <out>`, after gen_forms.py and form_weapons.py. Its sounds on water are the game's
  (`skate`, `stroke`, `splash` in `tools/gen_form_sounds.py`). The clip the enemy skates about with (Wait_Water_2) is not used: it
  goes up to 2.5 m off its place by itself. Skating plays Wait_RapidsWater, its paddling in place.

## v0.15.5: a boss's Soul, and swimming

- **A boss's Soul is given to Link with the game's own "You got the ... Soul!" scene.** Gohma's came without it: the scene of her end
  runs on while the game says it is in play, so the Soul was put on him when he could not take it, and the mod's own notice came
  and went before he could be moved again. It waits now until the player moves him. Nothing is dropped: it is not seen in the
  world and stays on him until he has it (`src/drops.ts`). The setting "Every group 3 Soul at once" gives them this way too.
- **The Stinger and the Biri swim** (`swim`, `seaTick` in `src/transform.ts`). In water too deep to stand in: X held goes up, A held
  goes down to the bed, else they keep their depth, under the surface. Before, Link swam over them with his Dive and Dash
  prompts, and dived. The prompts are hidden and his dive and dash kept from him. They climb a bank up to 1.7 m by swimming
  against it at the surface. They do not drown (the game hurts Link from 7 seconds under on); B turns back to Link where they
  are, and he comes up unhurt.

## v0.15.4: the mask on Link's face is drawn

- The game tells whether a model is in view by a sphere **for each bone** its mesh uses, in that bone's own space (all 1,426 of its
  shapes that were read have it so). The worn mask's mesh uses 63 and had one: the 62 after it were whatever came next in the file,
  and the mask was skipped as out of sight. The one held up uses one bone, and was drawn. `make_mask.py` writes each bone's own
  now, and its box as the game's is measured, and stops if a point is outside its bone's sphere.
- The 5 seconds of still hair of v0.15.3 are gone.

## v0.15.3: the mask on Link's face (being found)

- v0.15.2 drew the mask Link holds up, not the one he wears. The worn one's model has the hair's 62 bones: their lists came after the
  mesh in the file, where the game's own files have them before it; they are there now. Its memory (`InstanceHeapSize`) was
  set higher than any piece the game lets Link wear; it is within theirs now.
- For the test: the log says what the worn mask is (shown or not, where, its bones), and the first time after a start its hair is
  left still for 5 seconds before the script moves it.

## v0.15.2: the mask held up is drawn

- In v0.15.1 the chest and icon worked, but no mask showed on Link's face or in his hands. Its model has one bounding sphere, and
  `make_mask.py` wrote three: the second lay over the count of what is drawn up close, and made it 0. It writes one now, and
  stops if any distance would not draw the whole mask.

## v0.15.1: the mask's files are taken

- **The mask, its menu icon and its chest did not work in v0.15.0** (another picture for an icon, nothing on Link's face, a chest that
  could not be opened): the mask's nine files were packed without their unpacked size in the header, which every file of
  the game's has, and the game refused them. The chest waits for what is in it, so it could not be opened either. They are packed
  as the game's own are now (same contents), and the author's install step refuses a file that does not say its size.

## v0.15.0: Bryblee's own mask, Glimmerwing

- **A new mask**, modelled for this mod: a sleeping fairy's face with a gold rim and a gem, four wings and long purple hair.
  It takes the Zora mask's slot, as before. The old mask's model, pictures and icons, which were another mod's, are out of
  `romfs\` (18 files); the game's own Zora mask files and rows are back, with this mask's model, five textures, icon and
  icon shadow, and texts (Bryblee Mask, English in every language). A save that has the mask keeps it.
- **Its hair moves with Link** (`src/hair.ts`, `src/hairSim.ts`): eight strands, 62 bones. Each frame in play the script reads
  where Link's head is, moves the strands by his movement, weight and the air, keeps them out of his head, cap, neck and
  shoulders, and writes the bones to the worn mask. In menus and in the game's scenes the hair rests as modelled. While Link
  is a creature the mask is hidden with him and nothing is worked out.
- **Where it is found**: in the green rupee's chest in Mido's house (`patches\KokiriForest\`: two small patches, no map file
  is shipped). A chest a save has opened already stays open: it takes a new game, or a save made before that chest.
- Characters who remark on the mask still call it a Zora Mask, and the mask shop's Zora Mask is this one too.
- `tools\mask\`: the model's source and what makes the game's files of it; `tools\mask_files.py`: the rows and texts.

## v0.14.2: group 3 after its second test

- **Gohma froze while ZL was held**: her guard (GuardDefault) is one still pose. Her arms and eyelids keep it; her body goes on
  moving under it. She no longer walks while ZL is held (the user's choice): her graph has a walk ahead and one back, and none
  to her sides. She still turns to her mark.
- **Volvagia jolted up a staircase**: Link under her followed the ground step by step, and stopped at the risers. He is now
  carried 1.2 m over it on an even line (the ground under him and 3 m ahead), and she flies 4.5 m over him. A brings her down
  to that line, X takes her off it. Water turns her back when she is held down onto it.
- **Her breath stopped and began again** every three seconds: its two clips each begin curled out of a turn, and all of her
  swung round as one gave way to the other. She now goes on in her flight while her neck, head and jaw are held as the breath
  has them; its sound goes on too. Her body draws out behind her, out of the view.
- **Her own fire was never made** (91 times asked in the test's log): what showed was only Twinrova's fire between. It is now
  Twinrova's fire ball with Volvagia's effect link; should the game still not make it, Twinrova's fire fills the whole stream.

## v0.14.1: group 3 after its first test

- **Bongo Bongo is taken out** (the user's choice): no Soul, no form, no drop. His stand-ins and sounds are gone; the entries
  of his Soul's item stay in the game's lists, so a save made with v0.14.0 still loads, and the Soul is taken from Link.
- **Gohma's arms** stood straight up whatever she did: her animation graph keeps her arms and her eyelids on slots of their
  own, which had nothing on them. They now play what her body plays. Standing, her arms are held before her, as when she
  walks; ZL draws them over her eye. The dust of her blow and her steps out of the ground is asked on herself (it is not drawn
  on a hidden copy).
- **Volvagia's fire** did not show, for the same reason. In her fight her breath is an actor shot from her mouth again and
  again (`DungeonBossVolvagia_FireBreath`), its fire behind it: the form does that now (`Bryblee_VolvagiaFire`), from her
  mouth to where the reticle is, 26 m at most. Her jaw is held open, her body keeps swimming, and she can fly on as she
  breathes (left stick, X, A; at 0.6 of her speed).
- **She flies 5.5 m over the ground** (2.2 before), and each part of her body is kept over the ground under it.

## v0.14.0: group 3, the last bosses

Gohma, Bongo Bongo (taken out in v0.14.1) and Volvagia (the user's choice; not Morpha, not Barinade).

- **Gohma**, at her own size (4.6 m tall, 8 m across). **Y**: her two claws brought down 3 m ahead (her own weapon's hit).
  **ZR**: she lays three eggs, which land in front of her, hatch after a second, and send out larvae that hunt the nearest
  enemies on foot for 20 seconds; she can lay again when they are gone. **ZL**: she guards with her arms, as she does.
- **Bongo Bongo**, his body and his two hands, three actors as in his fight. His body is 40 m long in the game, so he is
  drawn at 0.35 of his size (14 m; his head 2.4 m up, each hand 2 m). Standing, his hands drum. **Y**, three in turn: a
  punch (right hand), a slam (left hand), both hands clapped together; each goes to the enemy ZL holds or the nearest ahead,
  2 to 9 m off. **ZR**: his rush, eye open, 13 m. He floats over gaps.
- **Volvagia**, at her own size (27 m long). She flies free (stick, **X** up, **A** down, **B** turns back where she is), her
  body after her along the way she went. **Y**: she charges down through an enemy (to 14 m ahead) and back up; her body hurts
  too. **ZR** held: fire along the aim, 16 m, 20 magic every four seconds. Water turns her back.
- **Souls**: given to Link after each boss's defeat, with the game's own scene. For testing: the setting "Every group 3 Soul
  at once (test)".
- New in the script: hands that are actors of their own (`hands`), a body that follows its head (`tail`), eggs and larvae
  (`brood`), a turn no faster than `turnRate`. `docs/adding-souls.md` section 20.

## v0.13.10: a new game starts without Souls

A new game in the test profile began with 17 group 1 Souls. The mod gave every Soul through Longshot's `items.grant`, which
keeps its grants in one file for the whole PC (`longshot_mod_items.txt` in the user folder), by save slot number alone: not
by profile, nor by a mod's own save folder. A Soul given and not saved waited there and came to whatever was played in that
slot next. Players could have met it too.

- A Soul is now given by the two flags the game keeps with its save (`IsGet.<item>`, `PouchData.<item>.StockNum`), six
  Souls a frame, asked again until Link has them. It is in the save or it is not, like any item of the game.
- The mod gave up the permission `items.grant`, so what older versions left in that file is not given any more. Other mods'
  grants in it are not touched.
- A Soul found and not saved is no longer there after loading: its creature drops it again.
- Only `src/drops.ts`, `src/main.ts` (version) and `mod.toml` changed.

## v0.13.9: Souls stay

- **Souls gone two seconds after a load were taken by the mod.** It kept its own list of the Souls a save has (`soulsHad`, since
  v0.11.4) and took back any that was not in it. Longshot can write that list older than the save it lies by (a manual save):
  one had all 30 Souls in the game's data and 13 in the list, so 17 went at each load. The list and the taking back are gone:
  the game's own save alone says which Souls Link has, and nothing in play takes one.
- What Longshot's queue gives again after a load (Souls found in that slot since it was last saved) is kept.
- The log tells Link's Souls after each load, and any that come or go by another hand than the mod's.

## v0.13.8: Link in the cutscene

- The cutscene after a trial's core breaks was seen from the energy ball's aiming view: that view stands over every camera, and
  the mod held it until play went on. Now, as the ball comes within 6 m of a core on its way, the creature is Link again and
  the ball flies on by itself: he is there, and the view is the game's, before the cutscene begins.
- Any other cutscene that begins while transformed: the aiming view, the attack and the shot are let go at once. The creature
  stays: Longshot writes to actors in play only, so Link cannot be shown in its place once a cutscene has begun. The log says
  whether the game showed him (`a cutscene begins`).

## v0.13.7: Ganondorf's pound, and balls of light

- **The glow that stayed on Ganondorf** after his ground pound was his dark wave and the sign before it: they loop until the
  boss's own code ends them, which a stand-in has none of. They are asked on a hidden copy of him now, made as the pound
  begins and gone with them when it is over (`fxCopy`). His other effects are his states' own and end by themselves.
- **The pound breaks** pots, crates, small rocks, grass and signs as far as it hurts (6.5 m, the strong one 9 m). Cracked
  walls, floors and boulders are left to bombs and the hammer.
- **Ganondorf's and Phantom Ganon's energy balls strike as light arrows** (`light`): a hidden actor in the ball
  (`Bryblee_LightHit`, `tools/gen_light_hit.py`) has the light arrow's own blow (type Arrow, element Light, on Link's attack
  layer), so the game decides what it does: the cores of the trials in Ganon's castle, eye and crystal switches, enemies that
  light stuns. A core or a pot still whole 16 frames after takes the script's hit. 40 magic, as before. The suns of the
  Spirit Temple answer to a beam of light only (their rules read light shone on them, which no arrow in the game's files does).

## v0.13.6: the Freezard's breath

- Its breath stops as ZR is let go (`letGo`), its stream and sound with it, and it can move again 12 frames later; it went on
  for its whole 240 frames before. A tap still gives one short breath, 96 frames in all with its wind-up.
- What it froze is held for 4 seconds from the moment the breath stops (`iceFor` 240: the time the game's own enemies stay
  frozen by an ice arrow, FrozenDurationFrame), not 3 from its last touch. The other forms' ice is as it was.

## v0.13.5: no healing by turning back

- What a creature has taken of its two hearts is kept for a minute after it is left (in play: menus and pauses do not count),
  for each Soul by itself. Back in it within that minute, it goes on from there; a whole minute away, its Soul's rest or Try
  Again clears it. Nothing on the screen shows it.
- B pressed in the very moment of the last hit no longer spares the Soul its rest.

## v0.13.4: saves

- **The crash as a save loads was this mod's.** Each Soul adds entries to the game's list of what it saves. The list also says
  how long the table of a save is, and that number was never raised. The table ran into the save's data, and its last entries
  were not read again. Since the Souls of v0.12.0 one of them was the map the save was made in: such a save crashed when it was
  the first one loaded (after another, that one's map was still there). In every save made with the mod, chests, hearts and
  other things taken once were among the entries lost. The number is right now.
- **`tools/repair_saves.py`** mends saves made before: what was not read is still in them. It copies each one first.

## v0.13.3: over the gaps, for good

- **Fliers over chasms.** The real cause: the game takes Link for fallen where its map of the playable space has nothing within
  8 metres of him, level, whatever his height. Along the way of a bridge a flier got across, anywhere else it was brought
  back. `patches/Player/long-flight.json` now switches that search off for Link. A pit's own boxes further down still bring
  him back. v0.13.2's change of `InvalidFallTime` is taken out: it is 4 frames of grace at a ledge, not 4 seconds.
- **ReDead, Gibdo**: their hold's damage names nobody, so v0.13.2 did not see it. It is read from them now (their state
  Attack_Loop) and from Link's own: the form turns back at once, no rest.
- **Torch Slug**: an enemy it touches or hits burns in its own flames, all over, until it is dead, also after the slug is
  gone. Bosses, the Iron Knuckle, Dark Link and the Gerudo thief burn for a moment only.
- **Gohma Larva**: it walks at every speed. Its run is a quick waddle that rolls its body; slowed to half it rocked about.

## v0.13.2: over the gaps

- **Keese, Guay, Peahat fly over chasms.** The game brought a flier back from most longer flights (why: v0.13.3), and the mod
  then put it over the chasm again. The mod goes on from wherever the game puts Link now. It also sank by
  itself for good after crossing a stone at the rim. The Peahat keeps its height over a gap; it cannot rise. They may go
  80 m out over nothing. The Poe and the other floaters still cross small gaps only.
- **A fall out of the world** is caught by the mod: 4.5 seconds of falling fast, or 15 of sinking as a
  floater, and Link is back where he last stood.
- **Gohma Larva**: its animations at half their pace; how fast it goes, and its pounce, unchanged.
- **Biri** (and the Stinger, Poe): it keeps its facing as it sinks.
- **Leever**: no sand while it stands. Its sand is shown as it moves, attacks and burrows.
- **ReDead, Gibdo**: held by their gaze or seized, the form turns back to Link at once; the Soul does not rest.
- **Peahat's larvae**: they spin, dash the last of the way and bite, about twice a second between them.

## v0.13.1: group 2 after its second test

- **Keese, Guay**: they fly all the time, just over the ground too. Before, they walked there as Link and an older crossing
  of walls carried them through a stone taller than the step it had measured. Now they go over what is up to about a metre
  high by themselves, stop at what is higher (hold X), and keep their height off a ledge. Standing still just over the
  ground, A is Link's (doors, talking).
- **Their swoop goes at an enemy**: the one ZL holds, else the nearest ahead within 9 m, down to it (to 12 m) and back up. It
  used to stay at its height, over their heads. Their wings' sound is played as the wings come down, not by the metre.
- **Hitting itself** (Torch Slug, Guay): the weapon on the creature struck its own hidden effect copy. The Gohma Larva, Baby
  Dodongo, Torch Slug, Guay and Poe carry none now; the script hits for them.
- **Gohma Larva**: its animations at their full pace again; it still moves a quarter slower.
- **Baby Dodongo**: idle and walk slower. X: it flashes red and walks on, no longer on its back; the bomb's burning fuse is
  kept under the ground until the last moment. No attacks meanwhile. About five seconds.
- **Freezard**: its breath needs magic again, 20 as it starts and 20 each time it goes on, as the ice arrow's.
- **Biri**: its shock lasts 100 frames (56 before) and carries it 4 m (1.5).
- **Peahat**: ZR lets go three larvae at once, no aiming. They chase enemies for 10 seconds; the next three once they are gone.
- **Leever**: its sand only as it moves.
- **Stinger**: all its animations a quarter faster, its attacks with them.
- **Water**: the Stinger and the Biri may go in. A flier or a fire form (Torch Slug, both Dodongos, Koume) turns back to
  Link as it touches any; every other form where Link would swim. Fliers may cross over it.

## v0.13.0: group 2 after its first test

- **Keese, Guay: free flight.** Hold **X** to rise, **A** to come down, let go to stay at that height; the stick flies, Y
  swoops from where it is. **B** turns back right there: over a ledge Link drops onto it, unhurt from any height. Walls,
  ceilings and the ground stop it; it goes no higher than 40 m over where it took off, and no more than 12 m out over
  nothing at all. Their effect shows only in the swoop.
- **Gohma Larva**: a quarter slower, walk, pounce and all.
- **Baby Dodongo**: nothing shows while it is under the ground. **X: it blows itself up**: about four seconds of red
  flashing, then a real bomb of the game's goes off in front of it (rocks and whatever a bomb breaks). Link is unhurt, turned
  back, and the Soul rests 30 seconds. B before it goes off calls it off.
- **Torch Slug**: it cannot block (ZL still holds it on an enemy, the shield never comes up). What it walks into burns: an
  enemy is hurt three times over a second and a half; torches, webs and the like catch from a flame it carries ahead of it.
- **Freezard**: its cold shows only in its breath. The breath goes where it aims, 9 m, and freezes for 3 seconds; it costs
  nothing until Link has a magic meter (as a child without one it was refused: "0 of 20"), as all of group 2's magic.
- **Floormaster**: with ZL held it walks ahead only.
- **Poe**: its lantern, in its hand. Lantern, light and glow go as it vanishes (ZR) and are back when it is.
- **Biri**: its sparks end with its attack. An enemy that hits it with metal (Stalfos, Lizalfos, Dinolfos, Iron Knuckle,
  Moblin, the Gerudo, Phantom Ganon, Ganon) is shocked: hurt, and held for a second.
- **Stinger**: its fins beat as fast as it goes; its effect shows only in its attacks.
- **Peahat, Leever**: they spin as they move and hurt whatever they touch, all round. **30 seconds** of use (the time left is
  on the HUD, a red flash in each of the last three), then the Soul rests **2 minutes**. Turned back early, what was left waits;
  it is whole again after two minutes unused.

How the effects end: Longshot can start a creature's effect but not stop it, so an attack's effects are now shown on a hidden
copy of the creature, removed when they should end (docs/adding-souls.md, section 14).

## v0.12.0: group 2, the twelve smaller enemies

All twelve are Souls now: each drops its own when beaten, or **Every group 2 Soul at once (test)** gives them. They were
built from the game's files and run through a simulation of the mod's own code; **none has been seen in the game yet**. Each
attack's states, lengths and hit frames are its graph's own (`tools/graph.py`), its heights its clips' (`tools/poses.py`).

| Soul | Y | ZR |
|---|---|---|
| Keese (flies) | its swoop | |
| Gohma Larva | its pounce, at what is ahead | |
| Baby Dodongo | its jumping bite | burrows and comes up under its mark (to 8 m) |
| Torch Slug | its burning rush and jump; it lights what it passes | |
| Freezard | its sliding rush | its ice breath, aimed, kept up while ZR is held: freezes for 4 s from when it stops (20 magic) |
| Floormaster | its flying fist (its grab left out) | |
| Guay (flies) | its swoop, then its chase | |
| Poe (floats) | its lantern | vanishes and comes back behind its mark (to 10 m) |
| Biri (floats, slow) | its shock, all round | |
| Peahat (flies, large) | drives ahead, blades cutting all round | throws a larva, aimed as Link's bow |
| Leever | its spinning drive | burrows and comes up under its mark (to 10 m) |
| Stinger (flies low) | its dart, then its flip | digs in and leaps out under its mark (to 10 m) |

- **Under the ground, or vanished**, the creature is not drawn and Link cannot be hurt (`gone` on an attack).
- The Leever burrows on any ground, not only sand. The Stinger is a land form: in deep water Link swims as ever.
- **Blows**: the six whose graph turns a weapon on (Gohma Larva, Baby Dodongo, Torch Slug, Floormaster, Guay, Poe) carry it.
  Should the game's blow not hurt an enemy it reached within six frames, the script's does (`scriptBackup`): the Tektite's
  body hit nothing by itself. The others hit by script.
- **Ganondorf's ground pound as adult Link**: the game refused every shockwave it asked for (28 of 28 in the last run): each
  asks for 390 kB, and a pound makes seven at once. When one is refused, a light one with the same effect is made in its
  place (`Bryblee_GanondorfShockwaveFx`, 54 kB, `tools/gen_light_fx.py`). The memory is the likely cause, not a proven one.
- A flier's lunge no longer jumps up by its float's height for its first two frames; an attack chained from a swoop starts
  from the right height.
- **Take the usable Souls away** clears six a frame: all at once was more than a frame takes, and some writes were refused.
- For the tile icons of resting Souls, run `python D:\LongShot4.0\mods\Bryblee\tools\grey_souls.py` once; until then a
  resting one shows a bottle.

## v0.11.5: the game's own "You got the ... Soul!"

- The game plays its scene (Link holds the item up, the message box: the event flow `GetPouchContent`) once an item, and
  keeps that in a flag of its own, `HavePlayedGetEvent.<item>`, apart from the "got" flag: a Soul picked up once before was
  silent for good. (The 3.0 Souls work met that flag's table as 0x41f3e410 and named the Souls' entries `Struct684.<item>`.)
- Items whose `PouchContentParam` says `PlayGetEventManyTimes` play it each time: the shields, masks, heart pieces. Every
  Soul's pickup and item says so now, with the shields' `GetType` Large (`tools/soul_get_event.py`).
- **A boss's Soul, and the Great Fairy's two, come with the scene too**: the bottle is made on Link, who has it at once.
  Not taken in three seconds of play, it is given straight, as before. Koume's pickup is made for this.
- The mod's own notice shows only if the game showed nothing (the log says which).
- Two creatures beaten at once left two bottles: one now, and any left over goes when the Soul is Link's.

## v0.11.4: whose Soul it is

From the run of 2026-12-25 08:17: Koume was Link's after every Soul was taken away, and a Stalchild's Soul picked up gave
no form and no prompt, and kept dropping.

- **A Soul is Link's by its item's "got" flag** (`IsGet.<item>`), not by its count (`PouchData.<item>.StockNum`, what
  `items.held` reads). The take-away set both to 0; a save made and loaded brought every count back to 1, the flags stayed
  0. By the count, all 18 Souls were Link's: Koume was put on ZR, and the Stalchild's was "Link's already", so nothing
  unlocked. The game's own Quick Select lists by the flag (18 of 18 in three runs). `hasSoul` reads it, and the mask's
  choice for ZR (`selectSoul`) asks `hasSoul`. Counts left over are set to 0, so the pouch has room for the next.
- **One drop a creature**: 21 creatures' packs still had the 3.0 Souls work's own drop (always, whether Link had the Soul
  or not), beside the mod's. They are the game's own packs again (the old ones in `romfs-backup/v0.11.3`).
- **Every Soul comes through one function** (`giveSoul`), whose grant is checked; one not come in three seconds of play is
  given by its flags. The Souls a save has are kept with it (`soulsHad`): Longshot gives a grant again after a load, and
  such a Soul, not that save's, is taken back.
- The game showed no message for the pickup though its "had" flag was clear, so v0.11.3's reason was wrong: the notice is
  the mod's own.
- The two test settings act as they are turned on in play, not again at each start.

## v0.11.3: the pickup's message, and Link's own Quick Select

- **A picked-up Soul was listed in Link's own Quick Select** (mask off), beside his items: the pickup gives an item of its
  own (`Item_Soul_<id>`), which the mod turned into the usable Soul but could not take back (the game's remove takes none).
  It is now cleared by its two flags a second after the Soul unlocks, one left over in a save too, and Quick Select never
  lists those items, mask on or off (`setSelectorShown`).
- **No "You got the ... Soul!"** when that item had been had before (an earlier pickup, then the take-away test): the game
  gives its message for a new item only. Its "had" flag is cleared as the bottle drops; and if the game still shows none
  (it leaves play for its message, so the mod can tell), the mod's own notice shows. The log says which.

## v0.11.2: how each Soul is found

- **Creatures drop a pickup**: the bottled Soul, now made for all 12 of group 2 (`tools/soul_pickups.py`: a copy of a
  group 1 pickup that works, renamed: packs, RSDB rows, ownership, texts in 16 languages, icons). Each drops once its
  Soul is ready (`ready: true`). One bottle at a time lies in the world: Keese and Guay come in groups.
- **Bosses give theirs straight to Link**, once he is back in play after the defeat: Phantom Ganon, King Dodongo, Kotake,
  Koume, Twinrova. No boss leaves a pickup before him any more. Twinrova gives the sisters' too, if they were not given.
- **Ganondorf's and Ganon's** are the Great Fairy's by Ganon's castle, with her halved damage
  (`IsGet.Item_FairyBless_DefenseDouble`), and no longer theirs to give. A save that has her gift already gets them.
- A Soul given shows a notice, top middle: "You got the ... Soul!" (`src/giftHud.tsx`).
- **Take the usable Souls away (test)** also clears the picked-up item: what was left of it unlocked the Soul again. The
  Great Fairy's two are held back while it is on.

## v0.11.1: group 2 cut to 12

- Taken out of the list, the user's choice (none had been built): Armos, Bubble, Anubis, Shabom, Tailpasaran, Shell
  Blade, Skullwalltula, Spike, and anything that stays still, which takes the Bari too (no walk of its own: it holds its
  place and moves only through its spin). Left: Keese, Gohma Larva, Baby Dodongo, Torch Slug, Freezard, Floormaster,
  Guay, Poe, Biri, Peahat, Leever, Stinger. The study setting lists the same 12.
- The Baby Dodongo is a Soul of its own: group 1's Dodongo (the small one already made) keeps its id, files and form.
- `tools/survey.py` gave the Guay the Keese's speeds (its pack carries both): the creature's own file comes first now.

## v0.11.0: group 2 listed

- **Group 2**, the smaller enemies: 21 creatures listed in `GROUP2_SOULS` (src/souls.ts), in the order proposed to build
  them. None is built yet: each is `ready: false`, and nothing of it is made until that is `true`, so the 18 Souls of
  group 1 work as before. docs/adding-souls.md section 13 has the list, what the game files say of each, and why five
  creatures are left out.
- New setting **Every group 2 Soul at once (test)**: gives Link every group 2 Soul that is ready; the log says how many
  are. **Every usable Soul at once (test)** gives them too, with group 1's.
- The **study** setting lists the 21, to watch a real one before its form is written.
- `tools/survey.py`: prints a creature's states, clip lengths, speeds, size and weapon from the game files (the scratch
  scripts that did this were lost with the shell they lived in).

## v0.10.44: Koume's head

- Koume's beam attack showed Kotake's ice head over her fire hair: the shared model's head stones (Ph_Head_Stone_0/1 and
  their glitter, Ph_Head_Gritter_A/B/C), hidden on Koume by her colour, are shown by the clip's own visibility track,
  which the stand-in plays. They are now drawn at a hundredth of their size through her throw (`hideBones`), as her
  brooms are; her fire hair is an effect of her own and stays.

## v0.10.43: Koume; the held ball kept alight

- **Koume** (`FORMS.Koume`), Kotake's sister, her fire: Kotake's form whole (the same graph's commands; Kotake's model in
  Koume's colour, its variation animation carried in the stand-in's GameActorInfo row), her beam attack throwing a fire
  ball (Twinrova's fire look, `element: "fire"`, 20 magic), aimed as Link's bow, no melee.
  - Game files: `Enemy_Koume_BrybleeForm` and its RSDB rows (`tools/gen_forms.py ... Koume`: 8471 rows), her usable
    Soul's ownership and icons (`tools/usable_souls.py`, from the 3.0 work's Item_Soul_Koume icon), her grey icon's
    bottle stand-in (`tools/rest_icons.py`), her sounds (`gen_form_sounds.py`, `BRYBLEE_ONLY=Koume`: fly, attack, swing,
    hurt, appear). `tools/grey_souls.py` lists her: run it on Windows for her own grey icon.
  - Found: no 3.0 pickup of hers exists (Obj_Soul_Koume), so her Soul is given straight to Link at her defeat
    (`DIRECT` in src/drops.ts), and by the "Every usable Soul" test setting. The study setting lists her.
- **Held balls** (`chargeHoldTick`): while a throw is held drawn (Ganondorf's and Phantom Ganon's charge), the ball is
  kept at the raised hand as the creature moves and turns (the hold skipped the frame where it was moved, so it stayed
  behind), the carrier turned with him, and its effect asked again every 75 frames (Ganondorf's red charge went out
  after a few seconds).

## v0.10.42: magic on the game's scale; Ganondorf's pound wider

- The meter's units are 240 to its first meter's 8 blocks (30 a block; the v0.10.41 run: full at 240, and seven of
  Ganondorf's 4-unit balls took about a block). OoT's costs scaled to that: **fire and ice 20** (two thirds of a block),
  **light 40** (a block and a third). A breath takes 20 as it begins and each time it goes round.
- **Ganondorf's ground pounds** hurt out to 6.5 m (4.5 before) and the strong one to 9 m (6.5), for as long as the wave
  spreads (frames 66-110 and 180-230; each enemy once), and 2.5 m below him (`area.low`, 1.5 before): v0.10.41 missed
  an enemy standing inside the wave's effect.

## v0.10.41: magic

- The forms' energy, fire, ice and light attacks take magic from Link's meter (`PlayerStatus.MP`, written through
  Longshot's magic write), as the game's magic arrows do: OoT's costs (fire and ice arrows 4, light arrows 8, of a 48-unit
  meter) on this game's meter, whose first part is 24 (its magic upgrade's MPMax): **fire and ice 2, light 4**.
  - Kotake's ice ball, Twinrova's ice and fire balls, King Dodongo's fireball: 2 a shot.
  - Dodongo's breath: 2 as it begins, and 2 more each time it goes round while ZR is held (it ends when the magic does).
  - Ganondorf's and Phantom Ganon's light balls: 4 a shot.
  - Skull Kid's nut takes none.
- Not enough magic: ZR does nothing (logged). A shot's magic is taken as it leaves, a breath's as it begins.
- While Link is not transformed, his own magic use is logged ("Link used N magic"), to check the costs against what
  the game's own arrows take.

## v0.10.40: less damage

- New setting **Transformation damage** (25%, 50%, 75%, 100%; 50% by default): while transformed, every hit the form
  deals is scaled by it (at least a quarter heart), through two damage rules (longshot/rules `damageDealt`): the
  script's hits (blows, shots, breaths, ground pounds and shockwaves, dealt as Link's) and the stand-in's own weapon
  (the `gameWeapon` forms, by the stand-in's type). Removed as the form ends, so Link's own sword is never changed; set
  again within a quarter second when the setting changes. The log gives the scale on each transformation.

## v0.10.39: fire and ice

- **Fire** (`element: "fire"`: Twinrova's fire ball, King Dodongo's fireball; and every flame puff of King Dodongo's and
  Dodongo's breath): what can be lit within 2.5 m of where the shot lands (1.5 m of each flame) is lit through
  actors.light, as fire or a lit arrow would: a bomb's fuse for certain, a torch if the game lets it catch that way. Each
  thing at most once a second; the log names what was lit, and the first ten that could not be.
- **Ice** (`element: "ice"`: Kotake's ice ball, Twinrova's ice ball): each enemy it hits (the target and the burst) is held
  still for 3 seconds (actors.freeze: its behaviour, movement and animation stop, drawn in its pose) with the ice ball's
  look on it. Frozen 2 frames after the hit so the game takes the hit first, and not at all if the hit killed it. Hits
  on it while it is held land as it thaws. All thawed when the form ends.

## v0.10.38: no flame left behind; the suction kept

- Every effect actor (flame puffs, the suction copy) and landed shot is removed as the form ends (`fxDropAll`): they were
  removed only by the form's own tick, so a breath cut short by turning back left a flame burning on the ground.
- King Dodongo's suction (the hidden copy that draws the wind in) is kept for as long as ZR holds his breath, crawling
  round included; it goes half a second after he lets go. It lasted 100 frames (240 in v0.10.35-37) whatever he did.

## v0.10.37: each form's own aiming height; crawling round while aiming

- **Aiming height**: the body bone's height (the aiming view's and the shot's reference) is kept per form and read as
  it idles (every 20 frames); v0.10.36 kept one value for all forms, so a form's first aim took the last form's
  (Ganondorf's view went 9 m up and his first shot flew long). The log gives the height on each aim.
- **Crawling round** (`aim.crawl`): King Dodongo (Walk_Loop on slot 0) and Dodongo (Walk on slot 0, its upper half
  still breathing on slot 1) crawl while ZR is held and the aim turns them, back to the attack's own state 8 frames
  after it stops.

## v0.10.36: ZL lock-on before manual aim

- While a form aims, ZL held on an enemy (the creature's own lock-on target) comes first: the aiming view is let go (the
  game's lock-on camera shows), the reticle is hidden, the creature faces the enemy, a stream follows it, and the shot
  goes to it. Let go of ZL and the aiming view and reticle come back, aimed where the lock-on left it. Forms with no ZL
  (Dodongo) always aim by hand.

## v0.10.35: aiming for every ranged form

The over-the-shoulder view, reticle and right-stick aim of Kotake and Twinrova, now on the user's choice of the others:

| Form | ZR held | Let go | Moves while aiming |
|---|---|---|---|
| Skull Kid | idles (walks) and aims | his swing at 1.5x, the nut away at frame 15 | yes |
| Phantom Ganon | his charge held in its loop (frame 80), the ball in his raised hand (`aim.draw`, `aimHold`) | the throw | yes (no rise to 4.6 m now) |
| Ganondorf | his charge held in its loop (frame 80) | the throw | yes |
| King Dodongo | his inhale kept going (frame 85) | breathes out: the fireball at the reticle, the stream along the aim | no (`aim.still`) |
| Dodongo | its breath kept going (`aimLoop`: 158 back to 90), the stream along the aim | the breath ends | no |

A flame stream (`flameJet` puffs) follows the aim up and down as well as round. A charged ball leaves from where it was
held. Shots thrown by the forms that aim fly at 18 to 22 m/s.

## v0.10.34: aim with the right stick, move with the left

- While aiming (ZR held, and through the throw) the right stick alone aims (right turns right, up aims up); the left
  stick moves Link as usual, the creature facing the aim (strafing, as with the bow). The right stick is kept from the
  game's camera while the aiming view is on.

## v0.10.33: aiming idles; the throw on letting go

- **Aiming first**: ZR held, Kotake and Twinrova idle (their flight) and aim, the shot already in the hand; let go, the
  throw plays quick (Twinrova's at 2x, the ball away at frame 44; Kotake's beam start at 3x, away at frame 28, its end at
  1.5x). v0.10.31-32 held the throw's clip still while aiming, with no idle.
- **Body kept down** (`keepBody`): through the throw the body bone is held at its height as she began to aim (Twinrova's
  throw clip lifted her, and her balls came out below her); the aiming view also stays at that height.
- **Balls on the hand**: Bryblee_TwinrovaFire / Ice now carry the game's default model bind
  (`?Component/ModelBindParam/Default`, as her own bullets have), so actors.attach can hold them on Weapon_L / Weapon_R.
  v0.10.32's log: "it has no ModelBind component". Packs patched in place; tools/gen_twinrova_balls.py adds it too.
- **Kotake's brooms**: all three (riding, left and right hand: each broom's bones) hidden through her beam; the hand
  broom crossed her body in v0.10.32.
- **Reticle** always in the middle of the view (12 m along it), red while the ray finds an enemy: it lagged behind the
  ray's answers and swam.
- **Walls**: three points find the wall's top (a thin wall was missed); the crossing is slower (26 to 45 frames) and the
  creature is drawn along a smooth line over it instead of riding Link's arc a frame late.

## v0.10.32: the game's reticle; shots from the hand; fliers over walls

- **Reticle**: `assets/reticle.png` rebuilt from the game's own bow pointer textures (Common UI pack: BowPointer_00, the
  tick, and BowPointerTen_00, the dot; as in its Pointer_00 layout's arrow sight: ticks above, left and right of the dot,
  a dark shadow behind). Local only, as every image.
- **Shots from the hand** (`hand` on a shot): the shot is made as the throw begins and held on the hand bone
  (actors.attach: Twinrova's Weapon_L / Weapon_R by the hand that throws, Kotake's Weapon_L), so it leaves from where the
  clip puts the hand. If the game will not hold it there, the log says so and it is carried to the reckoned point as before.
- **Kotake's broom** (`hideBones`): her riding broom (Weapon_Center, BroomModel_Center) drawn at a hundredth of its size
  through her beam attack; the game hides it there by a visibility track the stand-in does not play.
- **Aiming view** further back and higher (Kotake 7 m, Twinrova 12 m behind).
- **Fliers over walls** (Kotake, Twinrova, Phantom Ganon and any form with `float`): pushed into a wall, or a climb the
  game begins, two rays from above find the wall's top and the ground past it; a wall no higher than its float plus a
  metre is crossed in an arc, onto it or down past it. Higher walls still stop it.

## v0.10.31: Kotake and Twinrova aim like the bow

- **No melee** for Kotake and Twinrova (`noMelee`; their old attacks kept in `retiredAttacks`, unused): Y does nothing.
- **Aimed shots** (`aim` on the form, `aimHold` on the shot): ZR starts the throw and the aim. The view goes over her
  right shoulder looking along the aim (the game's camera back once the throw ends); either stick aims (right turns
  right, up aims up); she turns with it and Link stays put. A ray along the view finds where the shot lands, shown by a
  reticle (`assets/reticle.png`, red on an enemy). Held, the throw waits drawn: Twinrova's arm held still 5 frames before
  the ball leaves, Kotake's charge loop playing on. Let go, the shot leaves for the reticle's point and bursts on the
  first enemy it passes within 1.5 m. A tap aims first at what ZL holds or the nearest enemy in front, as before.
  Twinrova's balls now fly at 22 m/s (16 before).
- **Kotake's ranged attack**: her beam attack as in her fight (BeamAttack_Start at 2x, its charge loop, the beam, its end),
  the shot an ice ball (Twinrova's ice look) from her body bone, 4 damage.

## v0.10.30: the Tektite's leap; the fliers drawn to the ground by their body

- **Tektite** (`tank`, the user's design): it does not walk. The stick turns it (3 degrees a frame at full stick, its Turn
  played), and the stick ahead with A is its leap at what it faces, an attack and its only way to move. Y and X do nothing.
- **Kotake and Twinrova** (`sinkBone` on an attack): each frame of the attack their body bone (`Skl_Root`, 3 m over the
  root as they fly) is read and the model drawn down so it is 0.5 m (Kotake) or 0.6 m (Twinrova) over the root, whatever
  the clip does, eased in and out: a fixed 1.3 m sank Kotake into the ground, and Twinrova's rush lifted her. The log gives
  the bone's height and the draw every 20 frames. Twinrova's rush now goes 22 m.

## v0.10.29: Kotake sunk to the ground; Tektite hops; Ganon at pace

- **What v0.10.28's log showed**: Kotake's body sits 3.06 m over her root as she flies (Twinrova's 3.36): her height is in
  her skeleton (`Skl_Root`). Her charge's clip lowers it 1.73 m into the dive, and the bone hold put it back up. The hold
  is no longer used.
- **Kotake**: her charge's wind-up (`Move_Attack_Charge_St`, where she climbs) at 3x, so the dive and spin come at 44; she
  is brought to Link's height and her model drawn 1.3 m lower (`sink` on an attack: the root bone moved down, the picture
  only, so Link's body is not put underground as an `alt` under 0 would), spins along the ground, and climbs back.
- **Twinrova**: back to v0.10.25 (no bone hold), which was right.
- **Fliers' facing**: held 30 frames after an attack (its lunge left Link drifting and the flier turned to his drift).
- **Ganon**: each attack sets its own pace (1x, the rush 2x) as it begins, his legs' slot too.
- **Tektite**: its files have no Walk clip (its Walk played something that turned it: the skew). It moves by hops now, its
  small jump and landing in turn (`moveCycle`), with no turn offset; its reach 0.8 m ahead, 0.7 round.

## v0.10.28: the fliers held down by their bones; Ganon's legs in step

- **Kotake and Twinrova**: v0.10.26 held the first bone under the root, which on Kotake is her broom's (no height in it).
  Now the bones near the root (the root, its children and theirs) are read once as the form stands; through an attack
  with `pinHeight`, any of them its clip lifts more than 0.15 m is set back to its height each frame (x, z and turn the
  clip's). The log names each bone held and how far its clip lifted it. Twinrova's rush has it too.
- **Ganon**: an attack's `rates` now go on a form's `bodySlots` too: his sped-up rush played his legs at 1x under a 2x
  body, and his combo looked wrong from there.
- **Tektite**: its attacks hit by script as well (`scriptHits`): its own blow's sensor hit nothing.

## v0.10.27: Kotake's height kept; Ganon's blows seen

- **Kotake**: her held height (`pinHeight`) is read once, at her first attack, and kept for the form: read again at a
  later attack it was her flight's lifted pose, and she stayed up.
- **Ganon**: no flinch (`Tail_NearDamage` left him in his bind pose, a T-pose). His blows are seen where they land: an
  effect actor on each enemy the script hits (`hitFx`: Ganondorf's thunder shockwave). His rush at 2x and 16 m.
- **Gerudo thief**: no jump (X kept from the game, `noJump`); her leap (ZL + A) and hops kept.
- **Tektite**: `yawOffset` 10 (-10 turned it further right).

## v0.10.26: Ganondorf's cloth; Kotake's charge on the ground; fixes

- **Ganondorf's cape**: his cloth as Ganon's (`tools/form_cloth.py Ganondorf`: his 11 simulation meshes, the game's
  `Npc_Gerudo_GEU_Ganondorf_Adult` cloth resource).
- **Kotake**: v0.10.25 lowered her, but her charge's clip rises on its own and carried her back up. An attack may hold its
  body at its height (`pinHeight`: the first bone under the root kept where it stood as the attack began, each frame,
  `actors.poseBone` set translation; cleared as it ends), so the swoop is the attack's `alt` alone.
- **Dinolfos**: its step attack's hit window, sped up, was missed by the game's sensor: the script hits for it
  (`scriptHits`).
- **Gerudo thief**: her side hops went the wrong way (her graph counts DirectionAngle the other way): swapped.
- **Ganon**: his walk at 0.6x at the same speed (`paceScale`). **Stalchild**: Link at 0.45x, its walk at 0.8x, and no back
  flip under ZL (with no hop of its own, ZL + A takes no stick back).
- **King Dodongo**: he rolls ahead only once curled into his ball (155; was 138).
- **Tektite**: no hops (its small jump picks no side: it jumped ahead as if attacking), ZL ahead only, and its model
  turned 10 degrees left (`yawOffset`: it walked turned to the right).

## v0.10.25: swoops to the ground; faster attacks; pickups

- **Kotake and Twinrova**: they swoop down to the ground as their attack winds up (their clips rise on their own: they
  were carried up, then dropped back), attack along it, and climb back to their height over 40 frames of flight after.
- **Dinolfos**: every attack at 1.6x (each step's frames over 1.6, its pace set as each begins).
- **Gerudo thief**: her leap ends on her first cut (a Y pressed in it no longer gives her double cut after: the chain
  into the first attack after a leap is now a form option, `leapChain`, the Wolfos's).
- **Phantom Ganon**: his rise back and coming down after his charge at 2x.
- **Ganondorf**: left and right under ZL were swapped (`dirFlip`).
- **Ganon** at Link's own speed again (0.75 was too slow); **Stalchild** at 0.6x; **Iron Knuckle** draws in hearts and
  rupees from 2 m.

## v0.10.24: the Wolfos's back flip only; Ganon's stride; King Dodongo's breath on time

- **Wolfos**: no side hops (the user's choice): under ZL with A the stick's back part only (its back flip). A Y pressed
  during a leap now gives its first attack after the leap (the chain went past the end of its list).
- **Gerudo thief**: `moveRate: 1.5` walking ahead, `moveRateZL: 1` with ZL held (a form option: Link's speed with ZL).
- **Stalchild**: its walks curve 30 or 45 degrees at most: under ZL ahead only (`zlAheadOnly`).
- **Ganon**: his head bobbed because his body's walk was paced to Link and his legs' slot was not: the pace now goes on a
  form's `bodySlots` too. Link at 0.75x (his walk is slow), hearts and rupees drawn in from 3 m.
- **King Dodongo**: his ball made only as he breathes out (v0.10.23 held it glowing at his mouth from frame 100, his head
  still up), the stream from 156, the wind he draws in from 62.
- **Tektite**: its walk ran twice over: Link at 0.7x and its walk counted 4 m/s.

## v0.10.23: Ganon's cloth; leaps over the mark; Twinrova's rush at 2x

- **Ganon's mane, cape and skirt**: the stand-ins' physics is the template's dummy, with no cloth, so his simulated
  meshes (`SimulationMesh_Hair_A/B`, `_Cape`, `_Skirt` and 16 more) stood stiff in their bind pose. `tools/form_cloth.py`
  gives his stand-in a controller set of its own on the dummy's, with his cloth entries (Cloth, ClothAdvandecOption,
  ClothList: the game's `Phive/Cloth/Enemy_DungeonBoss_Ganon` resource, ClothReaction) and his ClothParam and
  ClothReaction files, a physics component naming it, and his ActorParam naming that (`PhysicsRef`).
- **Leaps over the mark** (`behind` on a leap, the user's design): the Wolfos and the Gerudo thief leap over their mark,
  land behind it (1.5 m and 1.3 m), their facing held through the leap and turned to the mark as they land, and attack
  from there: the Wolfos's pounce is now Jump_St, half its Jump_Ed, then its claws (NoWeaponAttack); the thief's cut as
  before.
- **Wolfos under ZL** (`zlAheadOnly`): no walking sideways or back; with A (its side hops and back flip) the stick is all
  the game's.
- **Twinrova's rush at 2x**: each step at half its frames, its pace (2x) set as each step begins.
- **Ganon's walks**: his graph has one walk, ahead (Walk_Lp, with gentle 30-degree curves); no walk sideways or back.

## v0.10.22: no ZL for the walkers that only walk ahead; sides swapped back

- **No ZL** (`noZL`, the user's choice): ZL is kept from the game and the form for the Iron Knuckle, the Dodongo and the
  Moblin: no lock-on and no guard, so they always walk the way they face. The Iron Knuckle and the Dodongo still walk
  ahead only, turned by the camera; the Moblin turns any way again (v0.10.21 made him ahead only).
- **No walking back under ZL** (`noBackZL`): the Lizalfos and the Dinolfos have no walk back in their graphs; with ZL the
  stick's back part is kept from the game. Their sideways `SideWalk` had left and right swapped: swapped back.
- **Gerudo thief**: left and right under ZL were swapped (`dirFlip`).
- **Stalfos**: `moveRate: 1.5`, its walk paced to it.

## v0.10.21: the thief's pace; fire that shows; ahead-only walkers; ZL walking per creature

- **Gerudo thief**: her attacks at 1.6x (`rates`), each hit at the end of its sweep, when her blade is out.
- **Fire**: neither the Dodongo's `Flamethrower` nor King Dodongo's fireball look showed. Both now breathe a stream of
  Twinrova's fire ball's look (`Bryblee_TwinrovaFire`, 魔法弾: the fire that has shown in the game), one made every few
  frames further ahead of the mouth (`flameJet`: a spawn may be `ahead` and `up` now), kept 24 frames: the Dodongo 1 to
  3.8 m, King Dodongo 2.5 to 6 m. King Dodongo's thrown ball is Twinrova's fire ball too.
- **Ahead only** (`forwardOnly`, the user's choice): the Iron Knuckle, the Dodongo and the Moblin take only the stick's
  ahead part, so they walk where the camera looks and turn with it; no walking back or sideways.
- **ZL walking**: the Wolfos's back-step loop floated (its hop's middle, in the air): sideways its walk with
  DirectionAngle -90 / 90, back it turns to the way it goes (`faceBack`). The Skull Kid and the Stalfos had left and
  right swapped (`dirFlip`). The Lizalfos and the Dinolfos walk sideways with their `SideWalk` and turn to walk back.

## v0.10.20: walking every way; King Dodongo's fireball; the Dodongo's flame and spin; hits on contact

- **Walking back or sideways**: the way walked against the facing is taken in four (ahead, left, right, back), a change
  once it has held 6 frames, and the walk played again from the start that way (a graph that picks its clip as the
  state begins), with `DirectionAngle` and the Skull Kid's `ChangeWalkAnimDirectionAngle` set. A form may have its own
  states for those ways (`dirWalk`): the Wolfos has no walk back or sideways, so its back-step's loop (`BackStep_Lp`,
  side by DirectionAngle -90 / 90 / 0). The Iron Knuckle has one walk, ahead: it turns to the way it walks (`faceMove`).
- **King Dodongo's fire**: `StrongFire_Start` drew its flame up out of the top of his head (it is his fireball's launch,
  mouth up), and his data has no breath: his fire is the fireball, `DungeonBossDodongo_Bullet_StrongFire`. Now the
  game's look on a new actor, `Bryblee_KingDodongoFire` (tools/gen_twinrova_balls.py: its effect and sound links on the
  balls' shadow model), made at his mouth as he draws breath, thrown at his mark (else ahead) and bursting (`Break`)
  where it lands. The wind he draws in is kept, on a hidden copy of him (a ranged attack may have `spawn` now).
- **Dodongo**: its flame on a hidden copy showed nothing; its `Flamethrower` is now asked on it itself as the breath
  starts and halfway. Its spin at 1.5x, its tail's effect (`TailAttack`) asked as it turns, and its hit only where its
  tail is as it turns (an area's `behind`), 2.2 m.
- **Hits on contact**: the Gerudo thief's hits came before her blade (the script's hit lands the frame an enemy is in
  reach): each sweep's hit now from its middle, her reach 1.3 m ahead and 1.1 round.
- **Pickups**: hearts, rupees and the like within `pickup` metres of Link are drawn onto him, so a big body's legs
  collect them: the Dodongo 1.6 m, King Dodongo 3.5 m.

## v0.10.19: feet that keep up; the Dodongos' fire and spin

- **Pace (every walking form)**: its walk or run clip is played at Link's speed over that clip's own speed (`walkSpeed`,
  and the new `runSpeed`, both the game's BSA/MovementParam), 0.5x to 2.5x, set every 5 frames; the graph's
  `MoveSpeedRate` then left at 1. The log says the pace now and then. Fliers and move cycles are not paced.
- **Dodongo**: `Enemy_Dodongo` is the grown Dodongo (the baby is `Enemy_BabyDodongo`), drawn at the game's size. Its walk
  is slow (1.5 m/s): Link is slowed to 0.4x and its walk paced to him. Its spin is its AI's in the real fight (the clips
  turn in place): now a full turn from the end of its wind-up through `Spin` (`spin` on an attack), its tail hitting all
  round (2.6 m). ZR: its fire (`zrAttack`): Attack_Start, Attack_Loop (held 90), Attack_End, the Upper half on slot 1
  (`side`); the flame (its effect `Flamethrower`) on a hidden copy of it made as the attack begins and removed as it
  ends; hits 3.5 m ahead every 15 frames.
- **King Dodongo**: ZR: his inhale (Inhale_Start, Inhale_Loop), then Attack_Fire_Start and Attack_Fire_End. His own
  effects (WindSuction_Loop, StrongFire_Omen, StrongFire_Start) on a hidden copy of him at their own frames
  (`keyTimes`), gone with it; hits 5 m ahead, 3 m round, every 15 frames.

## v0.10.18: the Gerudo thief's flip and leap; Dark Link retired

- **Back flip**: a hop may have a fixed `rate`. Hers is 1.2x: paced to Link's hop (1.8x) her 45-frame flip went by in
  25 frames, a blur high above him. Still played whole, Link held still to its end.
- **Leap (ZL + A)**: her graph has no jump attack, and a form with no leap left ZL + A to Link: his own jump attack,
  his hidden sword hitting while she played only her jump's start. Now her jump (Jump_St 11, Jump_Lp, Jump_Ed 15) at her
  mark (or 3.5 m ahead), landing into her first cut (DoubleAttack_v1_First, hits 85-101).
- **Dark Link retired** (the user's choice, as the Great Moblin in v0.10.3): taken from the usable Souls, no longer
  dropped, and a copy Link holds is taken away (`RETIRED_SOULS`). His stand-in took Link's pose but could not carry his
  sword and shield, took Link's own sword's hits and floated under ZL; an adult Link with Dark Link's model would have
  reloaded the map at each change and changed adult Link's look for good.

## v0.10.17: the Wolfos faster; walking back; the Gerudo thief's flip; Dark Link's arms

- **Wolfos**: `moveRate: 2`, twice Link's speed.
- **Walking back or sideways (every form)**: which way Link moves against the way the form faces is worked out each
  frame (0 ahead, -90 left, +90 right, 180 back). With ZL held it faces its mark while he backs off or circles: its walk
  plays (not its run) with that `DirectionAngle`, `SideSpeed` and `ForwardSpeed`, so a graph with directional walks
  (the Gerudo thief's Walk_F/_FL/_L/_BL/_B/_BR/_R/_FR) walks that way. v0.10.16 played its run ahead.
- **Gerudo thief back flip**: played whole, Link held still to its end and 6 frames more (his landing slide), and its
  facing not turned to his drift for 10 frames after. v0.10.16 cut it as he landed and her run took over while he slid.
- **Dark Link**: Link's pose was set on the 64 bones nearest the root, many of them physics helpers (`Ph_*`), so his arms
  and head stayed spread in the body's bind pose. The helpers and the weapon root are now left out; the log lists the
  bones posed and any left out.

## v0.10.16: the Moblin's idle and rest; the Wolfos's flip played out

- **Moblin idle**: his `Wait` is `Wait_0`, a single pose, so he stood still. Standing, his `Wait` (90 frames) and his
  `Search` (looking around, 190) now play in turn (`idleCycle` with `idleCycleAlways`, a form option for an idle that
  plays but stands still). Search's clip is a guess by name: if it is not him looking around, the log shows it.
- **Moblin destroyed**: a blow from behind turns him back and his Soul rests five minutes (grey tile, the minutes
  shown), as two hearts taken do.
- **Wolfos flip**: while a hop plays, A and X are kept from the game (Link's own back flip or jump cannot start again
  under it), no attack, leap or new hop begins until it ends, and once Link is down while it plays on, the stick is
  kept too.

## v0.10.15: no sliding through an attack; the Moblin's armour as real invincibility; the Wolfos's flip

- **Every form**: through a melee attack (and a flinch) the left stick is kept from the game. Before, Link was only slowed
  to a quarter (the least `player.setSpeedRate` goes), so he slid along under the swing. A lunge or a leap still moves
  him (the script does that, not the stick). Ranged attacks are unchanged.
- **Moblin**: the game's own invincibility (`player.setInvincible`, as the fliers use) is held while no enemy is within
  5 m behind him, so a blow from the front does nothing: no harm, no flinch, no knockback (v0.10.1 gave the life back
  after the hit, and he still flinched). When an enemy is behind him it lets go, and a blow from behind turns him back
  to Link at once.
- **Wolfos back flip**: the graph's names line up with its clips by length: `BackFlip` is `Back_Jump`, 66 frames, one
  flip landed (`BackFlipLong_*` is the long flip held in the air, `BackStep_*` its side hops). v0.10.14 held it 73
  frames: still for its last 7, then the guard or idle cut in. Now 64 frames, then what follows cross-fades in over 12.

## v0.10.14: the Moblin's thrust eased out; the Wolfos's guard, flip and pounce

- **Moblin**: his thrust (`Discover`, 50 frames) ends on the spear in the ground, and he snapped straight to his idle.
  Now its last 10 frames play at 0.3x (from frame 40), and his idle cross-fades in over 20 frames as the attack ends
  (`endBlend` on a form).
- **Wolfos guard**: `Guard` (80) raises its arms over its face, holds them about a second and lowers them; then it stood
  still. Now it is held at frame 20, arms up, for as long as ZL is (`guardHold`).
- **Wolfos back flip**: `BackFlip` is its whole flip (BackFlip_St 36, BackFlip_Ed 37). v0.10.0 cut it for `BackStep_Ed`
  as soon as Link landed (10 to 19 frames in), so it snapped upright mid-flip. Now it plays whole (`whole` on a hop),
  sped to at most 1.8x.
- **Wolfos pounce**: its graph's events give a 69-frame node, Jump_St 41 then Jump_Ed 28, hitting from frame 25 to 49.
  v0.10.0 also played 20 frames of `Jump_Lp` (its hang at the top of a long jump), so it hung high with its arms out.
  Now it is Jump_St then Jump_Ed, the leap from frame 14 to 41, Link 0.5 m up (the clips rise on their own).

## v0.10.13: Ganondorf's red ball as a hidden copy of him; a smooth pound

- **What v0.10.12's run showed**: the boss ball's looks were seen (green, and the white holy light ball) but at his head,
  and none of his own effects ever showed on another model: his red charge is drawn on his hand's bone.
- **The ball now**: a hidden copy of his own stand-in, holding his raise (`BasicAttack_Loop`, nearly still), made as the
  charge begins at his own place, with his red charge (光球チャージ) asked on it, so the charge is drawn on its hand. At the
  throw it flies so that its hand follows the ball's path (`carrier` on a ranged attack), and his ball's hit (光球ヒット)
  is asked where it lands. Held 3.5 m up, at his raised right hand. The charge is no longer asked on him: if no red shows
  in his hand while he charges, the copy's effect is not drawn (send the log).
- **The pound**: no hold. v0.10.11 stopped the clip and v0.10.12 slowed it for a second, then snapped back (a stutter).
  Now his landing (`SpecialAttack_Land`) plays whole at 0.6x from the pound on (`rates` on an attack), so his fist stays
  down about 1.3 s while the wave spreads, then `SpecialAttack_End` and back up.

## v0.10.12: Ganondorf's ball held, his pound eased

- **Why no look showed**: each ball was made at the throw and asked its effects 2 frames later, but a newly made actor's
  effects take a moment to load (Phantom Ganon's ball showed only when asked again 40 frames in), and the thrown ball
  landed within about 12 frames. Now the ball is made as the charge begins and held in his raised right hand (2.6 m up,
  at his hand's side), its effects asked at 3 and 40 frames, then thrown from there. The seven looks are still tried in
  turn, one a throw.
- **The pound**: held slowed (the clip at 0.3x while the effects play, about 18 of its frames) instead of stopped, so his
  cape falls instead of standing in the air; then `SpecialAttack_End` (his rise) and back up to his float, instead of
  snapping to his idle.

## v0.10.11: Ganondorf's real landing; finding his ball's look

- **The pound's landing is `SpecialAttack_Land`** (and `SpecialAttackStrong_Land`): his fist into the ground, held there
  while the effects play. v0.10.10 played `SpecialAttack_End`, which is not the pound: he stood up.
- **His ball was not seen**: his charge (光球チャージ) is drawn on his hand's bone, which the ball's shadow model lacks.
  Until the one that shows is found, each ZR throw tries the next of seven looks, and the log says which
  (`its ball, look N of 7: ...`): three of his own effects on his ball, four of the boss ball's (evil light ball, first
  shot, holy light ball, its dark and light glows). His red charge still glows in his hand while he charges.

## v0.10.10: Ganondorf's pound held, wider, and a red ball

- **His fist stays in the ground** while the pound's effects play: he is held still (`freeze` on an attack: the clip's
  pace 0 and the attack's clock stopped) 1 second after the pound (1.25 s after the strong one). The pound now lands on
  its own clip's throw event (`Attack_Ground_Ed`, frame 7), a little later than v0.10.9's.
- **The shockwave covers what it hurts**: one at his feet and a ring round it (`ring` on a spawn): 6 at 2.8 m for the
  4.5 m pound, 8 at 4.2 m for the 6.5 m strong one. (Effects cannot be scaled from a mod: more of them instead.)
- **His light ball is red and in his raised hand**: his own charge (光球チャージ) glows in his right hand, and the thrown
  ball is a new actor, `Bryblee_GanondorfBall` (his own effect link on the balls' shadow model,
  `tools/gen_twinrova_balls.py`), with that charge asked on it as it flies and his ball's hit (光球ヒット) where it lands.
  v0.10.9 drew Phantom Ganon's green ball at his chest.

## v0.10.9: Ganondorf's pounds and light ball

- **Ground pounds hurt all round him**: each Y attack's landing hits every enemy within 4.5 m (the strong one 6.5 m, 3
  hearts), not only in front (`area` on an attack).
- **Their effects**: his own effect link's keys at their frames (`fx` on an attack: his fist's glow, the dark wave's
  omen and wave, the strong one's fall, impact and landing), and his thunder shockwave where he lands: a new actor,
  `Bryblee_GanondorfShockwave` (`tools/gen_twinrova_balls.py`, the bullet `Ganondorf_Bullet_Thunder_Shockwave`'s effect
  link on the plain stand-in, the balls' shadow model), its `ThunderShockWave_Shoot_Effect` asked and kept a second
  (`spawn` on an attack).
- **ZR: his light ball** again (it was taken out in v0.10.1): charged overhead and thrown as Phantom Ganon's, the same boss
  ball, with his own charge glow (光球チャージ).
- **Holding ZL**: his parry's raise, then his own Wait; turning on the spot to what ZL holds plays Wait too (his Fly played
  once and held, so he stood frozen).

## v0.10.8: fliers untouchable up high (needs Longshot with longshot-patches/0008)

While a flier (Twinrova, Kotake, Phantom Ganon, Ganondorf) is 2 m up or more, Link is held in the game's own
invincibility (Longshot's new `player.setInvincible`, the Cheats mod's Invincible row's): the game turns every hit away
itself, so no damage, no flash and no knockback, while enemies still see him, aim and swing. Below 1.5 m (Twinrova's
rush, Kotake's charge, a landing) he can be hit again, and it ends with the form. On a Longshot without the patch,
v0.10.7's undoing of blows from below is still there.

## v0.10.7: fliers out of reach

The game hits Link's own body, which stays on the ground under a flier. A form drawn 2 m up or more (Twinrova, Kotake,
Phantom Ganon, Ganondorf) now takes no harm from a blow whose maker stands more than 2.5 m below its feet: the hit is
undone (life put back, no red flash, not counted toward the two hearts), and a block Link could not make is not taken
either. Shots (arrows, rocks, magic: a projectile hits, its maker owns it) still land. The game's own knockback of Link
may still show.

## v0.10.6: the camera fix

v0.10.5 asked Longshot for Twinrova's camera 5.5 m higher; `setDistanceScale` takes -5 to 5, refused it, and the mod fell
back to the old wide angle (120 degrees) for every form for the rest of the run. Now her lift is 5 m, the mod keeps its
asks to Longshot's ranges, and a refusal holds for that form only.

## v0.10.5

- **Twinrova**: the camera 4x the game's distance (the most `setDistanceScale` takes), its look point 5.5 m up, 1.4x the
  angle; she moves at 4x Link's speed (asked for 5x: Longshot's `player.setSpeedRate` stops at 4).
- **Navi floats with the fliers** (Phantom Ganon, Kotake, Twinrova, Ganondorf): while she hovers by Link her model is drawn
  as high as the form (her root bone moved up with `actors.poseBone`: only the picture, so the lock-on, read from where
  she is, is unchanged); she eases back down when she flies off to a target, and as the form ends.

## v0.10.4: Twinrova's fire and ice

- **Higher**: drawn 4 m up (was 1.5 m); the camera's look point 4.5 m higher to match. Through her rush she swoops down
  to 1 m and climbs back (a charge with no height of its own used to drop to the ground); Kotake's charge the same.
- **Her flight's sway keeps going**: her `Fly` played once and held its last pose; walking and running now play `Fly_Start`
  and `Fly` in turn, cross-faded (`moveCycle`).
- **ZR: her balls**, from her hands in turn as in her fight: the left hand's **ice** (`Attack_L`), the right hand's
  **fire** (`Attack_R`), each thrown at frame 87 (the clip's `ObjThrow` event) at the target ZL holds or the nearest enemy
  ahead, else down to the ground ahead, hitting what is within 2 m where it lands. Each ball is the game's own bullet's
  look: new actors `Bryblee_TwinrovaIce` / `Bryblee_TwinrovaFire` (`tools/gen_twinrova_balls.py`: the bullet's model and
  effect link on the plain stand-in), its effect key `魔法弾` asked as it flies and `インパクト` where it lands (needs
  Longshot's `actors.emitEffect`, patch 0003).
- **Y: her rush**, as in her fight (the graph's own attack besides the throws).

## v0.10.3

- **Great Moblin** taken out (it does not walk around): no longer a Soul or a drop; a save that has it has it taken
  away (`RETIRED_SOULS`, `src/souls.ts`). Its game files stay in `romfs/`, unused.
- **No jump attack for a form that cannot jump** (Iron Knuckle, Dodongo, Stalchild, Moblin, King Dodongo, the fliers):
  ZL + A is kept from Link, so his jump attack, side hop and back flip no longer lift the creature. Ganon's own jump
  attack (ZL + A, stick forward) stays.
- **Moblin**: his spear thrust stays in place (no lunge); he moves at three times Link's speed (`moveRate`, Longshot's
  `player.setSpeedRate`, slowed as before during an attack).
- **Kotake** moves at twice Link's speed.
- **Twinrova**'s camera further back: 3x the game's distance, the look point 3 m higher, 1.25x the angle.

## v0.10.2: the camera further back (needs Longshot with longshot-patches/0007)

The large forms' views at 2.2x to 2.6x the game's angle (110 to 130 degrees) stretched the picture's edges. Now the
camera is drawn further back instead, with the look point raised, and only a little wider (Longshot's new
`camera.setDistanceScale`, patch 0007):

| Form | Distance | Look point raised | Angle |
|---|---|---|---|
| Ganon | 2.6x | 2.0 m | 1.2x |
| King Dodongo | 2.4x | 1.0 m | 1.2x |
| Twinrova | 2.0x | 1.5 m | 1.2x |
| Kotake, Great Moblin | 1.8x | 1.5 m | 1.15x |
| Moblin | 1.6x | 1.2 m | 1.1x |
| Ganondorf | 1.5x | 1.0 m | 1.1x |
| Iron Knuckle | 1.4x | 0.6 m | 1.1x |
| Dodongo | 1.3x | 0.3 m | 1.05x |

The game's own camera still turns, locks on and keeps out of walls; the further-back eye is not kept out of walls past
the game's own distance. On a Longshot without the patch the wide angle alone is used, as in v0.10.1.

## v0.10.1: fixes from the first run of the sixteen

- **Stalchild, Tektite and Great Moblin appear**: the game gave their armed stand-ins up. `form_weapons.py` now copies
  the shapes the attack unit names itself (the Great Moblin's club, the Tektite's legs) and a contact collection for each
  name the unit uses (the Stalchild's is "Attack"). Each also has a plain twin with no weapon
  (`Enemy_<id>_BrybleeFormP`), used if the armed one is still refused (its hits are then the script's).
- **Wider views**: Moblin 1.8x, Kotake 2.2x, Twinrova 2.4x, Ganon and King Dodongo 2.6x (the game's limit is 140
  degrees: 2.8x at most).
- **Kotake** is drawn 2.6 m up (her broom no longer touches the ground).
- **No blasts**: King Dodongo (his roll only), Dodongo (its tail spin only), Twinrova (her rush only), Kotake (her charge
  only), Ganondorf (no light ball; his dives only).
- **Ganon's legs**: his graph has four slots (Upper, Lower, Visibility, Arm); the body's state now plays on slot 1 too,
  `Visibility_Default` and `Arm_Wait` on theirs, and his walk's speed variable (`DesiredSpeed`) is set. The slots' order
  is a guess: the log line `form Ganon: N animation slots: ...` shows them.
- **Moblin**: armoured in front. A hit from the front does nothing (the block is always up, ZL or not); a hit from behind
  turns him back at once. His spear thrust carries him 8 m forward. Walking or running into an enemy he faces hurts it
  (a quarter heart, once every 45 frames per enemy).
- **Skull Kid**: no melee. ZR shoots a Deku Nut straight ahead (or at the target) with his attack's swing. Y does
  nothing.
- **Dark Link**: Link himself in Dark Link's body. The stand-in plays nothing; each frame it takes Link's pose (up to
  64 bones, rotations only), so Link's own sword (Y), jump, roll and shield work as usual. Needs the permission
  `actors.pose` (the game asks once). Link's sword and shield stay hidden.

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
