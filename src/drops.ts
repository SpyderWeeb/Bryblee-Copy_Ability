// Bryblee v0.9.29: the Souls are found, not given. Each creature with a form drops its own Soul until Link has it.
//
// The drops are the game's own: the 3.0 Souls work gave the creatures' packs (romfs/Pack/Actor/Enemy_<creature>) a drop
// table that always drops Obj_Soul_<id>, the Soul as a pickup. Picking it up gives the 3.0 item, Item_Soul_<id>, with the
// game's own "got" message. Here:
// - a picked-up Soul of a form (USABLE_SOULS) becomes its usable Soul (Item_M034d9bfb_Soul<id>, what ZR transforms
//   with), and the 3.0 item is taken back;
// - a drop of a Soul Link already has is taken away as it appears (actors.despawn), so a creature drops its Soul only
//   until it is unlocked; a drop of a Soul with no form yet is taken away too;
// - a boss whose drop table has no Soul (Phantom Ganon) leaves it owed: it appears in front of Link once he is back in
//   play, and again (in play, wherever he is) until he picks it up. What is owed is kept with the save.
// Owning a Soul is holding its usable item, which the game saves.
import { despawn, died, list, removed, spawn, spawned } from "longshot/actors";
import { grant, held, remove } from "longshot/items";
import { flags } from "longshot/game";
import log from "longshot/log";
import settings from "longshot/settings";
import { save } from "longshot/storage";
import { RETIRED_SOULS, USABLE_SOULS, usableRef } from "./souls";

const oldItem = (id: string) => `Item_Soul_${id}`;
const FORMS = new Set(USABLE_SOULS.map((s) => s.id));
// Bosses whose own drop has no Soul, by their actor: the Soul owed at their defeat
const BOSS_SOULS: Record<string, string> = { Enemy_DungeonBoss_PhantomGanon: "PhantomGanon",
  // (v0.10.0)
  Enemy_DungeonBoss_Dodongo: "KingDodongo", Enemy_DungeonBoss_Kotake: "Kotake", Enemy_DungeonBoss_Koume: "Koume", Enemy_DungeonBoss_Twinrova: "Twinrova",
  Enemy_DungeonBoss_Ganondorf: "Ganondorf", Enemy_DungeonBoss_Ganon: "Ganon", Enemy_DungeonBoss_Ganon_SecondHalfBattle: "Ganon" };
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
  [/^Enemy_Stalchild(_Big)?$/, "Stalchild"], [/^Enemy_Dodongo$/, "Dodongo"], [/^Enemy_Tektite_(Red|Blue)$/, "Tektite"]];
// (v0.10.43) Souls with no 3.0 pickup (Obj_Soul_<id>): given straight to Link at the boss's defeat
const DIRECT = new Set(["Koume"]);
const DROP_AFTER = 20;   // (frames after the death: the game's own drop, if it makes one, comes first)
type Drop = { id: string; at: { x: number; y: number; z: number } | null; due: number; key: string };
const drops: Drop[] = [];
const gameDropAt = new Map<string, number>();   // a Soul's last drop by the game, by frame
let frameNow = 0;
const OWED_KEY = "soulsOwed";

/** Link has this Soul (its usable item); null while the inventory cannot be read. */
export function hasSoul(id: string): boolean | null {
  const n = held(usableRef(id));
  return n === null ? null : n > 0;
}

