// Bryblee v1.0.4: what Link has not seen before, taken under water by the Stinger or the Biri. The game holds a first find up
// for the player ("You got the ..."), and brings Link and the view up to the surface for it, out of the dive. So such a thing is
// not taken there: as the creature touches it, it is lifted out of its way, unseen, and carried along; once Link is himself
// again it is put on him, one thing at a time, and the game plays its own scene with it then. The game takes each only once, and
// only then: nothing is counted twice, and what is still carried as a place is left (or the game is closed) lies again where it
// lay. What Link knows already (the game's own mark, HavePlayedGetEvent.<item>) is taken at once, as ever.
import { despawn, freeze, list, setPosition, setVisible, spawn } from "longshot/actors";
import { flags, mapLoading } from "longshot/game";
import log from "longshot/log";
import * as gfxNs from "longshot/gfx";

const NEAR = 4, ABOVE = 3.5;   // (metres: from how far it is looked for, and how high over the creature it is carried)
// (v1.0.8) It went from 4 m off, before the player saw what it was. The game itself gives Link a thing within these of him under
// water (its Attention clients Auto_Item_Catch and Item_Catch_InWater: twice their reach on land; from `low` under his feet to
// `top` over them): it is taken as it comes to that, a few frames before the game would
const REACH = { child: { r: 1.2, low: 0.25, top: 1.4 }, adult: { r: 1.4, low: 0.3, top: 1.9 } };
let grown = true, by: any[] = [], last = { x: 0, y: 0, z: 0 };
function touched(link: any, a: any): boolean {
  const p = link.position, R = grown ? REACH.adult : REACH.child, on = 0.06 + 3 * Math.min(0.15, Math.hypot(p.x - last.x, p.y - last.y, p.z - last.z)), dy = a.position.y - p.y;
  return Math.hypot(a.position.x - p.x, a.position.z - p.z) < R.r + on && dy > -R.low - on - 0.05 && dy < R.top + on + 0.05;
}
const PICK = /^(Obj_(Rupee|Heart|MagicJar|ArrowBundle|Arrow|DekuSeed|DekuNut|DekuStick|Bomb|Bombchu|ScrubBusinessSeed|Token|Dungeon_SmallKey|GerudoValley_Heart_Piece|Bottle|Shield|Mask|SinkingLure|Soul)(_|$)|Item_(\w*Bundle\w*|DekuNut|DekuStick|Bomb|Bombchu|Arrow_\w+|Token_Gold|Scale_\w+|Dungeon_\w+|Mask_\w+)$)/;
// (the ones the game holds up every time: its PouchContentParam's PlayGetEventManyTimes)
const EVERY = /^(Obj_(Heart_(Piece|Container)|GerudoValley_Heart_Piece|Dungeon_SmallKey|Bottle|Shield|Mask|SinkingLure|Token_Gold|Soul)|Item_(Dungeon|Mask)_)/;
type Kept = { key: string; actor: any; file: string; at: number; from: { x: number; y: number; z: number }; still?: number; made?: boolean; away?: boolean; bad?: number };
// (v1.0.6) Some have no body the game can move (Ruto's bottle in the lake: its own behaviour looks for Link and begins the
// scene): those are held still where they lie (`still`), unseen, so nothing of theirs happens. Once Link is himself the bottle
// is taken away there and made again on him: whether he has it is told by the item itself, not by the place it lay. Any other
// that will not move is let go again where it lies
// (v1.0.7) Held still, the bottle went on bubbling where it had been: it is taken away at once now, its bubbles with it, and its
// effects are kept out until Link has it
const REMADE = /^Obj_Bottle_Letter$/;
const kept: Kept[] = [];
const leave = new Set<string>();   // (things that cannot be moved, or are Link's own)
let giving: { key: string; at: number; tries: number } | null = null, asLink = 0, wait = 0, n = 0, wasIn = false, logs = 0;
const say = (t: string) => { if (logs++ < 80) log.info(`bryblee: ${t}`); };

