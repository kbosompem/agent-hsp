// Tests for src/lib/readings.ts.
//   npx esbuild scripts/test-readings.ts --bundle --platform=node --outfile=/tmp/tr.js && node /tmp/tr.js
import { addToList, continuesList, isCorrection, nextInList, nextReadingCommand } from "../src/lib/readings";

let failed = 0;
function check(name: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log((ok ? "ok   " : "FAIL ") + name + (ok ? "" : `  got ${JSON.stringify(got)} want ${JSON.stringify(want)}`));
}

const ref = (book: number, chapter: number, verse: number, end_verse: number | null = null) => ({ book, chapter, verse, end_verse });
const n = (label: string, r: ReturnType<typeof ref>, at: number, seg = 1) => ({ label, reference: r, at, seg });
const quiet = { readSince: false, otherWords: 0, correction: false };

const john316 = n("John 3:16", ref(43, 3, 16), 0);
check("list: two books in one breath", continuesList(john316, n("Romans 10:9", ref(45, 10, 9), 3000), quiet), true);
check("list: next sentence that is only the reference", continuesList(john316, n("Romans 10:9", ref(45, 10, 9), 3000, 2), { ...quiet, otherWords: 2 }), true);
check("not a list: next sentence with talk", continuesList(john316, n("Romans 10:9", ref(45, 10, 9), 3000, 2), { ...quiet, otherWords: 9 }), false);
check("not a list: a later sentence", continuesList(john316, n("Romans 10:9", ref(45, 10, 9), 3000, 3), quiet), false);
check("not a list: too late", continuesList(john316, n("Romans 10:9", ref(45, 10, 9), 20000), quiet), false);
check("not a list: he read the first in between", continuesList(john316, n("Romans 10:9", ref(45, 10, 9), 3000), { ...quiet, readSince: true }), false);
check("not a list: I mean", continuesList(n("Romans 6:5", ref(45, 6, 5), 0), n("Romans 8:5", ref(45, 8, 5), 2000), { ...quiet, correction: true }), false);
check("correction words", [isCorrection("Romans 6 5, I mean 8 5"), isCorrection("sorry, verse 12"), isCorrection("Romans 10 9 and Ephesians 2 8")], [true, true, false]);
check("not a list: correction to another book, same numbers", continuesList(n("John 18:21", ref(43, 18, 21), 0), n("1 Kings 18:21", ref(11, 18, 21), 4000), quiet), false);
check("not a list: the next verse", continuesList(john316, n("John 3:17", ref(43, 3, 17), 2000), quiet), false);
check("not a list: verse 16 to 18 then 19", continuesList(n("John 3:16-18", ref(43, 3, 16, 18), 0), n("John 3:19", ref(43, 3, 19), 2000), quiet), false);
check("not a list: same book, misheard chapter", continuesList(n("John 13:16", ref(43, 13, 16), 0), n("John 3:16", ref(43, 3, 16), 1000), quiet), false);
check("not a list: same chapter, another verse", continuesList(john316, n("John 3:14", ref(43, 3, 14), 2000), quiet), false);
check("correction: actually", isCorrection("John 3 16, actually let's start at verse 14"), true);
check("not a list: the same label", continuesList(john316, n("John 3:16", ref(43, 3, 16), 2000), quiet), false);
check("add keeps order, no repeats", addToList(["A", "B"], ["B", "C", "A", "D"]), ["A", "B", "C", "D"]);
check("next scripture", nextReadingCommand("Okay, next scripture."), true);
check("next passage", nextReadingCommand("let's go to the next passage"), true);
check("next verse is not next scripture", nextReadingCommand("next verse"), false);
check("next after the one on screen", nextInList(["A", "B", "C"], "A", new Set(["A"])), "B");
check("none after the last", nextInList(["A", "B", "C"], "C", new Set(["A", "B", "C"])), null);
check("first not shown when none on screen", nextInList(["A", "B", "C"], null, new Set(["A"])), "B");

console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
