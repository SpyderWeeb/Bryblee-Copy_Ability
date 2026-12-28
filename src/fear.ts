// Bryblee v1.0.4: people are afraid of a creature that comes by them: they stop, turn to it, start back and stand in fright
// (the states their own graphs have: Stagger, Act_Surprise_Wait, Crouch, which 304 of the game's people know), cry out if they
// have a voice for it (Scare, Surprise), and go back to what they did once it is gone. The game's own plays of their body are
// kept out meanwhile (animation rules: transform.ts puts them with the stand-in's own).
import { animation, list, play, setPosition, setRotation } from "longshot/actors";
import * as actorsNs from "longshot/actors";
import log from "longshot/log";
import { ray } from "longshot/world";

const MOST = 5;                                    // (at once: the rules are sixteen in all)
const REACH = 5.5, REACH_BIG = 9, REST = 8 * 60;   // (metres; frames before the same one is frightened again)
const PEOPLE = /^Npc_(?!Navi|Bryblee|Fairy|Equipment|EventStarter|Narrator|Dream|Animal|Invisible|Kaepora|GreatFairy|DekuTree|JabuJabu|Bonooru|Pierre|Kakashi|GuidePoe|KotakeKoume)/;
const NOT = /RunningMan|Zelda|Impa|Sheik|Ganon|Rauru|SkullKid/;
// (what they do that is not broken off: talk, sleep, sit, a scene's own)
const BUSY = /Talk|Sleep|Sit|Chair|Rest|Down|Fever|GetUp|Getup|Handover|Receive|Attack|Ocarina|Evt|Event|Dm_|OpenDoor/;
const VOICES = ["Scare", "SurpriseL", "SurpriseM", "Surprise", "SurpriseS"];
type Scared = { key: string; actor: any; file: string; at: number; last: number; home: { x: number; y: number; z: number }; walked: boolean;
                yaw: number; from: number; to: number; turnAt: number; state: string; ending: number };
