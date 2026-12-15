// Voice control helpers for the console: following a preacher's reading
// through a verse range, and translation requests ("show NLT").
// Pure functions so they can be tested outside the app (scripts/test-voice.ts).

// ---------------------------------------------------------------- reading

const STOP = new Set(
  (
    "the and that for with his her him she they them their you your our ours this these those was were are " +
    "has had have not but from all any one two who whom what when where which will would shall should " +
    "unto upon thee thou thy thine ye hath doth also into out over then than there here been being " +
    "came come said say says saith let may might did does done very much many more most such even only " +
    "own same other some each every both just now yet nor because about after before again verse verses"
  ).split(" ")
);

/** Crude stem so "blessed"/"blesseth"/"bless" and "heavens"/"heaven" meet. */
function stem(w: string): string {
  return w
    .replace(/(eth|est|ing|ed|es|s)$/, "")
    .replace(/(.)\1$/, "$1")
    .replace(/(...)e$/, "$1");
}

/** Content words of a text, lower-cased and stemmed. */
export function contentWords(text: string): string[] {
  return (text.toLowerCase().match(/[a-z]+/g) || [])
    .filter((w) => w.length >= 3 && !STOP.has(w))
    .map(stem)
    .filter((w) => w.length >= 3);
}

/**
 * Has the preacher read past the verse on screen? True when he has said
 * most of its closing words (and a fair share of the whole verse), or has
 * started the next verse. Works across translations because it only needs
 * a share of the content words, not exact wording.
 */
export function readPast(spoken: string[], current: string, next: string | null): boolean {
  const heard = new Set(spoken);
  const cw = contentWords(current);
  if (cw.length) {
    // He must reach the end: the verse's last content word, or most of its
    // last three, and in either case at least half the verse.
    const unique = Array.from(new Set(cw));
    const coverage = unique.filter((w) => heard.has(w)).length / unique.length;
    const tail = cw.slice(-3);
    const tailHits = tail.filter((w) => heard.has(w)).length;
    const lastHeard = heard.has(cw[cw.length - 1]);
    if (coverage >= 0.5 && (lastHeard || (tail.length >= 3 && tailHits >= 3))) return true;
  }
  return !!next && startsNext(spoken, current, next);
}

/**
 * Has the preacher started reading the next verse? Most of its first four
 * content words, at least one of them not in the current verse ("Blessed
 * are ..." opens every beatitude). With a single verse on screen this alone
 * moves on: finishing a verse and then talking about it must not.
 */
export function startsNext(spoken: string[], current: string, next: string): boolean {
  const heard = new Set(spoken);
  const cw = contentWords(current);
  const head = Array.from(new Set(contentWords(next))).slice(0, 4);
  if (head.length < 3 || head.filter((w) => heard.has(w)).length < head.length - 1) return false;
  const novel = head.filter((w) => !cw.includes(w));
  return novel.length === 0 || novel.some((w) => heard.has(w));
}

/**
 * Share of a spoken line's content words that come from the verse on screen.
 * High overlap means the preacher is reading it, so the line must not be
 * treated as a new quote.
 */
export function readingOverlap(spoken: string, verseText: string): number {
  const said = Array.from(new Set(contentWords(spoken)));
  if (!said.length) return 0;
  const verse = new Set(contentWords(verseText));
  return said.filter((w) => verse.has(w)).length / said.length;
}

/**
 * "go back", "next verse" and similar are navigation only when the sentence
 * carries no reference of its own: "go back to James chapter 3 verse 3" is a
 * reference to show, not a step backwards.
 */
export function hasReferenceWords(normalized: string): boolean {
  return /\d|\b(chapter|chapters|verse|verses)\b/.test(normalized.replace(/\b(next|previous|last) verse\b/g, ""));
}

