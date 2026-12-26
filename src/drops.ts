// Bryblee v0.9.29: the Souls are found, not given. Each creature with a form drops its own Soul until Link has it.
//
// The mod makes the drop (Obj_Soul_<id>, the Soul as a pickup) where the creature fell. (v0.11.4: the creatures' own drop
// tables made one too, from the 3.0 Souls work, whether Link had the Soul or not: their packs are the game's own again.)
// Picking it up gives an item, Item_Soul_<id>. Here:
// - a picked-up Soul of a form (USABLE_SOULS) becomes its usable Soul (Item_M034d9bfb_Soul<id>, what ZR transforms
//   with), and the picked-up item is cleared;
// - a creature drops its Soul only until Link has it;
// - a boss leaves none to find (v0.11.2, the user's choice): its Soul is given to Link once he is back in play after its
//   defeat (put on him, v0.11.5: the game's own scene). What is owed is kept with the save until he has it;
// - Ganondorf's and Ganon's are the reward of the Great Fairy by Ganon's castle, with her halved damage (v0.11.2).
// Owning a Soul is its usable item's "got" flag, IsGet.<item> (v0.11.4). Not how many Link holds (items.held, the flag
// PouchData.<item>.StockNum): that count set to 0 is back at 1 once the save is loaded again, while IsGet stays 0. Every
// Soul taken away then read as Link's: nothing unlocked, and one he did not have was put on ZR (runs of 2026-12-25: the
// game's Quick Select listed exactly the Souls whose IsGet was 1, whatever their count).
import { despawn, died, list, spawn, spawned } from "longshot/actors";
import { held } from "longshot/items";
import { flags } from "longshot/game";
import log from "longshot/log";
import settings from "longshot/settings";
import { save } from "longshot/storage";
import { giftShow } from "./giftHud";
import { GROUP2_SOULS, GROUP3_SOULS, RETIRED_SOULS, USABLE_SOULS, usableRef } from "./souls";

const oldItem = (id: string) => `Item_Soul_${id}`;
const FORMS = new Set(USABLE_SOULS.map((s) => s.id));
// Bosses, by their actor: the Souls given to Link at their defeat, no pickup (v0.11.2: every boss, as Koume's was since
// v0.10.43). Twinrova is Kotake and Koume joined: her defeat gives the sisters' too, if theirs were not given
const BOSS_SOULS: Record<string, string[]> = { Enemy_DungeonBoss_PhantomGanon: ["PhantomGanon"], Enemy_DungeonBoss_Dodongo: ["KingDodongo"],
  Enemy_DungeonBoss_Kotake: ["Kotake"], Enemy_DungeonBoss_Koume: ["Koume"], Enemy_DungeonBoss_Twinrova: ["Twinrova", "Kotake", "Koume"],
  // (v0.14.0: group 3)
  Enemy_DungeonBoss_Gohma: ["Gohma"], Enemy_DungeonBoss_Volvagia: ["Volvagia"] };
