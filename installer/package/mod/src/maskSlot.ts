// Bryblee v1.0.4: the mask on the D-pad's up from the moment Link has it. The game puts a mask there only as the player puts it
// on from the pause menu: found in Mido's house, before the sword and the shield, nothing of the D-pad showed that it was there.
// Once for each save, and only into an empty place: a mask or the Lens of Truth the player has put there stays. Not worn by this.
import { list } from "longshot/actors";
import { flags, state } from "longshot/game";
import * as itemsNs from "longshot/items";
import log from "longshot/log";
import { save } from "longshot/storage";

// (v1.0.9) And the D-pad itself. The game leaves its picture off the HUD until Navi's own lesson on it is over (flag
// ActionGuide_IsEnd.Navi, asked as the HUD comes up: f_80a97ff0, and f_806a3e20 after a scene, a menu or Quick Select), whatever is
// on it. So that lesson counts as over from the moment Link has the mask, and as he comes to its chest, so that the D-pad is there
// as soon as the chest's scene ends. The mask's own lesson (HeadShortcut: press up) is left to the game
const NAVI = "ActionGuide_IsEnd.Navi", CHEST = { x: -50.29, y: 112.26, z: -42.03 };
let shown = false, showNext = 0, showTries = 0;
function dpadTick(frame: number) {
  if (shown || frame < showNext) return;
  showNext = frame + 15;
  try {
    if (flags.get(NAVI) === 1) { shown = true; return; }
    let why = flags.get(`IsGet.${MASK}`) === 1 ? "Link has the mask" : "";
    if (!why && /kokiri/i.test(String(state().map ?? ""))) {
      const p = list({ type: "Player", limit: 1 })[0]?.position;
      if (p && Math.hypot(p.x - CHEST.x, p.y - CHEST.y, p.z - CHEST.z) < 7) why = "Link is at the mask's chest";
    }
    if (!why) return;
    const did = flags.set(NAVI, 1);
    log.info(`bryblee: the D-pad on the HUD from now on (${why}): ${did}`);
    if (++showTries >= 5) shown = true;
  } catch (e) { shown = true; log.warn(`bryblee: the D-pad cannot be shown early: ${e}`); }
}

const MASK = "Armor_Child_Mask_Zora", KEY = "maskOnDpad";
let done: boolean | null = null, tries = 0, off = 0, next = 0;
try { save.loaded.on(() => { done = null; tries = 0; off = 0; next = 0; shown = false; showNext = 0; showTries = 0; }); } catch (e) { log.warn(`bryblee: the D-pad's mask cannot follow the save: ${e}`); }
function kept(v: boolean) { done = v; if (v) try { save.set(KEY, true); } catch (e) { log.warn(`bryblee: the D-pad's mask cannot be kept with the save: ${e}`); } }
/** Once a frame in play as Link (main.ts). */
export function maskSlotTick(frame: number) {
  dpadTick(frame);
  const it = itemsNs as any;
  if (off && frame >= off) {   // (put there, not put on)
    off = 0;
    try { if (it.equipmentWorn?.("accessory") === true) log.info(`bryblee: the mask on the D-pad, not worn yet: ${it.setEquipmentWorn("accessory", false)}`); } catch (e) { log.warn(`bryblee: the mask cannot be taken off: ${e}`); }
  }
  if (done === true || frame < next) return;
  next = frame + 20;
  if (done === null) { try { done = save.get(KEY) === true; } catch (e) { done = false; } if (done) return; }
  if (flags.get(`IsGet.${MASK}`) !== 1) return;
  const there = flags.text("PlayerStatus.EquipHeadArmor") ?? "";
  if (there && !/^none$/i.test(there)) { kept(true); return; }
  if (typeof it.setEquipment !== "function") { done = true; log.warn("bryblee: this Longshot has no items.setEquipment: the mask is put on the D-pad from the pause menu"); return; }
  try {
    const can = it.equipmentEligible?.("accessory", MASK);
    const did = can === false ? false : it.setEquipment("accessory", MASK);
    log.info(`bryblee: the mask put on the D-pad's up: ${did}${can === true ? "" : ` (eligible: ${can})`}`);
    if (did) { kept(true); off = frame + 12; return; }
  } catch (e) { log.warn(`bryblee: the mask cannot be put on the D-pad: ${e}`); }
  if (++tries >= 15) { done = true; log.warn("bryblee: the mask did not go on the D-pad: from the pause menu, then"); }
  next = frame + 60;
}