/** Clauses of a sentence, normalized: split where speech engines punctuate. */
function clauses(text: string): string[] {
  return text
    .replace(/(\d)[,.](\d{3})\b/g, "$1$2")
    .split(/[.?!;,]+/)
    .map((c) => c.toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

const NEXT_CUE = "keep going|next verse|next slide|next one|next please|go to the next(?: one| verse)?";
const NEXT_START = new RegExp("^(?:(?:okay|ok|and|so|yes|yeah|alright|all right|now|good|right|lets|let us|then) )*(?:" + NEXT_CUE + ")\\b");
const NEXT_END = new RegExp("\\b(?:" + NEXT_CUE + ")(?: please)?$");
const NEXT_ALONE = /^(?:(?:okay|ok|and|so|good|right|alright) )*(?:the )?next(?: please| one)?$/;

/**
 * Is the preacher telling the reader or the screen to move on? "Keep going",
 * "next verse", "next one", "next please", "go to the next one", when it opens
 * or closes a clause, or "Next." alone. In the middle of a sentence it is
 * talk: "if you read the next verse, take my yoke" (2026-12-13, 5:40, with
 * Matthew 6:24 up) must not move to 6:25. Numbers elsewhere in the sentence
 * do not stop it: "keep going, yes, and he said he would like 75 pounds of
 * silver" is the cue and then the reading (2026-12-13, 2 Kings 5:22).
 */
export function nextCommand(text: string): boolean {
  return clauses(text).some((c) => NEXT_START.test(c) || NEXT_END.test(c) || NEXT_ALONE.test(c));
}

/**
 * For a sentence still being heard: does it open with "keep going" (or
 * another cue) and go on past it? A partial that is only "next" may yet
 * become "next point"; one that ends at "the next verse" may yet become
 * talk about it.
 */
export function opensWithNext(text: string): boolean {
  const cs = clauses(text);
  if (!cs.length) return false;
  const m = cs[0].match(NEXT_START);
  if (!m) return false;
  // "Keep going." with the clause closed by punctuation.
  if (cs.length > 1) return true;
  // Unpunctuated: the words after the cue must be the reading, not a lead
  // into a reference ("next one is Romans 8:28", "keep going to chapter 6").
  const rest = cs[0].slice(m[0].length).trim().split(" ").filter(Boolean);
  return rest.length >= 2 && !LEAD_IN.has(rest[0]) && !rest.some((w) => /\d/.test(w) || w === "chapter" || w === "verse");
}

const LEAD_IN = new Set("is to in at from with on of the chapter verse number book was are be".split(" "));

/** True when a sentence names a reference: a book, or "chapter"/"verse" (not "next verse"). */
export function namesReference(normalized: string): boolean {
  return hasBookName(normalized) || /\b(chapter|chapters|verse|verses)\b/.test(normalized.replace(/\b(next|previous|last) verse\b/g, ""));
}

// Words that may surround a called-out verse number without making it talk.
const CALL_FILLER = new Set(
  (
    "go to verse verses sorry no not i mean said say dont know okay ok keep going next the and read lets let us " +
    "yes yeah now uh um oh so please from start at then wait actually its it is"
  ).split(" ")
);

/**
 * Verse numbers called out while a passage is read: "go to 11", "11, 10, I
 * don't know, I said 12, sorry", "18, 15, no, 16 sorry", "18 19 20"
 * (2026-12-13, 2 Kings 5). Only clauses made of numbers and filler words
 * count, so "pay 2,000, you'll get 50,000" is not one. In order; the last is
 * where he means to be.
 */
export function calledVerses(text: string): number[] {
  return calledOut(text).nums;
}

/**
 * calledVerses, and whether the call is explicit: "go to", "verse", or a
 * correction ("sorry", "no", "I said"). A bare number is held to a few
 * verses ahead by the caller; an explicit one may go further. Counting
 * ("one, two, three, four...") is not a call.
 */
export function calledOut(text: string): { nums: number[]; explicit: boolean } {
  const norm = text.toLowerCase();
  const explicit = /\b(?:go to|verse|sorry|no|i said|i mean)\b/.test(norm);
  const nums = rawCalled(text);
  const counting = nums.length >= 3 && nums[0] <= 2 && nums.every((x, i) => i === 0 || x === nums[i - 1] + 1);
  return { nums: counting ? [] : nums, explicit };
}

function rawCalled(text: string): number[] {
  const out: number[] = [];
  for (const c of clauses(text)) {
    const w = c.split(" ");
    if (w.length > 12) continue;
    const nums: number[] = [];
    let acc: number | null = null;
    const flush = () => {
      if (acc !== null) nums.push(acc);
      acc = null;
    };
    let ok = true;
    for (const t of w) {
      const small = SMALL[t] !== undefined && !["to", "too", "for", "first", "second", "third"].includes(t) ? SMALL[t] : undefined;
      if (/^\d{1,3}$/.test(t)) {
        flush();
        nums.push(parseInt(t, 10));
      } else if (TENS[t] !== undefined) {
        flush();
        acc = TENS[t];
      } else if (small !== undefined) {
        if (acc !== null && acc >= 20 && acc % 10 === 0 && small < 10) {
          acc += small;
          flush();
        } else {
          flush();
          acc = small;
        }
      } else if (CALL_FILLER.has(t)) {
        flush();
      } else {
        ok = false;
        break;
      }
    }
    flush();
    if (ok) out.push(...nums);
  }
  return out;
}

// ----------------------------------------------------------- dictionary

// Words never worth defining, though a question may land on them.
const NOT_DEFINED = new Set(
  (
    "it that this these those a an the he she they we you i me him her them us his its their our your my " +
    "what who which there here thing things one ones something someone so then now life god jesus christ lord"
  ).split(" ")
);

/** Written with a capital inside a sentence: a name ("the meaning of Christmas"), not a word to define. */
function properNoun(text: string, word: string): boolean {
  const re = new RegExp("\\b" + word + "\\b", "gi");
  for (const m of text.matchAll(re)) {
    const at = m.index ?? 0;
    const before = text.slice(0, at).trimEnd();
    const sentenceStart = before === "" || /[.?!]$/.test(before);
    if (/^[A-Z]/.test(m[0]) && !sentenceStart) return true;
  }
  return false;
}

/** A word spelled letter by letter: "M-A-M-M-O-N", "M A M M O N", "m. a. m. m. o. n." */
export function spelledWord(text: string): string | null {
  const m = text.match(/(?:^|[^A-Za-z])((?:[A-Za-z][\s.\-]+){3,}[A-Za-z])(?![A-Za-z])/);
  if (!m) return null;
  const w = m[1].replace(/[^A-Za-z]/g, "").toLowerCase();
  return w.length >= 4 ? w : null;
}

/**
 * A word the preacher wants defined, or null: "what is the meaning of
 * master?", "what does mammon mean", "define covetousness", "what is an
 * idol?" (only when the question ends there), or a word spelled out
 * (2026-12-13: "M-A-M-M-O-N. Find it in the dictionary."). "dictionary"
 * alone returns "" (define the word asked about just before).
 */
export function dictionaryQuery(text: string): string | null {
  const spelled = spelledWord(text);
  if (spelled) return spelled;
  for (const c of clauses(text.replace(/\?/g, "?."))) {
    // Only questions about a word: "what does Paul mean here?" and "so what
    // is a Christian?" are preaching, not a dictionary query.
    const m =
      c.match(/\b(?:what is|whats|what s) (?:the )?(?:meaning|definition) of (?:the word )?(?:a |an |the )?([a-z][a-z-]+)/) ||
      c.match(/\bwhat does the word ([a-z][a-z-]+) mean\b/) ||
      c.match(/\b(?:define|definition of|meaning of the word) (?:the word )?([a-z][a-z-]+)/);
    if (m && !NOT_DEFINED.has(m[1]) && !properNoun(text, m[1])) return m[1];
  }
  return /\bdictionary\b/i.test(text) ? "" : null;
}

// ----------------------------------------------------------- HSP and clearing

/**
 * The projectionist's wake word. Preachers say "HSP" when the wrong thing went
 * up; whatever follows is an instruction ("HSP clear the screen", "HSP next").
 * Returns the words after it ("" for a bare "HSP"), or null when it is not
 * there. Speech engines write it many ways: "HSP", "H.S.P.", "H S P",
 * "HSB", "age SP", "aitch S P".
 */
export function hspCommand(text: string): string | null {
  const words = text.toLowerCase().replace(/[^a-z0-9 ]/g, " ").trim().split(/\s+/).filter(Boolean);
  // Join runs of single letters: "h s p" -> "hsp".
  const joined: string[] = [];
  for (const w of words) {
    const last = joined[joined.length - 1];
    if (w.length === 1 && last !== undefined && /^[a-z]{1,2}$/.test(last) && joined.length > 0 && words.length > 1) {
      joined[joined.length - 1] = last + w;
    } else {
      joined.push(w);
    }
  }
  const s = joined.join(" ");
  const m = s.match(/(?:^|\s)(?:hsp|hsb|hsps|hspee|hs p|h sp|(?:age|aitch|ach|h) ?sp|(?:age|aitch|ach) ?s ?p)(?=\s|$)/);
  if (!m) return null;
  return s.slice((m.index ?? 0) + m[0].length).trim();
}

/** "clear the screen", "clear the board", "take it down", "blank the screen". */
export function isClearCommand(normalized: string): boolean {
  return /\b(?:clear|wipe|clean|blank)\s+(?:the\s+|that\s+|this\s+)?(?:screen|board|slide|projector|display)\b|\btake\s+(?:it|that|this|the verse)\s+(?:down|off)\b|\b(?:clear|blank)\s+(?:it|that)\b/.test(
    normalized
  );
}

const SMALL: Record<string, number> = {
  one: 1, two: 2, to: 2, too: 2, three: 3, four: 4, for: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19, first: 1, second: 2, third: 3,
};
const TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

const NUMBER_WORDS = new Set([
  ...Object.keys(SMALL).filter((w) => !["to", "too", "for", "first", "second", "third"].includes(w)),
  ...Object.keys(TENS),
  "hundred",
  "and",
]);

/**
 * Sentences that are nothing but a number ("Twenty one."), as a preacher
 * calls out the next verse while reading a passage (2026-11-01, Romans 4:21).
 */
export function bareNumbers(text: string): number[] {
  const out: number[] = [];
  for (const sentence of text.split(/[.?!;]+/)) {
    const w = sentence.toLowerCase().replace(/[^a-z0-9 ]/g, " ").trim().split(/\s+/).filter(Boolean);
    if (!w.length || w.length > 4 || w[0] === "and") continue;
    if (!w.every((t) => /^\d{1,3}$/.test(t) || NUMBER_WORDS.has(t))) continue;
    if (w.length > 1 && w.some((t) => /^\d/.test(t))) continue;
    const n = spokenNumber(w.join(" "));
    if (n) out.push(n);
  }
  return out;
}

/**
 * The number at the start of a spoken phrase: "15", "fifteen", "ninety five",
 * "one hundred and nineteen", "a hundred". Null if it does not start with one.
 */
export function spokenNumber(phrase: string): number | null {
  const w = phrase.toLowerCase().replace(/[^a-z0-9 ]/g, " ").trim().split(/\s+/);
  if (/^\d{1,3}$/.test(w[0] || "")) return parseInt(w[0], 10);
  let n = 0;
  let any = false;
  for (let i = 0; i < w.length; i++) {
    const t = w[i];
    if ((t === "hundred" || t === "hundreds") && (any || i === 0 || w[i - 1] === "a")) {
      n = (n || 1) * 100;
      any = true;
    } else if (t === "a" && w[i + 1] === "hundred") {
      continue;
    } else if (t === "and" && any && i + 1 < w.length) {
      continue;
    } else if (TENS[t] !== undefined && n % 100 === 0) {
      n += TENS[t];
      any = true;
    } else if (SMALL[t] !== undefined && n % 10 === 0) {
      n += SMALL[t];
      any = true;
    } else {
      break;
    }
  }
  return any && n > 0 ? n : null;
}

const BOOKS =
  "genesis|exodus|leviticus|numbers|deuteronomy|joshua|judges|ruth|samuel|kings|chronicles|ezra|nehemiah|esther|job|psalms?|proverbs|ecclesiastes|song of solomon|songs|isaiah|jeremiah|lamentations|ezekiel|daniel|hosea|joel|amos|obadiah|jonah|micah|nahum|habakkuk|zephaniah|haggai|zechariah|malachi|matthew|mark|luke|john|acts|romans|corinthians|galatians|ephesians|philippians|colossians|thessalonians|timothy|titus|philemon|hebrews|james|peter|jude|revelations?";
const BOOK_RE = new RegExp("\\b(?:" + BOOKS + ")\\b");

/** True when a normalized sentence names a Bible book ("go to Romans chapter 4"). */
export function hasBookName(normalized: string): boolean {
  return BOOK_RE.test(normalized);
}

// ----------------------------------------------------------- translations

/** Common English translations: code, full name, and the ways people say them. */
export const TRANSLATIONS: { code: string; name: string; say: string[] }[] = [
  { code: "nkjv", name: "New King James Version", say: ["new king james", "nkjv"] },
  { code: "kjv", name: "King James Version", say: ["king james", "kjv", "authorized version"] },
  { code: "nasb", name: "New American Standard Bible", say: ["new american standard", "nasb"] },
  { code: "asv", name: "American Standard Version", say: ["american standard", "asv"] },
  { code: "nlt", name: "New Living Translation", say: ["new living", "nlt", "living bible"] },
  { code: "niv", name: "New International Version", say: ["new international", "niv"] },
  { code: "nirv", name: "New International Reader's Version", say: ["nirv", "international readers", "international reader"] },
  { code: "esv", name: "English Standard Version", say: ["english standard", "esv"] },
  { code: "amp", name: "Amplified Bible", say: ["amplified"] },
  { code: "msg", name: "The Message", say: ["message bible", "message translation", "message version"] },
  { code: "csb", name: "Christian Standard Bible", say: ["christian standard", "csb", "hcsb"] },
  { code: "gnt", name: "Good News Translation", say: ["good news translation", "good news bible", "gnt"] },
  { code: "web", name: "World English Bible", say: ["world english", "web bible"] },
  { code: "bbe", name: "Bible in Basic English", say: ["basic english", "bbe"] },
  { code: "bsb", name: "Berean Standard Bible", say: ["berean", "bsb"] },
  { code: "lsv", name: "Literal Standard Version", say: ["literal standard", "lsv"] },
  { code: "fbv", name: "Free Bible Version", say: ["free bible", "fbv"] },
  { code: "rsv", name: "Revised Standard Version", say: ["revised standard", "rsv"] },
];

const CODES = new Set(TRANSLATIONS.flatMap((t) => t.say.filter((x) => !x.includes(" "))));

/**
 * Lower-case, strip punctuation, and join spelled-out letters: "N.L.T." -> "nlt".
 * A single-letter word before the letters ("I N.I.V.") is kept apart when the
 * rest of the run spells a translation code.
 */
export function normalizeSpeech(text: string): string {
  const toks = text
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  const out: string[] = [];
  let i = 0;
  while (i < toks.length) {
    let j = i;
    while (j < toks.length && toks[j].length === 1 && /[a-z]/.test(toks[j])) j++;
    if (j - i >= 2) {
      const run = toks.slice(i, j);
      let k = 0;
      while (k < run.length - 1 && !CODES.has(run.slice(k).join(""))) k++;
      if (k < run.length - 1) {
        out.push(...run.slice(0, k), run.slice(k).join(""));
      } else {
        out.push(run.join(""));
      }
      i = j;
    } else {
      out.push(toks[i]);
      i++;
    }
  }
  return out.join(" ");
}

// Asking verbs only: "in the NIV it says" is commentary, not a request.
const ASK = /\b(show|read|reading|display|put|switch|change|use|give|see)\b/;
const PHRASES = TRANSLATIONS.flatMap((t) => t.say.map((say) => ({ t, say }))).sort((a, b) => b.say.length - a.say.length);

/**
 * A translation the speaker is asking for, or null. Accepts "show NLT",
 * "read it in the NIV", "let's see the Amplified", "American Standard
 * Version", "the amplified version says", "NLT please". Longer names are
 * tried first, so "New American Standard" is never taken for "American Standard".
 */
export function translationRequest(text: string): { code: string; name: string; asked: boolean } | null {
  const norm = normalizeSpeech(text);
  const words = norm.split(" ");
  for (const { t, say } of PHRASES) {
    const idx = (" " + norm + " ").indexOf(" " + say + " ");
    if (idx < 0) continue;
    const before = norm.slice(0, idx).split(" ").filter(Boolean).slice(-4).join(" ");
    const after = norm.slice(idx + say.length).trim();
    const nameOnly = words.length <= say.split(" ").length + 2;
    // Asked outright ("give me the NLT", "NLT please", "the NLT version." on
    // its own), or only named ("the King James Version says"): the caller
    // keeps a translation for good only when asked.
    const asked = ASK.test(before) || /^(?:(?:version|translation|bible) )?please\b/.test(after) || nameOnly;
    const named = /^(version|translation|bible)\b/.test(after);
    if (asked || named) return { code: t.code, name: t.name, asked };
    return null;
  }
  return null;
}

/** The loaded translation that matches a requested code, if any. */
export function findLoaded<T extends { id: string; name: string }>(code: string, loaded: T[]): T | undefined {
  const want = TRANSLATIONS.find((t) => t.code === code);
  return loaded.find((l) => {
    const id = l.id.toLowerCase();
    const name = l.name.toLowerCase();
    if (id === code) return true;
    if (!want) return false;
    if (name === want.name.toLowerCase()) return true;
    // "New American Standard" must not be taken for "American Standard"
    const clash = TRANSLATIONS.some((o) => o.code !== code && o.say[0].includes(want.say[0]) && name.includes(o.say[0]));
    return !clash && (name.includes(want.say[0]) || new RegExp("\\b" + code + "\\b").test(name));
  });
}
