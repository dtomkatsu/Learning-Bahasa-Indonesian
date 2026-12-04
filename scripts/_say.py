"""Say it: English sentence in, Indonesian sentence out.

Flashcards and the quiz check that you *recognise* a word. This checks that
you can *say* something with it: Study shows a scene card's English example
("I'll eat first, then sleep."), you say or type the Indonesian, and the page
compares your words with the model sentence (Saya makan dulu, terus tidur.).

Built from the scene cards only (vocab/scenes.txt), because those example
sentences are written to use nothing but the basics and earlier scene words
(scripts/check_examples.py). Each say-it item waits until its own word is
learned (`after` = the word, the same hold-back rule as vocab/synonyms.txt),
so by the time it comes up you know every word in it.

Comparing is lenient where Indonesian is: spoken and formal forms count as the
same word (nggak = tidak, aja = saja, udah = sudah), so do the same-meaning
groups in vocab/synonyms.txt (terus = lalu), and a recogniser's digits count as
the number words. It only *suggests* a rating; you still pick one.
"""
import json
from pathlib import Path

from _priority import SYNONYMS_PATH, _lines

ROOT = Path(__file__).resolve().parent.parent
SAY_RANK_OFFSET = 200000

# Spoken and written forms of one word, beyond what aliases.json and
# synonyms.txt already say. First is the canonical form.
SPOKEN_FORMS = [
    "tidak nggak enggak gak ga ngga tak",
    "sudah udah dah",
    "saja aja",
    "begitu gitu",
    "begini gini",
    "mengerti ngerti",
    "memang emang",
    "bagaimana gimana",
    "sekarang skrg",
    "tahu tau",
    "nanti entar ntar",
    "mau mo",
    "saya aku",
    "kamu kau",
    "ya iya iyah",
]


def say_equivalents():
    """word (or phrase) -> canonical word, lowercase. Phrases are matched
    before splitting into words, longest first, by the page."""
    eq = {}

    def group(words):
        words = [w.strip().lower() for w in words if w.strip()]
        if not words:
            return
        canon = eq.get(words[0], words[0])
        for w in words:
            eq.setdefault(w, canon)

    for line in SPOKEN_FORMS:
        group(line.split())
    for line in _lines(SYNONYMS_PATH):
        parts = []
        for member in line.split("|"):
            parts.extend(member.split(" / "))
        group(parts)
    aliases = json.loads((ROOT / "vocab" / "aliases.json").read_text(encoding="utf-8"))
    for old, kept in aliases.items():
        group(kept.split(" / ")[:1] + old.split(" / "))
    # "kata" (to say) is in the bilang group, but it's also the noun "word";
    # leave the common nouns out of equivalence.
    for w in ("kata",):
        eq.pop(w, None)
    return {k: v for k, v in eq.items() if k != v}


def build_say_items(flash_cards):
    items = []
    for c in flash_cards:
        if "rank" not in c or not c.get("example") or not c.get("exampleEn"):
            continue
        items.append({
            "id": f"say::{c['front']}",
            "kind": "say",
            "term": c["front"],
            "prompt": c["exampleEn"],
            "answer": c["example"],
            "sentenceHtml": c.get("exampleHtml", c["example"]),
            **({"sentenceSrc": c["exampleSrc"]} if c.get("exampleSrc") else {}),
            "tags": c["tags"],
            "rank": SAY_RANK_OFFSET + c["rank"],
            "after": c["front"],
        })
    return items


