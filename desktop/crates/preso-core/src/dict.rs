//! Word definitions for "what is the meaning of master?": an everyday
//! dictionary (Open English WordNet), a Bible dictionary (Easton's, 1897) and
//! the Greek and Hebrew words of Strong's Concordance whose KJV renderings
//! include the word. All three ship in `assets/dict.zip` (see
//! assets/DICTIONARIES.md) and are read on first use.

use serde::Serialize;
use std::collections::HashMap;
use std::io::Read;
use std::sync::OnceLock;

const DICT_ZIP: &[u8] = include_bytes!("../assets/dict.zip");
/// Easton's entries run to pages; the slide gets the opening, cut at a sentence.
const BIBLE_CHARS: usize = 320;
const MAX_ORIGINALS: usize = 3;
const MAX_SENSES: usize = 3;

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Sense {
    /// "noun", "verb", "adjective" or "adverb".
    pub pos: String,
    pub text: String,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Original {
    /// Strong's number: "G2962", "H113".
    pub number: String,
    pub lemma: String,
    pub translit: String,
    pub meaning: String,
    /// How the KJV renders it: "God, Lord, master, Sir".
    pub kjv: String,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Definition {
    pub word: String,
    pub senses: Vec<Sense>,
    /// The opening of Easton's entry, if it has one.
    pub bible: Option<String>,
    pub originals: Vec<Original>,
}

struct Dict {
    wordnet: HashMap<String, Vec<Sense>>,
    easton: HashMap<String, String>,
    strongs: Vec<Original>,
    /// Lower-case KJV rendering word -> (index into strongs, score).
    kjv: HashMap<String, Vec<(usize, i32)>>,
}

fn read(name: &str) -> String {
    let mut zip = match zip::ZipArchive::new(std::io::Cursor::new(DICT_ZIP)) {
        Ok(z) => z,
        Err(_) => return String::new(),
    };
    let mut s = String::new();
    if let Ok(mut f) = zip.by_name(name) {
        let _ = f.read_to_string(&mut s);
    }
    s
}

fn pos_name(p: &str) -> &'static str {
    match p {
        "n" => "noun",
        "v" => "verb",
        "a" => "adjective",
        _ => "adverb",
    }
}

fn load() -> Dict {
    let mut wordnet = HashMap::new();
    for line in read("wordnet.tsv").lines() {
        let mut parts = line.split('\t');
        let Some(w) = parts.next() else { continue };
        let senses: Vec<Sense> = parts
            .filter_map(|s| s.split_once('|'))
            .map(|(p, t)| Sense { pos: pos_name(p).to_string(), text: t.to_string() })
            .collect();
        wordnet.insert(w.to_string(), senses);
    }
    let mut easton = HashMap::new();
    for line in read("easton.tsv").lines() {
        if let Some((name, text)) = line.split_once('\t') {
            easton.entry(name.to_lowercase()).or_insert_with(|| text.to_string());
        }
    }
    let mut strongs = Vec::new();
    let mut kjv: HashMap<String, Vec<(usize, i32)>> = HashMap::new();
    for line in read("strongs.tsv").lines() {
        let f: Vec<&str> = line.split('\t').collect();
        if f.len() < 5 {
            continue;
        }
        let i = strongs.len();
        strongs.push(Original {
            number: f[0].to_string(),
            lemma: f[1].to_string(),
            translit: f[2].to_string(),
            meaning: f[3].trim().to_string(),
            kjv: f[4].trim().trim_end_matches('.').to_string(),
        });
        // Strong's gives no counts, so a common word is guessed: its own
        // definition names the word (kurios: "by implication, Master"), it
        // has many plain renderings (a word used often is rendered many
        // ways), the word comes early among them, and is a rendering by
        // itself, not part of one ("unequally yoke together with").
        // Renderings marked "[phrase]", "+" or "X" are only parts of
        // phrases; parenthesised notes are not renderings. Without this, "master" found epistates, kathegetes and
        // "(ship) master" before kurios and despotes.
        let plain = strip_notes(f[4]);
        let items: Vec<&str> = plain.split([',', ';']).map(|x| x.trim()).filter(|x| !x.is_empty()).collect();
        let phrase = |x: &str| x.starts_with("[phrase]") || x.starts_with('+') || x.starts_with('X') || x.starts_with('x');
        let main = items.iter().filter(|x| !phrase(x)).count() as i32;
        let meaning = f[3].to_lowercase();
        let mut seen = std::collections::HashSet::new();
        for (rank, item) in items.iter().enumerate() {
            if phrase(item) {
                continue;
            }
            let words: Vec<&str> = item.split(|c: char| !c.is_alphabetic()).filter(|w| w.len() > 1).collect();
            for w in &words {
                let w = w.to_lowercase();
                if seen.insert(w.clone()) {
                    let named = meaning.split(|c: char| !c.is_alphabetic()).any(|m| m == w);
                    let alone = words.len() == 1;
                    let score = (named as i32) * 10 + main.min(6) - rank.min(3) as i32 + (alone as i32) * 2;
                    kjv.entry(w).or_default().push((i, score));
                }
            }
        }
    }
    Dict { wordnet, easton, strongs, kjv }
}

fn strip_notes(s: &str) -> String {
    let mut out = String::new();
    let mut depth = 0;
    for c in s.chars() {
        match c {
            '(' | '[' => depth += 1,
            ')' | ']' => depth = (depth as i32 - 1).max(0) as usize,
            _ if depth == 0 => out.push(c),
            _ => {}
        }
    }
    out
}

fn dict() -> &'static Dict {
    static D: OnceLock<Dict> = OnceLock::new();
    D.get_or_init(load)
}

