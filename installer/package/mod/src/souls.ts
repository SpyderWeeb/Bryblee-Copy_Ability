// (v0.11.0) Group 2, the smaller enemies, in the order proposed to build them. `actor`: the real enemy (the study setting
// and tools/gen_forms.py). `ready`: false until its stand-in, item, icons and FORMS entry are all in place; then true, and
// it is a usable Soul like any other. While false nothing of it is made: main.ts stops using every Soul when one of the
// items it registers does not exist. mod.toml's study options name these in this same order.
// (v0.11.1: BabyDodongo (Enemy_BabyDodongo) is a Soul of its own beside group 1's Dodongo (Enemy_Dodongo), the small one
// already made: that one's id, files, sounds and FORMS entry are never reused for it.)
export const GROUP2_SOULS = [
  { id: "Keese", name: "Keese", article: "a", actor: "Enemy_Keese", ready: true },
  { id: "GohmaLarva", name: "Gohma Larva", article: "a", actor: "Enemy_Gohma_Larva", ready: true },
  { id: "BabyDodongo", name: "Baby Dodongo", article: "a", actor: "Enemy_BabyDodongo", ready: true },
  { id: "TorchSlug", name: "Torch Slug", article: "a", actor: "Enemy_TorchSlug", ready: true },
  { id: "Freezard", name: "Freezard", article: "a", actor: "Enemy_Freezard", ready: true },
  { id: "Floormaster", name: "Floormaster", article: "a", actor: "Enemy_Floormaster", ready: true },
  { id: "Guay", name: "Guay", article: "a", actor: "Enemy_Guay", ready: true },
  { id: "Poe", name: "Poe", article: "a", actor: "Enemy_Poe", ready: true },
  { id: "Biri", name: "Biri", article: "a", actor: "Enemy_Biri", ready: true },
  { id: "Peahat", name: "Peahat", article: "a", actor: "Enemy_Peahat", ready: true },
  { id: "Leever", name: "Leever", article: "a", actor: "Enemy_Leever", ready: true },
  { id: "Stinger", name: "Stinger", article: "a", actor: "Enemy_Stinger", ready: true },
];
// (v0.14.0) Group 3, the last bosses (the user's choice: Gohma and Volvagia; not Morpha, not Barinade; Bongo Bongo
// taken out again in v0.14.1). Their
// Souls are given to Link at their defeat (drops.ts, BOSS_SOULS)
export const GROUP3_SOULS = [
  { id: "Gohma", name: "Gohma", article: "", actor: "Enemy_DungeonBoss_Gohma", ready: true },
  { id: "Volvagia", name: "Volvagia", article: "", actor: "Enemy_DungeonBoss_Volvagia", ready: true },
];
// The Souls route 1 tries first (content items registered as usable). Shared by content.ts and main.ts.
export const USABLE_SOULS = [
  { id: "Stalfos", name: "Stalfos", article: "a" },
  { id: "PhantomGanon", name: "Phantom Ganon", article: "" },
  { id: "Lizalfos", name: "Lizalfos", article: "a" },
  // (v0.10.3: the Great Moblin taken out: it does not walk (souls RETIRED))
  // (v0.10.0: the rest of the 3.0 list, less the Business Scrub, the grabbers (Gibdo, ReDead, Dead Hand) and the creatures
  // fixed to one spot)
  { id: "Moblin", name: "Moblin", article: "a" },
  { id: "Dinolfos", name: "Dinolfos", article: "a" },
  { id: "SkullKid", name: "Skull Kid", article: "" },
  { id: "Wolfos", name: "Wolfos", article: "a" },
  // (v0.10.18: Dark Link taken out, the user's choice: a stand-in in Link's pose could not carry his sword and shield,
  // took Link's own sword's hits, and floated under ZL; an adult Link reskinned would reload the map each time)
  { id: "GerudoThief", name: "Gerudo Thief", article: "a" },
  { id: "IronKnuckle", name: "Iron Knuckle", article: "an" },
  { id: "Kotake", name: "Kotake", article: "" },
  { id: "Koume", name: "Koume", article: "" },   // (v0.10.43: her fire; her Soul given at her defeat: no 3.0 pickup of hers)
  { id: "Twinrova", name: "Twinrova", article: "" },
  { id: "Ganondorf", name: "Ganondorf", article: "" },
  { id: "Ganon", name: "Ganon", article: "" },
  { id: "Stalchild", name: "Stalchild", article: "a" },
  { id: "KingDodongo", name: "King Dodongo", article: "" },
  { id: "Dodongo", name: "Dodongo", article: "a" },
  { id: "Tektite", name: "Tektite", article: "a" },
  ...GROUP2_SOULS.filter((s) => s.ready),   // (v0.11.0)
  ...GROUP3_SOULS.filter((s) => s.ready),   // (v0.14.0)
].map((s) => ({ ...s, article: s.article ? s.article : "the" }));
// (v0.16.2) What each form can do, as the player reads it: up to three lines of 44 characters, as wide as the game's own go.
// In the "You got the ... Soul!" scene and the pause menu (content.ts; tools/soul_texts.py writes the picked-up items' own
// from here) and the mod's notice (giftHud.tsx). Change it here when a form's controls change
export const CONTROLS: Record<string, string[]> = {
  Stalfos: ["Y: sword combo. ZL: block. X: jump.", "ZL + A: jump attack.", "ZL + A, stick back or aside: dodge."],
  PhantomGanon: ["Floats. Y: spear charge. ZL: block.", "ZR: hold to aim an energy ball, let go", "to throw it (40 magic)."],
  Lizalfos: ["Y: slash, then a leaping slash. X: jump.", "ZL + A: leaping slash.", "ZL + A, stick back or aside: dodge."],
  Moblin: ["Y: spear thrust. Run into enemies to ram.", "Hits from the front do nothing, but one", "from behind turns you back into Link."],
  Dinolfos: ["Y: slash, step attack, leap. X: jump.", "ZL + A: leaping slash.", "ZL + A, stick back or aside: dodge."],
  SkullKid: ["ZR: hold to aim, let go to shoot a nut.", "X: jump. No melee attack.", "ZL + A, stick back or aside: dodge."],
  Wolfos: ["Y: claw swipe, then a leap. X: jump.", "ZL: block. ZL + A: leap behind an enemy.", "ZL + A, stick back: back flip."],
  GerudoThief: ["Y: blade combo and spin. ZL: block.", "ZL + A: leap behind an enemy.", "ZL + A, stick back or aside: dodge."],
  IronKnuckle: ["Y: heavy axe combo.", "Only walks forward: turn with the camera.", "No ranged attack, lock-on or block."],
  Kotake: ["Flies high and crosses small gaps.", "ZR: hold to aim, let go to shoot ice", "(20 magic). No melee attack."],
  Koume: ["Flies high and crosses small gaps.", "ZR: hold to aim, let go to shoot fire", "(20 magic). No melee attack."],
  Twinrova: ["Flies high and crosses small gaps.", "ZR: hold to aim, let go to shoot ice,", "then fire (20 magic). No melee attack."],
  Ganondorf: ["Floats. Y: ground pound. ZL: block.", "ZR: hold to aim an energy ball, let go", "to throw it (40 magic)."],
  Ganon: ["Y: blade, sweep, rush, then jump attack.", "ZL + A: jump attack.", "No ranged attack or block."],
  Stalchild: ["Y: claw swipe. It walks slowly.", "While you hold ZL it only walks forward.", "No ranged attack, jump or block."],
  KingDodongo: ["Y: curl up and roll.", "ZR: hold to aim, let go to breathe fire", "(20 magic). Water turns you back."],
  Dodongo: ["Y: tail spin. ZR: hold to breathe fire", "(uses magic). Only walks forward.", "No lock-on. Water turns you back."],
  Tektite: ["Stick left/right: turn. Stick up + A: leap.", "ZR on land: turn blue, or back to red.", "Blue can leap onto water and skate on it!"],
  Keese: ["Stick: fly. X: rise. A: descend.", "Y: swoop at an enemy.", "Touching water turns you back."],
  GohmaLarva: ["Y or ZL + A: pounce on an enemy.", "No ranged attack, jump or block."],
  BabyDodongo: ["Y: lunge. ZR: burrow, then pop up.", "X: blow up like a bomb! You turn back", "unhurt. The Soul rests 30 seconds."],
  TorchSlug: ["Y or ZL + A: fiery lunge.", "Enemies and torches it touches catch fire.", "Water turns you back."],
  Freezard: ["Y: sliding charge.", "ZR: hold to breathe ice and freeze", "enemies, stick to aim (uses magic)."],
  Floormaster: ["Y: dash at an enemy, fist first.", "While you hold ZL it only walks forward.", "No ranged attack, jump or block."],
  Guay: ["Stick: fly. X: rise. A: descend.", "Y: swoop at an enemy, then a claw attack.", "Touching water turns you back."],
  Poe: ["Floats over small gaps. Y: lantern attack.", "ZR: vanish and return behind an enemy.", "Nothing can hit it while it is gone."],
  Biri: ["Floats. Y: electric shock all around it.", "In deep water, X: swim up. A: swim down."],
  Peahat: ["Flies. Its spinning blades hurt on touch.", "Y: charge. ZR: send out three larvae.", "Lasts 30 seconds, then rests 2 minutes."],
  Leever: ["Spins as it moves and hurts on touch.", "Y: charge. ZR: burrow, then burst up.", "Lasts 30 seconds, then rests 2 minutes."],
  Stinger: ["Y: dart at an enemy, then a flip.", "ZR on land: burrow, then burst out.", "In deep water, X: swim up. A: swim down."],
  Gohma: ["Y: claw strike.", "ZL: stand still and block.", "ZR: lay eggs. The larvae fight for you!"],
  Volvagia: ["Stick: fly. X: rise. A: descend.", "Y: fiery charge. ZR: hold to breathe fire", "(uses magic). Water turns you back."],
};
export const usableRef = (id: string) => `:Soul${id}`;  // (a content id: letters and digits, at most 24)
// (v0.10.3) Souls that had a form and no longer do: Link's copy taken away (drops.ts), their content item no longer made
export const RETIRED_SOULS = ["GreatMoblin", "DarkLink", "BongoBongo"];
// (v0.11.3) creatures with a 3.0 pickup item and no form
export const PICKUP_ONLY = ["Gibdo", "ReDead", "BusinessScrub", "DekuScrub", "DeadHand"];
