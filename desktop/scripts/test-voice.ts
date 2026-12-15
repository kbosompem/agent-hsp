// Tests for src/lib/voice.ts.
//   npx esbuild scripts/test-voice.ts --bundle --platform=node --outfile=/tmp/tv.js && node /tmp/tv.js
import { calledOut, calledVerses, dictionaryQuery, spelledWord, contentWords, findLoaded, hasReferenceWords, namesReference, nextCommand, opensWithNext, normalizeSpeech, readPast, readingOverlap, translationRequest } from "../src/lib/voice";

let failed = 0;
function check(name: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log((ok ? "ok   " : "FAIL ") + name + (ok ? "" : `  got ${JSON.stringify(got)} want ${JSON.stringify(want)}`));
}

const M5 = [
  "And seeing the multitudes, he went up into a mountain: and when he was set, his disciples came unto him:",
  "And he opened his mouth, and taught them, saying,",
  "Blessed are the poor in spirit: for theirs is the kingdom of heaven.",
  "Blessed are they that mourn: for they shall be comforted.",
  "Blessed are the meek: for they shall inherit the earth.",
];
const heard = (s: string) => contentWords(s);

// reading in KJV
check("not yet: verse 1 half read", readPast(heard("and seeing the multitudes he went up into a mountain"), M5[0], M5[1]), false);
check("not yet: beatitude 4 opening", readPast(heard("blessed are they that mourn"), M5[3], M5[4]), false);
check("not yet: started verse 1", readPast(heard("and seeing the multitudes he went up"), M5[0], M5[1]), false);
check("done: read verse 1", readPast(heard("and seeing the multitudes he went up into a mountain and when he was set his disciples came unto him"), M5[0], M5[1]), true);
check("done: started verse 2", readPast(heard("he opened his mouth and taught them"), M5[0], M5[1]), true);
check("beatitude 3 not done by 'blessed are'", readPast(heard("blessed are the poor"), M5[2], M5[3]), false);
check("beatitude 3 done", readPast(heard("blessed are the poor in spirit for theirs is the kingdom of heaven"), M5[2], M5[3]), true);
check("beatitude 3 -> next by 'they that mourn'", readPast(heard("blessed are those who mourn"), M5[2], M5[3]), true);
// reading from a modern translation while KJV is on screen
check("NIV reading of 5:5", readPast(heard("blessed are the meek for they will inherit the earth"), M5[4], null), true);
// Known limit: a heavy rewording shares too few words ("crowds"/"multitudes",
// "sat down"/"was set"). The app waits; the operator presses Space or the
// preacher says "next verse".
check("NIV reading of 5:1 (known limit: waits)", readPast(heard("now when jesus saw the crowds he went up on a mountainside and sat down his disciples came to him"), M5[0], M5[1]), false);
// talking about the verse is not reading it
check("comment is not reading", readPast(heard("you see the meek are people who are gentle"), M5[4], null), false);

// translation requests
check("show nlt", translationRequest("Show NLT."), { code: "nlt", name: "New Living Translation", asked: true });
check("N.L.T.", translationRequest("Can we see it in the N.L.T.?"), { code: "nlt", name: "New Living Translation", asked: true });
check("american standard version", translationRequest("American Standard Version."), { code: "asv", name: "American Standard Version", asked: true });
check("new american standard", translationRequest("let's read the New American Standard"), { code: "nasb", name: "New American Standard Bible", asked: true });
check("amplified", translationRequest("The amplified version says"), { code: "amp", name: "Amplified Bible", asked: false });
check("amplified alone", translationRequest("Amplified."), { code: "amp", name: "Amplified Bible", asked: true });
check("read it in the niv", translationRequest("read it in the NIV please"), { code: "niv", name: "New International Version", asked: true });
check("king james mention in passing", translationRequest("when King James commissioned the translators in sixteen eleven they met at Hampton Court"), null);
check("message is not The Message", translationRequest("the message of the cross is foolishness"), null);
check("message bible", translationRequest("show it in the Message Bible"), { code: "msg", name: "The Message", asked: true });

