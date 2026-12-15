// A list of readings the preacher names in a row ("John 3:16, Romans 10:9
// and Ephesians 2:8"): the first goes up, the rest wait on the Live page,
// and any one can go up when he names it again, starts reading it, says
// "next scripture", or the operator clicks it. Pure, so it can be tested
// (scripts/test-readings.ts).

import type { Ref } from "./verses";

/** References this close together, the first not yet read from, are a list. */
export const LIST_GAP_MS = 8000;
/** A new list after this long replaces the old one instead of adding to it. */
export const LIST_STALE_MS = 5 * 60 * 1000;

export type Named = { label: string; reference: Ref | null; at: number };

/**
 * Is `next` another reading in a list started by `prev`, rather than a move
 * or a correction? Not when it comes too late, when he has read from `prev`
 * since it went up, when it is the same verse in another book (a
 * correction: John 18:21 then 1 Kings 18:21, 2026-12-13), or when it follows
 * on in the same chapter (verse 16 then verse 17 is reading on).
 */
export function continuesList(prev: Named, next: Named, readSince: boolean): boolean {
  if (next.label === prev.label || readSince) return false;
  if (next.at - prev.at > LIST_GAP_MS || next.at < prev.at) return false;
  const a = prev.reference;
  const b = next.reference;
  if (!a || !b || a.verse == null || b.verse == null) return false;
  if (a.book !== b.book && a.chapter === b.chapter && a.verse === b.verse) return false;
  if (a.book === b.book && a.chapter === b.chapter) {
    const end = a.end_verse ?? a.verse;
    if (b.verse > end && b.verse <= end + 3) return false;
  }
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
