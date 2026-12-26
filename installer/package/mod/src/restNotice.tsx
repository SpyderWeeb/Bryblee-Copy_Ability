// Bryblee v0.16.4: a word on the screen as a Soul cannot be used: when it begins to rest, and when ZR is pressed with one
// that rests: why, and the time until it is ready again, counting down. Top middle, five seconds. (The small icon with its
// time, top right, stays for the whole rest: restHud.tsx)
import { Box, Icon, Text, mount, styles, useGame } from "longshot/ui";
import { Column, Row } from "longshot/ui/kit";
import log from "longshot/log";
import { USABLE_SOULS } from "./souls";

const SHOW_MS = 5000;
const s = styles({
  box: { background: "#000000b0", borderRadius: 8, padding: { left: 14, right: 18, top: 6, bottom: 6 } },
  row: { gap: 10, alignItems: "center" },
  icon: { fontSize: 56 },
  text: { fontSize: 24, fontWeight: "bold", color: "#ffffff" },
  line: { fontSize: 20, color: "#e8e8e8", fontVariantNumeric: "tabular" },
});

let now: { id: string; why: string; left: () => number; until: number } | null = null;
function Notice() {
  // (drawn again as its seconds change)
  const secs: number = useGame(() => (now && Date.now() < now.until ? Math.max(0, Math.ceil(now.left() / 1000)) : -1));
  const id: string = useGame(() => now?.id ?? "");
  if (secs < 0 || !id || !now) return null;
  const name = USABLE_SOULS.find((x) => x.id === id)?.name ?? id;
  return (
    <Box style={s.box}>
      <Row style={s.row}>
        <Icon item={`Item_M034d9bfb_Soul${id}`} tint="#6a6a6a" style={s.icon} />
        <Column gap={2}>
          <Text style={s.text}>{now.why ? `${now.why} The ${name} Soul must rest.` : `The ${name} Soul is resting.`}</Text>
          <Text style={s.line}>{secs > 0 ? `Ready again in ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}` : "Ready again!"}</Text>
        </Column>
      </Row>
    </Box>
  );
}

let shown = false;
/** `why`: what ended it ("" when ZR was pressed with a Soul already resting); `left`: ms of play until it is ready, asked as it goes. */
export function restNotice(id: string, left: () => number, why: string) {
  now = { id, why, left, until: Date.now() + SHOW_MS };
  if (shown) return;
  shown = true;
  try { mount(<Notice />, { surface: "hud", id: "rest-notice", title: "A Soul that must rest", region: "top", margin: 24 }); }
  catch (e) { log.warn(`bryblee: the notice of a resting Soul: ${e}`); }
}
