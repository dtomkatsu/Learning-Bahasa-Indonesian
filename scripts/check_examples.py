#!/usr/bin/env python3
"""Does each scene word's example sentence have only one new word in it?

Walks vocab/scenes.txt in order, assuming you know the very basics (BASICS
below) plus every scene word that came before. For each card, its example
sentence should contain no word you don't know yet except the card's own word.
Prints the ones that break that, with the unknown words, and exits non-zero if
any do. Run it after editing scenes.txt or an example sentence:

    python3 scripts/check_examples.py
"""
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_flashcards import load_decks  # noqa: E402
from _priority import load_scenes  # noqa: E402

# Already known before the scenes start: Devin's "real basics".
BASICS = set("""
saya aku kamu dia kita kami kalian mereka anda
ini itu sini situ sana ada mau ya iya nggak enggak gak tidak tak bukan
makan minum pergi datang tidur
apa siapa mana kenapa kapan berapa bagaimana
di ke dari dan atau yang untuk dengan
rumah ibu bapak mami papi pak bu air nasi orang uang ayam kopi teh
besar kecil baik enak panas dingin
sekarang besok hari pagi siang sore malam kemarin
satu dua tiga empat lima enam tujuh delapan sembilan sepuluh
terima kasih maaf halo selamat
""".split())
SUFFIXES = ("nya", "ku", "mu", "lah", "kah")


PREFIXES = ("di", "ter", "ke", "se")


def known_form(word, known):
    """Known as is, or as a known word with a suffix, a di-/ter-/ke-/se-
    prefix, -kan/-in, or doubled (kecil-kecil)."""
    if word in known:
        return True
    if "-" in word:
        a, _, b = word.partition("-")
        if a == b or b in SUFFIXES:
            return known_form(a, known)
    for suf in SUFFIXES + ("kan", "in", "an"):
        if word.endswith(suf) and len(word) - len(suf) >= 3 and known_form(word[: -len(suf)], known):
            return True
    for pre in PREFIXES:
        if word.startswith(pre) and len(word) - len(pre) >= 3 and word[len(pre):] in known:
            return True
    return False


def words(text):
    return re.findall(r"[a-z]+(?:-[a-z]+)*", text.lower())


def front_words(front):
    out = set()
    for part in front.lower().split(" / "):
        out.update(words(part))
    return out


def main():
    cards = {c["front"]: c for c in load_decks()}
    scenes = sorted(load_scenes().items(), key=lambda kv: kv[1][0])
    known = set(BASICS)
    # a merged-away form (saja, begitu, membaca...) is known with its card
    aliases = json.loads((Path(__file__).resolve().parent.parent / "vocab" / "aliases.json")
                         .read_text(encoding="utf-8"))
    alias_words = {}
    for old, kept in aliases.items():
        alias_words.setdefault(kept, set()).update(front_words(old))
    bad = 0
    for front, (rank, scene) in scenes:
        c = cards[front]
        own = front_words(front)
        ex = c.get("example", "")
        unknown = [w for w in words(ex) if not known_form(w, known | own)]
        # a name (capitalised, not first word) is not vocabulary
        names = {m.lower() for m in re.findall(r"(?<!^)(?<![.?!] )\b[A-Z][a-z]+", ex)}
        unknown = [w for w in unknown if w not in names]
        if unknown:
            bad += 1
            print(f"{rank:3} {scene:28} {front:16} {ex}   <- new: {', '.join(unknown)}")
        known |= own | alias_words.get(front, set())
    print(f"\n{len(scenes) - bad} of {len(scenes)} scene words have an example with one new word "
          f"(their own); {bad} don't.")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
