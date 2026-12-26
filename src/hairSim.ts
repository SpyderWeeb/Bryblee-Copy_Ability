// How the mask's hair moves (v0.15.0): each strand a line of points hung from the head, moved by the head's own movement,
// by weight and by the air, kept its length, and pushed out of Link's head, cap, neck and shoulders. One pass a frame from
// the root down (a point is put its bone's length from the one before it), which costs little and never comes apart.
// No game call here: hair.ts reads the head and writes the bones.
import { SOLIDS, STRANDS } from "./hairData";

const N_S = SOLIDS.length;
// (a point's place, and its place a frame ago, three numbers each, strand after strand)
type S = { n: number; rest: number[]; hold: number[]; seg: number[]; rad: number; p: number[]; o: number[]; dir: number[]; turn: number[] };
const strands: S[] = STRANDS.map((s) => {
  const n = s.rest.length, rest: number[] = [], seg: number[] = [0], dir: number[] = [];
  for (const r of s.rest) rest.push(r[0], r[1], r[2]);
  for (let i = 1; i < n; i++) seg.push(Math.hypot(rest[3 * i] - rest[3 * i - 3], rest[3 * i + 1] - rest[3 * i - 2], rest[3 * i + 2] - rest[3 * i - 1]));
  for (let i = 0; i < n - 1; i++) {   // (a bone's way: from the point before it to the one after, as smooth as the lock is)
    const a = 3 * Math.max(0, i - 1), b = 3 * (i + 1), x = rest[b] - rest[a], y = rest[b + 1] - rest[a + 1], z = rest[b + 2] - rest[a + 2], l = Math.hypot(x, y, z);
    dir.push(x / l, y / l, z / l);
  }
  return { n, rest, hold: s.hold, seg, rad: s.rad, p: rest.slice(), o: rest.slice(), dir, turn: [] };
});
export const BONES: string[] = STRANDS.flatMap((s) => s.bones);

let placed = false, lx = 0, ly = 0, lz = 0, time = 0;
const cap: number[] = new Array(N_S * 8).fill(0);   // (a solid where it is now: its end, the way to its other end, one over that way's square, its radius)

export function hairReset() { placed = false; }