check("in the niv it says is commentary", translationRequest("In the NIV it says that he went up"), null);
check("from the king james commentary", translationRequest("from the King James we learn that"), null);
check("amp it up", translationRequest("let's amp it up church"), null);
check("let's N.L.T.", translationRequest("let's see the N.L.T."), { code: "nlt", name: "New Living Translation", asked: true });
check("I N.I.V.", translationRequest("can I see the N.I.V. please"), { code: "niv", name: "New International Version", asked: true });
check("nirv not niv", translationRequest("show the new international reader's version"), { code: "nirv", name: "New International Reader's Version", asked: true });
check("new king james not king james", translationRequest("read it in the new king james"), { code: "nkjv", name: "New King James Version", asked: true });
check("loved vs love", readPast(heard("for god so love the world that he gave his only begotten son"), "For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.", null), false);
check("loved vs love, finished", readPast(heard("for god so love the world he gave his only son whoever believes in him shall not perish but have eternal life"), "For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.", null), true);

// James 3:3 being read must not look like a new quote (it matched 1 Cor 12:23)
const J3_3 = "Behold, we put bits in the horses' mouths, that they may obey us; and we turn about their whole body.";
check("reading James 3:3 overlaps it", readingOverlap("That they may obey us and we turn about their whole body.", J3_3) >= 0.3, true);
check("a new thought does not", readingOverlap("God has a plan for every member of this church family", J3_3) < 0.3, true);
check("go back with a reference is not navigation", hasReferenceWords(normalizeSpeech("Now go back to James chapter 3 verse 3.")), true);
check("plain go back is navigation", hasReferenceWords(normalizeSpeech("Okay go back")), false);
check("next verse is navigation", hasReferenceWords(normalizeSpeech("next verse please")), false);
check("the next verse 4 is a reference", hasReferenceWords(normalizeSpeech("the next verse, verse 4")), true);

const loaded = [
  { id: "kjv", name: "King James Version" },
  { id: "asv", name: "American Standard Version (1901)" },
  { id: "nasb95", name: "New American Standard Bible 1995" },
  { id: "imported", name: "New Living Translation" },
];
check("find asv not nasb", findLoaded("asv", loaded)?.id, "asv");
check("find nasb by name", findLoaded("nasb", loaded)?.id, "nasb95");
check("find nlt by name", findLoaded("nlt", loaded)?.id, "imported");
check("amp not loaded", findLoaded("amp", loaded), undefined);

// moving on (2026-12-13, 2 Kings 5 read for him)
check("next: keep going", nextCommand("Keep going."), true);
check("next: keep going then the reading with a number", nextCommand("Keep going yes and he said he would like 75 pounds of silver"), true);
check("next: the next verse at the end", nextCommand("Let's do it quickly, quickly, quickly. The next verse."), true);
check("next: go to the next one", nextCommand("Okay, so go to the next one, I want to go."), true);
check("next: next please", nextCommand("Okay, next please."), true);
check("next: bare next", nextCommand("Next."), true);
check("next: next verse mid-sentence is talk", nextCommand("If you read the next verse take my yoke for my yoke is easy"), false);
check("next: keep going mid-sentence is talk", nextCommand("You have to keep going in life even when it is hard"), false);
check("next: next level is talk", nextCommand("From one level to the next level in the name of Jesus"), false);
check("next: next point is talk", nextCommand("Next point, you cannot serve money"), false);
check("pounds are no reference", namesReference(normalizeSpeech("keep going yes he said 75 pounds of silver")), false);
check("next verse, verse 4 is a reference", namesReference(normalizeSpeech("the next verse, verse 4")), true);
check("called: go to 11", calledVerses("Okay, go to 11."), [11]);
check("called: 11, 10, I said 12 sorry", calledVerses("Go to 11. 10? I don't know. I said 12, sorry."), [11, 10, 12]);
check("called: 18 15 no 16 sorry", calledVerses("18, 15, no, 16, sorry."), [18, 15, 16]);
check("called: 18 19 20", calledVerses("Keep going, 18, 19, 20."), [18, 19, 20]);
check("called: twenty one", calledVerses("Twenty one."), [21]);
check("called: eighteen nineteen twenty", calledVerses("eighteen nineteen twenty"), [18, 19, 20]);
check("called: money is not a verse", calledVerses("Pay 2,000, you'll get 50,000."), []);
check("called: dollars are not a verse", calledVerses("Twenty thousand dollars a month"), []);
check("called: point number two is not a verse", calledVerses("Okay, number two."), []);

