"""Which words to learn first.

vocab/priority.txt lists card fronts, most useful first: the words you'd say
every single day (to give, to receive, to want, yes/no, I/you, here/there...).
Each listed card gets `rank` = its position. srsQueueOrder (in _srs_js.py)
introduces new cards in rank order, ahead of every unranked card, which keep
the old fixed hash order after them.

Quiz items for a word (Fill the blank, Word mode) get QUIZ_RANK_OFFSET + rank,
so Study introduces the core words as flashcards first, then drills those same
core words in sentences, and only then moves on to the rest of the deck.

Lines are exact fronts as written in vocab/*.tsv; blank lines and lines
starting with # are ignored. An unknown front is an error, so a typo can't
silently drop a word out of the core.
"""
from pathlib import Path

PRIORITY_PATH = Path(__file__).resolve().parent.parent / "vocab" / "priority.txt"
QUIZ_RANK_OFFSET = 100000


def load_priority(known_fronts=None):
    if not PRIORITY_PATH.exists():
        return {}
    ranks = {}
    for line in PRIORITY_PATH.read_text(encoding="utf-8").splitlines():
        front = line.strip()
        if not front or front.startswith("#"):
            continue
        if front in ranks:
            raise SystemExit(f"vocab/priority.txt lists {front!r} twice")
        ranks[front] = len(ranks)
    if known_fronts is not None:
        missing = [f for f in ranks if f not in known_fronts]
        if missing:
            raise SystemExit("vocab/priority.txt names fronts that aren't in any deck: "
                             + ", ".join(repr(m) for m in missing))
    return ranks
