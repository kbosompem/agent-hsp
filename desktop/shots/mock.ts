// Screenshot harness: runs the real console UI in a browser with the Tauri
// backend replaced by canned data. Dev only (not a build input). Drive it from
// a Playwright script via window.__hsp (see shots/README.md).
import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import kjv from "../crates/preso-core/kjv.json";
import bsb from "../crates/preso-core/assets/bsb.json";
import web from "../crates/preso-core/assets/web.json";

type Book = { n: string; c: string[][] };
const books = (kjv as { books: Book[] }).books;
// Real text for these three; the other listed translations show the KJV.
const texts: Record<string, { name: string; books: Book[] }> = {
  kjv: { name: "King James Version", books },
  bsb: { name: "Berean Standard Bible", books: (bsb as { books: Book[] }).books },
  web: { name: "World English Bible", books: (web as { books: Book[] }).books },
};

const verse = (b: number, c: number, v: number, tr = "kjv") => (texts[tr] ?? texts.kjv).books[b]?.c[c - 1]?.[v - 1] ?? "";
const bookIndex = (name: string) => books.findIndex((x) => x.n.toLowerCase() === name.toLowerCase());

function hit(b: number, c: number, v: number, end: number | null = null, tr = "kjv") {
  const text = end
    ? Array.from({ length: end - v + 1 }, (_, i) => `${v + i} ${verse(b, c, v + i, tr)}`).join(" ")
    : verse(b, c, v, tr);
  return {
    label: `${books[b].n} ${c}:${v}${end ? `-${end}` : ""}`,
    text,
    translation: (texts[tr] ?? texts.kjv).name,
    reference: { book: b + 1, chapter: c, verse: v, end_verse: end },
  };
}

// "John 3 16", "John 3:16", "Romans 5 verse 8", "Psalm 91 1 to 2".
const NAMES = books.map((b) => b.n).concat(["Psalm"]).sort((a, b) => b.length - a.length);
const REF = new RegExp(
  `\\b(${NAMES.map((n) => n.replace(/ /g, "\\s")).join("|")})\\s+(\\d+)(?:\\s*(?::|verse|verses)\\s*|\\s+)(\\d+)(?:\\s*(?:-|to|through)\\s*(\\d+))?`,
  "gi",
);
function lookup(text: string) {
  const out = [];
  for (const m of text.matchAll(REF)) {
    const b = bookIndex(m[1].toLowerCase() === "psalm" ? "Psalms" : m[1]);
    if (b >= 0) out.push(hit(b, +m[2], +m[3], m[4] ? +m[4] : null));
  }
  return out;
}

// Every slide sent to the projector, for test scripts.
const shown = <T,>(slide: T): T => (((window as any).__hspShown ??= []).push(slide), slide);
const slideFor = (h: ReturnType<typeof hit>) => ({ kind: "verse", title: h.label, body: h.text, sub: h.translation });
const library = (window as any).__hspLibrary ?? { version: 1, songs: [], agendas: [], currentAgendaId: null };

const handlers: Record<string, (a: any) => unknown> = {
  bible_structure: () => books.map((b) => ({ name: b.n, chapters: b.c.map((c) => c.length) })),
  list_translations: () =>
    [["kjv", "King James Version", "KJV"], ["bsb", "Berean Standard Bible", "BSB"], ["web", "World English Bible", "WEB"],
     ["asv", "American Standard Version", "ASV"], ["bbe", "Bible in Basic English", "BBE"], ["lsv", "Literal Standard Version", "LSV"],
     ["fbv", "Free Bible Version", "FBV"]].map(([id, name, abbrev]) => ({ id, name, abbrev, edition: "", copyright: "Public domain", bundled: true })),
  list_audio_inputs: () => ["MacBook Pro Microphone", "Behringer UMC202HD 192k"],
  // Set window.__hspBookQuote to a quote ({book, chapter, text, run, weight}) to have the next line offer it.
  list_books: () => (window as any).__hspBooks ?? [],
  book_quote: () => (window as any).__hspBookQuote ?? null,
  book_chapters: () => [],
  named_refs: () => [],
  import_books: () => ({ added: [], skipped: [], total: 0 }),
  remove_books: () => null,
  speech_engines: () => ({ nemotron: true }),
  media_tools: () => ({ ffmpeg: true }),
  has_deepgram_key: () => false,
  last_session: () => null,
  list_media: () => (window as any).__hspMedia ?? [],
  media_folders: () => [],
  list_user_backgrounds: () => [],
  load_library: () => JSON.stringify(library),
  load_songbook: () => "",
  save_library: () => null,
  ensure_model: () => "ok",
  start_listening: () => "listening",
  stop_listening: () => null,
  lookup: (a) => lookup(a?.input ?? a?.query ?? ""),
  lookup_live: (a) => lookup(a?.input ?? ""),
  verse_at: (a) => (verse(a.book - 1, a.chapter, a.verse) ? hit(a.book - 1, a.chapter, a.verse, null, a.translation) : null),
  verse_range: (a) => {
    const out = [];
    for (let v = a.from; v <= a.to; v++) out.push(hit(a.book - 1, a.chapter, v, null, a.translation));
    return out;
  },
  show_verse: (a) => shown(slideFor(a?.hit ?? hit(42, 3, 16))),
  show_slide: (a) => shown({ kind: a.kind, title: a.title, body: a.body, sub: a.sub }),
  // The AI is off unless a script sets window.__hspLlmReply (system, user) => reply.
  llm_settings: () => ({ enabled: !!(window as any).__hspLlmReply, protocol: "openai", base_url: "mock", model: "mock", has_key: true }),
  llm_complete: (a) => {
    const f = (window as any).__hspLlmReply;
    if (!f) throw "AI summary is off.";
    return f(a.system, a.user);
  },
  quote_verse: (a) => lookup(a.label.replace(/:/, " "))[0] ?? null,
  recite: () => null,
  log_event: () => null,
  // NDI output: frames the console draws land in window.__hspNdiFrames.
  ndi_configure: (a) => ndiStatus(a),
  ndi_status: () => ndiStatus(null),
  ndi_frame: (a) => (((window as any).__hspNdiFrames ??= []).push(a), null),
};

function ndiStatus(a: any) {
  const outputs = a ? [a.full && "full", a.lower && "lower"].filter(Boolean).map((target) => ({ target, name: "Agent HSP", connections: 1, error: null })) : [];
  return { available: true, error: null, ffmpeg: false, outputs };
}

mockWindows("main");
mockIPC(
  (cmd, args) => {
    const h = handlers[cmd];
    if (!h) {
      console.info("[mock] unhandled", cmd, args);
      return null;
    }
    return h(args);
  },
  { shouldMockEvents: true },
);

// Screenshot scripts call these.
(window as any).__hsp = {
  emit: async (event: string, payload: unknown) => (await import("@tauri-apps/api/event")).emit(event, payload),
  lookup,
  hit,
};
localStorage.setItem("hsp-setup-done", "1");