check("partial: keep going and more", opensWithNext("Keep going yes and he said"), true);
check("partial: keep going, then more", opensWithNext("Keep going. Yes"), true);
check("partial: only keep going so far", opensWithNext("Keep going"), false);
check("partial: next point", opensWithNext("Next point you cannot"), false);
check("partial: talk", opensWithNext("If you read the next verse take my"), false);

// dictionary questions (2026-12-13)
check("dict: meaning of master", dictionaryQuery("Okay, what is the meaning of master?"), "master");
check("dict: meaning of a master", dictionaryQuery("So what is the meaning of a master? Somebody who rules over you."), "master");
check("dict: spelled", dictionaryQuery("No, M-A-M-M-O-N. Find it in the dictionary."), "mammon");
check("dict: spelled with spaces", spelledWord("no m a m m o n find it"), "mammon");
check("dict: what is an idol is preaching", dictionaryQuery("Sometimes what is an idol?"), null);
check("dict: what does the word mean", dictionaryQuery("What does the word covetousness mean?"), "covetousness");
check("dict: dictionary alone", dictionaryQuery("Find it in the dictionary."), "");
check("dict: what is a man profited is no question about a word", dictionaryQuery("For what is a man profited if he gain the whole world"), null);
check("dict: who is your master is rhetorical", dictionaryQuery("Who is your master?"), null);
check("dict: NLT is no spelling", spelledWord("give me the N.L.T. please"), null);
check("dict: the meaning of life", dictionaryQuery("what is the meaning of life"), null);

// review findings (2026-12-15)
check("partial: next one is Romans waits", opensWithNext("Next one is Romans"), false);
check("partial: keep going to chapter waits", opensWithNext("Keep going to chapter"), false);
check("partial: keep going so Naaman", opensWithNext("Keep going so Naaman was"), true);
check("called: counting is not a call", calledOut("He dipped. One, two, three, four, five, six, seven.").nums, []);
check("called: bare ten is not explicit", calledOut("So, ten.").explicit, false);
check("called: go to 11 is explicit", calledOut("go to 11").explicit, true);
check("called: 12 sorry is explicit", calledOut("I said 12, sorry.").explicit, true);
check("called: 18 19 20 still a call", calledOut("Keep going, 18, 19, 20.").nums, [18, 19, 20]);
check("dict: what does Paul mean", dictionaryQuery("What does Paul mean here?"), null);
check("dict: so what is a Christian", dictionaryQuery("So what is a Christian?"), null);
check("dict: meaning of Christmas is a name", dictionaryQuery("What is the meaning of Christmas?"), null);
check("dict: Meaning at sentence start is fine", dictionaryQuery("Master. What is the meaning of master?"), "master");
check("translation named in passing is not asked", translationRequest("The King James Version says thou shalt not")?.asked, false);
check("translation asked", translationRequest("Okay, give me the NLT quickly.")?.asked, true);
check("version please is asked", translationRequest("Okay, King James version please.")?.asked, true);
check("translation name alone is asked", translationRequest("The NLT version.")?.asked, true);

console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
