# Study method — Bahasa Indonesia comprehension from real family audio

The core asset here isn't a textbook, it's real, unscripted speech from Dila's family: fast, code-switched,
particle-heavy, and specific to the people and places in your actual life. The goal isn't "pass a test," it's
"understand this family in real time." The method below is built around that.

## Pipeline for each new recording

0. **Check which kind of export you have first.** Soniox can transcribe with or without translation, and the
   two look different in a way that matters:

   ```
   untranslated (Conversation 1)        translated (Conversation 2)
   [00:00] Speaker 1:                   [00:00] Speaker 1:
   [Indonesian] "Aku tuh lebih takut."   [Indonesian] "Mungkin banjir nih."
                                        [English] "Maybe it's a flood."
   ```

   In an untranslated export each block holds one line, and an `[English]` block means somebody genuinely
   *spoke* English. In a translated export the second line is a machine translation of the first — and the
   shared `ENTRY_RE` only ever matches a block's first line, so running the normal pipeline on one would
   silently bin every translation. If your export has two lines per block, use this instead of steps 1–2 and
   skip step 5:

   ```bash
   python3 scripts/import_soniox_translated.py ~/Downloads/<export>.txt <name>
   ```

   That writes `<name>.raw.txt`, `<name>.clean.txt` (loop-cleaned via the same code as step 2) and
   `<name>.translations.json` in one go. Translations are matched back onto the cleaned transcript by
   (timestamp, speaker, text) rather than by position, so entries dropped as ASR artifacts can't shift the
   index mapping. Only Indonesian utterances get a translation entry — a translated export also renders
   English into Indonesian, which the gloss doesn't want.
1. Drop the raw Soniox export in `transcripts/<name>.raw.txt` and the audio in `audio/<name>.<ext>`.
2. Clean it: `python3 scripts/clean_transcript.py transcripts/<name>.raw.txt transcripts/<name>.clean.txt`
   This strips ASR hallucination loops (it got stuck on "I'm sorry" / "quiet" for ~22 minutes in Conversation 1)
   while preserving every genuine line. Always eyeball the diff in size — if it removes almost nothing or almost
   everything, the audio quality/heuristic needs a look.
3. Skim the clean transcript once and write a `notes/<name>-notes.md` like the one for Conversation 1: speaker
   map, topic timeline with timestamps, anything culturally/grammatically notable.
