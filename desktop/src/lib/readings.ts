// A list of readings the preacher names in a row ("John 3:16, Romans 10:9
// and Ephesians 2:8"): the first goes up, the rest wait on the Live page,
// and any one can go up when he names it again, starts reading it, says
// "next scripture", or the operator clicks it. Pure, so it can be tested
// (scripts/test-readings.ts).

import type { Ref } from "./verses";

/** References this close together, the first not yet read from, are a list. */
export const LIST_GAP_MS = 8000;
/** A new list after this long replaces the old one instead of adding to it,
 *  and a list nobody used for this long is cleared. */
export const LIST_STALE_MS = 5 * 60 * 1000;

/** A reference as it was named: when, and in which speech segment. */
export type Named = { label: string; reference: Ref | null; at: number; seg: number };

/** What was said around the new reference. */
export type Heard = {
  /** He read from the first one since it went up. */
  readSince: boolean;
  /** Words in the new reference's line, other than references themselves. */
  otherWords: number;
  /** The line corrects itself: "sorry", "I mean", "rather". */
  correction: boolean;
};

/** Words that leave a line a bare reference: "and", "turn to", "verse". */
export const LIST_MAX_OTHER_WORDS = 6;
const CORRECTION = /\b(?:sorry|i mean|rather|correction|my bad|not that|no no|actually|no wait|instead)\b/i;

/** Does the line correct itself? */
export function isCorrection(text: string): boolean {
  return CORRECTION.test(text);
}

/**
 * Is `next` another reading in a list started by `prev`, rather than a move
 * or a correction? A list is named in one breath ("John 3:16, Romans 10:9
 * and Ephesians 2:8"), or in the next sentence when that sentence is little
 * more than the reference. Not when it comes too late, when he has read
 * from `prev` since it went up, when the line corrects itself ("Romans 6:5,
 * I mean 8:5"), when it is the same verse in another book (John 18:21 then
 * 1 Kings 18:21, 2026-12-13), or when it follows on in the same chapter
 * (verse 16 then verse 17 is reading on).
 */
export function continuesList(prev: Named, next: Named, heard: Heard): boolean {
  if (next.label === prev.label || heard.readSince || heard.correction) return false;
  if (next.at - prev.at > LIST_GAP_MS || next.at < prev.at) return false;
  const sameBreath = next.seg === prev.seg;
  const nextBreath = next.seg === prev.seg + 1 && heard.otherWords <= LIST_MAX_OTHER_WORDS;
  if (!sameBreath && !nextBreath) return false;
  const a = prev.reference;
  const b = next.reference;
  if (!a || !b || a.verse == null || b.verse == null) return false;
  if (a.book !== b.book && a.chapter === b.chapter && a.verse === b.verse) return false;
  // The same book is a correction or a move within it ("John 13:16" heard
  // for John 3:16, "actually start at verse 14"): the newer one goes up.
  if (a.book === b.book) return false;
  return true;
}

/** The list after adding `labels` (in order), without repeats. */
export function addToList(list: string[], labels: string[]): string[] {
  const out = list.slice();
  for (const l of labels) if (!out.includes(l)) out.push(l);
  return out;
}

/** "Next scripture", "next passage", "next reference", "next reading", "next text". */
export function nextReadingCommand(text: string): boolean {
  const norm = text.toLowerCase().replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim();
  return /\bnext (?:scripture|passage|reference|reading|text|one on the list)\b/.test(norm);
}

/** The list item after the one on screen, or the first not shown yet. */
export function nextInList(list: string[], onScreen: string | null, shown: Set<string>): string | null {
  const at = onScreen ? list.indexOf(onScreen) : -1;
  if (at >= 0) return at + 1 < list.length ? list[at + 1] : null;
  return list.find((l) => !shown.has(l)) ?? null;
}
