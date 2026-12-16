// The Souls route 1 tries first (content items registered as usable). Shared by content.ts and main.ts.
export const USABLE_SOULS = [
  { id: "Stalfos", name: "Stalfos", article: "a" },
  { id: "PhantomGanon", name: "Phantom Ganon", article: "" },
  { id: "Lizalfos", name: "Lizalfos", article: "a" },
  // (v0.10.0: the rest of the 3.0 list, less the Business Scrub, the grabbers (Gibdo, ReDead, Dead Hand) and the creatures
  // fixed to one spot)
  { id: "Moblin", name: "Moblin", article: "a" },
  { id: "GreatMoblin", name: "Great Moblin", article: "a" },
  { id: "Dinolfos", name: "Dinolfos", article: "a" },
  { id: "SkullKid", name: "Skull Kid", article: "" },
  { id: "Wolfos", name: "Wolfos", article: "a" },
  { id: "DarkLink", name: "Dark Link", article: "" },
  { id: "GerudoThief", name: "Gerudo Thief", article: "a" },
  { id: "IronKnuckle", name: "Iron Knuckle", article: "an" },
  { id: "Kotake", name: "Kotake", article: "" },
  { id: "Twinrova", name: "Twinrova", article: "" },
  { id: "Ganondorf", name: "Ganondorf", article: "" },
  { id: "Ganon", name: "Ganon", article: "" },
  { id: "Stalchild", name: "Stalchild", article: "a" },
  { id: "KingDodongo", name: "King Dodongo", article: "" },
  { id: "Dodongo", name: "Dodongo", article: "a" },
  { id: "Tektite", name: "Tektite", article: "a" },
].map((s) => ({ ...s, article: s.article ? s.article : "the" }));
export const usableRef = (id: string) => `:Soul${id}`;  // (a content id: letters and digits, at most 24)
