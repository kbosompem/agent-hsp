#!/usr/bin/env python3
"""Build desktop/crates/preso-core/assets/dict.zip: the word definitions shown
when the preacher asks what a word means. See assets/DICTIONARIES.md.

    python3 scripts/dict/build.py            # downloads into a temp folder

Needs curl, unzip, zip and the GitHub CLI (gh) for the WordNet release.
Three tab-separated files go into the zip:
  wordnet.tsv  word, then up to 4 "pos|definition" (Open English WordNet)
  easton.tsv   headword, definition (Easton's Bible Dictionary, 1897)
  strongs.tsv  number, lemma, transliteration, definition, KJV renderings
"""
import glob
import json
import os
import re
import subprocess
import sys
import tempfile

OEWN = "2026-edition"
OUT = os.path.join(os.path.dirname(__file__), "../../desktop/crates/preso-core/assets/dict.zip")
STRONGS = "https://raw.githubusercontent.com/openscriptures/strongs/master/{0}/strongs-{0}-dictionary.js"
EASTON = "https://raw.githubusercontent.com/neuu-org/bible-dictionary-dataset/main/data/02_sources/easton/{}.json"


def run(*cmd, cwd):
    subprocess.run(cmd, cwd=cwd, check=True)


def clean(s):
    return re.sub(r"\s+", " ", s or "").strip().replace("\t", " ")


def wordnet(tmp):
    run("gh", "release", "download", OEWN, "-R", "globalwordnet/english-wordnet", "-p", "english-wordnet-*-json.zip", "--clobber", cwd=tmp)
    zips = [z for z in glob.glob(os.path.join(tmp, "english-wordnet-*-json.zip")) if "-plus-" not in z]
    run("unzip", "-o", "-q", zips[0], "-d", "oewn", cwd=tmp)
    files = glob.glob(os.path.join(tmp, "oewn", "**", "*.json"), recursive=True)
    syn = {}
    for f in files:
        if re.match(r"(noun|verb|adj|adv)\.", os.path.basename(f)):
            for k, v in json.load(open(f)).items():
                syn[k] = v["definition"][0]
    out = {}
    for f in sorted(x for x in files if os.path.basename(x).startswith("entries-")):
        for w, poss in json.load(open(f)).items():
            if not re.fullmatch(r"[a-z][a-z'-]*", w):
                continue
            senses = []
            for pos in "nvasr":
                for s in poss.get(pos, {}).get("sense", [])[:3]:
                    d = syn.get(s["synset"])
                    if d:
                        senses.append(("a" if pos == "s" else pos) + "|" + clean(d))
            if senses:
                out[w] = senses[:4]
    return [w + "\t" + "\t".join(s) for w, s in sorted(out.items())]


def strongs(tmp):
    rows = []
    for lang in ("greek", "hebrew"):
        path = os.path.join(tmp, lang + ".js")
        run("curl", "-sSLf", "-o", path, STRONGS.format(lang), cwd=tmp)
        s = open(path, encoding="utf-8").read()
        d = json.loads(s[s.index("{") : s.rindex("}") + 1])
        for k, v in d.items():
            rows.append("\t".join([k, clean(v.get("lemma")), clean(v.get("translit") or v.get("xlit")), clean(v.get("strongs_def")), clean(v.get("kjv_def"))]))
    return sorted(rows)


def easton(tmp):
    rows = []
    for letter in "abcdefghijklmnopqrstuvwyz":
        path = os.path.join(tmp, "easton-" + letter + ".json")
        run("curl", "-sSLf", "-o", path, EASTON.format(letter), cwd=tmp)
        for v in json.load(open(path)).values():
            t = clean(" ".join(d["text"] for d in v["definitions"] if d.get("source", "EAS") == "EAS"))
            if t:
                rows.append(clean(v["name"]) + "\t" + t)
    return rows


def main():
    with tempfile.TemporaryDirectory() as tmp:
        for name, rows in (("wordnet.tsv", wordnet(tmp)), ("easton.tsv", easton(tmp)), ("strongs.tsv", strongs(tmp))):
            open(os.path.join(tmp, name), "w", encoding="utf-8").write("\n".join(rows) + "\n")
            print(name, len(rows), file=sys.stderr)
        out = os.path.abspath(OUT)
        if os.path.exists(out):
            os.remove(out)
        run("zip", "-9", "-q", out, "wordnet.tsv", "easton.tsv", "strongs.tsv", cwd=tmp)
        print(out, os.path.getsize(out), file=sys.stderr)


if __name__ == "__main__":
    main()
