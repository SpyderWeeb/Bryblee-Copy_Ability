// Bryblee v0.9.20: a resting Soul on the HUD. The quick menu's tile cannot show its time: the Souls are made from the
// Boomerang, whose tile has no count, so the number Longshot gives (items.setUsableCount, set: v0.9.19's log) is never
// drawn. Here each resting Soul is its own icon, greyed, with the time left across it, top right, until it is ready.
import { Box, Icon, Text, mount, styles, useGame } from "longshot/ui";
import { Row, Stack } from "longshot/ui/kit";
import { restingSouls } from "./transform";

const s = styles({
  row: { gap: 8 },
  cell: { size: { width: 64, height: 64 }, alignItems: "center", justifyContent: "center" },
  icon: { fontSize: 64 },
  across: { size: { width: 64, height: 64 }, alignItems: "center", justifyContent: "center" },
  band: { background: "#000000b0", borderRadius: 4, padding: { left: 4, right: 4, top: 1, bottom: 1 } },
  time: { fontSize: 18, fontWeight: "bold", color: "#ffffff", fontVariantNumeric: "tabular" },
});

function Resting() {
  // (once a frame; drawn again only when a Soul's whole seconds change)
  const list: string = useGame(() => restingSouls().map((r) => `${r.item}|${Math.ceil(r.left / 1000)}|${r.on ? 1 : 0}`).join(","));
  if (!list) return null;
  return (
    <Row style={s.row}>
      {list.split(",").map((e: string) => {
        const [item, secs, on] = e.split("|");   // (v0.13.0: `on`: the Soul in use, in its own colours, and the time left of it)
        const n = Number(secs);
        const time = `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`;
        return (
          <Stack key={item} style={s.cell}>
            <Icon item={item} tint={on === "1" ? "#ffffff" : "#6a6a6a"} style={s.icon} />
            <Box style={s.across}><Box style={s.band}><Text style={s.time}>{time}</Text></Box></Box>
          </Stack>
        );
      })}
    </Row>
  );
}

let shown = false;
export function restHudStart() {
  if (shown) return;
  shown = true;
  try { mount(<Resting />, { surface: "hud", id: "resting-souls", title: "Resting Souls", region: "top-right", margin: 12 }); }
  catch (e) { (globalThis as any).console?.warn?.(`bryblee: the resting Souls' HUD: ${e}`); }
}
