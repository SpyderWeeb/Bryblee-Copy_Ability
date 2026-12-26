// Bryblee v0.11.2: the notice of a Soul given to Link (a boss's, the Great Fairy's): its icon and "You got the ... Soul!",
// top middle, for a few seconds. A pickup needs none: the game shows its own message.
import { Box, Icon, Text, mount, styles, useGame } from "longshot/ui";
import { Row } from "longshot/ui/kit";
import log from "longshot/log";
import { USABLE_SOULS } from "./souls";

const SHOW_MS = 5000;
const s = styles({
  box: { background: "#000000b0", borderRadius: 8, padding: { left: 14, right: 18, top: 6, bottom: 6 } },
  row: { gap: 10, alignItems: "center" },
  icon: { fontSize: 56 },
  text: { fontSize: 24, fontWeight: "bold", color: "#ffffff" },
});

let given: { id: string; until: number } | null = null;
function Gift() {
  const id: string = useGame(() => (given && Date.now() < given.until ? given.id : ""));
  if (!id) return null;
  const name = USABLE_SOULS.find((x) => x.id === id)?.name ?? id;
  return (
    <Box style={s.box}>
      <Row style={s.row}>
        <Icon item={`Item_M034d9bfb_Soul${id}`} style={s.icon} />
        <Text style={s.text}>{`You got the ${name} Soul!`}</Text>
      </Row>
    </Box>
  );
}

let shown = false;
export function giftShow(id: string) {
  given = { id, until: Date.now() + SHOW_MS };
  if (shown) return;
  shown = true;
  try { mount(<Gift />, { surface: "hud", id: "gift-soul", title: "Souls given", region: "top", margin: 24 }); }
  catch (e) { log.warn(`bryblee: the notice of a given Soul: ${e}`); }
}