// One frame. H: the head's 3x3 turn in the world, by rows; the head's place; dt in seconds
export function hairStep(H: number[], x: number, y: number, z: number, dt: number) {
  const h0 = H[0], h1 = H[1], h2 = H[2], h3 = H[3], h4 = H[4], h5 = H[5], h6 = H[6], h7 = H[7], h8 = H[8];
  const dx = x - lx, dy = y - ly, dz = z - lz, far = Math.hypot(dx, dy, dz);
  lx = x; ly = y; lz = z;
  if (!placed || far > 1.5) {   // (new, or Link was put somewhere else)
    placed = true;
    for (const s of strands) for (let i = 0; i < 3 * s.n; i += 3) {
      const a = s.rest[i], b = s.rest[i + 1], c = s.rest[i + 2];
      s.o[i] = s.p[i] = h0 * a + h1 * b + h2 * c + x; s.o[i + 1] = s.p[i + 1] = h3 * a + h4 * b + h5 * c + y; s.o[i + 2] = s.p[i + 2] = h6 * a + h7 * b + h8 * c + z;
    }
    return;
  }
  // (the air a point meets is half of how fast Link goes, 4.2 m/s at most: the rest of his way carries the hair along)
  const met = far > 0 ? Math.min(0.5, 4.2 * dt / far) : 0.5, sx = dx * (1 - met), sy = dy * (1 - met), sz = dz * (1 - met);
  time += dt;
  for (let i = 0; i < N_S; i++) {
    const s = SOLIDS[i], a = s[0], b = s[1], k = i * 8;
    const ax = h0 * a[0] + h1 * a[1] + h2 * a[2] + x, ay = h3 * a[0] + h4 * a[1] + h5 * a[2] + y, az = h6 * a[0] + h7 * a[1] + h8 * a[2] + z;
    const bx = h0 * b[0] + h1 * b[1] + h2 * b[2] + x - ax, by = h3 * b[0] + h4 * b[1] + h5 * b[2] + y - ay, bz = h6 * b[0] + h7 * b[1] + h8 * b[2] + z - az;
    cap[k] = ax; cap[k + 1] = ay; cap[k + 2] = az; cap[k + 3] = bx; cap[k + 4] = by; cap[k + 5] = bz;
    const l = bx * bx + by * by + bz * bz; cap[k + 6] = l > 1e-9 ? 1 / l : 0; cap[k + 7] = s[2];
  }
  const drag = 2.6 * dt, keep = 0.992 * (1 - drag), fall = -7.5 * dt * dt, f60 = 60 * dt;
  for (let n = 0; n < strands.length; n++) {
    const s = strands[n], p = s.p, o = s.o, rest = s.rest, seg = s.seg, end = 3 * s.n;
    // (a light air of its own, so that it lives while Link stands)
    const wx = 0.12 * Math.sin(time * 0.9 + n) * drag * dt, wz = 0.10 * Math.sin(time * 0.7 + n * 2.1) * drag * dt;
    let qx = 0, qy = 0, qz = 0, ex = 0, ey = 0, ez = 0;   // the point before, and the way to it
    for (let i = 0; i < end; i += 3) {
      const a = rest[i], b = rest[i + 1], c = rest[i + 2];
      const tx = h0 * a + h1 * b + h2 * c + x, ty = h3 * a + h4 * b + h5 * c + y, tz = h6 * a + h7 * b + h8 * c + z;
      if (i < 6) {   // (its root and first bone are the head's)
        ex = tx - qx; ey = ty - qy; ez = tz - qz; if (i === 3) { const l = 1 / seg[1]; ex *= l; ey *= l; ez *= l; }
        p[i] = qx = tx; p[i + 1] = qy = ty; p[i + 2] = qz = tz; continue;
      }
      const k = i / 3, st = s.hold[k] > 0 ? 1 - Math.pow(1 - s.hold[k], f60) : 0;
      const cx = p[i] + sx, cy = p[i + 1] + sy, cz = p[i + 2] + sz;
      let vx = cx - o[i] - sx, vy = cy - o[i + 1] - sy, vz = cz - o[i + 2] - sz;
      let nx = cx + vx * keep + wx, ny = cy + vy * keep + fall, nz = cz + vz * keep + wz;
      if (st > 0) { nx += (tx - nx) * st; ny += (ty - ny) * st; nz += (tz - nz) * st; }
      for (let q = 0; q < cap.length; q += 8) {
        const rx = nx - cap[q], ry = ny - cap[q + 1], rz = nz - cap[q + 2], m = cap[q + 7] + s.rad;
        const u = cap[q + 6]; let w = u > 0 ? (rx * cap[q + 3] + ry * cap[q + 4] + rz * cap[q + 5]) * u : 0; if (w < 0) w = 0; else if (w > 1) w = 1;
        const gx = rx - w * cap[q + 3], gy = ry - w * cap[q + 4], gz = rz - w * cap[q + 5], g2 = gx * gx + gy * gy + gz * gz;
        if (g2 < m * m && g2 > 1e-12) { const e = m / Math.sqrt(g2) - 1; nx += gx * e; ny += gy * e; nz += gz * e; }
      }
      // its bone's length from the point before it, bent no more than the lock can be
      let ux = nx - qx, uy = ny - qy, uz = nz - qz, l = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1e-6;
      ux /= l; uy /= l; uz /= l;
      const bend = ux * ex + uy * ey + uz * ez;
      if (bend < 0.72) { const e = 0.72 - bend; ux += ex * e * 1.3; uy += ey * e * 1.3; uz += ez * e * 1.3; l = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1e-6; ux /= l; uy /= l; uz /= l; }
      const L = seg[k], fx = qx + ux * L, fy = qy + uy * L, fz = qz + uz * L;
      // (what this point was pulled is taken from the one before it, or the strand would whip)
      if (i > 6) { o[i - 3] += (fx - nx) * 0.85; o[i - 2] += (fy - ny) * 0.85; o[i - 1] += (fz - nz) * 0.85; }
      o[i] = cx; o[i + 1] = cy; o[i + 2] = cz;
      p[i] = qx = fx; p[i + 1] = qy = fy; p[i + 2] = qz = fz; ex = ux; ey = uy; ez = uz;
    }
  }
}