// (v0.11.2) The Great Fairy of the fountain by Ganon's castle (Dm_FairyFountain_Courage, placed in the GanonCastle map)
// gives Item_FairyBless_DefenseDouble, halved damage: with it, Ganondorf's and Ganon's Souls. The game's own flag of that
// gift says so, so a save where she gave it already gets them too
const FAIRY_FLAG = "IsGet.Item_FairyBless_DefenseDouble";
const FAIRY_SOULS = ["Ganondorf", "Ganon"];
// The creatures that drop a form's Soul, by their actor file (not the forms' own stand-ins, Enemy_<id>_BrybleeForm)
// (every placed kind of the creature: the Stalfos's weak, always-respawning and child-era ones, the Lizalfos's Dodongo's
// Cavern miniboss pair; not the bestiary's _Dictionary models)
const DROPS: [RegExp, string][] = [[/^Enemy_Stalfos(_Weak|_AlwaysRespawn|_ForChild)?$/, "Stalfos"], [/^Enemy_(MiddleBoss_)?Lizalfos$/, "Lizalfos"],
  // (v0.10.0: every placed kind: the white Wolfos, the big Stalchild, the blue Tektite, the Iron Knuckles' colours and
  // Nabooru's, the Gerudo Fortress's four thieves; the middle bosses as any creature)
  [/^Enemy_Moblin$/, "Moblin"], [/^Enemy_Dinolfos$/, "Dinolfos"],
  [/^Enemy_SkullKid$/, "SkullKid"], [/^Enemy_Wolfos(_White)?$/, "Wolfos"],
  [/^Enemy_MiddleBoss_GerudoThief(_0[234])?$/, "GerudoThief"],
  [/^Enemy_(IronKnuckle_(Silver|Black|White)|MiddleBoss_IronKnuckle_Nabooru)$/, "IronKnuckle"],
  [/^Enemy_Stalchild(_Big)?$/, "Stalchild"], [/^Enemy_Dodongo$/, "Dodongo"], [/^Enemy_Tektite_(Red|Blue)$/, "Tektite"],
  // (v0.11.2) group 2, every placed kind; each counts once its Soul is ready (souls.ts)
  [/^Enemy_Keese(_Fire|_Ice|_Truth)?$/, "Keese"], [/^Enemy_Gohma_Larva$/, "GohmaLarva"], [/^Enemy_BabyDodongo$/, "BabyDodongo"],
  [/^Enemy_TorchSlug$/, "TorchSlug"], [/^Enemy_Freezard(_Fixed)?$/, "Freezard"], [/^Enemy_Floormaster(_Little)?(_Truth)?$/, "Floormaster"],
  [/^Enemy_Guay(_Boss|_Fixed|_Flock)?$/, "Guay"], [/^Enemy_Poe(_Hyrule)?$/, "Poe"], [/^Enemy_Biri$/, "Biri"],
  [/^Enemy_Peahat(_AircraftCarrier)?$/, "Peahat"], [/^Enemy_Leever(_Big|_Fixed)?$/, "Leever"], [/^Enemy_Stinger(_UnderWater)?$/, "Stinger"]];
const DROP_AFTER = 20;   // (frames after the death: the game's own drop, if it makes one, comes first)
type Drop = { id: string; at: { x: number; y: number; z: number } | null; due: number; key: string };
const drops: Drop[] = [];
const spawning = new Set<string>();   // (Souls whose bottle is being made)
const gameDropAt = new Map<string, number>();   // a Soul's last drop by the game, by frame
let frameNow = 0, ticks = 0;   // (ticks: frames in play only)
const OWED_KEY = "soulsOwed";

const itemOf = (id: string) => `Item_M034d9bfb_Soul${id}`;
const isOn = (v: any) => v === 1 || v === true;
/** Link has this Soul (its usable item's "got" flag); null while the inventory cannot be read. */
export function hasSoul(id: string): boolean | null {
  const n = held(usableRef(id));
  if (n === null) return null;
  const got = flagOf(`IsGet.${itemOf(id)}`);
  return typeof got === "string" ? n > 0 : isOn(got);
}

// A Soul being given: since when, and what to do once Link has it
const asked = new Map<string, { at: number; why: string; then?: () => void; wrote?: number; tries?: number; did?: string }>();
const settledAt = new Map<string, number>();   // (a Soul's last giving, by frame)
/** Gives Link a Soul: the one way every Soul comes to him (a pickup, a boss, the Great Fairy, the test settings).
 *  (v0.13.10) By the flags the game keeps with its save, no more by Longshot's items.grant: that keeps its grants in one
 *  file for the whole PC (longshot_mod_items.txt), by save slot number alone. One given and not saved waited there and
 *  came to whatever was played in that slot next: a new game, another profile (run of 2026-12-25: a new game began with
 *  17 Souls). The mod has the permission items.grant no more, so what older versions left there is not given either. */