4. Mine vocab into `vocab/<name>-vocab.tsv` (five columns: Indonesian, English/notes, tags, an example sentence
   in Indonesian, that sentence's English translation) — only add things you
   didn't already know cold. The tags column is a **comma-separated list** (`emotion,adjective`), so one card can
   live in several categories; a plain single tag is just the one-element case.

   The example sentence is what the flashcard shows on its back, with the term bolded. Write it yourself, short
   and idiomatic — the highlighter is affix-aware, so `tangkap` still gets bolded when the sentence says
   `menangkap`, and you should use whatever form is actually grammatical rather than forcing the bare root in.
   The last two columns are optional as far as the builder is concerned (a three-column row still loads), but a
   card without one is a card that teaches a gloss instead of a sentence, so treat them as required. Don't re-log
   particles you've
   already logged once; cross-check against every existing `vocab/*.tsv` first (`build_flashcards.py` dedupes by
   front, first file read wins alphabetically, so a genuine collision silently keeps whichever file sorts first —
   check, don't rely on that; if a word genuinely belongs to a new deck's theme too, add the new tag to its
   *existing* row instead of duplicating it).

   Vocab decks don't have to come from a conversation at all — `vocab/common-adjectives.tsv` is a standalone
   reference deck (97 common adjectives, tagged `adjective`) with no transcript behind it. `build_flashcards.py`
   picks up any `vocab/*.tsv`, conversation-derived or not; `build_quiz.py`'s Word mode still only generates
   cards for terms it can find inside a real transcript line, so a reference-deck term with no match in any
   conversation just doesn't get a quiz card (silently skipped, same as always) — it's still fully usable as a
   flashcard. Same pattern for `vocab/comparisons.tsv` (46 words, tag `comparison`: degree/comparative words like
   lebih/kurang/paling and the lebih-X family) and `vocab/connectors.tsv` (47 words, tag `connector`: conjunctions
   and discourse markers like dan/karena/walaupun/akhirnya) — two collisions (`kalau`, `makanya`) already existed
   in `conversation-1-vocab.tsv`, so those two rows were retagged to also carry `connector` instead of duplicating.

   `vocab/verbs.tsv` (176 rows, 182 verbs counting the merged ones) is tagged two ways at once: every entry
   carries the base tag `verb` **plus** one function tag, so you can drill all verbs together or narrow to a
   use — `motion` (29), `handling` (26), `mind` (22), `work` (20), `routine` (19), `change` (18), `speech` (16),
   `household` (12), `money` (7), `state` (5), `tech` (4), `emotion` (4). The last two reuse categories that
   already existed rather than inventing near-duplicates. Six verbs already lived in other decks and were
   merged in place rather than duplicated; five of those are real polysemy, so the gloss carries both senses
   (`jadi` — "so / therefore; to become", tagged `connector,verb,change`).

   Eleven further reference decks cover the everyday-conversation ground the recordings happen not to reach —
   the family talks about what it talks about, so whole domains you'd need on day one simply never come up.
   `greetings-politeness.tsv` (38, tag `greeting`), `numbers.tsv` (34, `number`), `days-months.tsv`
   (39, `calendar`), `food-drink.tsv` (48, `food`), `house-objects.tsv` (47, `household`), `body-health.tsv`
   (40, `health`), `places-transport.tsv` (48, `places`/`transport`), `shopping-money.tsv` (30, `money`),
   `weather-nature.tsv` (32, `nature`), `work-school.tsv` (34, `work`/`school`) and `clothing.tsv`
   (22, `clothing`), plus `small-talk.tsv` (32, `smalltalk`) for the fixed exchanges that open every
   conversation — *Mau ke mana?*, *Sudah makan?*, *Dari mana?*. None of these words appear in the transcripts
   often enough to be mined from them, and none collide with an existing front. They take the deck to 997 cards,
   so expect the daily due count to climb; the category chips are the lever if you want to work through one
   domain at a time rather than all at once.

   You don't have to go through a TSV + rebuild for a quick vocab dump, either: flashcards.html's **"+ Add
   list"** button (next to "+ Add card") takes a paste in the exact same `front – back` format used above, one
   entry per line. Start a block with a `(tag)` line to categorize everything below it until the next blank line
   or `(tag)`; blocks with no header default to `custom`. It runs the same collision check as the manual TSV
   process — a front that already exists anywhere in the deck gets the new tag merged onto it instead of being
   duplicated or having its translation overwritten. Good for a quick list on your phone; still edit the TSVs
   directly for anything that should ship as a real reference deck in the repo.
5. (Optional but recommended) Translate the Indonesian lines to English — see **Translations** below.
6. Build a synced player: `python3 scripts/build_player.py transcripts/<name>.clean.txt audio/<name>.<ext>
   <name>-player.html --title "Conversation N" --translations transcripts/<name>.translations.json`
   (drop `--translations` if you skipped step 5). See **Playing the audio** below.
7. Regenerate `flashcards.html` (`python3 scripts/build_flashcards.py`), `quiz.html`
   (`python3 scripts/build_quiz.py`), `study.html` (`python3 scripts/build_study.py`), and `index.html`
   (`python3 scripts/build_index.py`) — all of them pull from *all* vocab decks and transcripts automatically,
   so re-running them picks up the new conversation.
8. Run the four listening passes below against the audio + clean transcript.

## Translations

For a conversation's Indonesian lines to show English translations in the player (and to get sentence
translations in quiz reveals), build `transcripts/<name>.translations.json` — a JSON object mapping each
Indonesian-language entry's index (0-based over the full parsed transcript, string keys) to an English string.

