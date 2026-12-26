// Bryblee v0.1 (Longshot 4.x). Ported from the 3.0 build's game/oot_sites.c and game/bryblee.c.
//
// What runs here: the usable Souls (registered, put on ZR by the mask, Quick Select by the mask), the Souls found
// (drops.ts), the rests' HUD, and the 3.0 SP1 state shell as logs:
// whether the Bryblee mask (the Zora mask's slot) is worn, which item is in Link's hand
// (PlayerStatus.AssignableItem.Child: a Soul in hand shows as its carrier, SheikahWarp), and how many Souls he holds.
// The Soul items, their icons, texts, bodies and the mask itself are the game files in romfs/.

import { has } from "longshot";
import { flags, state, update } from "longshot/game";
import { isSelected, registerUsable, setUsableCount } from "longshot/items";
import * as itemsNs from "longshot/items";
import { GROUP2_SOULS, GROUP3_SOULS, PICKUP_ONLY, RETIRED_SOULS, USABLE_SOULS, usableRef } from "./souls";
import { restHudStart } from "./restHud";
import { dropsTick, hasSoul } from "./drops";
import { aliveAgain, cutsceneStarts, end as endForm, linkFell, looseDrop, maskHeldByForm, noteDeath, restTick, setInPlay, studyTick, tick as formTick, transformed } from "./transform";
import { mapLoading } from "longshot/game";
import log from "longshot/log";
import settings from "longshot/settings";

// The mask: the Bryblee mask took the Zora mask's slot (its item and worn actor point at the Majora-style Amiibo2 mask).
const MASK_FLAG = "PlayerStatus.EquipHeadArmor";       // the mask on the D-pad's up, worn or not (text flag)
const MASK_ON_FLAG = "PlayerStatus.IsActiveHeadArmor"; // whether it is on (switch)
const HAND_FLAG = "PlayerStatus.AssignableItem.Child"; // the child's item in hand (Enum flag)
const isBryblee = (name: string | null) => !!name && /Mask_(Zora|Amiibo2)/.test(name);

let lastMask = "";     // "<name>|<on>"
let lastHand = "";



