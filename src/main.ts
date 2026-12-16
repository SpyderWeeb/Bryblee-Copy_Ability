// Bryblee v0.1 (Longshot 4.x). Ported from the 3.0 build's game/oot_sites.c and game/bryblee.c.
//
// What runs here: the test-Soul grant (the 3.0 build's HOS_SOULS_TEST_GRANT), and the 3.0 SP1 state shell as logs:
// whether the Bryblee mask (the Zora mask's slot) is worn, which item is in Link's hand
// (PlayerStatus.AssignableItem.Child: a Soul in hand shows as its carrier, SheikahWarp), and how many Souls he holds.
// The Soul items, their icons, texts, bodies and the mask itself are the game files in romfs/.

import { has } from "longshot";
import { flags, state, update } from "longshot/game";
import { grant, held, isSelected, registerUsable, remove, setUsableCount } from "longshot/items";
import { USABLE_SOULS, usableRef } from "./souls";
import { restHudStart } from "./restHud";
import { aliveAgain, end as endForm, linkFell, maskHeldByForm, noteDeath, restTick, studyTick, tick as formTick, transformed } from "./transform";
import { mapLoading } from "longshot/game";
import log from "longshot/log";
import settings from "longshot/settings";

// The Souls, in the 3.0 launcher's two sets (scripts/run_sp2_2s_souls.ps1): A, then B.
const SET_A = ["Stalfos", "Moblin", "Dinolfos", "Lizalfos", "Gibdo", "GreatMoblin", "ReDead", "SkullKid", "Wolfos",
               "DarkLink", "GerudoThief", "IronKnuckle", "PhantomGanon"];
const SET_B = ["Kotake", "Twinrova", "Ganondorf", "Ganon", "BusinessScrub", "Stalchild", "KingDodongo", "DekuScrub",
               "Dodongo", "Tektite", "DeadHand"];
const ALL = [...SET_A, ...SET_B];
const soulItem = (id: string) => `Item_Soul_${id}`;

// The mask: the Bryblee mask took the Zora mask's slot (its item and worn actor point at the Majora-style Amiibo2 mask).
const MASK_FLAG = "PlayerStatus.EquipHeadArmor";       // the mask on the D-pad's up, worn or not (text flag)
const MASK_ON_FLAG = "PlayerStatus.IsActiveHeadArmor"; // whether it is on (switch)
const HAND_FLAG = "PlayerStatus.AssignableItem.Child"; // the child's item in hand (Enum flag)
const isBryblee = (name: string | null) => !!name && /Mask_(Zora|Amiibo2)/.test(name);

function wantedSet(): string[] {
  switch (settings.get("testSouls")) {
    case 1: return SET_A;
    case 2: return SET_B;
    case 3: return ALL;
    default: return [];
  }
}

let granted = false;   // the test grant ran this session
let lastMask = "";     // "<name>|<on>"
let lastHand = "";

function grantTestSouls(): boolean {
  const set = wantedSet();
  if (!set.length) return true;
  const missing: string[] = [];
  for (const id of set) {
    const n = held(soulItem(id));
    if (n === null) return false;           // the inventory is not readable yet: try again next frame
    if (n === 0) missing.push(id);
  }
  for (const id of missing)
    void grant(soulItem(id)).then((r) => log.info(`bryblee: test Soul ${id}: ${r}`));
  log.info(`bryblee: test Souls: ${set.length} in the set, ${missing.length} given, ${set.length - missing.length} already held`);
  return true;
}

function reportSouls() {
  const have = ALL.filter((id) => (held(soulItem(id)) ?? 0) > 0);
  log.info(`bryblee: Souls held (${have.length}/24): ${have.join(", ") || "none"}`);
}

function watchState() {
  const name = has("game.flags.text") ? flags.text(MASK_FLAG) : null;
  const on = flags.get(MASK_ON_FLAG) === 1;
  wornNow = on && isBryblee(name);
  const mask = `${name ?? ""}|${on}`;
  if (mask !== lastMask && settings.get("logState")) {
    lastMask = mask;
    const worn = on && isBryblee(name);
    log.info(`bryblee: mask ${worn ? "worn (Bryblee form base)" : "off (Link)"}: D-pad up = ${name || "none"}, on = ${on}`);
  }
  const hand = flags.enumValue(HAND_FLAG) ?? "";
  if (hand !== lastHand && settings.get("logState")) {
    lastHand = hand;
    log.info(`bryblee: hand item: ${hand || "none"}${hand === "SheikahWarp" ? " (a Soul)" : ""}`);
  }
}