const scared = new Map<string, Scared>(), calm = new Map<string, number>(), asking = new Set<string>(), never = new Set<string>();
let logs = 0;
const say = (t: string) => { if (logs++ < 60) log.info(`bryblee: ${t}`); };
const BODY = (actorsNs as any).animSlots?.body ?? 0;
/** The rules that keep the game's own plays off the frightened. */
export const fearRules = () => [...scared.keys()].map((key) => ({ key, slot: BODY, cancel: true }));
/** Nobody frightened any more (the creature is gone, a scene begins). True when there was someone. */
export function fearDrop(): boolean { const had = scared.size > 0; scared.clear(); asking.clear(); return had; }
export function fearForget() { fearDrop(); calm.clear(); }
const yawTo = (a: any, b: any) => Math.atan2(b.x - a.x, b.z - a.z) * 180 / Math.PI;
const turn = (from: number, to: number) => ((to - from + 540) % 360 + 360) % 360 - 180;
function plays(s: { actor: any }, name: string, blend: number): boolean {
  try { return play(s.actor, BODY, name, { blend }) !== false; } catch (e) { return false; }
}
function begin(a: any, at: any, frame: number, big: boolean) {
  const file = a.file || a.type || "", v = a.velocity, yaw = a.rotation?.yaw ?? 0;
  const s: Scared = { key: a.key, actor: a.actor, file, at: frame, last: frame, home: { ...a.position }, walked: !!v && Math.hypot(v.x, v.z) > 0.3,
                      yaw, from: yaw, to: yawTo(a.position, at), turnAt: frame, state: "Stagger", ending: 0 };
  if (!plays(s, "Stagger", 4)) { s.state = "Act_Surprise_Wait"; if (!plays(s, s.state, 5)) { never.add(file); say(`${file} knows no fright`); return false; } }
  scared.set(a.key, s);
  let voice = "";
  try {
    const own: string[] = (actorsNs as any).sounds?.(a.actor) ?? [];
    voice = VOICES.find((k) => own.includes(k)) ?? "";
    if (voice) (actorsNs as any).playSound?.(a.actor, voice);
  } catch (e) { /* (no voice, or not allowed: silent) */ }
  say(`${file} is frightened${big ? " by its size" : ""}${voice ? ` (${voice})` : ""}`);
  return true;
}
/** Once a frame while Link is a creature. True: the rules have changed (transform.ts sets them again). */
export function fearTick(frame: number, at: { x: number; y: number; z: number } | null | undefined, speed: number, attacks: boolean, big: boolean): boolean {
  if (!at) return false;
  let changed = false;
  for (const s of scared.values()) {
    const t = frame - s.at;
    if (s.ending) {   // (over: turned back to where it looked, then the game's own again)
      const u = Math.max(0, Math.min(1, (frame - s.ending) / 14));
      if (!s.walked) try { setRotation(s.actor, { yaw: s.from + turn(s.from, s.yaw) * u, pitch: 0, roll: 0 }); } catch (e) { /* */ }
      if (u >= 1) { scared.delete(s.key); calm.set(s.key, frame + REST); changed = true; }
      continue;
    }
    const u = Math.min(1, (frame - s.turnAt) / 9);
    if (frame - s.turnAt <= 9) try { setRotation(s.actor, { yaw: s.from + turn(s.from, s.to) * u, pitch: 0, roll: 0 }); } catch (e) { /* */ }
    if (s.walked && t % 2 === 0) try { setPosition(s.actor, s.home); } catch (e) { /* (it was on its way: held where it stopped) */ }
    if (s.state === "Stagger" && t >= 28) { s.state = "Act_Surprise_Wait"; plays(s, s.state, 8); }
    if (t > 28 && t % 15 === 0) {
      const now = (list({ key: s.key, limit: 1 }) as any[])[0];
      if (!now?.position) { scared.delete(s.key); changed = true; continue; }
      const d = Math.hypot(at.x - now.position.x, at.z - now.position.z), want = yawTo(now.position, at);
      if (d < (big ? REACH_BIG : REACH) + 1.5) s.last = frame;
      if (Math.abs(turn(s.to, want)) > 40) { s.from = s.to; s.to = want; s.turnAt = frame; }
      const cower = d < (big ? 5 : 3.5) && (attacks || big);
      if (cower && s.state !== "Crouch" && plays(s, "Crouch", 8)) s.state = "Crouch";
      if ((t > 90 && frame - s.last > 60) || t > 480) {
        if (s.state === "Crouch") plays(s, "Crouch_Ed", 6);
        s.ending = frame + (s.state === "Crouch" ? 16 : 0); s.from = s.to;
      }
    }
  }
  if (frame % 6 === 0 && scared.size + asking.size < MOST) {
    const reach = big ? REACH_BIG : REACH;
    for (const a of list({ near: { position: at, within: reach }, limit: 32 }) as any[]) {
      const file = a.file || a.type || "";
      if (!PEOPLE.test(file) || NOT.test(file) || never.has(file) || !a.position || a.visible === false || scared.has(a.key) || asking.has(a.key) || (calm.get(a.key) ?? 0) > frame) continue;
      const d = Math.hypot(at.x - a.position.x, at.z - a.position.z);
      if (Math.abs(at.y - a.position.y) > (big ? 6 : 3) || !(speed > 1.2 || attacks || big || d < 2.2)) continue;
      let state = "";
      try { state = (animation(a.actor) as any[])?.[BODY]?.name ?? ""; } catch (e) { /* */ }
      if (!state || BUSY.test(state)) continue;
      asking.add(a.key);
      // (not through a wall)
      const from = { x: at.x, y: at.y + 1.2, z: at.z }, to = { x: a.position.x, y: a.position.y + 1.2, z: a.position.z };
      ray(from, to, { ground: true, objects: false, characters: false, water: false }).then((h: any) => {
        if (!asking.delete(a.key)) return;
        if (h?.hit) { calm.set(a.key, frame + 30); return; }
        const now = (list({ key: a.key, limit: 1 }) as any[])[0];
        if (now?.position && scared.size < MOST && begin(now, at, frame + 1, big)) due = true;
      }).catch(() => { asking.delete(a.key); });
      if (scared.size + asking.size >= MOST) break;
    }
  }
  if (due) { due = false; changed = true; }
  return changed;
}
let due = false;