/// The forms of a spoken word to look up: itself, then without a plural or
/// possessive ending ("masters" -> "master", "riches" -> "rich").
fn forms(word: &str) -> Vec<String> {
    let w: String = word.to_lowercase().chars().filter(|c| c.is_alphabetic() || *c == '-').collect();
    let mut out = vec![w.clone()];
    for suffix in ["'s", "ies", "es", "s"] {
        if let Some(stem) = w.strip_suffix(suffix) {
            if stem.len() >= 3 {
                out.push(if suffix == "ies" { format!("{}y", stem) } else { stem.to_string() });
            }
        }
    }
    out
}

/// The opening of an Easton entry, cut at the last sentence end within BIBLE_CHARS.
fn opening(text: &str) -> String {
    if text.len() <= BIBLE_CHARS {
        return text.to_string();
    }
    let mut cut = BIBLE_CHARS;
    while !text.is_char_boundary(cut) {
        cut -= 1;
    }
    let head = &text[..cut];
    // The last sentence end outside parentheses: "(Jer. 2:5)" is not one.
    let mut depth = 0i32;
    let mut end = None;
    let b = head.as_bytes();
    for (i, &c) in b.iter().enumerate() {
        match c {
            b'(' => depth += 1,
            b')' => depth -= 1,
            b'.' if depth <= 0 && i > 60 && b.get(i + 1) == Some(&b' ') => end = Some(i),
            _ => {}
        }
    }
    match end {
        Some(i) => head[..=i].to_string(),
        None => match head.rfind(' ') {
            Some(i) => format!("{}…", head[..i].trim_end_matches([',', ';', ' '])),
            None => format!("{}…", head),
        },
    }
}

/// Is there anything to show for this word?
pub fn known(word: &str) -> bool {
    let d = dict();
    forms(word).iter().any(|f| d.wordnet.contains_key(f) || d.easton.contains_key(f) || d.kjv.contains_key(f))
}

/// Everything the three dictionaries have for `word`, or None.
pub fn define(word: &str) -> Option<Definition> {
    let d = dict();
    let fs = forms(word);
    let senses: Vec<Sense> = fs.iter().find_map(|f| d.wordnet.get(f)).map(|s| s.iter().take(MAX_SENSES).cloned().collect()).unwrap_or_default();
    let bible = fs.iter().find_map(|f| d.easton.get(f)).map(|t| opening(t));
    let mut hits: Vec<(usize, i32)> = fs.iter().find_map(|f| d.kjv.get(f)).cloned().unwrap_or_default();
    hits.sort_by_key(|&(i, score)| (-score, d.strongs[i].number.clone()));
    let originals: Vec<Original> = hits.iter().take(MAX_ORIGINALS).map(|&(i, _)| d.strongs[i].clone()).collect();
    if senses.is_empty() && bible.is_none() && originals.is_empty() {
        return None;
    }
    Some(Definition { word: fs[0].clone(), senses, bible, originals })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mammon_has_all_three() {
        let d = define("Mammon").unwrap();
        assert_eq!(d.word, "mammon");
        assert!(d.senses[0].text.contains("wealth"));
        assert!(d.bible.as_deref().unwrap().contains("riches"));
        assert_eq!(d.originals[0].number, "G3126");
    }

    #[test]
    fn master_finds_lord_and_teacher() {
        let d = define("master").unwrap();
        assert!(d.senses.iter().any(|s| s.text.contains("authority")));
        assert_eq!(d.originals.len(), MAX_ORIGINALS);
        assert!(d.originals.iter().all(|o| o.kjv.to_lowercase().contains("master")));
    }

    #[test]
    fn plurals_and_unknown_words() {
        assert!(define("idols").unwrap().bible.is_some());
        assert!(define("xqzzv").is_none());
        assert!(known("Masters"));
    }

    #[test]
    fn long_entries_are_cut_at_a_sentence() {
        let long = "This sentence is the opening of a long entry. ".repeat(4) + &"word ".repeat(100);
        let o = opening(&long);
        assert!(o.len() <= BIBLE_CHARS && o.ends_with('.'));
    }
}