const granting = new Set<string>();
const oldTried = new Set<string>();
const owed = new Set<string>();
const owedKey = new Map<string, string | null>();   // the owed Soul's pickup now in the world, by its spawn key
let owedTried = 0, owedPlayFrames = 0;
let lastAll = false, lastReset = false, scanAt = 0, resetCheckAt = 0;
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
  if (!hit) return;
  const id = hit[1];
  if (hasSoul(id) !== false) { log.info(`bryblee: ${name} beaten: ${id}'s Soul ${hasSoul(id) ? "is Link's already" : "not known yet"}: no drop`); return; }
  const a = list({ key: e.key, limit: 1 })[0];
  drops.push({ id, at: a?.position ?? null, due: frameNow + DROP_AFTER, key: e.key });
  log.info(`bryblee: ${name} beaten: ${id}'s Soul drops`);
});
// (a boss beaten: its Soul owed)
died.on((e: any) => {
  const id = BOSS_SOULS[e.type] ?? BOSS_SOULS[e.file];
  if (!id || hasSoul(id) !== false || owed.has(id)) return;
  if (DIRECT.has(id)) {   // (v0.10.43: no pickup of hers to place: her Soul given at once)
    void grant(usableRef(id)).then((r: any) => log.info(`bryblee: ${id} beaten: her Soul given: ${r}`));
    return;
  }
  owed.add(id); owedPlayFrames = 0; saveOwed();
  log.info(`bryblee: ${id} beaten: his Soul appears before Link once he is back in play`);
});
removed.on((e: any) => {
  for (const [id, key] of owedKey) if (key && key === e.key) { owedKey.delete(id); log.info(`bryblee: ${id}'s Soul (owed) is gone from the world`); }
});
try {
  save.loaded.on(() => {
    owed.clear(); owedKey.clear();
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
function placeOwed(id: string) {
  const at = beforeLink();
  if (!at) return;
  owedKey.set(id, null);
  void spawn({ type: `Obj_Soul_${id}`, position: at }).then((key: any) => {
    if (key) { owedKey.set(id, String(key)); log.info(`bryblee: ${id}'s Soul (owed) placed before Link`); }
    else { owedKey.delete(id); log.warn(`bryblee: ${id}'s Soul (owed) could not be placed: trying again`); }
  });
}

/** Once a frame in play (main.ts). */
export function dropsTick(frame: number) {
  frameNow = frame;
  // a beaten creature's Soul, where it fell (the game's own drop, if it made one since, is enough)
  for (let i = drops.length - 1; i >= 0; i--) {
    const d = drops[i];
    if (frame < d.due) continue;
    drops.splice(i, 1);
    if ((gameDropAt.get(d.id) ?? -1) >= d.due - DROP_AFTER) { log.info(`bryblee: ${d.id}'s Soul: the game dropped it`); continue; }
    if (hasSoul(d.id) !== false) continue;
    const at = d.at ? { x: d.at.x, y: d.at.y + 0.4, z: d.at.z } : beforeLink();
    if (!at) continue;
    void spawn({ type: `Obj_Soul_${d.id}`, position: at }).then((key: any) =>
      log.info(`bryblee: ${d.id}'s Soul dropped by the mod at ${at.x.toFixed(1)} ${at.y.toFixed(1)} ${at.z.toFixed(1)}: ${key ? "there" : "refused"}`));
  }
  // (test: every usable Soul at once)
  const all = settings.get("allSouls") === true;
  if (all && !lastAll) {
    for (const s of USABLE_SOULS) if (hasSoul(s.id) === false) void grant(usableRef(s.id)).then((r: any) => log.info(`bryblee: usable Soul ${s.id} given (test): ${r}`));
  }
  lastAll = all;
  // (test: the usable Souls taken away, to find them again)
  const reset = settings.get("resetSouls") === true;
  if (reset && !lastReset) {
    // (items.remove takes none of a usable Soul (v0.9.29: "took 0"): the game's own remove does not take an item made
    // from the Boomerang. Its ownership is two flags of the game's data (tools/usable_souls.py): IsGet.<item> and
    // PouchData.<item>.StockNum, set to 0 here; how many Link then holds is logged a second later)
    for (const s of USABLE_SOULS) {
      const item = `Item_M034d9bfb_Soul${s.id}`;
      const before = `IsGet ${flagOf(`IsGet.${item}`)}, StockNum ${flagOf(`PouchData.${item}.StockNum`)}, held ${held(usableRef(s.id))}`;
      const a = flagSet(`IsGet.${item}`, 0), b = flagSet(`PouchData.${item}.StockNum`, 0);
      const o = held(oldItem(s.id)) ?? 0;
      if (o > 0) remove(oldItem(s.id), { count: o });
      log.info(`bryblee: usable Soul ${s.id} taken away (test): ${before}; IsGet ${a}, StockNum ${b}`);
    }
    resetCheckAt = frame + 60;
    owed.clear(); saveOwed();
  }
  lastReset = reset;
  if (resetCheckAt && frame >= resetCheckAt) {
    resetCheckAt = 0;
    log.info(`bryblee: after the test's take-away: ${USABLE_SOULS.map((s) => `${s.id} held ${held(usableRef(s.id))}, IsGet ${flagOf(`IsGet.Item_M034d9bfb_Soul${s.id}`)}`).join("; ")}`);
  }

  // (v0.10.3) a retired Soul's usable item taken from Link (its flags: its content item is no longer made)
  if (frame % 120 === 0) for (const id of RETIRED_SOULS) {
    const item = `Item_M034d9bfb_Soul${id}`;
    const g = flagOf(`IsGet.${item}`), n = flagOf(`PouchData.${item}.StockNum`);
    if (g === true || (typeof g === "number" && g > 0) || (typeof n === "number" && n > 0)) {
      const a = flagSet(`IsGet.${item}`, 0), b = flagSet(`PouchData.${item}.StockNum`, 0);
      log.info(`bryblee: ${id}'s Soul no longer has a form: taken from Link (IsGet ${a}, StockNum ${b})`);
    }
  }
  // a picked-up Soul of a form: its usable Soul given, the 3.0 item taken back
  if (frame >= scanAt) {
    scanAt = frame + 15;
    for (const s of USABLE_SOULS) {
      const o = held(oldItem(s.id));
      const has = hasSoul(s.id);
      if (o === null || has === null) continue;
      if (has && owed.has(s.id)) { owed.delete(s.id); owedKey.delete(s.id); saveOwed(); }
      if (o <= 0) continue;
      if (!has) {
        if (granting.has(s.id)) continue;
        granting.add(s.id);
        void grant(usableRef(s.id)).then((r: any) => { granting.delete(s.id); log.info(`bryblee: ${s.id}'s Soul unlocked: ${r}`); });
        continue;
      }
      // (once a run: the game's remove takes none of these either, "took 0", and the 3.0 item is listed nowhere now)
      if (oldTried.has(s.id)) continue;
      oldTried.add(s.id);
      remove(oldItem(s.id), { count: o });
      log.info(`bryblee: ${s.id}'s Soul: the 3.0 item asked back once (the usable Soul kept): ${held(oldItem(s.id))} left`);
    }
  }

  // an owed Soul (a boss's): placed before Link, after a second of play, and again if it goes before he picks it up
  if (!owed.size) return;
  owedPlayFrames++;
  if (owedPlayFrames < 60 || frame < owedTried) return;
  for (const id of owed) {
    // (one in the world, or being placed; one the game no longer has, as after a map change, forgotten)
    const key = owedKey.get(id);
    if (key && !list({ key, limit: 1 }).length) owedKey.delete(id);
    if (owedKey.has(id)) continue;
    if (hasSoul(id) !== false) continue;
    owedTried = frame + 300;
    placeOwed(id);
  }
}