// Route 1: the usable Souls (content.ts), registered once: Longshot's own Quick Select code selects them.
// (an item the content stage has not made yet, as on the start where the permissions were first granted, is an
//  UnknownNameError: the rest of the mod runs, and the log says to restart)
let usableReady = true;
for (const s of USABLE_SOULS) {
  try {
    registerUsable(usableRef(s.id));
    setUsableCount(usableRef(s.id), -1);   // (no number on the tile or the HUD)
  } catch (e) {
    usableReady = false;
    log.warn(`bryblee: usable Soul ${s.id} is not made yet (restart the game once its permissions are granted): ${e}`);
  }
}
let usableGranted = false;
let lastChosen = "";
let chosenNow: string | null = null;   // the usable Soul chosen now (one at a time)
let wornNow = false;

function grantUsableSouls(): boolean {
  if (!usableReady || !settings.get("usableSouls")) return true;
  for (const s of USABLE_SOULS) {
    const n = held(usableRef(s.id));
    if (n === null) return false;
    if (n === 0) void grant(usableRef(s.id)).then((r) => log.info(`bryblee: usable Soul ${s.id}: ${r}`));
    else log.info(`bryblee: usable Soul ${s.id}: already held (${n})`);
  }
  return true;
}

// The 3.0-style Souls (Item_Soul_<id>) taken away while Test Souls is Off, so only the usable ones are left
let oldRemoved = false;
function removeOldSouls(): boolean {
  if (settings.get("testSouls") !== 0 || !settings.get("removeOldSouls")) return true;
  let taken = 0;
  for (const id of ALL) {
    const n = held(soulItem(id));
    if (n === null) return false;
    if (n > 0) {
      if (!remove(soulItem(id), { count: n })) return false;   // (not now: try again next frame)
      taken += 1;
    }
  }
  log.info(`bryblee: 3.0-style Souls removed: ${taken}`);
  return true;
}

function watchChosen() {
  if (!usableReady) return;
  const picked = USABLE_SOULS.filter((s) => isSelected(usableRef(s.id))).map((s) => s.id);
  chosenNow = picked[0] ?? null;
  const chosen = picked.join(",");
  if (chosen !== lastChosen) {
    lastChosen = chosen;
    log.info(`bryblee: chosen usable Soul: ${chosen || "none"}`);
  }
}

mapLoading.on(() => endForm("a map change"));
let lastStudy = 0, studyAsked = false;

log.info(`bryblee: v0.9.23 loaded (test Souls: ${["off", "set A", "set B", "all 24"][settings.get("testSouls") as number] ?? "?"})`);

let modeWas = "", aliveSeen = false;
try { restHudStart(); } catch (e) { log.warn(`bryblee: the resting Souls' HUD: ${e}`); }
update.on(() => {
  restTick();   // (v0.9.18: a resting Soul's time left on its tile, menus included)
  const mode = state().mode;
  if (transformed()) {
    if (mode !== modeWas) log.info(`bryblee: the game's mode ${mode} while transformed`);
    if (linkFell()) endForm("Link fell");   // (v0.9.19: in any mode: the game's death is not play)
  }
  modeWas = mode;
  // (v0.9.22: a death, as Link or a creature, ends the rests at Try Again; Link back in play alive is that)
  // (only after Link was seen alive in play: a life read as 0 while a save loads is no death)
  const fell = linkFell();
  if (mode === "title" || mode === "loading") aliveSeen = false;
  if (fell && aliveSeen) noteDeath();
  else if (!fell && mode === "play") { aliveSeen = true; aliveAgain(); }
  if (mode !== "play") return;
  if (!granted && grantTestSouls()) {
    granted = true;
    reportSouls();
  }
  if (!oldRemoved && removeOldSouls()) oldRemoved = true;
  if (!usableGranted && grantUsableSouls()) usableGranted = true;
  watchChosen();
  watchState();
  formTick(wornNow || maskHeldByForm(), chosenNow);   // (the mask lowered while transformed counts as worn)
  const st = settings.get("study") as number;
  if (st !== lastStudy) { lastStudy = st; studyAsked = st > 0; }
  if (studyAsked) { studyAsked = false; void studyTick(["", "Enemy_Stalfos", "Enemy_Lizalfos", "Enemy_DungeonBoss_PhantomGanon", "DungeonBossPhantomGanon_Bullet_LightBall", "Bryblee_PhantomGanonBall"][st] || null); }
  else void studyTick(null);
});
