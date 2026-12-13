// The Souls route 1 tries first (content items registered as usable). Shared by content.ts and main.ts.
export const USABLE_SOULS = [
  { id: "Stalfos", name: "Stalfos", article: "a" },
  { id: "PhantomGanon", name: "Phantom Ganon", article: "" },
  { id: "Lizalfos", name: "Lizalfos", article: "a" },
].map((s) => ({ ...s, article: s.article ? s.article : "the" }));
export const usableRef = (id: string) => `:Soul${id}`;  // (a content id: letters and digits, at most 24)
