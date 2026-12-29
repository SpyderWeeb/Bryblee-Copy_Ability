// Bryblee v1.0.4: how much room there is round Link, for the creatures too big for a house. Asked of the game's own collision
// (its ground, floors, walls and doors; people and water left out): sixteen rays level, at two heights, one down and two up.
// `side`: the shorter side of the place, from where the rays end (so a corner of a hall is a hall, and a long passage no wider
// than it is). `open`: no roof over him, and a way out past 20 m somewhere.
import { ray } from "longshot/world";

export type Room = { side: number; high: number; open: boolean };
const FAR = 40, UP = 45, ONLY = { ground: true, objects: true, characters: false, water: false };
type P = { x: number; y: number; z: number };
export async function roomAt(p: P): Promise<Room | null> {
  const len = async (from: P, to: P): Promise<number | null> => { const h: any = await ray(from, to, ONLY); return h ? (h.hit && !h.inside && h.distance > 0.3 ? h.distance : h.hit ? 0 : Infinity) : null; };
  const c = { x: p.x, y: p.y + 1.1, z: p.z };
  const [u1, u2, down] = await Promise.all([len(c, { ...c, y: c.y + UP }), len({ ...c, x: c.x + 1.2 }, { x: c.x + 1.2, y: c.y + UP, z: c.z }), len(c, { ...c, y: c.y - 30 })]);
  if (u1 === null || u2 === null || down === null) return null;
  const up = Math.max(u1, u2), level = async (h: number) => Promise.all([...Array(16).keys()].map((i) => {
    const a = i * Math.PI / 8, from = { x: p.x, y: p.y + h, z: p.z };
    return len(from, { x: p.x + Math.sin(a) * FAR, y: from.y, z: p.z + Math.cos(a) * FAR });
  }));
  const low = await level(1.1), top = await level(1.1 + Math.min(2.2, up * 0.6));
  if (low.some((d) => d === null) || top.some((d) => d === null)) return null;
  // (where the rays end: the place's outline; its shorter side is the least it measures across, whichever way it lies)
  const d = low.map((x, i) => Math.min(FAR, Math.max(x!, top[i]!))), out = d.map((x, i) => ({ x: Math.sin(i * Math.PI / 8) * x, z: Math.cos(i * Math.PI / 8) * x }));
  let side = Infinity;
  for (let i = 0; i < 16; i++) {
    const a = i * Math.PI / 16, on = out.map((q) => q.x * Math.cos(a) + q.z * Math.sin(a));
    side = Math.min(side, Math.max(...on) - Math.min(...on));
  }
  return { side, high: Math.min(UP, up) + Math.min(30, down), open: up === Infinity && d.some((x) => x > 20) };
}
/** Whether a creature that needs `need` (metres: the place's shorter side, its height) has it here; `part`: of it (1: all). */
export const fits = (r: Room, need: { side: number; high: number }, part = 1) => r.side >= need.side * part * (r.open ? 0.6 : 1) && (r.open || r.high >= need.high * (part < 1 ? 0.8 : 1));
