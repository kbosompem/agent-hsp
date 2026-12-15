# Bundled dictionaries

`dict.zip` holds the definitions shown when the preacher asks what a word means ("what is the meaning of master?", "Mammon, M-A-M-M-O-N, find it in the dictionary"). It is built by `scripts/dict/build.py`. This file is the attribution the licences ask for.

| File | Work | Licence | Source |
|------|------|---------|--------|
| `wordnet.tsv` | Open English WordNet, 2026 edition: up to four senses of each single word | Creative Commons Attribution 4.0 (CC BY 4.0). Derived from Princeton WordNet 3.0, © 2006 Princeton University, under the WordNet licence | https://github.com/globalwordnet/english-wordnet, https://en-word.net |
| `easton.tsv` | Easton's Bible Dictionary, third edition (1897), by Matthew George Easton | The text is in the public domain. The structured dataset it was taken from is CC BY 4.0 | https://github.com/neuu-org/bible-dictionary-dataset (from the Christian Classics Ethereal Library's ThML edition) |
| `strongs.tsv` | The Greek and Hebrew dictionaries of Strong's Exhaustive Concordance (1890), by James Strong | The text is in the public domain. The JSON edition is © 2009 Open Scriptures, CC BY-SA, from Ulrik Petersen's XML edition | https://github.com/openscriptures/strongs |

Licence text: https://creativecommons.org/licenses/by/4.0/ and https://creativecommons.org/licenses/by-sa/4.0/. WordNet licence: https://wordnet.princeton.edu/license-and-commercial-use

## Changes made

The words of each definition are unchanged. The build keeps only what a slide needs: WordNet's first definition of each sense (at most three per part of speech, four in all) for words written with letters, hyphens and apostrophes; Easton's entry text, with Smith's and other merged dictionaries left out; Strong's lemma, transliteration, definition and KJV renderings, with derivations left out. Whitespace is collapsed.