SAY_JS = r"""
// ---- Say it: compare what you said with the model sentence ----------------
// SAY_EQUIV maps a spoken/formal/same-meaning form to one canonical word
// (built from scripts/_say.py: aliases.json, synonyms.txt, spoken forms).
const SAY_EQUIV = __SAY_EQUIV__;
const SAY_NUM = ['nol', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh',
  'delapan', 'sembilan', 'sepuluh'];
const SAY_PHRASES = Object.keys(SAY_EQUIV).filter(k => k.includes(' '))
  .sort((a, b) => b.length - a.length);

// Lowercase words, punctuation gone, digits 0-10 spelled out, every form
// mapped to its canonical word. Multi-word forms ("habis itu") first.
function sayWords(s) {
  let t = ' ' + String(s || '').toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/\d+/g, d => ' ' + (SAY_NUM[Number(d)] || d) + ' ')
    .replace(/[^a-z0-9\- ]+/g, ' ')
    .replace(/\s+/g, ' ').trim() + ' ';
  SAY_PHRASES.forEach(p => {
    t = t.split(' ' + p + ' ').join(' ' + SAY_EQUIV[p] + ' ');
  });
  return t.trim().split(' ').filter(Boolean).map(w => SAY_EQUIV[w] || w);
}

// Word-level diff of your answer against the model (longest common
// subsequence). Returns the model's words marked ok/missing, the words you
// said that aren't in it, and a suggested grade: 3 (Good) for a match, 2
// (Hard) for one word off, 1 (Again) for more.
function sayCompare(said, model) {
  const a = sayWords(said), b = sayWords(model);
  const n = a.length, m = b.length;
  const L = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const modelMarks = [], extra = [];
  let i = 0, j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) { modelMarks.push({ w: b[j], ok: true }); i++; j++; }
    else if (j < m && (i >= n || L[i][j + 1] >= L[i + 1][j])) { modelMarks.push({ w: b[j], ok: false }); j++; }
    else { extra.push(a[i]); i++; }
  }
  const missing = modelMarks.filter(x => !x.ok).length;
  const off = Math.max(missing, extra.length);
  return { modelMarks, extra, missing, off, grade: off === 0 ? 3 : off === 1 ? 2 : 1 };
}

// The hands-free drill (voice.html) hears Indonesian with no tap, so one
// utterance has to be told apart: an attempt at the sentence, "I don't know",
// or a control word. Control words only count as the whole utterance ("ulang",
// not "saya ulang"), in Indonesian or English, because the recognizer is set
// to Indonesian and the sentences themselves use words like kembali.
const SAY_CONTROL = [
  ['dontknow', ['tidak tahu', 'saya tidak tahu', 'lupa', 'saya lupa', 'entah', 'tidak ingat',
    'don t know', 'dont know', 'i don t know', 'i dont know', 'no idea']],
  ['override-right', ['actually right', 'that was right', 'mark it right', 'tadi benar', 'sebenarnya benar']],
  ['override-wrong', ['actually wrong', 'that was wrong', 'mark it wrong', 'tadi salah', 'sebenarnya salah']],
  ['stop', ['stop', 'pause', 'stop listening', 'berhenti']],
  ['undo', ['go back', 'back', 'undo', 'kembali', 'mundur']],
  ['repeat', ['repeat', 'ulang', 'ulangi', 'sekali lagi', 'say it again', 'apa', 'pardon', 'sorry']],
  ['skip', ['skip', 'next', 'lewat', 'lewati', 'lanjut']],
];
// Returns {kind:'silent'} | {kind:'command', cmd} | {kind:'grade', grade:1}
// | {kind:'compared', said, ...sayCompare}. Of several recognizer guesses,
// the one closest to the model is the one compared.
function sayClassify(alts, model) {
  alts = (alts || []).map(a => String(a || '').trim()).filter(Boolean);
  if (!alts.length) return { kind: 'silent' };
  const modelKey = sayWords(model).join(' ');
  const flat = s => String(s).toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  for (const a of alts) {
    if (sayWords(a).join(' ') === modelKey) break;     // said the sentence itself
    const keys = [flat(a), sayWords(a).join(' ')];
    for (const [cmd, phrases] of SAY_CONTROL) {
      if (!phrases.some(p => keys.includes(p))) continue;
      return cmd === 'dontknow' ? { kind: 'grade', grade: 1 } : { kind: 'command', cmd };
    }
  }
  let best = null;
  for (const a of alts) {
    const r = sayCompare(a, model);
    if (!best || r.off < best.off) best = Object.assign({ kind: 'compared', said: a }, r);
  }
  return best;
}
"""


def say_js():
    return SAY_JS.replace("__SAY_EQUIV__", json.dumps(say_equivalents(), ensure_ascii=False))
