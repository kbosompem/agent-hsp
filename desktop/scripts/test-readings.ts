// Tests for src/lib/readings.ts.
//   npx esbuild scripts/test-readings.ts --bundle --platform=node --outfile=/tmp/tr.js && node /tmp/tr.js
import { addToList, continuesList, nextInList, nextReadingCommand } from "../src/lib/readings";

let failed = 0;
function check(name: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log((ok ? "ok   " : "FAIL ") + name + (ok ? "" : `  got ${JSON.stringify(got)} want ${JSON.stringify(want)}`));
}

const ref = (book: number, chapter: number, verse: number, end_verse: number | null = null) => ({ book, chapter, verse, end_verse });
const n = (label: string, r: ReturnType<typeof ref>, at: number) => ({ label, reference: r, at });

const john316 = n("John 3:16", ref(43, 3, 16), 0);
check("list: two books in a row", continuesList(john316, n("Romans 10:9", ref(45, 10, 9), 3000), false), true);
check("list: too late", continuesList(john316, n("Romans 10:9", ref(45, 10, 9), 20000), false), false);
check("list: he read the first in between", continuesList(john316, n("Romans 10:9", ref(45, 10, 9), 3000), true), false);
check("not a list: correction to another book, same numbers", continuesList(n("John 18:21", ref(43, 18, 21), 0), n("1 Kings 18:21", ref(11, 18, 21), 4000), false), false);
check("not a list: the next verse", continuesList(john316, n("John 3:17", ref(43, 3, 17), 2000), false), false);
check("not a list: verse 16 to 18 then 19", continuesList(n("John 3:16-18", ref(43, 3, 16, 18), 0), n("John 3:19", ref(43, 3, 19), 2000), false), false);
check("list: same chapter, far verse", continuesList(john316, n("John 3:36", ref(43, 3, 36), 2000), false), true);
check("not a list: the same label", continuesList(john316, n("John 3:16", ref(43, 3, 16), 2000), false), false);
check("add keeps order, no repeats", addToList(["A", "B"], ["B", "C", "A", "D"]), ["A", "B", "C", "D"]);
check("next scripture", nextReadingCommand("Okay, next scripture."), true);
check("next passage", nextReadingCommand("let's go to the next passage"), true);
check("next verse is not next scripture", nextReadingCommand("next verse"), false);
check("next after the one on screen", nextInList(["A", "B", "C"], "A", new Set(["A"])), "B");
check("none after the last", nextInList(["A", "B", "C"], "C", new Set(["A", "B", "C"])), null);
check("first not shown when none on screen", nextInList(["A", "B", "C"], null, new Set(["A"])), "B");

console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