function giveSoul(id: string, why: string, then?: () => void) {
  if (asked.has(id)) return;
  asked.set(id, { at: ticks, why, then });
}
/** The Souls asked for, given: six a frame (the writes a frame takes), asked again until Link has them. */
function giveAsked() {
  let n = 0;
  for (const [id, a] of asked) {
    if (a.wrote !== undefined && hasSoul(id)) { soulCame(id); continue; }
    if ((a.wrote !== undefined && ticks - a.wrote < 10) || n >= 6) continue;
    n++; a.wrote = ticks; a.tries = (a.tries ?? 0) + 1;
    a.did = `IsGet ${flagSet(`IsGet.${itemOf(id)}`, 1)}, StockNum ${flagSet(`PouchData.${itemOf(id)}.StockNum`, 1)}`;
    if (a.tries === 30) log.warn(`bryblee: ${id}'s Soul (${a.why}) has not come to Link yet: ${a.did}`);
  }
}
function soulCame(id: string) {
  const a = asked.get(id);
  if (!a) return;
  asked.delete(id); settledAt.set(id, frameNow);
  clearBottles(id);   // (another of it still lying there)
  log.info(`bryblee: ${id}'s Soul given to Link (${a.why}; ${a.did})`);
  a.then?.();
}
/** The Soul's bottles lying in the world, taken away. */
function clearBottles(id: string) {
  for (const a of list({ file: `Obj_Soul_${id}`, limit: 8 }) as any[]) try { despawn(a.actor); } catch (e) { /* */ }
}
function takeSoul(id: string): string {
  return `IsGet ${flagSet(`IsGet.${itemOf(id)}`, 0)}, StockNum ${flagSet(`PouchData.${itemOf(id)}.StockNum`, 0)}`;
}
// (v0.13.9) Nothing in play takes a Soul from Link: the game's own save says which he has. Until v0.13.8 a list of them was
// kept with the save too (storage.save, `soulsHad`), and a Soul not in it was taken back two seconds after a load, as one
// Longshot's queue had given again. That list can be older than the save it lies by (a manual save, "Save as New", was
// written with the copy of the save request before it: slot 12 of 2026-12-26 had all 30 Souls in the game's data and 13 in
// the list, and 17 were taken at each load).
let known: Set<string> | null = null, knownAt = 0;
/** Another save's data (one loaded, a new game, the title screen): what is known of Link's Souls is read again. */
function dropsForget() { known = null; knownAt = 0; asked.clear(); settledAt.clear(); unlockedAt.clear(); noticed.clear(); handing = null; spawning.clear(); }
/** Link's Souls told in the log: a second and a half after a load, and any that come or go by another hand than the mod's. */
function knownTick() {
  if (!knownAt) knownAt = frameNow + 90;
  if (frameNow < knownAt) return;
  const now = USABLE_SOULS.map((s) => [s.id, hasSoul(s.id)] as const);
  if (now.some(([, h]) => h === null)) return;
  const own = new Set(now.filter(([, h]) => h).map(([id]) => id));
  if (!known) log.info(`bryblee: Link's Souls in this save (${own.size} of ${now.length}): ${[...own].join(", ") || "none"}`);
  else {
    const others = (id: string) => !asked.has(id) && frameNow - (settledAt.get(id) ?? -600) > 60;
    const came = [...own].filter((id) => !known!.has(id) && others(id)), went = [...known].filter((id) => !own.has(id) && others(id));
    if (came.length) log.info(`bryblee: Souls come to Link, not given by the mod: ${came.join(", ")}`);
    if (went.length) log.warn(`bryblee: Souls gone from Link: ${went.join(", ")}`);
  }
  known = own;
}
// (v0.11.3) a Soul just unlocked by its pickup: the frame, for the notice and for clearing what the pickup left
const unlockedAt = new Map<string, number>();
let lastPlay = 0, awayAt = -1;   // (the last frame of play, and the frame play last came back at: the game's own message leaves play)
/** The picked-up item's two flags to 0 (the game's remove takes none of it): Link holds it no more, so no menu of his
 *  lists it, and the game gives its "You got" message for the next one, as for an item never had. */
