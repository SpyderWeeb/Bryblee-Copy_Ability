// The Souls route 1 tries first (content items registered as usable). Shared by content.ts and main.ts.
export const USABLE_SOULS = [
  { id: "Stalfos", name: "Stalfos", article: "a" },
  { id: "PhantomGanon", name: "Phantom Ganon", article: "" },
  { id: "Lizalfos", name: "Lizalfos", article: "a" },
  // (v0.10.3: the Great Moblin taken out: it does not walk (souls RETIRED))
  // (v0.10.0: the rest of the 3.0 list, less the Business Scrub, the grabbers (Gibdo, ReDead, Dead Hand) and the creatures
  // fixed to one spot)
  { id: "Moblin", name: "Moblin", article: "a" },
  { id: "Dinolfos", name: "Dinolfos", article: "a" },
  { id: "SkullKid", name: "Skull Kid", article: "" },
  { id: "Wolfos", name: "Wolfos", article: "a" },
  // (v0.10.18: Dark Link taken out, the user's choice: a stand-in in Link's pose could not carry his sword and shield,
  // took Link's own sword's hits, and floated under ZL; an adult Link reskinned would reload the map each time)
  { id: "GerudoThief", name: "Gerudo Thief", article: "a" },
  { id: "IronKnuckle", name: "Iron Knuckle", article: "an" },
  { id: "Kotake", name: "Kotake", article: "" },
  { id: "Koume", name: "Koume", article: "" },   // (v0.10.43: her fire; her Soul given at her defeat: no 3.0 pickup of hers)
  { id: "Twinrova", name: "Twinrova", article: "" },
  { id: "Ganondorf", name: "Ganondorf", article: "" },
  { id: "Ganon", name: "Ganon", article: "" },
  { id: "Stalchild", name: "Stalchild", article: "a" },
  { id: "KingDodongo", name: "King Dodongo", article: "" },
  { id: "Dodongo", name: "Dodongo", article: "a" },
  { id: "Tektite", name: "Tektite", article: "a" },
].map((s) => ({ ...s, article: s.article ? s.article : "the" }));
export const usableRef = (id: string) => `:Soul${id}`;  // (a content id: letters and digits, at most 24)
// (v0.10.3) Souls that had a form and no longer do: Link's copy taken away (drops.ts), their content item no longer made
export const RETIRED_SOULS = ["GreatMoblin", "DarkLink"];
