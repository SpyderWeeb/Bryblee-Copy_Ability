// Link Sword Log v0.2.0: a timeline of Link's own sword (and his ZL lock-on) in the log, read only.
//
// v0.2: ZL too (its press and its release), and Navi's animations in the window (she flies to the target on a
// lock-on), so a window shows whether the game's own lock-on took.
// Each Y, B or ZL press opens a window of WINDOW frames (a press inside it keeps it open). In the window are logged, each
// with the frames since the window's first press and since the last press:
//   - the press itself;
//   - each animation play of Link's body slots (0-3: the `animated` event, the game's own asks), with its blend, rate,
//     flags and what the mods' rules did;
//   - each change of the state his body slots read (`animation`), which also catches a state the graph moves on to
//     without an ask;
//   - each hit he deals (`damaged`: the target, the amount, the damage type) and each hit of his blocked (`guarded`).
// When the window closes, one summary line: the presses, the swings (attack plays) and the hits, with their frames.
// Lines start `swordlog:`.

import { animated, animation, damaged, guarded, list } from "longshot/actors";
import { state, update } from "longshot/game";
import { pad } from "longshot/input";
import log from "longshot/log";
import settings from "longshot/settings";

const BODY_SLOTS = 3;      // Link's slots 0 to 3 (4 is his face, 6 his voice, 8 his mask: left out)
const WINDOW = 150;        // frames a press keeps the window open
const MAX_LINES = 3000;    // lines a session, then one warning

let frame = 0, lines = 0;
let lastY = false, lastB = false, lastZL = false;
let naviKey: string | null = null;
const naviNames: (string | null)[] = [];
let linkKey: string | null = null;
let win: { n: number; start: number; until: number; lastPress: number; presses: string[]; plays: string[]; hits: string[] } | null = null;
let windows = 0;
const slotNames: (string | null)[] = [];

function say(s: string) {
  if (lines < MAX_LINES) log.info(`swordlog: f${frame} ${s}`);
  else if (lines === MAX_LINES) log.warn(`swordlog: ${MAX_LINES} lines this session: no more`);
  lines++;
}
const since = () => (win ? `[+${frame - win.start} / +${frame - win.lastPress}]` : "[no press]");

function close() {
  if (!win) return;
  say(`window ${win.n} closed: ${win.presses.length} presses (${win.presses.join(" ")}); ` +
      `plays ${win.plays.join(" ") || "none"}; hits ${win.hits.join(" ") || "none"}`);
  win = null;
}

animated.on((e: any) => {
  if (!linkKey || e.key !== linkKey || e.slot > BODY_SLOTS || !settings.get("on")) return;
  if (!win && !settings.get("always")) return;
  say(`${since()} play slot ${e.slot} ${e.name} blend ${e.blend ?? "game"} rate ${e.rate ?? "?"} flags ${e.flags} (${e.result})`);
  if (win && e.slot === 0) win.plays.push(`${e.name}@${frame - win.start}`);
});

damaged.on((e: any) => {
  if (!linkKey || !settings.get("on") || e.key === linkKey) return;
  if (e.sourceKey !== linkKey && e.ownerKey !== linkKey && e.sourceKind !== "player") return;
  say(`${since()} hit ${e.type || e.file} for ${e.amount} (life left ${e.life}, ${e.damageType ?? "no type"}, from ${e.sourceType ?? e.sourceKind ?? "?"})`);
  if (win) win.hits.push(`${e.type || e.file}@${frame - win.start}`);
});

guarded.on((e: any) => {
  if (!linkKey || !settings.get("on")) return;
  if (e.sourceKey !== linkKey && e.ownerKey !== linkKey) return;
  say(`${since()} blocked by ${e.type || e.file} (${e.reaction ?? "?"})`);
});

log.info("swordlog: Link Sword Log v0.2.0 loaded");

update.on(() => {
  frame++;
  if (state().mode !== "play" || !settings.get("on")) { close(); return; }
  const link = list({ type: "Player", limit: 1 })[0];
  linkKey = link?.key ?? null;
  if (!link) return;

  const b = pad.state().buttons;
  const presses = [b.y && !lastY ? "Y" : "", b.b && !lastB ? "B" : "", b.zl && !lastZL ? "ZL" : ""].filter(Boolean);
  if (!b.zl && lastZL && win) say(`[+${frame - win.start} / +${frame - win.lastPress}] ZL let go`);
  lastY = b.y; lastB = b.b; lastZL = b.zl;
  for (const p of presses) {
    if (!win) {
      win = { n: ++windows, start: frame, until: frame, lastPress: frame, presses: [], plays: [], hits: [] };
      say(`window ${win.n} opened`);
    }
    say(`[+${frame - win.start} / +${frame - win.lastPress}] press ${p}`);
    win.lastPress = frame; win.until = frame + WINDOW;
    win.presses.push(`${p}@${frame - win.start}`);
  }

  // what his body slots read, logged when it changes (a state the graph moves on to without an ask shows here)
  if (win || settings.get("always")) {
    let slots: any[] | null = null;
    try { slots = animation(link.actor); } catch (e) { /* */ }
    for (const s of slots ?? []) {
      if (s.slot > BODY_SLOTS) continue;
      if (slotNames[s.slot] !== s.name) {
        slotNames[s.slot] = s.name;
        say(`${since()} slot ${s.slot} reads ${s.name ?? "empty"} (rate ${s.rate ?? "?"})`);
      }
    }
  }
  // Navi's animations in the window (her slots): a lock-on sends her to the target
  if (win) {
    if (!naviKey || !list({ key: naviKey, limit: 1 })[0]) naviKey = list({ file: "Npc_Navi", limit: 1 })[0]?.key ?? null;
    const navi = naviKey ? list({ key: naviKey, limit: 1 })[0] : null;
    let ns: any[] | null = null;
    try { ns = navi ? animation(navi.actor) : null; } catch (e) { /* */ }
    for (const s of ns ?? []) {
      if (naviNames[s.slot] !== s.name) { naviNames[s.slot] = s.name; say(`${since()} Navi slot ${s.slot} reads ${s.name ?? "empty"}`); }
    }
  }
  if (win && b.zl) win.until = Math.max(win.until, frame + 30);   // (a held ZL keeps the window open)
  if (win && frame > win.until) close();
});