/** Something is being given to Link (drops.ts waits with a Soul of its own). */
export const laterBusy = () => giving !== null || kept.length > 0;
// (v1.0.7) A thing that lies in the world often has no mark of its own: the item Link gets has it (Obj_DekuStick: Item_DekuStick).
// Deku Sticks and Nuts were not seen as new, and the game brought Link up for them
const AS: Record<string, string> = { Obj_Heart_InWater: "Obj_Heart", Obj_Heart_Shootable: "Obj_Heart" };
const mark = (item: string): number | null => { try { const v = flags.get(`HavePlayedGetEvent.${item}`) as any; return v === null || v === undefined ? null : Number(v); } catch (e) { return null; } };
function firstTime(file: string): boolean {
  if (EVERY.test(file)) return true;
  const own = AS[file] ?? file;
  return (mark(own) ?? mark(own.replace(/^Obj_/, "Item_"))) === 0;
}
let bubbles: any = null, bubblesOff = -1;
function bubblesHide() {
  bubblesOff = -1;
  if (bubbles) return;
  const ps = (gfxNs as any).particles ?? (gfxNs as any).default?.particles;
  try { bubbles = ps?.hide?.("Obj_BottleLetter_*") ?? null; } catch (e) { say(`the bottle's bubbles cannot be hidden: ${e}`); }
}
function bubblesShow() { try { bubbles?.release(); } catch (e) { /* */ } bubbles = null; bubblesOff = -1; }
function lift(link: any) {
  if (n % 3 === 0 || !wasIn) {
    try { grown = flags.get("Sequence_IsChildhood") !== 1; } catch (e) { grown = true; }
    by = (list({ near: { position: link.position, within: NEAR }, limit: 48 }) as any[]).filter((a) => a.position && PICK.test(a.file || a.type || ""));
  }
  for (const a of by) {
    const file = a.file || a.type || "";
    if (!a.position || a.visible === false || !PICK.test(file) || leave.has(a.key) || kept.some((k) => k.key === a.key)) continue;
    if (!wasIn && Math.hypot(a.position.x - link.position.x, a.position.y - link.position.y, a.position.z - link.position.z) < 1.2) { leave.add(a.key); continue; }   // (what he holds as he goes in)
    if (!touched(link, a) || !firstTime(file)) continue;
    kept.push({ key: a.key, actor: a.actor, file, at: n, from: { ...a.position } });
    try { setVisible(a.actor, false); } catch (e) { /* */ }
    say(`under water: ${file} is new to Link: carried along until he is himself again`);
    if (!REMADE.test(file)) continue;
    const k = kept[kept.length - 1];
    bubblesHide();
    try { k.away = !!despawn(a.actor); } catch (e) { say(`${file}: ${e}`); }
    if (k.away) { k.actor = null; say(`${file} taken from where it lay`); } else k.still = n;   // (held still, as before)
  }
}
function carry(link: any) {
  for (let i = kept.length - 1; i >= 0; i--) {
    const k = kept[i], to = { x: link.position.x, y: link.position.y + ABOVE, z: link.position.z };
    if (k.away) continue;
    if (k.still !== undefined) {
      if (n - k.still === 3) try { say(`${k.file} has no body to carry: held still where it lies (${freeze(k.actor, true)})`); } catch (e) { say(`${k.file} cannot be held still: ${e}`); }
      continue;
    }
    let ok = false;
    try { ok = setPosition(k.actor, to) !== false; } catch (e) { /* */ }
    // (v1.0.7: one refusal just after a scene had the seeds left behind: several, one after the other)
    if (!ok) { if ((k.bad = (k.bad ?? 0) + 1) >= 8) k.still = n; continue; }
    k.bad = 0;
    if ((n - k.at) % 30 !== 20) continue;
    const now = (list({ key: k.key, limit: 1 }) as any[])[0];
    if (!now) { say(`${k.file}: gone while it was carried (it lies where it lay)`); kept.splice(i, 1); continue; }
    if (ok && now.position && Math.hypot(now.position.x - to.x, now.position.y - to.y, now.position.z - to.z) < 3) continue;
    // (it does not come along: left to the game, as before)
    say(`${k.file} cannot be carried${ok ? "" : " (the game does not move it)"}: left as it is`);
    try { setVisible(k.actor, true); } catch (e) { /* */ }
    leave.add(k.key); kept.splice(i, 1);
  }
}
let stuck = 0;
function remake(k: Kept, link: any) {
  const letGo = (why: string) => { say(`${k.file} ${why}`); try { setVisible(k.actor, true); } catch (e) { /* */ } leave.add(k.key); if (kept[0] === k) kept.shift(); stuck = 0; };
  if (k.made) return;
  if (k.away) return make(k, link);
  try { freeze(k.actor, false); } catch (e) { /* */ }
  if (!REMADE.test(k.file)) return letGo("cannot be brought to Link: it is there to take where it lies");
  let away = false;
  try { away = despawn(k.actor); } catch (e) { say(`${k.file}: ${e}`); }
  if (!away) { wait = n + 20; if (++stuck > 10) letGo("cannot be taken from where it lies: left there"); return; }
  make(k, link);
}
function make(k: Kept, link: any) {
  k.made = true; stuck = 0;
  say(`${k.file} made again on Link`);
  const lost = (why: string) => { say(`${k.file}: ${why}: it is back where it lay once the place is loaded again`); if (kept[0] === k) kept.shift(); };
  void spawn({ type: k.file, position: { x: link.position.x, y: link.position.y + 0.4, z: link.position.z } }).then((key: any) => {
    const a = key ? (list({ key, limit: 1 }) as any[])[0] : null;
    if (!a) return key ? (say(`${k.file}: Link took it at once`), void (kept[0] === k && kept.shift()), void (wait = n + 45)) : lost("the game made none on Link");
    leave.add(key);
    k.key = key; k.actor = a.actor; k.still = undefined; k.away = false; k.at = n; giving = { key, at: n, tries: 1 };
  }).catch((e: any) => lost(String(e)));
}
function give(link: any) {
  const k = kept[0];
  if (k.still !== undefined || k.away) { remake(k, link); return; }
  const now = (list({ key: k.key, limit: 1 }) as any[])[0];
  if (!now) {
    say(giving?.key === k.key ? `${k.file}: Link has it` : `${k.file}: gone before Link could take it (it lies where it lay)`);
    kept.shift(); giving = null; wait = n + 45;
    return;
  }
  if (giving?.key !== k.key) { giving = { key: k.key, at: n, tries: 1 }; say(`${k.file} put on Link: the game shows it now`); }
  const g = giving!, t = n - g.at;
  if (t % 6 === 0) try { setPosition(k.actor, { x: link.position.x, y: link.position.y + 0.4, z: link.position.z }); } catch (e) { /* (taken) */ }
  if (t < 180) return;
  if (g.tries < 3) { g.tries++; g.at = n; try { setVisible(k.actor, true); } catch (e) { /* */ } return; }
  say(`${k.file} was not taken: it lies by Link`);
  try { setVisible(k.actor, true); } catch (e) { /* */ }
  leave.add(k.key); kept.shift(); giving = null; wait = n + 45;
}
/** Once a frame in play (main.ts). `swims`: a creature under water; `form`: any creature. */
export function laterTick(swims: boolean, form: boolean) {
  n++;
  asLink = form ? 0 : asLink + 1;
  if (bubbles && !kept.some((k) => REMADE.test(k.file))) { if (bubblesOff < 0) bubblesOff = n + 90; else if (n >= bubblesOff) bubblesShow(); }
  if (!swims && !kept.length) { wasIn = false; return; }
  const link = (list({ type: "Player", limit: 1 }) as any[])[0];
  if (!link?.position) return;
  if (swims) { lift(link); wasIn = true; } else wasIn = false;
  last = { ...link.position };
  if (!kept.length) return;
  // (Link himself again, on his feet, or at the surface for a while)
  if (!form && asLink > 40 && n >= wait && (link.onGround || asLink > 150)) { for (const k of kept.slice(1)) hold(k, link); give(link); }
  else { giving = null; carry(link); }
}
function hold(k: Kept, link: any) {
  if (n % 6 || k.still !== undefined || k.away) return;
  try { setPosition(k.actor, { x: link.position.x, y: link.position.y + ABOVE, z: link.position.z }); } catch (e) { /* */ }
}
mapLoading.on(() => {
  if (kept.length) say(`the place is left with ${kept.map((k) => k.file).join(", ")} still carried: ${kept.length > 1 ? "they lie" : "it lies"} where ${kept.length > 1 ? "they" : "it"} lay`);
  bubblesShow();
  kept.length = 0; leave.clear(); giving = null; asLink = 0; wait = 0; wasIn = false;
});