function watchState() {
  const name = has("game.flags.text") ? flags.text(MASK_FLAG) : null;
  const on = flags.get(MASK_ON_FLAG) === 1;
  wornNow = on && isBryblee(name);
  const mask = `${name ?? ""}|${on}`;
  if (mask !== lastMask) {
    lastMask = mask;
    const worn = on && isBryblee(name);
    log.info(`bryblee: mask ${worn ? "worn (Bryblee form base)" : "off (Link)"}: D-pad up = ${name || "none"}, on = ${on}`);
  }
  const hand = flags.enumValue(HAND_FLAG) ?? "";
  if (hand !== lastHand) {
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
let lastChosen = "";
let chosenNow: string | null = null;   // the usable Soul chosen now (one at a time)
let wornNow = false;
// (v0.9.29: the usable Souls are no longer given at the start: each is found, dropped by its creature (drops.ts))

// Quick Select by the mask (v0.9.31, Longshot patch 0005): worn, only the Souls are listed; off, every item but the Souls.
// The list is made as Quick Select opens, so a change shows the next time it does
let selectorWorn: boolean | null = null, selectorWarned = false, pickupsHidden = false;
function watchSelector(worn: boolean) {
  if (!usableReady || worn === selectorWorn) return;
  const only = (itemsNs as any).setSelectorOnly, shown = (itemsNs as any).setSelectorShown;
  if (typeof only !== "function" || typeof shown !== "function") {
    if (!selectorWarned) { selectorWarned = true; log.warn("bryblee: this Longshot has no items.setSelectorOnly (longshot-patches/0005): Quick Select lists every item"); }
    return;
  }
  // (v0.11.3: the items the pickups give (Item_Soul_<id>) never listed, mask on or off: only the usable Souls are)
  if (!pickupsHidden) {
    pickupsHidden = true;
    let n = 0;
    for (const id of new Set([...USABLE_SOULS.map((s) => s.id), ...GROUP2_SOULS.map((s) => s.id), ...GROUP3_SOULS.map((s) => s.id), ...RETIRED_SOULS, ...PICKUP_ONLY])) {
      try { shown(`Item_Soul_${id}`, false); n++; } catch (e) { log.warn(`bryblee: Item_Soul_${id} cannot be left out of Quick Select: ${e}`); }
    }
    log.info(`bryblee: Quick Select: ${n} pickup items never listed`);
  }
  try {
    only(worn);
    for (const s of USABLE_SOULS) shown(usableRef(s.id), worn);
    selectorWorn = worn;
    log.info(`bryblee: Quick Select lists ${worn ? "only the Souls (mask worn)" : "Link's items, no Souls (mask off)"}`);
  } catch (e) { if (!selectorWarned) { selectorWarned = true; log.warn(`bryblee: Quick Select's filter: ${e}`); } }
}
// A Soul on ZR by the mask (v0.9.31, patch 0005's items.selectUsable): Quick Select opens only with two items or more,
// so with one Soul it never opens. With the mask on and no Soul on ZR, the one last chosen (else the first Link has) is
// put there; with the mask off, the Soul is taken off ZR, so ZR uses Link's own item again
let lastSoul: string | null = null, selectWarned = false, selectWorn: boolean | null = null;
function selectSoul(worn: boolean) {
  const sel = (itemsNs as any).selectUsable;
  if (!usableReady || typeof sel !== "function") {
    if (!selectWarned && usableReady) { selectWarned = true; log.warn("bryblee: this Longshot has no items.selectUsable (longshot-patches/0005): a Soul is put on ZR only through Quick Select"); }
    return;
  }
  try {
    if (!worn) {
      if (chosenNow) { sel(""); log.info(`bryblee: mask off: ${chosenNow}'s Soul taken off ZR (Link's own item again)`); }
      return;
    }
    if (chosenNow) return;
    const has = (id: string) => hasSoul(id) === true;   // (v0.11.4: its count alone put on ZR a Soul Link did not have)
    const pick = lastSoul && has(lastSoul) ? lastSoul : USABLE_SOULS.find((x) => has(x.id))?.id ?? null;
    if (!pick) return;
    sel(usableRef(pick));
    log.info(`bryblee: mask worn: ${pick}'s Soul put on ZR`);
  } catch (e) { if (!selectWarned) { selectWarned = true; log.warn(`bryblee: a Soul on ZR: ${e}`); } }
}
function watchChosen() {
  if (!usableReady) return;
  const picked = USABLE_SOULS.filter((s) => isSelected(usableRef(s.id))).map((s) => s.id);
  chosenNow = picked[0] ?? null;
  if (chosenNow && hasSoul(chosenNow) === false) {   // (v0.11.4: taken away while on ZR, or never Link's)
    log.info(`bryblee: ${chosenNow}'s Soul is not Link's: taken off ZR`);
    try { (itemsNs as any).selectUsable?.(""); } catch (e) { /* */ }
    chosenNow = null;
    if (lastSoul && hasSoul(lastSoul) === false) lastSoul = null;
  }
  if (chosenNow) lastSoul = chosenNow;
  const chosen = picked.join(",");
  if (chosen !== lastChosen) {
    lastChosen = chosen;
    log.info(`bryblee: chosen usable Soul: ${chosen || "none"}`);
  }
}

mapLoading.on(() => { looseDrop(); endForm("a map change"); });
let lastStudy = 0, studyAsked = false;

log.info("bryblee: v0.14.2 loaded");

let modeWas = "", aliveSeen = false, frameNo = 0;
try { restHudStart(); } catch (e) { log.warn(`bryblee: the resting Souls' HUD: ${e}`); }
update.on(() => {
  frameNo++;
  restTick();   // (v0.9.18: a resting Soul's time left on its tile, menus included)
  const mode = state().mode;
  setInPlay(mode === "play");
  if (mode === "movie" && modeWas !== "movie") cutsceneStarts();   // (v0.13.8)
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
  if (usableReady) dropsTick(frameNo);
  watchChosen();
  watchState();
  const wornForm = wornNow || maskHeldByForm();
  if (wornForm !== selectWorn || (wornForm && !chosenNow && frameNo % 30 === 0)) { selectWorn = wornForm; selectSoul(wornForm); }
  watchSelector(wornForm);
  formTick(wornNow || maskHeldByForm(), chosenNow);   // (the mask lowered while transformed counts as worn)
  const st = settings.get("study") as number;
  if (st !== lastStudy) { lastStudy = st; studyAsked = st > 0; }
  if (studyAsked) { studyAsked = false; void studyTick(["", "Enemy_Stalfos", "Enemy_Lizalfos", "Enemy_DungeonBoss_PhantomGanon", "DungeonBossPhantomGanon_Bullet_LightBall", "Bryblee_PhantomGanonBall",
    // (v0.10.0: the new forms' creatures)
    "Enemy_Moblin", "Enemy_Moblin_Club", "Enemy_Dinolfos", "Enemy_SkullKid", "Enemy_Wolfos", "Enemy_MiddleBoss_DarkLink",
    "Enemy_MiddleBoss_GerudoThief", "Enemy_IronKnuckle_Silver", "Enemy_DungeonBoss_Kotake", "Enemy_DungeonBoss_Koume", "Enemy_DungeonBoss_Twinrova",
    "Enemy_DungeonBoss_Ganondorf", "Enemy_DungeonBoss_Ganon", "Enemy_Stalchild", "Enemy_DungeonBoss_Dodongo", "Enemy_Dodongo",
    "Enemy_Tektite_Red",
    ...GROUP2_SOULS.map((s) => s.actor), ...GROUP3_SOULS.map((s) => s.actor)][st] || null); }
  else void studyTick(null);
});
