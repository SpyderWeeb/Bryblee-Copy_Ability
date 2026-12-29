// Bryblee content (runs once while the game starts): route 1, the usable Souls.
// Each is a content item of its own copied from the Boomerang (as the 3.0 Soul items were): the content stage reads the
// game's own files, so it does not see this mod's Item_Soul_<id> or its Quick Select table, and an independent row
// needs its donor in one of the game's own slots. A content item of its own,
// Item_M034d9bfb_Soul<id>, with an independent Quick Select row. Longshot's registered-usable-item code (main.ts's
// registerUsable) then handles its cursor, icon layout and HUD, instead of the 3.0 build's native hooks.
// Its ownership (GameDataList) and icons (UI/Tex/Icon[Sh]/Item_M034d9bfb_Soul<id>) are game files in romfs/,
// made by tools/usable_souls.py.
import { item } from "longshot/content";
import log from "longshot/log";
import { CONTROLS, USABLE_SOULS } from "./souls";

// Not the native equip: the shared carrier (SheikahWarp) is left out; selection is Longshot's (registerUsable)
const pouch = { AssignableItem: "None" };
// (v1.0.4) The two at home in water stay lit in Quick Select there, as the Hookshot does; the game dims the others
const IN_WATER = new Set(["Biri", "Stinger"]);

for (const s of USABLE_SOULS) {
  const made = item({
    id: `Soul${s.id}`,
    from: "Item_Boomerang",
    name: { en: `${s.name} Soul` },
    description: CONTROLS[s.id]?.join("\n") ?? `Wear the Bryblee Mask and press ZR to take the form of ${s.article} ${s.name}.`,
    pouch: IN_WATER.has(s.id) ? { ...pouch, IsUsableSelectItemInWater: true } : pouch,
    params: { PouchContent: pouch },
    slot: { id: `Soul${s.id}` },
  });
  log.info(`bryblee: usable Soul ${s.id}: ${made}`);
}