function clearOld(id: string): string {
  // (v0.11.5: and that its "You got" scene has played, HavePlayedGetEvent.<item>: the 3.0 Souls work named its flag so)
  flagSet(`Struct684.${oldItem(id)}`, 0);
  return `IsGet ${flagSet(`IsGet.${oldItem(id)}`, 0)}, StockNum ${flagSet(`PouchData.${oldItem(id)}.StockNum`, 0)}`;
}
const owed = new Set<string>();   // (Souls to give Link: a beaten boss's, the Great Fairy's)
const noticed = new Set<string>();
let clearLogs = 0;
let owedTried = 0, owedPlayFrames = 0;
let taking: string[] = [];   // (the test's take-away, still to do)
let primed = false, lastAll = false, lastGroup2 = false, lastGroup3 = false, lastReset = false, scanAt = 0, resetCheckAt = 0;
// (function declarations, used above)
function flagOf(name: string): any { try { return flags.get(name); } catch (e) { return `? (${e})`; } }
function flagSet(name: string, v: number): any { try { return flags.set(name, v); } catch (e) { return `refused (${e})`; } }

function saveOwed() {
  try { save.set(OWED_KEY, [...owed]); } catch (e) { log.warn(`bryblee: the owed Souls cannot be kept with the save: ${e}`); }
}

// (a drop seen: a Soul Link has, or one with no form, taken away at once)
spawned.on((e: any) => {
  const m = /^Obj_Soul_(\w+)$/.exec(e.file || e.type || "");
  if (!m) return;
  const id = m[1];
  gameDropAt.set(id, frameNow);
  if (handing?.id === id) return;   // (v0.11.5: a boss's, put on Link)
  if (FORMS.has(id)) {
    const has = hasSoul(id);
    if (has) {
      const ok = despawn(e.actor);
      log.info(`bryblee: ${id}'s Soul dropped, but Link has it: taken away (${ok})`);
    } else log.info(`bryblee: ${id}'s Soul dropped${has === null ? " (Link's Souls not readable yet)" : ""}`);
    return;
  }
  const ok = despawn(e.actor);
  log.info(`bryblee: ${id}'s Soul dropped: no form for it yet, taken away (${ok})`);
});

