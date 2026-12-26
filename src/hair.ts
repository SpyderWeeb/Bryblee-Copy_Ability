// The mask's hair (v0.15.0). Bryblee's own mask, Glimmerwing, has 62 bones of hair on the head bone Link's masks are worn
// by. The game holds that bone to Link's head; the hair's bones are nobody's: the model's own rest, stiff. Here, each frame in
// play while the mask is worn: where Link's head is (his own bones), one step of the hair (hairSim.ts), and its bones
// written to the worn mask (actors.setPose, no animation of the mask moves them). Outside play, and in the game's scenes, the
// hair rests on the head as modelled.
import { clearPose, list, pose, setPose } from "longshot/actors";
import log from "longshot/log";
import { hairBones, hairReset, hairStep } from "./hairSim";

const MASK = "Armor_Child_Mask_Zora";   // (the worn mask's actor: child or grown Link)
let maskKey: string | null = null, maskActor: any = null, seek = 0;
let chain: { key: string; idx: number[]; names: string[] } | null = null;
let worn = 0, wears = 0;   // (frames since the worn mask was found; how often it was)
let out: any[] = [], posed = false, notes = 0, told = false, off = false;

function mul(a: number[], b: number[]): number[] {   // (3x3 by rows)
  return [a[0] * b[0] + a[1] * b[3] + a[2] * b[6], a[0] * b[1] + a[1] * b[4] + a[2] * b[7], a[0] * b[2] + a[1] * b[5] + a[2] * b[8],
          a[3] * b[0] + a[4] * b[3] + a[5] * b[6], a[3] * b[1] + a[4] * b[4] + a[5] * b[7], a[3] * b[2] + a[4] * b[5] + a[5] * b[8],
          a[6] * b[0] + a[7] * b[3] + a[8] * b[6], a[6] * b[1] + a[7] * b[4] + a[8] * b[7], a[6] * b[2] + a[7] * b[5] + a[8] * b[8]];
}
// R = Ry(yaw) Rx(-pitch) Rz(roll), degrees, as Longshot makes the game's (transform.ts has the same)
function rot(yaw: number, pitch: number, roll: number): number[] {
  const y = yaw * Math.PI / 180, p = pitch * Math.PI / 180, r = roll * Math.PI / 180;
  const sy = Math.sin(y), cy = Math.cos(y), sp = Math.sin(p), cp = Math.cos(p), sr = Math.sin(r), cr = Math.cos(r);
  return [cy * cr - sy * sp * sr, -cy * sr - sy * sp * cr, sy * cp, cp * sr, cp * cr, sp, -sy * cr - cy * sp * sr, sy * sr - cy * sp * cr, cy * cp];
}

function warn(what: string) { if (notes++ < 4) log.warn(`bryblee: the mask's hair: ${what}`); }

function stop() {
  if (posed && maskActor) { try { clearPose(maskActor); } catch (e) { /* (the mask is gone) */ } }
  posed = false; maskKey = null; maskActor = null; hairReset();
}

// Where Link's head is, from his own bones: its turn in the world (3x3 by rows) and its place
function head(link: any): { H: number[]; x: number; y: number; z: number } | null {
  const bones: any[] | null = pose(link.actor);
  if (!bones?.length) return null;
  if (!chain || chain.key !== link.key || chain.idx.some((j, i) => bones[j]?.name !== chain!.names[i])) {
    let i = bones.findIndex((b: any) => b.name === "Head_2"); if (i < 0) i = bones.findIndex((b: any) => b.name === "Head");
    if (i < 0) { off = true; warn(`Link has no head bone (${bones.length} bones): it rests`); return null; }
    const idx: number[] = []; for (let j = i; j >= 0 && idx.length < 64; j = bones[j].parent ?? -1) idx.unshift(j);
    chain = { key: link.key, idx, names: idx.map((j) => bones[j].name) };
  }
  let H = rot(link.rotation?.yaw ?? 0, 0, 0), x = link.position.x, y = link.position.y, z = link.position.z, s = 1;
  for (const j of chain.idx) {
    const b = bones[j], t = b?.translation, r = b?.rotation;
    if (!t || !r) return null;
    const tx = t.x * s, ty = t.y * s, tz = t.z * s;
    x += H[0] * tx + H[1] * ty + H[2] * tz; y += H[3] * tx + H[4] * ty + H[5] * tz; z += H[6] * tx + H[7] * ty + H[8] * tz;
    H = mul(H, rot(r.yaw, r.pitch, r.roll)); s *= b.scale?.x ?? 1;   // (his bones are scaled evenly, if at all)
  }
  return Number.isFinite(x + y + z + H[0] + H[4] + H[8]) ? { H, x, y, z } : null;
}

// (what the worn mask is and where its bones are, in the log, once a start)
function report(link: any, when: string) {
  const v = (p: any) => p ? `(${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)})` : "none";
  const a: any = list({ key: maskKey!, limit: 1 })[0], b: any[] | null = a ? pose(a.actor) : null;
  const bone = (n: string) => { const x = b?.find((q: any) => q.name === n); return x ? `${n} at ${v(x.translation)} turned ${[x.rotation.yaw, x.rotation.pitch, x.rotation.roll].map((d: number) => d.toFixed(0)).join("/")} size ${v(x.scale)}` : `${n} not read`; };
  log.info(`bryblee: the worn mask, ${when}: ${a ? `shown ${a.visible}, at ${v(a.position)} (Link ${v(link.position)}), size ${v(a.scale)}, ${b ? b.length : "no"} bones read` : "gone"}; ${["Root", "Skl_Root", "Spine_1", "Head", "Head_2", "Hair_B_1", "Hair_B_2"].map(bone).join("; ")}`);
}

// Every frame in play. on: the mask is worn and Link is himself; dt: seconds since the last frame
export function hairTick(on: boolean, dt: number) {
  if (off) return;
  if (!on) { if (posed || maskKey) stop(); return; }
  try {
    const link: any = list({ type: "Player", limit: 1 })[0];
    if (!link?.position) return;
    if (!maskKey) {
      if (seek > 0) { seek--; return; }
      const m: any = list({ near: { position: link.position, within: 3 }, limit: 64 }).find((a: any) => a.file === MASK);
      if (!m) { seek = 10; return; }
      maskKey = m.key; maskActor = m.actor; hairReset(); worn = 0; wears++;
    }
    worn++;
    if (wears === 1 && worn === 180) report(link, "its hair moving");
    const h = head(link);
    if (!h) return;
    hairStep(h.H, h.x, h.y, h.z, Math.max(1 / 120, Math.min(1 / 24, dt || 1 / 60)));
    out = hairBones(h.H, out);
    if (setPose(maskActor, out)) {
      posed = true;
      if (!told) { told = true; log.info(`bryblee: the mask's hair moves (${out.length} bones, on Link's ${chain?.names[chain.names.length - 1]})`); }
    } else { maskKey = null; maskActor = null; posed = false; seek = 10; }   // (taken off, or made again: found anew)
  } catch (e) {
    warn(String(e)); maskKey = null; maskActor = null; posed = false; seek = 60;
    if (notes >= 4) { off = true; log.warn("bryblee: the mask's hair: it rests until the game is started again"); }
  }
}
export function hairGone() { maskKey = null; maskActor = null; posed = false; chain = null; hairReset(); }   // (a map change: every actor is new)