const DEG = 180 / Math.PI;
// Each hair bone's place and turn in its parent bone's own space, for setPose ("set"). H as above
export function hairBones(H: number[], out: any[]): any[] {
  const h0 = H[0], h1 = H[1], h2 = H[2], h3 = H[3], h4 = H[4], h5 = H[5], h6 = H[6], h7 = H[7], h8 = H[8];
  let at = 0;
  for (const s of strands) {
    const p = s.p, dir = s.dir, rest = s.rest;
    let P0 = 1, P1 = 0, P2 = 0, P3 = 0, P4 = 1, P5 = 0, P6 = 0, P7 = 0, P8 = 1;   // the bone before's turn (the head's own axes)
    for (let k = 0; k < s.n - 1; k++) {
      const a = 3 * (k > 0 ? k - 1 : 0), b = 3 * k + 3, wx = p[b] - p[a], wy = p[b + 1] - p[a + 1], wz = p[b + 2] - p[a + 2];
      let x = h0 * wx + h3 * wy + h6 * wz, y = h1 * wx + h4 * wy + h7 * wz, z = h2 * wx + h5 * wy + h8 * wz; const l = 1 / (Math.sqrt(x * x + y * y + z * z) || 1e-6);
      x *= l; y *= l; z *= l;
      // the shortest turn from the bone's way at rest to its way now
      const i = 3 * k, u = dir[i], v = dir[i + 1], w = dir[i + 2], cx = v * z - w * y, cy = w * x - u * z, cz = u * y - v * x, c = u * x + v * y + w * z, q = c > -0.99 ? 1 / (1 + c) : 100;
      const Q0 = c + cx * cx * q, Q1 = cx * cy * q - cz, Q2 = cx * cz * q + cy, Q3 = cx * cy * q + cz, Q4 = c + cy * cy * q, Q5 = cy * cz * q - cx, Q6 = cx * cz * q - cy, Q7 = cy * cz * q + cx, Q8 = c + cz * cz * q;
      // in the bone before's space: yaw round y, then pitch (up is +), then roll, as Longshot makes a turn
      const m2 = P0 * Q2 + P3 * Q5 + P6 * Q8, m5 = P1 * Q2 + P4 * Q5 + P7 * Q8, m8 = P2 * Q2 + P5 * Q5 + P8 * Q8, m3 = P1 * Q0 + P4 * Q3 + P7 * Q6, m4 = P1 * Q1 + P4 * Q4 + P7 * Q7;
      const e = out[at] ?? (out[at] = { bone: BONES[at], mode: "set", rotation: { yaw: 0, pitch: 0, roll: 0 }, translation: k ? { x: 0, y: s.seg[k], z: 0 } : { x: rest[0], y: rest[1], z: rest[2] } });
      e.rotation.yaw = Math.atan2(m2, m8) * DEG; e.rotation.pitch = Math.asin(m5 > 1 ? 1 : m5 < -1 ? -1 : m5) * DEG; e.rotation.roll = Math.atan2(m3, m4) * DEG;
      if (k > 0) {   // its place: the way from the bone before, in that bone's space
        const vx = p[i] - p[i - 3], vy = p[i + 1] - p[i - 2], vz = p[i + 2] - p[i - 1], X = h0 * vx + h3 * vy + h6 * vz, Y = h1 * vx + h4 * vy + h7 * vz, Z = h2 * vx + h5 * vy + h8 * vz;
        e.translation.x = P0 * X + P3 * Y + P6 * Z; e.translation.y = P1 * X + P4 * Y + P7 * Z; e.translation.z = P2 * X + P5 * Y + P8 * Z;
      }
      P0 = Q0; P1 = Q1; P2 = Q2; P3 = Q3; P4 = Q4; P5 = Q5; P6 = Q6; P7 = Q7; P8 = Q8; at++;
    }
  }
  return out;
}
