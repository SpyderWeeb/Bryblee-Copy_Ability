// Bryblee v0.16.3: the Souls to read in the game. They have no slot on the pause menu's Items page (its slots are panes of
// the game's own layout), so what their forms can do is here: "Bryblee Souls", a button on the pause menu's System page
// (Longshot's pauseMenu.addButton), opens a list of the Souls Link has, each with its controls (souls.ts CONTROLS). B closes it
import { pauseMenu } from "longshot/game";
import { Icon, Pressable, Scroll, Text, Window, mount, styles } from "longshot/ui";
import { Column } from "longshot/ui/kit";
import log from "longshot/log";
import { CONTROLS, USABLE_SOULS } from "./souls";
import { soulsOwned } from "./drops";

const s = styles({
  window: { background: "$card" },
  top: { fontSize: 20, color: "$muted" },
  list: { size: { height: 660 } },
  row: {
    flexDirection: "row", alignItems: "center", gap: 18, padding: { left: 14, right: 14, top: 10, bottom: 10 },
    border: 2, borderColor: "transparent", borderRadius: "$radius",
    hover: { background: "$selected" },
    focus: { background: "$selected", borderColor: "$focus" },
  },
  icon: { fontSize: 72 },
  name: { fontSize: 26, fontWeight: "bold", color: "$inkBright" },
  line: { fontSize: 20 },
});

function Book({ owned }: { owned: string[] }) {
  const souls = USABLE_SOULS.filter((x) => owned.includes(x.id));
  return (
    <Window title="Bryblee Souls" width={820} style={s.window}>
      <Column gap={12}>
        <Text style={s.top}>{`${souls.length} of ${USABLE_SOULS.length} found. With the Bryblee Mask on, choose one in Quick Select and press ZR. B turns you back.`}</Text>
        <Scroll style={s.list}>
          <Column gap={4}>
            {souls.length ? souls.map((x, i) => (
              <Pressable key={x.id} style={s.row} autoFocus={i === 0} focusKey={`soul-${x.id}`} onPress={() => { /* (a stop for the focus: the list goes with it) */ }}>
                <Icon item={`Item_M034d9bfb_Soul${x.id}`} style={s.icon} />
                <Column gap={2}>
                  <Text style={s.name}>{x.name}</Text>
                  {(CONTROLS[x.id] ?? []).map((l, k) => <Text key={k} style={s.line}>{l}</Text>)}
                </Column>
              </Pressable>
            )) : <Text style={s.line}>No Soul yet. Beaten enemies drop them.</Text>}
          </Column>
        </Scroll>
      </Column>
    </Window>
  );
}

let page: any = null;   // (the last one opened: closed by the player it stays mounted, unseen, until the next)
function show() {
  if (page) { try { page.unmount(); } catch (e) { /* */ } page = null; }
  const owned = soulsOwned();
  try {
    page = mount(<Book owned={owned} />, { open: true, focus: true });
    log.info(`bryblee: the Souls' page opened (${owned.length} of ${USABLE_SOULS.length})`);
  } catch (e) { log.warn(`bryblee: the Souls' page cannot be opened: ${e}`); }
}
/** Puts the button on the pause menu, as the mod starts. */
export function soulBookStart() {
  try {
    const button = pauseMenu.addButton({ label: "Bryblee Souls" });
    button.pressed.on(show);
    log.info("bryblee: Bryblee Souls on the pause menu's System page");
  } catch (e) { log.warn(`bryblee: no button on the pause menu: ${e}`); }   // (two at most, all mods together)
}