// (a creature of a form beaten: its Soul dropped where it fell, while Link does not have it)
died.on((e: any) => {
  const name = e.file || e.type || "";
  const hit = DROPS.find(([re]) => re.test(name));
  if (!hit || !FORMS.has(hit[1])) return;   // (v0.11.2: a group 2 creature whose Soul is not ready has no usable item to ask for)
  const id = hit[1];
  if (hasSoul(id) !== false) { log.info(`bryblee: ${name} beaten: ${id}'s Soul ${hasSoul(id) ? "is Link's already" : "not known yet"}: no drop`); return; }
  const a = list({ key: e.key, limit: 1 })[0];
  drops.push({ id, at: a?.position ?? null, due: frameNow + DROP_AFTER, key: e.key });
  log.info(`bryblee: ${name} beaten: ${id}'s Soul drops`);
});
// (a boss beaten: its Soul owed, given by giveOwed)
died.on((e: any) => {
  const ids = BOSS_SOULS[e.type] ?? BOSS_SOULS[e.file];
  if (ids) owe(ids, `${ids[0]} beaten`);
});
function owe(ids: string[], why: string) {
  const more = ids.filter((id) => hasSoul(id) === false && !owed.has(id));
  if (!more.length) return;
  for (const id of more) owed.add(id);
  owedPlayFrames = 0; saveOwed();
  log.info(`bryblee: ${why}: ${more.join(" and ")}'s Soul given to Link once he is in play`);
}
// (v0.11.5) A Soul given to Link comes as its bottle, made on him: he has it at once, with the game's own scene (he holds it
// up: "You got the ... Soul!"), as from a chest. One he has not taken in three seconds of play is given straight, with the
// mod's notice
let handing: { id: string; at: number } | null = null;
/** Gives what Link is owed, a second into play, one at a time; asked again until he holds it. */
function giveOwed() {
  if (!owed.size) { handing = null; return; }
  owedPlayFrames++;
  if (owedPlayFrames < 60 || frameNow < owedTried) return;
  for (const id of owed) {
    const has = hasSoul(id);
    if (has) { owed.delete(id); saveOwed(); if (handing?.id === id) handing = null; owedTried = frameNow + 90; return; }
    if (has === null || asked.has(id)) return;
    if (!handing || handing.id !== id) {
      const link = (list({ type: "Player", limit: 1 }) as any[])[0];
      if (!link?.position) return;
      handing = { id, at: ticks };
      clearOld(id);
      void spawn({ type: `Obj_Soul_${id}`, position: { x: link.position.x, y: link.position.y + 0.5, z: link.position.z } }).then((key: any) => {
        log.info(`bryblee: ${id}'s Soul put on Link: ${key ? "there" : "refused"}`);
        if (!key && handing?.id === id) handing.at = ticks - 180;
      }).catch((e: any) => { log.warn(`bryblee: ${id}'s Soul could not be put on Link: ${e}`); if (handing?.id === id) handing.at = ticks - 180; });
      return;
    }
    if (ticks - handing.at < 180) return;
    clearBottles(id);
    owedTried = frameNow + 240;   // (the notice of one read before the next)
    giveSoul(id, "owed", () => giftShow(id));
    return;
  }
}
/** The Great Fairy's reward (FAIRY_FLAG), while the test that takes the Souls away is not on. */
function fairyTick() {
  if (frameNow % 60 !== 0 || settings.get("resetSouls") === true) return;
  if (isOn(flagOf(FAIRY_FLAG))) owe(FAIRY_SOULS, "the Great Fairy by Ganon's castle has halved Link's damage");
}
try {
  save.loaded.on(() => {
    dropsForget();
    owed.clear(); owedPlayFrames = 0;
    let kept: any = null;
    try { kept = save.get(OWED_KEY); } catch (e) { /* */ }
    if (Array.isArray(kept)) for (const id of kept) if (FORMS.has(id)) owed.add(id);
    if (owed.size) log.info(`bryblee: Souls owed, from the save: ${[...owed].join(", ")}`);
  });
} catch (e) { log.warn(`bryblee: the owed Souls cannot follow the save: ${e}`); }

