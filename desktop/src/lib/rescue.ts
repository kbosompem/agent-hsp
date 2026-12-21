// A Bible reference the speech-to-text garbled past the rule parser
// ("Germain thirty two seventeen" for Jeremiah 32:17, 2026-11-08). The
// chapter and verse numbers are usually heard right even when the book name
// is not, so the model is asked only when numbers were spoken and the rules
// found nothing, and its answer is kept only when the answer's numbers are
// among the numbers heard (the same anchor correct_book_names uses: a
// correction counts only when a reference then parses).

export const RESCUE_SYSTEM = `You follow a live sermon through speech-to-text that mishears words, Bible book names most of all ("Germain" for Jeremiah, "Leo" for Nehemiah).
A finished line of transcript follows. It may name a Bible reference that a rule-based parser could not read because the book name or an adjoining word was misheard.
Rules:
- Answer when the line names a Bible reference to read or recall, even mid-sentence or in passing (a preacher reciting last week's verses, "Germain thirty two seventeen"): chapter and verse numbers are spoken, with a garbled or missing book name.
- The garbled name usually sounds like the real one (Germain ~ Jeremiah). Numbers are usually heard right.
- If the line names more than one reference, give the first.
- Not for dates, times, ages, money, birthdays, addresses, hymn numbers, or numbers in ordinary talk.
- Not when the line quotes a verse without naming a reference; another system handles quotes.
- Use the context line (what was said just before) to tell which book is meant when several fit.
- If unsure, answer null.
Reply with JSON only: {"ref": "Book chapter:verse"} or {"ref": null}.`;

const LINE_WORDS = 60;

export function rescueMessage(context: string, line: string): string {
  const c = context.split(/\s+/).filter(Boolean).slice(-LINE_WORDS).join(" ");
  const l = line.split(/\s+/).filter(Boolean).slice(-LINE_WORDS).join(" ");
  return "Context (the line before):\n" + (c || "(none)") + "\n\nLINE:\n" + l;
}

/** The reference in the model's reply: book name, chapter, verse, end verse. */
export function parseRescue(reply: string): { book: string; chapter: number; verse: number; end: number | null } | null {
  const m = reply.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try {
    const v = JSON.parse(m[0]).ref;
    if (typeof v !== "string") return null;
    const r = v.trim().match(/^([1-3]?\s*[A-Za-z][A-Za-z ]*?)\s*(\d{1,3}):(\d{1,3})(?:-(\d{1,3}))?$/);
    if (!r) return null;
    return { book: r[1].trim(), chapter: parseInt(r[2], 10), verse: parseInt(r[3], 10), end: r[4] ? parseInt(r[4], 10) : null };
  } catch {
    return null;
  }
}
