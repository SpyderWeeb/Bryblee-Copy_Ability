// Bryblee v1.0.4: the mask on the D-pad's up from the moment Link has it. The game puts a mask there only as the player puts it
// on from the pause menu: found in Mido's house, before the sword and the shield, nothing of the D-pad showed that it was there.
// Once for each save, and only into an empty place: a mask or the Lens of Truth the player has put there stays. Not worn by this.
import { flags } from "longshot/game";
import * as itemsNs from "longshot/items";
import log from "longshot/log";
import { save } from "longshot/storage";

const MASK = "Armor_Child_Mask_Zora", KEY = "maskOnDpad";
let done: boolean | null = null, tries = 0, off = 0, next = 0;
try { save.loaded.on(() => { done = null; tries = 0; off = 0; next = 0; }); } catch (e) { log.warn(`bryblee: the D-pad's mask cannot follow the save: ${e}`); }
function kept(v: boolean) { done = v; if (v) try { save.set(KEY, true); } catch (e) { log.warn(`bryblee: the D-pad's mask cannot be kept with the save: ${e}`); } }
/** Once a frame in play as Link (main.ts). */
export function maskSlotTick(frame: number) {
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