There's no automated translation API wired up; Conversation 1's 473 lines were translated by splitting the list
into chunks and dispatching parallel research-agent calls (via the `Agent` tool), each given
`notes/conversation-1-notes.md` for context (particle glossary, speaker roles, cultural notes) and asked to
return strict JSON `[{"idx": N, "en": "..."}]`. The results were merged with a short Python snippet into the
single `.translations.json` file. Repeat that pattern for new conversations — it's the same shape of work every
time (extract Indonesian lines → chunk → translate with context → merge by idx → sanity-check no idx is missing).

## Playing the audio

`scripts/build_player.py` generates a self-contained HTML page (already built for Conversation 1 as
`conversation-1-player.html`) with the audio and full transcript side by side:

- Click any line and the audio jumps there and starts playing.
- Hover a line for a **loop** button — repeats just that line, for shadowing.
- Speed buttons (0.6x/0.75x/1x/1.25x) for slow listening on hard stretches.
- The transcript auto-highlights and scrolls to follow playback.
- A search box to jump straight to a phrase.
- **Show translations** toggle (top right) reveals an English gloss under every Indonesian line, if a
  `--translations` file was supplied at build time. Off by default — the point is to try comprehension first.
- **Shadow mode**: auto-pauses after every line for roughly the line's own length so you can repeat it aloud,
  then resumes — hands-free listen-and-repeat over the whole recording. (Turns itself off if you use per-line
  loop, which wins.)
- **"+ card" capture**: hover any line for a **+ card** button — opens a small prefilled form (the line and its
  translation shown for reference) so vocab you notice while listening lands in the flashcard deck immediately
  instead of being mentally noted and lost. Saved cards sync like any other custom card.
