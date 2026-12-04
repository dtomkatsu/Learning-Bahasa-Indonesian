"""Which words to learn first, in what groups, and which ones wait.

vocab/scenes.txt is the learning order: short conversation scenes ("my day
so far", "at the warung", "explaining why"), each a handful of words of mixed
types that turn up together, so after a scene you can say something. Each
listed card gets
  rank  = its position in the file (srsQueueOrder in _srs_js.py introduces
          new cards in rank order, ahead of every unranked card), and
  a tag = the scene's name, so a scene is a filter chip like any category.

vocab/synonyms.txt groups same-meaning words, the one to learn first at the
left. Every later word in a group gets after = that first word; the queue
holds it back until the first word is learned, so near-synonyms aren't
learned side by side.

Quiz items for a word (Fill the blank, Word mode) get QUIZ_RANK_OFFSET + rank,
so Study introduces the scene words as flashcards first, then drills those
same words in sentences, and only then moves on to the rest of the deck.

Fronts are exact, as written in vocab/*.tsv; blank lines and # lines are
ignored. An unknown front is an error, so a typo can't silently drop a word.
"""
from pathlib import Path

VOCAB = Path(__file__).resolve().parent.parent / "vocab"
SCENES_PATH = VOCAB / "scenes.txt"
SYNONYMS_PATH = VOCAB / "synonyms.txt"
QUIZ_RANK_OFFSET = 100000


def _lines(path):
    if not path.exists():
        return []
    return [l.strip() for l in path.read_text(encoding="utf-8").splitlines()
            if l.strip() and not l.strip().startswith("#")]


def load_scenes():
    """front -> (rank, scene name), in file order."""
    out, scene = {}, None
    for line in _lines(SCENES_PATH):
        if line.startswith("=="):
            scene = line[2:].strip()
            continue
        if scene is None:
            raise SystemExit(f"vocab/scenes.txt: {line!r} comes before any '== scene' line")
        if line in out:
            raise SystemExit(f"vocab/scenes.txt lists {line!r} twice")
        out[line] = (len(out), scene)
    return out


def load_synonyms():
    """front -> the front to learn before it."""
    after = {}
    for line in _lines(SYNONYMS_PATH):
        group = [w.strip() for w in line.split("|") if w.strip()]
        for w in group[1:]:
            if w in after:
                raise SystemExit(f"vocab/synonyms.txt puts {w!r} in two groups")
            after[w] = group[0]
    return after


def annotate(cards, check=False):
    """Stamp rank, scene tag and after onto card dicts (front/tags keys)."""
    scenes, after = load_scenes(), load_synonyms()
    if check:
        fronts = {c["front"] for c in cards}
        bad = [f for f in list(scenes) + list(after) + list(after.values()) if f not in fronts]
        if bad:
            raise SystemExit("vocab/scenes.txt or synonyms.txt names fronts that aren't in any deck: "
                             + ", ".join(sorted(set(repr(b) for b in bad))))
    for c in cards:
        if c["front"] in scenes:
            rank, scene = scenes[c["front"]]
            c["rank"] = rank
            if scene not in c["tags"]:
                c["tags"] = [scene] + c["tags"]
        if c["front"] in after:
            c["after"] = after[c["front"]]
    return cards
