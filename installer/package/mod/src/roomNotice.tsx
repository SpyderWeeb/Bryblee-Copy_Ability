// Bryblee v1.0.4: a word on the screen as a creature is too big for the place: when ZR is pressed with its Soul there, and when
// it goes into one and is turned back. Top middle, four seconds; the crossed Soul says it without words.
import { Box, Icon, Text, mount, styles, useGame } from "longshot/ui";
import { Column, Row } from "longshot/ui/kit";
import log from "longshot/log";
import { USABLE_SOULS } from "./souls";

const s = styles({
  box: { background: "#000000b0", borderRadius: 8, padding: { left: 14, right: 18, top: 6, bottom: 6 } },
  row: { gap: 10, alignItems: "center" },
  icon: { fontSize: 56 },
  text: { fontSize: 24, fontWeight: "bold", color: "#ffffff" },
  line: { fontSize: 20, color: "#e8e8e8" },
});
let now: { id: string; until: number } | null = null, shown = false;
function Notice() {
  const id: string = useGame(() => (now && Date.now() < now.until ? now.id : ""));
  if (!id) return null;
  const name = USABLE_SOULS.find((x) => x.id === id)?.name ?? id;
  return (
    <Box style={s.box}>
      <Row style={s.row}>
        <Icon item={`Item_M034d9bfb_Soul${id}`} tint="#6a6a6a" style={s.icon} />
        <Column gap={2}>
          <Text style={s.text}>{`The ${name} is too big for this place.`}</Text>
          <Text style={s.line}>Use its Soul in a large, open area.</Text>
        </Column>
      </Row>
    </Box>
  );
}
export function roomNotice(id: string) {
  now = { id, until: Date.now() + 4000 };
  if (shown) return;
  shown = true;
  try { mount(<Notice />, { surface: "hud", id: "room-notice", title: "A creature too big for the place", region: "top", margin: 24 }); }
  catch (e) { log.warn(`bryblee: the notice of a place too small: ${e}`); }
}