- **Flagging bad lines**: Soniox sometimes transcribes silence/noise as garbled text, or two lines round to the
  same timestamp so "play just this line" can't isolate one from the other. Hover a line for a **flag** button —
  flagging hides it from the transcript (there's a "Show flagged (N)" toggle to review/undo) and also excludes
  any quiz cards built from that same line, since flags are shared across pages via `localStorage`. This is a
  manual, ongoing curation step, not something the build scripts can detect on their own.

`scripts/build_index.py` regenerates `index.html`, a landing page linking to every `*-player.html` in the
project, plus the Flashcards/Quiz practice modes — run it after adding a new conversation's player so it shows
up there too.

## The daily session

**Study now** on the landing page is the intended daily entry point: one mixed session of everything due —
flashcards and all four quiz modes interleaved (interleaving item types measurably beats studying them in
blocks), with an end-of-session summary and a next-due forecast. It reads and writes the same schedules as the
individual pages, so it doesn't matter where you review.

Two pacing rules are built in, standard spaced-repetition practice:

- **Reviews always run in full** — they're the part that actually schedules memory, and skipping them is what
  creates backlog spirals.
- **A session is a fixed number of items** — the picker at the top of study.html (10 / 20 / 50 / All, default
  20, remembered per device). Due reviews are built into the session before new material, so a short session
  spends itself on the debt first. Changing the size mid-session only takes effect next time, so you can never
  lose answers to it.

**Misrated a card?** Every rating surface (flashcards, all four quiz modes, and the mixed study session) has a
**"↶ Go back"** button, shortcut **`z`**. It doesn't just re-show the card — it restores that item's previous
FSRS schedule exactly and deletes the review-log entry, so a misclicked "Again" doesn't leave a wrecked interval
or a phantom review skewing your stats. If the rating was the card's first, undo puts it back to never-seen. In
the study session it also steps the progress counter back. Going back also **holds your place**: re-rating the
restored card hands you the card that was already queued up, rather than a fresh random draw — and consecutive
undos replay forwards in the same order you undid them. (If you change the filter, mode or deck in between, the
queue is dropped, since the card waiting there may no longer belong.) The stack holds the last 30 ratings but is
in-memory only — it's for fixing the misclick you just made, not history across page loads.

There's no *daily* cap on new cards (removed 2026-07-19, was 15/day) — the session size is what keeps a sitting
finite instead. Before it existed, "Study now" on a fresh deck built a **716-item** session with a meaningless
progress bar. What the daily cap used to buy you was spreading a big deck over a week: introducing a lot of new
cards at once means FSRS schedules their first reviews at roughly the same time (day ~1, then ~3, then ~10…), so
they bunch up for a few weeks afterward. Choosing a smaller session size is the lever for that now.

**Seeing every card in a sentence.** The back of a flashcard is the term, its gloss, its tags, and then a
written **example sentence** with the term bolded inside it — every card has one. That's the whole point: a
gloss tells you what a word maps to, a sentence tells you where it goes. For roots the sentence often shows an
affixed form (`tangkap` → *Polisi **menangkap** pencurinya semalam*), because that's the form you'd actually
hear; the highlighter strips prefixes and suffixes, including the nasal ones that swallow the root's first
consonant, so the bolding still lands on the right word.

**Hearing every card.** Each flashcard has a **Hear it** button (shortcut `p`). About 430 of the 997 cards use
a word that actually occurs in the recording — those play the family saying it, and quote that line under
*"Heard in the recording"*, below the written example and visually dimmed: it's unedited speech, sometimes a
fragment and sometimes mistranscribed, so it's shown as evidence rather than as a model sentence. The builder
scores every occurrence of the word and keeps the best one (short, translated, not capitalised mid-sentence
like a proper noun), and drops the quote entirely rather than teach the wrong sense — which is why `malu` has
no recording even though the string appears in Conversation 1, as a place name. The other ~570 cards are from
the standalone reference decks, which aren't drawn from the conversation; those use the device's
Indonesian speech synthesis and are labelled *"synthesized — not from the recording"* so a robot voice is never
mistaken for how this family really talks. If the device has no Indonesian voice installed the button is
disabled and says so, rather than reading Indonesian with English phonics and teaching you the wrong
pronunciation.

**Giving the silent cards a voice.** `scripts/build_tts.py` generates an Indonesian clip for every card word
and example sentence via ElevenLabs, writing content-hashed mp3s into `audio/tts/` plus an `index.json` the page
builders read. It runs at build time, never in the browser: an ElevenLabs key is a billable credential and would
sit readable in the page source of a public static site, so it lives in your shell for one run and is never
written anywhere. Because the filename is `sha1(text|voice|model)`, editing one sentence regenerates exactly one
clip and everything else is skipped — which also means a first full pass can be spread across two free months
with `--limit`, since the free tier's 10,000 credits cover about half the deck at a time. `--dry-run` reports the
cost before spending anything; `--prune` clears clips orphaned by an edited sentence or a changed voice.

It uses `eleven_flash_v2_5` with `language_code: "id"` — chosen for a deck-specific reason rather than its
half-price billing. The `language_code` pin isn't supported on `multilingual_v2`, and 17 example sentences carry
tokens like *HP*, *AC*, *SD* and *seafood* that a language-guessing synthesiser reads with English phonics when
they have to come out *ha-pe*, *a-se*, *es-de*. See
[`notes/elevenlabs-pronunciation-scope.md`](notes/elevenlabs-pronunciation-scope.md) for the full reasoning and
the cost maths, and note the free tier requires attributing elevenlabs.io and forbids commercial use.

That makes **three** audio sources, each labelled differently on purpose — *"real recording"* for the family,
*"studio voice — not the family"* for a generated clip, *"synthesized — not from the recording"* for the
device's own voice. The whole premise of this project is that a machine never gets to pass as these people, and
a better synthetic voice makes that more important, not less.

**Finding things.** flashcards.html has a **Filter** panel (search box + multi-select category chips with card
counts) and a **Browse** list showing every card in the current filter with its scheduling state — new /
due now / in N days / mastered. Click any row to study that card immediately. quiz.html uses the same chip
filter; its categories are mode-dependent (Word and Fill-the-blank = vocab categories, Sentence/Listening = conversations),
so the chips rebuild when you switch mode. On narrow screens the filter panel starts collapsed, because 15
category chips wrap to about seven rows and push the card off screen.

**Knowing what to work on.** The landing page shows a **daily goal** (editable inline, default 30 reviews) and
**recall by category, weakest first** — reviews grouped by the tags of the card they were on, so you can see
that e.g. connectors are at 40% while adjectives are at 90%. Categories with fewer than 5 reviews are omitted
as noise. This needs the item key that `srsLogReview` began recording on 2026-07-25; reviews logged before that
have no key and are skipped by the breakdown (they still count in the streak and overall recall rate).

Every rating is also logged (timestamped, synced across devices), which feeds the **Stats** panel on the landing
page: streak, a 28-day heatmap, and a measured recall rate. The recall number is worth glancing at monthly —
FSRS targets 90%; if you're consistently way above it, you can afford more new cards per day.

## Comprehension exercises

Two practice modes, both self-contained HTML/JS. Neither needs a server or an account — everything lives in the
browser's `localStorage`.

Both use real spaced repetition — **FSRS-5** (`scripts/_srs_js.py`, shared by both build scripts), the algorithm
Anki itself now recommends as its default over the older SM-2 family, because it predicts recall probability
more accurately and needs fewer reviews for the same retention (per Anki's own docs). Each card tracks a
difficulty and a stability (days until predicted recall drops to 90%); rating is the familiar 4-button
**Again / Hard / Good / Easy**, each showing a live preview of the resulting interval — click the card, reveal
the answer, and the buttons already say things like "Hard · 1d" / "Good · 3d" / "Easy · 16d" before you pick,
same as Anki. **Only cards that are actually due get shown** — if you're caught up, the app says so ("🎉 All
caught up! Next review in Xh") rather than pretending there's more to do, with a "Practice ahead anyway" button
if you want to review early regardless. Flashcards and quiz's Word/Sentence modes each schedule independently
(separate `localStorage` keys), since knowing a word cold isn't the same signal as recognizing it in a cloze or
following it in a full sentence.

- **Learning order: scenes, not categories.** New cards come in the order of `vocab/scenes.txt`: about 20
  short conversation scenes ("my day so far", "at the warung", "explaining why", "telling a story"), each
  10 or so words of mixed types that turn up together, so after a scene you can say something. Grouping
  by meaning (all the colours, four words for "then") is the slow way, because similar words blur
  together (Tinkham 1993, Waring 1997); grouping by theme doesn't (Tinkham 1997). Each scene is a filter
  chip, listed above the categories. `vocab/synonyms.txt` lists same-meaning words with the one to learn
  first on the left (terus | lalu | habis itu | kemudian); the others wait until that one is learned
  (stability 3+ days). Every scene word's example sentence uses only the basics plus words from earlier
  scenes, so the card's own word is the only new one; `scripts/check_examples.py` checks that, and
  `tests/run_tests.py` runs it. After editing a scene or a sentence, run the checker, then
  `python3 scripts/build_tts.py --words` for the new sentences' audio.
- **Say it (Study).** Once a scene word is learned (stability 3+ days), Study adds a *Say it* card for it: the
  English of its example sentence, which you say aloud, type, or speak into the mic (Indonesian speech
  recognition where the browser has it). Reveal plays the model sentence and compares word by word, counting
  spoken and formal forms (nggak/tidak, aja/saja) and same-meaning words (terus/lalu) as matches, then
  suggests a rating; you still pick it. Built by `scripts/_say.py` from the scene cards, so every word in the
  sentence is one you already know.
- **`flashcards.html`** (`scripts/build_flashcards.py`) — flips through every `vocab/*.tsv` deck. The category
  filter is a row of **toggle chips**: tap one to drill into a category, tap several to study their union (a
  cross-tagged card like `manis` — `emotion,adjective` — shows up under either, counted once), tap them off for
  the whole deck. `space` to flip, `1`/`2`/`3`/`4` to rate Again/Hard/Good/Easy. The deck isn't
  fixed at build time: **+ Add card** lets you type in new vocab on the fly (front/back/comma-separated tags —
  re-adding an existing term edits it in place), and **Remove this card from my deck** (under the rating row,
  once flipped) hides a card you don't want without touching the TSV source. Removed built-in cards are tombstoned, not
  deleted — **Restore removed (N)** brings them all back; a *custom* card you added is gone for good if you
  remove it, since there's no source copy to restore from. Both are layered on top of the TSV deck in
  `localStorage`, not written back to it, and are included in the sync payload below, so add/remove decisions
  follow you to your other device the same way review progress does.
- **`quiz.html`** (`scripts/build_quiz.py`) — four modes, toggled at the top of the page:
  - **Word** — cross-references vocab terms against real transcript lines. A term used inside a longer sentence
    becomes a **cloze** card (blank it, guess from context, play the actual audio of that line, then reveal). A
    term that basically *is* the whole line (most of the "phrase" tag entries) becomes a **recall** card (listen
    first, then reveal). Terms with no match in any transcript are silently skipped.
  - **Fill the blank** — the same cloze idea, but over each card's *written* example sentence and with a
    **typed** answer. Word mode is capped by what the family happened to say (407 items); this covers the whole
    deck (984 — the shortfall from 997 is the six ellipsis fronts with no single span to blank, plus the
    `codeswitch` entries the quiz skips everywhere). The clue line is the sentence's English translation plus
    the term's gloss, which is what makes producing the word possible rather than a guessing game.

    The answer it wants is the form **actually in the sentence**, not the card front: for `tangkap` the sentence
    says *menangkap*, and 207 of the 984 items are like that. Typing the bare root is accepted but called out
    (*"Right word — but in this sentence it takes affixes"*), because knowing the root and knowing which prefix
    it takes are genuinely two different pieces of knowledge and you should rate yourself on the second one. A
    single-character typo in a word of 4+ letters is also accepted, with the correct spelling shown. Case and
    trailing punctuation are ignored.

    These sentences were written for the deck, so there is nothing recorded to play — the "Hear the sentence"
    button is speech synthesis, and is disabled with a note if the device has no Indonesian voice. That is the
    weakest part of the mode and the thing
    [`notes/elevenlabs-pronunciation-scope.md`](notes/elevenlabs-pronunciation-scope.md) is about fixing.
  - **Sentence** — tests whether you followed the *whole* line, not just one word in it. Every Indonesian line
    with a translation and at least 4 words becomes a card: read (and optionally play) the real sentence, then
    reveal the full English translation and self-rate. Filter switches to conversation source instead of vocab
    tag in this mode.
  - **Listening** — the same lines as Sentence mode, but **ears only**: the clip plays with the text hidden
    (auto-plays as you advance; "p" replays), you try to catch it by ear, then reveal transcript + translation
    and rate. Scheduled separately from Sentence mode, because recognizing a line by ear is a different skill —
    and it's the one this whole project exists to train.

  Re-run both build scripts after adding a new conversation or vocab deck — they re-scan everything from
  scratch (existing review schedules aren't affected; only the item pool changes). Each card also has a
  **"Not real content"** button (same flagging system as the player) — use it if "Play line" is silent or the
  caption is ASR garbage; it's excluded immediately and won't be regenerated on the next build since flags live
  in the browser, not the transcript file. "Unflag lines (N)" clears everything if you flag something by mistake.

Progress from either earlier scheme (the original session-only "box" system, or the simplified 2-button SM-2
that preceded FSRS) migrates automatically on first load — reviewed items are seeded with a baseline difficulty
and a stability floor, due immediately for their first real FSRS review — then the legacy key is deleted.
No action needed, and each migration only happens once.

### Syncing progress between devices

`localStorage` is per-browser *and* per-origin, so the desktop app (which loads over `file://`) and the phone
(loading the published site over `https://`) each keep their own schedule — they can't see each other. The
**Sync progress** panel at the bottom of `index.html` bridges them, two ways:

**Auto-sync (recommended).** Progress lives in a **private GitHub gist** on your own account — no server,
nothing to deploy. One-time setup per device:

1. Create a token at [github.com/settings/tokens/new?scopes=gist](https://github.com/settings/tokens/new?scopes=gist&description=Bahasa+Player+sync)
   — a **classic** token with only the `gist` box ticked (fine-grained tokens can't use the gist API).
2. Paste it into "Connect auto-sync" on each device. The first device creates the gist; the others find it.

After that it's hands-off: every page pulls-and-merges on load, and every rating (or line-flag) pushes a couple
of seconds later — the practice pages show a small `synced ✓` indicator. A push always re-pulls and merges
first, so a device that's been offline for a week can't clobber fresh reviews when it comes back. The token is
stored only in that browser's `localStorage`; scope-wise the worst a leaked one could do is read/write your
gists. "Disconnect" stops syncing on that device without deleting anything.

**Manual export/import (fallback).** **Export progress** downloads `bahasa-progress-YYYY-MM-DD.json`; move it
across (AirDrop Mac↔iPhone) and **Import progress…** on the other device — or "Paste instead" if file handling
is awkward. Same merge, just hand-carried.

Both paths use the same merge, covering FSRS review state (flashcards + quiz), flagged transcript lines, and now
**deck edits** — removed and custom flashcards — and it **never overwrites**: per card, whichever side has the
later timestamp wins (`lastReview` for a review, `updatedAt` for a card edit), so a stale source can't roll back
newer work, and direction never matters. Imports/pulls are validated (app id + format version) before touching
anything, and report exactly what changed ("flashcards: 1 new, 4 updated, 12 already newer here").

Two asymmetries to know, both the same shape: **flags and removed-cards merge as a union**, since both are a
deliberate "get this out of my way" judgement worth keeping from either side. The consequence is that
*un*flagging and *restoring* a removed card don't propagate — do it on both devices, or it comes back next sync.

All of it lives in `scripts/_sync_js.py`, shared into `index.html`, `flashcards.html`, and `quiz.html` by their
build scripts.

Both are linked from `index.html` under "Practice," so they're reachable from **Bahasa Player.app** like
everything else — no separate app needed.

### The app (no terminal needed)

**Bahasa Player.app** lives in `~/Applications` — double-click it (or find it in Spotlight/Launchpad) and it
opens `index.html` in a clean, tab-free Chrome window, like a real app. This is the everyday way to use this —
no commands required.

If it ever needs rebuilding (e.g. after moving the project folder), the source is a one-line AppleScript that
shells out to `open -na 'Google Chrome' --args --app=file://<path to index.html>`, compiled with:
```
osacompile -o ~/Applications/"Bahasa Player.app" scripts/bahasa-player.applescript
./scripts/build_icon.sh        # re-apply the icon — osacompile resets it to the generic applet icon
```

**The icon.** `scripts/icon.html` is the source art ("Bahasa" in Snell Roundhand script over "PLAYER" in
letterspaced Didot, on an Indonesian-flag-red squircle). `scripts/build_icon.sh` renders it to a 1024px PNG via
headless Chrome, packs every size macOS wants into `icon.icns`, installs it as the bundle's
`Contents/Resources/applet.icns`, and re-signs the app — that last step matters, because osacompile ad-hoc signs
the bundle and swapping a resource invalidates the signature. Edit `icon.html` and re-run the script to change
it. Note the text is unreadable at 16–32px (true of any text-based icon); it reads as a solid red tile at those
sizes and is fully legible from ~128px up, which covers the Dock and Spotlight.

### On the phone

The published site is a **PWA**: on iPhone, open it in Safari → Share → **Add to Home Screen** and it launches
full-screen with the app icon, and the pages (not necessarily the 24MB audio) keep working offline. Rating
cards works by swipe too — once the answer is revealed, **swipe right for Good, left for Again**.

### Manual fallback

Opening the HTML directly also works, if you ever want it in a normal browser tab instead:
```
open ~/Learning-Bahasa-Indonesian/index.html
```

If seeking feels broken in a browser (some are picky about local-file media seeking), serve the folder over
HTTP instead, which is guaranteed to support seeking:
```
cd ~/Learning-Bahasa-Indonesian && npx --yes http-server -p 8770 --cors -c-1
```
then open `http://localhost:8770/index.html`. (Plain `python3 -m http.server` does *not* work for this — it
doesn't support the HTTP Range requests that audio seeking needs.)

## The four passes (per recording, or per meaty chunk of one)

**Pass 1 — Blind listen.** Audio only, no transcript, no subtitles. Just try to follow: who's talking, what's the
topic, catch whatever words you can. This is the actual skill you're training — everything else is scaffolding
for this. Don't rewind. Let yourself miss things.

**Pass 2 — Read-along shadow.** Open `transcripts/<name>.clean.txt` next to the audio. Play a stretch, pause,
repeat the Indonesian lines out loud matching rhythm and intonation, not just words — particles like *kan/sih/dong*
carry tone, not dictionary meaning, so shadow the music of the line, not just the text. This is where you fix
pronunciation and internalize sentence rhythm.

**Pass 3 — Mine and drill.** Anything you had to look up or guess at goes into the vocab TSV, then into Anki
(see below). Prioritize particles and connective phrases over nouns — you already know what "tofu" and "gas
station" mean conceptually, you just need the label; particles are actually new grammar.

**Pass 4 — Re-listen cold, one week later.** No transcript. This is the actual measurement: did comprehension
improve, or did you just memorize this one transcript? If a stretch is still opaque a week out, that's a signal
to re-shadow it, not to move on.

## Spaced repetition (Anki)

Import `vocab/conversation-1-vocab.tsv` as a TSV note type (Indonesian / English+notes / Tags — 3 fields map
directly to Anki's Basic note type: Front / Back / Tags). In Anki: **File → Import**, select the `.tsv`, map
column 1→Front, column 2→Back, column 3→Tags.

Two card directions matter here, and they're not equally useful:
- **Indonesian → English** is recognition — this is what you need for listening comprehension. Weight it heavier.
- **English → Indonesian** is production — useful but secondary right now since the immediate goal is
  understanding the family, not speaking flawlessly back.

If your Anki setup supports it, enable both card types but keep recognition reviews more frequent early on.

## Code-switching as a diagnostic, not noise

Dila and family switch to English constantly — and *what* they switch for is informative. Watch for:
- **Technical/legal/abstract terms** ("reprimanded," "C1/C2," "royalty") — these get switched because the
  Indonesian equivalent is less automatic for a bilingual speaker, not because there isn't one. When you notice
  a switch, look up the Indonesian term deliberately — that's a targeted gap in your vocabulary, hand-picked by
  the conversation itself.
- **Emotional/relationship language** ("I'm going to miss you," "sarcastic," "narcissistic") often stays in
  English — that's a register gap worth closing if you want to have those conversations in Indonesian too.
- When *you* (Devin) get replied to in English after speaking Indonesian, that's not necessarily correction —
  check the note in Conversation 1 around 48:37–48:59 where Dila explicitly says she avoids English so she can
  practice. Pay attention to who's optimizing for whose practice in any given exchange.

## Particles: treat them as their own syllabus

`notes/conversation-1-notes.md` has a running particle table. Every new recording, check off which ones show up
again (reinforcement) vs. which are new. Once you can identify a dozen of these by ear and roughly place their
function (agreement-seeking vs. surprise vs. softening vs. intensifying), you'll notice comprehension jump more
than any amount of noun vocabulary will get you — particles are what make fast native speech parseable.

## Cadence

Something sustainable beats something intense and abandoned:
- 15–20 min/day: one pass (rotate through the four) on whatever's the current recording.
- Weekly: Pass 4 (cold re-listen) on the previous week's material — this is the only real signal of progress.
- As new recordings come in: run the pipeline (clean → notes → vocab → passes) same as Conversation 1.

## Known limitation

`scripts/clean_transcript.py` only knows about the loop phrases seen so far ("i'm sorry", "thank you", "quiet").
If a future recording loops on something else, add the new phrase to `LOOP_CLAUSES` in the script rather than
hand-editing the transcript.