function beforeLink(): { x: number; y: number; z: number } | null {
  const link = list({ type: "Player", limit: 1 })[0];
  if (!link?.position) return null;
  const yaw = (link.rotation?.yaw ?? 0) * Math.PI / 180;
  return { x: link.position.x + Math.sin(yaw) * 1.5, y: link.position.y + 0.5, z: link.position.z + Math.cos(yaw) * 1.5 };
}
/** Once a frame in play (main.ts). */
export function dropsTick(frame: number) {
  frameNow = frame; ticks++;
  if (frame - lastPlay > 1) awayAt = frame;
  lastPlay = frame;
  // a beaten creature's Soul, where it fell (the game's own drop, if it made one since, is enough)
  for (let i = drops.length - 1; i >= 0; i--) {
    const d = drops[i];
    if (frame < d.due) continue;
    drops.splice(i, 1);
    if ((gameDropAt.get(d.id) ?? -1) >= d.due - DROP_AFTER) { log.info(`bryblee: ${d.id}'s Soul: the game dropped it`); continue; }
    if (hasSoul(d.id) !== false) continue;
    // (v0.11.2: one bottle at a time: creatures that come in groups, the Keese and the Guay, left one each)
    // (v0.11.5: one asked for counts too: two beaten at once left two)
    if (spawning.has(d.id) || list({ file: `Obj_Soul_${d.id}`, limit: 1 }).length || list({ type: `Obj_Soul_${d.id}`, limit: 1 }).length) { log.info(`bryblee: ${d.id}'s Soul: one lies in the world already`); continue; }
    // (v0.11.3: an item had once before gets no message from the game; this Soul Link does not have, so it is new)
    if ((held(oldItem(d.id)) ?? 0) <= 0) clearOld(d.id);
    const at = d.at ? { x: d.at.x, y: d.at.y + 0.4, z: d.at.z } : beforeLink();
    if (!at) continue;
    spawning.add(d.id);
    void spawn({ type: `Obj_Soul_${d.id}`, position: at }).then((key: any) => {
      spawning.delete(d.id);
      log.info(`bryblee: ${d.id}'s Soul dropped by the mod at ${at.x.toFixed(1)} ${at.y.toFixed(1)} ${at.z.toFixed(1)}: ${key ? "there" : "refused"}`);
    }).catch((e: any) => { spawning.delete(d.id); log.warn(`bryblee: ${d.id}'s Soul could not be dropped: ${e}`); });
  }
  // (test: every usable Soul at once)
  // (v0.11.4: each acts as it is turned on in play. One left on did it again at every start: the take-away took what had
  // been found since)
  const all = settings.get("allSouls") === true;
  if (!primed) {
    primed = true; lastAll = all; lastReset = settings.get("resetSouls") === true;
    if (lastAll || lastReset) log.info(`bryblee: left on since the last run, done nothing for: ${[lastAll && "every usable Soul", lastReset && "take the Souls away"].filter(Boolean).join(", ")} (turn it off and on)`);
  }
  if (all && !lastAll) {
    for (const s of USABLE_SOULS) if (hasSoul(s.id) === false) giveSoul(s.id, "test");   // (one write each)
  }
  lastAll = all;
  // (v0.11.0: group 2's Souls at once, those whose form is ready; asked again each frame until Link's Souls can be read)
  const group2 = settings.get("group2Souls") === true;
  if (!group2) lastGroup2 = false;
  else if (!lastGroup2) {
    const ready = GROUP2_SOULS.filter((s) => s.ready);
    const has = ready.map((s) => hasSoul(s.id));
    if (!has.includes(null)) {
      lastGroup2 = true;
      log.info(`bryblee: group 2: ${ready.length} of ${GROUP2_SOULS.length} Souls ready${ready.length ? `: ${ready.map((s) => s.id).join(", ")}` : ", none to give yet"}`);
      ready.forEach((s, i) => { if (!has[i]) giveSoul(s.id, "group 2 test"); });
    }
  }
  // (v0.14.0: group 3's, the same)
  const group3 = settings.get("group3Souls") === true;
  if (!group3) lastGroup3 = false;
  else if (!lastGroup3) {
    const ready = GROUP3_SOULS.filter((s) => s.ready), has = ready.map((s) => hasSoul(s.id));
    if (!has.includes(null)) {
      lastGroup3 = true;
      log.info(`bryblee: group 3: ${ready.map((s) => s.id).join(", ")}`);
      ready.forEach((s, i) => { if (!has[i]) giveSoul(s.id, "group 3 test"); });
    }
  }
  // (test: the usable Souls taken away, to find them again)
  const reset = settings.get("resetSouls") === true;
  if (reset && !lastReset) {
    // (items.remove takes none of a usable Soul (v0.9.29: "took 0"): the game's own remove does not take an item made
    // from the Boomerang. Its ownership is two flags of the game's data (tools/usable_souls.py): IsGet.<item> and
    // PouchData.<item>.StockNum, set to 0 here; how many Link then holds is logged a second later)
    // (v0.12.0: six a frame. All of them at once, five flags each, was more than a frame takes: with 18 Souls the run of
    // 2026-12-25 refused the last 26 writes)
    taking = USABLE_SOULS.map((s) => s.id);
    owed.clear(); saveOwed(); asked.clear(); unlockedAt.clear();
  }
  lastReset = reset;
  if (taking.length) {
    for (const id of taking.splice(0, 6)) {
      const before = `had ${hasSoul(id)}, count ${held(usableRef(id))}`;
      const did = takeSoul(id);
      clearOld(id);   // (the picked-up item too)
      log.info(`bryblee: usable Soul ${id} taken away (test): ${before}; ${did}`);
    }
    resetCheckAt = frame + 60; scanAt = frame + 15;   // (nothing looked at until the last is gone)
  }
  if (resetCheckAt && frame >= resetCheckAt) {
    resetCheckAt = 0;
    known = null; knownAt = 0;
    log.info(`bryblee: after the test's take-away: Link has ${USABLE_SOULS.filter((s) => hasSoul(s.id)).map((s) => s.id).join(", ") || "no Soul"}`);
  }

  // (v0.10.3) a retired Soul's usable item taken from Link (its flags: its content item is no longer made)
  if (frame % 120 === 0) for (const id of RETIRED_SOULS) {
    if (isOn(flagOf(`IsGet.${itemOf(id)}`))) log.info(`bryblee: ${id}'s Soul no longer has a form: taken from Link (${takeSoul(id)})`);
  }
  // a picked-up Soul of a form: its usable Soul given, the picked-up item cleared. (v0.11.4: picked up is the item's "got"
  // flag and a count; a count alone, the usable Soul's too, is one a loaded save brought back: set to 0 again)
  if (frame >= scanAt) {
    scanAt = frame + 15;
    if (!taking.length && !resetCheckAt) knownTick();
    let counts = 0;
    for (const s of USABLE_SOULS) {
      const o = held(oldItem(s.id)), has = hasSoul(s.id);
      if (o === null || has === null) continue;
      if (has && owed.has(s.id)) { owed.delete(s.id); saveOwed(); owedTried = frame + 90; }
      const fresh = asked.has(s.id) || frame - (settledAt.get(s.id) ?? -60) < 60;   // (a second after its giving, clear of the game's message)
      if (!has && !fresh && (held(usableRef(s.id)) ?? 0) > 0) flagSet(`PouchData.${itemOf(s.id)}.StockNum`, 0);
      // (v0.13.10: and the other way: a Soul Link has counts as one. A count the mod wrote may not be in the save)
      if (has && !fresh && counts < 6 && (held(usableRef(s.id)) ?? 1) <= 0) { counts++; flagSet(`PouchData.${itemOf(s.id)}.StockNum`, 1); }
      if (o <= 0) continue;
      if (!isOn(flagOf(`IsGet.${oldItem(s.id)}`))) { if (!fresh) flagSet(`PouchData.${oldItem(s.id)}.StockNum`, 0); continue; }
      if (!has) { giveSoul(s.id, "picked up", () => unlockedAt.set(s.id, frameNow)); continue; }
      if (fresh) continue;
      const did = clearOld(s.id);
      if (clearLogs++ < 40) log.info(`bryblee: ${s.id}'s Soul: the picked-up item cleared (${did})`);
    }
  }
  giveAsked();   // (v0.13.10)

  // (v0.11.3) a picked-up Soul's "You got" notice, when the game showed no message of its own (it leaves play for one)
  for (const [id, at] of unlockedAt) {
    if (frame - at < 45) continue;
    if (!noticed.has(id)) {
      noticed.add(id);
      const game = awayAt >= at - 60;
      log.info(`bryblee: ${id}'s Soul picked up: ${game ? "the game showed its message" : "no message from the game: the mod's notice"}`);
      if (!game) giftShow(id);
    }
    if (frame - at > 120) { unlockedAt.delete(id); noticed.delete(id); }
  }
  // (v0.11.2) the Great Fairy's reward, and what Link is owed
  fairyTick();
  giveOwed();
}
