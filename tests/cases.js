// Assertions over the shared browser logic. Assembled with the real
// _srs_js / _sync_js / _vocab_js sources and a localStorage shim by
// run_tests.py, then run under Node — see that file for how to run this.
//
// Scope on purpose: the pure math and data transforms, which is where every
// real bug in this project has actually been (an FSRS formula, a merge rule,
// a parser edge case). Rendering and audio stay with the browser checks.

// ---- FSRS ------------------------------------------------------------------

suite('FSRS initial state', () => {
  const now = 1_000_000;
  const grades = [1, 2, 3, 4].map(g => fsrsNextState(null, g, now));
  grades.forEach((s, i) => {
    ok(s.difficulty >= 1 && s.difficulty <= 10, `grade ${i + 1} difficulty in [1,10], got ${s.difficulty}`);
    ok(s.stability > 0, `grade ${i + 1} stability positive, got ${s.stability}`);
  });
  // Harder ratings must leave the card harder than easier ratings.
  ok(grades[0].difficulty > grades[3].difficulty,
    'Again leaves a higher difficulty than Easy');
  // Stability must be ordered by grade.
  for (let i = 1; i < 4; i++) {
    ok(grades[i].stability >= grades[i - 1].stability,
      `stability non-decreasing across grades at ${i}`);
  }
});

suite('FSRS intervals are ordered by grade', () => {
  const now = Date.now();
  const state = fsrsNextState(null, 3, now - 3 * 86400000);
  const due = [1, 2, 3, 4].map(g => fsrsNextState(state, g, now).due);
  for (let i = 1; i < 4; i++) {
    ok(due[i] > due[i - 1],
      `grade ${i + 1} schedules later than grade ${i} (${due[i]} vs ${due[i - 1]})`);
  }
  // "Again" must bring the card back very soon, not days out.
  ok(due[0] - now < 60 * 60 * 1000, 'Again reschedules within the hour');
});

suite('FSRS reps counter', () => {
  const now = Date.now();
  let s = fsrsNextState(null, 3, now);
  eq(s.reps, 1, 'first Good sets reps to 1');
  s = fsrsNextState(s, 3, now);
  eq(s.reps, 2, 'second Good increments reps');
  s = fsrsNextState(s, 1, now);
  eq(s.reps, 0, 'Again resets reps to 0');
});

suite('srsFmtInterval', () => {
  eq(srsFmtInterval(0), 'now', 'zero renders as now');
  eq(srsFmtInterval(10 * 60 * 1000), '10m', 'minutes');
  eq(srsFmtInterval(3 * 3600 * 1000), '3h', 'hours');
  eq(srsFmtInterval(5 * 86400000), '5d', 'days');
  eq(srsFmtInterval(60 * 86400000), '2mo', 'months');
  eq(srsFmtInterval(400 * 86400000), '1.1y', 'years');
});

suite('srsIsDue / srsIsMature', () => {
  ok(srsIsDue(null), 'a card with no state is due');
  ok(srsIsDue({ due: Date.now() - 1000 }), 'past due date is due');
  ok(!srsIsDue({ due: Date.now() + 60000 }), 'future due date is not due');
  ok(srsIsMature({ stability: 30 }), '30d stability is mature');
  ok(!srsIsMature({ stability: 5 }), '5d stability is not mature');
  ok(!srsIsMature(null), 'no state is not mature');
});

// ---- Review log ------------------------------------------------------------

suite('srsLogReview records grade, kind and item key', () => {
  localStorage.clear();
  const ts = srsLogReview('flash', 3, false, 'kira-kira');
  ok(typeof ts === 'number', 'returns the key it logged under');
  const log = srsLoad('bahasa:reviewLog:v1');
  eq(log[ts].g, 3, 'grade stored');
  eq(log[ts].k, 'flash', 'kind stored');
  eq(log[ts].i, 'kira-kira', 'item key stored, so stats can group by tag');
  eq(log[ts].n, 0, 'not-new flag stored');
});

suite('srsLogReview never overwrites a same-millisecond entry', () => {
  localStorage.clear();
  const a = srsLogReview('flash', 3, false, 'x');
  const b = srsLogReview('flash', 1, false, 'y');
  ok(a !== b, 'two reviews in the same tick get distinct keys');
  eq(Object.keys(srsLoad('bahasa:reviewLog:v1')).length, 2, 'both survive');
});

suite('srsUnlogReview removes exactly one entry', () => {
  localStorage.clear();
  const a = srsLogReview('flash', 3, false, 'x');
  srsLogReview('flash', 1, false, 'y');
  srsUnlogReview(a);
  const log = srsLoad('bahasa:reviewLog:v1');
  eq(Object.keys(log).length, 1, 'one entry left');
  ok(!(a in log), 'the undone entry is the one gone');
  srsUnlogReview(undefined);
  eq(Object.keys(srsLoad('bahasa:reviewLog:v1')).length, 1, 'undefined key is a no-op');
});

// ---- Undo ------------------------------------------------------------------

suite('undo stack', () => {
  srsUndoStack.length = 0;
  eq(srsUndoDepth(), 0, 'starts empty');
  eq(srsPopUndo(), null, 'popping empty gives null');
  srsPushUndo({ a: 1 });
  srsPushUndo({ a: 2 });
  eq(srsUndoDepth(), 2, 'depth tracks pushes');
  eq(srsPopUndo().a, 2, 'pops most recent first');
  eq(srsUndoDepth(), 1, 'depth drops after pop');
  srsUndoStack.length = 0;
});

suite('undo stack is capped', () => {
  srsUndoStack.length = 0;
  for (let i = 0; i < 40; i++) srsPushUndo({ i });
  eq(srsUndoDepth(), 30, 'capped at 30');
  eq(srsPopUndo().i, 39, 'newest kept');
  srsUndoStack.length = 0;
});

suite('srsRestoreState stamps rev without touching lastReview', () => {
  const prev = { difficulty: 5, stability: 3.17, due: 123, lastReview: 500, reps: 1 };
  const restored = srsRestoreState(prev);
  eq(restored.stability, 3.17, 'FSRS fields preserved');
  eq(restored.lastReview, 500, 'lastReview untouched — FSRS reads it as when it was really reviewed');
  ok(typeof restored.rev === 'number' && restored.rev > 0, 'rev stamped');
  eq(srsRestoreState(null), null, 'no previous state restores to null (caller deletes)');
});

// ---- Forward stack (what "Go back" should hand you next) -------------------

suite('forward stack replays in the order the undos happened', () => {
  // rate A (see B), rate B (see C), then undo twice. Re-rating A must give
  // back B, and re-rating B must give back C — not a fresh random draw.
  srsClearForward();
  const id = x => x;
  srsPushForward({ front: 'C' });   // first undo displaced C
  srsPushForward({ front: 'B' });   // second undo displaced B
  eq(srsForwardDepth(), 2, 'both queued');
  eq(srsTakeForward(id).front, 'B', 'most recent undo replays first');
  eq(srsTakeForward(id).front, 'C', 'then the one before it');
  eq(srsTakeForward(id), null, 'exhausted');
  eq(srsForwardDepth(), 0, 'drained');
});

suite('forward stack skips items that are no longer eligible', () => {
  srsClearForward();
  srsPushForward({ front: 'still-here' });
  srsPushForward({ front: 'filtered-out' });
  // resolve() stands in for "is it still in the current pool?"
  const resolve = c => (c.front === 'filtered-out' ? null : c);
  eq(srsTakeForward(resolve).front, 'still-here',
    'a queued card that left the pool is skipped, not shown');
  eq(srsForwardDepth(), 0, 'the stale entry was consumed too');
});

suite('forward stack: resolve may swap in a refreshed object', () => {
  // The pool holds the current version of a card; an edit between queueing and
  // replaying should not resurrect the stale copy.
  srsClearForward();
  srsPushForward({ front: 'x', back: 'old' });
  const refreshed = srsTakeForward(c => ({ front: c.front, back: 'new' }));
  eq(refreshed.back, 'new', 'the resolved object is what gets used');
});

suite('forward stack: push ignores nothing-on-screen, clear empties', () => {
  srsClearForward();
  srsPushForward(null);
  srsPushForward(undefined);
  eq(srsForwardDepth(), 0, 'null/undefined are not queued');
  srsPushForward({ front: 'a' });
  srsClearForward();
  eq(srsForwardDepth(), 0, 'clear empties the stack');
  eq(srsTakeForward(x => x), null, 'taking from an empty stack is null');
});

// ---- Sync merges -----------------------------------------------------------

suite('syncMergeFsrs keeps the more recently reviewed side', () => {
  const local = { a: { stability: 1, lastReview: 100 } };
  const incoming = { a: { stability: 9, lastReview: 200 }, b: { stability: 4, lastReview: 50 } };
  const { out, added, updated } = syncMergeFsrs(local, incoming);
  eq(out.a.stability, 9, 'newer incoming wins');
  eq(out.b.stability, 4, 'unseen item added');
  eq(added, 1, 'added counted');
  eq(updated, 1, 'updated counted');
});

suite('syncMergeFsrs: an undo beats an already-pushed rating', () => {
  // The regression this rev field exists for: the device rated a card, pushed
  // it, then the user hit "Go back". Local now holds the OLDER state.
  const ratedRemote = { x: { stability: 1.59, lastReview: 1000 } };
  const restoredLocal = { x: { stability: 3.17, lastReview: 500, rev: 1500 } };
  eq(syncMergeFsrs(restoredLocal, ratedRemote).out.x.stability, 3.17,
    'undo survives the merge');

  // A same-millisecond tie must also favour local, since the merge only
  // replaces on a strictly greater stamp.
  const tie = { x: { stability: 3.17, lastReview: 500, rev: 1000 } };
  eq(syncMergeFsrs(tie, ratedRemote).out.x.stability, 3.17, 'tie favours local');

  // Control: without the stamp the old state loses. If this ever starts
  // passing, the rev mechanism has stopped doing anything.
  const noRev = { x: { stability: 3.17, lastReview: 500 } };
  eq(syncMergeFsrs(noRev, ratedRemote).out.x.stability, 1.59,
    'control — without rev the rated copy wins');
});

suite('syncMergeFlags is a union', () => {
  const { out } = syncMergeFlags({ a: true }, { b: true });
  ok(out.a && out.b, 'both sides kept');
  // Unflagging deliberately does not propagate.
  eq(syncMergeFlags({}, { a: true }).out.a, true, 'incoming flag re-added');
});

suite('syncMergeByField', () => {
  const local = { c1: { front: 'x', updatedAt: 10 } };
  const incoming = { c1: { front: 'y', updatedAt: 20 }, c2: { front: 'z', updatedAt: 1 } };
  const { out } = syncMergeByField(local, incoming, 'updatedAt');
  eq(out.c1.front, 'y', 'newer updatedAt wins');
  eq(out.c2.front, 'z', 'new key added');
});

// ---- Daily goal ------------------------------------------------------------

suite('daily goal', () => {
  localStorage.clear();
  eq(srsGoal(), 30, 'defaults to 30');
  srsSetGoal(12);
  eq(srsGoal(), 12, 'set value is read back');
  srsSetGoal(0);
  eq(srsGoal(), 1, 'clamped to at least 1');
});

suite('srsReviewsToday counts only today', () => {
  localStorage.clear();
  const now = Date.now();
  const log = {};
  log[now - 1000] = { g: 3, k: 'flash' };
  log[now - 2000] = { g: 1, k: 'word' };
  log[now - 3 * 86400000] = { g: 3, k: 'flash' };   // three days ago
  localStorage.setItem('bahasa:reviewLog:v1', JSON.stringify(log));
  eq(srsReviewsToday(), 2, 'older entries excluded');
});

// ---- Bulk vocab parser -----------------------------------------------------

suite('parseBulkVocab: tag blocks', () => {
  const out = parseBulkVocab(
    '(comparison)\nlebih – more\nkurang – less / not enough\n\n(connector)\ndan – and');
  eq(out.length, 3, 'three entries across two blocks');
  eq(out[0].front, 'lebih', 'front parsed');
  eq(out[0].back, 'more', 'back parsed');
  deepEq(out[0].tags, ['comparison'], 'block tag applied');
  deepEq(out[2].tags, ['connector'], 'second block gets its own tag');
  eq(out[1].back, 'less / not enough', 'slashes in the gloss survive');
});

suite('parseBulkVocab: untagged blocks default to custom', () => {
  const out = parseBulkVocab('nyala – on / lit');
  deepEq(out[0].tags, ['custom'], 'defaults to custom');
});

suite('parseBulkVocab: multi-tag headers', () => {
  const out = parseBulkVocab('(emotion, adjective)\nsedih – sad');
  deepEq(out[0].tags, ['emotion', 'adjective'], 'comma-separated header split and trimmed');
});

suite('parseBulkVocab: separator forms', () => {
  eq(parseBulkVocab('a – b')[0].back, 'b', 'en dash');
  eq(parseBulkVocab('a — b')[0].back, 'b', 'em dash');
  eq(parseBulkVocab('a - b')[0].back, 'b', 'plain hyphen');
});

suite('parseBulkVocab: hyphenated Indonesian words stay intact', () => {
  // The separator must be space-padded, or "kira-kira" would split itself.
  const out = parseBulkVocab('kira-kira – about / roughly');
  eq(out[0].front, 'kira-kira', 'reduplicated word kept whole');
  eq(out[0].back, 'about / roughly', 'gloss intact');
});

suite('parseBulkVocab: ellipsis pattern entries', () => {
  const out = parseBulkVocab('(comparison)\nlebih … daripada … – more … than …');
  eq(out[0].front, 'lebih … daripada …', 'placeholder front preserved');
  eq(out[0].back, 'more … than …', 'placeholder back preserved');
});

suite('parseBulkVocab: junk lines are skipped, not guessed at', () => {
  const out = parseBulkVocab('(x)\ngood – line\nno separator here\nanother – ok\n   \n');
  eq(out.length, 2, 'only well-formed lines become entries');
  deepEq(out.map(e => e.front), ['good', 'another'], 'the right two');
  eq(parseBulkVocab('').length, 0, 'empty input yields nothing');
  eq(parseBulkVocab('   \n\n  ').length, 0, 'whitespace-only yields nothing');
});

suite('parseBulkVocab: extra blank lines and stray indentation', () => {
  const out = parseBulkVocab('\n\n(tag)\n   lebih – more   \n\n\n\n(other)\n  dan – and\n\n');
  eq(out.length, 2, 'blank runs do not create phantom blocks');
  deepEq(out[0].tags, ['tag'], 'first block tag');
  eq(out[0].front, 'lebih', 'indentation trimmed from front');
  deepEq(out[1].tags, ['other'], 'second block tag');
});

suite('recent ring: no back-to-back repeats, fair cycling, survives reload', () => {
  const items = ['a', 'b', 'c', 'd', 'e', 'f'].map(id => ({ id }));
  const k = d => d.id;
  srsClearRecent();
  let prev = null, counts = {};
  for (let i = 0; i < 600; i++) {
    const c = srsPickAvoidingRecent(items, k);
    if (c.id === prev) throw new Error('back-to-back repeat of ' + c.id + ' at draw ' + i);
    srsNoteShown(c.id); prev = c.id; counts[c.id] = (counts[c.id] || 0) + 1;
  }
  ok(Object.keys(counts).length === 6, 'every card gets drawn');
  // Persisted ring is reloaded, so a "page load" can't open on the last card.
  const saved = srsRecentKeys();
  srsRecent = srsLoadRing();
  deepEq(srsRecentKeys(), saved, 'ring restored from storage');
  const next = srsPickAvoidingRecent(items, k);
  ok(!saved.includes(next.id), 'first draw after reload avoids recent cards');
  // Two-card pool alternates strictly.
  srsClearRecent();
  const two = [{ id: 'x' }, { id: 'y' }];
  let p2 = null;
  for (let i = 0; i < 50; i++) { const c = srsPickAvoidingRecent(two, k); ok(c.id !== p2, 'alternates'); srsNoteShown(c.id); p2 = c.id; }
  // Stale keys from another filter don't eat the avoidance budget.
  srsRecent = ['zzz1', 'zzz2', 'zzz3', 'x'];
  ok(srsPickAvoidingRecent(two, k).id === 'y', 'ignores out-of-pool ring keys');
  srsClearRecent();
});

suite('recent ring: the same word never comes straight back under another item', () => {
  // Catch it has a clip per speaker; pairs share words; Study mixes kinds of
  // the same word and line. Distinct ids, so id-keyed avoidance missed all of it.
  const items = [
    { id: 'hear::c::1::sih', kind: 'hear', answer: 'sih', lineId: 'c::1' },
    { id: 'hear::c::9::sih', kind: 'hear', answer: 'sih', lineId: 'c::9' },
    { id: 'pairs::adik::adil', kind: 'pairs', options: ['adik', 'adil'] },
    { id: 'pairs::adik::aduk', kind: 'pairs', options: ['adik', 'aduk'] },
    { kind: 'flash', front: 'Kaki' },
    { id: 'blank::kaki', kind: 'blank', term: 'kaki' },
    { id: 'sentence::c::5', kind: 'sentence', lineId: 'c::5' },
    { id: 'listening::c::5', kind: 'listening', lineId: 'c::5' },
    { front: 'capek / lelah' }, { front: 'lelah' },
    { id: 'word::x', kind: 'word', term: 'makan' },
  ];
  deepEq(srsWordKeys(items[4]), ['w:kaki'], 'flash keyed by lowercased front');
  deepEq(srsWordKeys(items[8]), ['w:capek', 'w:lelah'], 'slash variants split');
  srsClearRecent();
  let prev = null;
  for (let i = 0; i < 400; i++) {
    const c = srsPickAvoidingRecent(items, srsWordKeys);
    const ck = srsWordKeys(c);
    if (prev && ck.some(x => prev.includes(x))) throw new Error('shared-word repeat ' + ck + ' at draw ' + i);
    srsNoteShown(ck); prev = ck;
  }
  // Array entries survive the reload too.
  const saved = srsRecentKeys();
  srsRecent = srsLoadRing();
  deepEq(srsRecentKeys(), saved, 'array ring entries restored from storage');
  srsClearRecent();
});

suite('relearn cap: one quick retry per card per day', () => {
  const t = Date.UTC(2026, 9, 29, 18);
  let s = fsrsNextState(null, 1, t);
  eq(s.due - t, RELEARN_MS, 'first Again on a new card: back in 10 minutes');
  s = fsrsNextState(s, 1, t + RELEARN_MS);
  eq(s.due - (t + RELEARN_MS), DAY_MS, 'second Again the same day: tomorrow, not another loop');
  // Again, Good, Again still counts as missed twice today.
  let r = fsrsNextState(fsrsNextState(null, 3, t - 5 * DAY_MS), 1, t);
  eq(r.due - t, RELEARN_MS, 'first lapse of a learned card: 10 minutes');
  r = fsrsNextState(r, 3, t + RELEARN_MS);
  r = fsrsNextState(r, 1, t + 2 * RELEARN_MS);
  eq(r.due - (t + 2 * RELEARN_MS), DAY_MS, 'Again/Good/Again within a day: tomorrow');
  // A day later the quick retry is available again.
  const later = t + 2 * RELEARN_MS + DAY_MS + 1;
  eq(fsrsNextState(r, 1, later).due - later, RELEARN_MS, 'next day: quick retry again');
});

// The whole experience, not one function: a review session played through to
// the end of the list with the same pool/picker/scheduler calls the pages make.
// Each earlier "same word again" bug passed every unit test and only showed up
// here — at the tail of a session, where the pool is small.
suite('full session to the end of the list: no word loops', () => {
  const realNow = Date.now;
  let clock = Date.UTC(2026, 9, 29, 18);
  Date.now = () => clock;
  try {
    for (const missRate of [0.3, 0.6]) {
      const deck = Array.from({ length: 300 }, (_, i) => ({ front: 'w' + i }));
      const srs = {};
      deck.forEach((d, i) => { srs[d.front] = i < 60
        ? { difficulty: 5, stability: 3, due: clock - DAY_MS, lastReview: clock - 4 * DAY_MS, reps: 2 }
        : { difficulty: 5, stability: 10, due: clock + 7 * DAY_MS, lastReview: clock - 3 * DAY_MS, reps: 3 }; });
      srsClearRecent();
      let seed = 11;
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      const shown = [], counts = {};
      let idle = 0;
      while (shown.length < 1000 && idle < 180) {        // up to 3h of waiting around
        const due = srsDuePool(deck, d => srs[d.front], false);
        if (!due.length) { clock += 60000; idle++; continue; }
        const c = srsPickAvoidingRecent(due, srsWordKeys);
        srsNoteShown(srsWordKeys(c));
        const prev = shown[shown.length - 1];
        if (prev === c.front) throw new Error(`back-to-back ${c.front} at miss rate ${missRate}`);
        shown.push(c.front);
        counts[c.front] = (counts[c.front] || 0) + 1;
        const x = rnd();
        srs[c.front] = fsrsNextState(srs[c.front], x < missRate ? 1 : x < missRate + 0.15 ? 2 : 3, clock);
        clock += 15000;
      }
      const worst = Math.max(...Object.values(counts));
      ok(worst <= 2, `miss rate ${missRate}: no card more than twice in a session (worst ${worst})`);
      ok(shown.length < 1000, `miss rate ${missRate}: the session runs out instead of cycling (${shown.length} cards)`);
      clock += 2 * DAY_MS;
    }
  } finally {
    Date.now = realNow;
    srsClearRecent();
  }
});

// A fake GitHub gist API: `tokens` is the set it accepts, `gist` its content.
function fakeGitHub(tokens, gistId) {
  const gh = { gist: null, calls: [] };
  globalThis.fetch = async (url, opts = {}) => {
    const auth = ((opts.headers || {}).Authorization || '').replace('Bearer ', '');
    gh.calls.push((opts.method || 'GET') + ' ' + url.replace(GH_API, ''));
    const res = (status, body) => ({ status, ok: status < 300, json: async () => body });
    if (!tokens.includes(auth)) return res(401, { message: 'Bad credentials' });
    if (url.endsWith('/gists/' + gistId)) {
      if (opts.method === 'PATCH') { gh.gist = JSON.parse(opts.body).files[SYNC_FILENAME].content; return res(200, {}); }
      return res(200, { id: gistId, files: gh.gist ? { [SYNC_FILENAME]: { content: gh.gist } } : {} });
    }
    return res(404, {});
  };
  return gh;
}

asyncSuite('sync: an expired token is detected, reported, and replaceable in place', async () => {
  localStorage.clear();
  localStorage.setItem(SYNC_TOKEN_KEY, 'old');
  localStorage.setItem(SYNC_GIST_KEY, 'g1');
  localStorage.setItem(SYNC_LAST_KEY, String(Date.now() - 60 * DAY_MS));
  localStorage.setItem('bahasa:flashcards:fsrs:v1', JSON.stringify({ kaki: { due: 1, lastReview: Date.now(), stability: 2, difficulty: 5, reps: 1 } }));
  const gh = fakeGitHub(['new'], 'g1');
  ok(syncRemoteStale(), 'two months without a sync reads as stale');
  let msg = '';
  try { await syncRemotePush(); } catch (e) { msg = e.message; }
  ok(/expired or been revoked/.test(msg), 'push says the token is dead, not just "HTTP 401"');
  ok(syncRemoteNeedsToken(), 'the dead token is remembered for every page to show');
  let badBoth = '';
  try { await syncRemoteReplaceToken('also-bad'); } catch (e) { badBoth = e.message; }
  ok(/rejected that token too/.test(badBoth), 'a second bad token is refused before saving');
  eq(localStorage.getItem(SYNC_TOKEN_KEY), 'old', 'refused token is not stored');
  await syncRemoteReplaceToken('new');
  ok(!syncRemoteNeedsToken(), 'new token clears the flag');
  eq(localStorage.getItem(SYNC_GIST_KEY), 'g1', 'same gist kept — nothing re-created');
  ok(!gh.calls.some(c => c.startsWith('POST')), 'no new gist created');
  ok(gh.gist && JSON.parse(gh.gist).data['bahasa:flashcards:fsrs:v1'].kaki, 'progress made while offline is pushed');
  ok(!syncRemoteStale(), 'no longer stale after the push');
  localStorage.clear();
  delete globalThis.fetch;
});

// ---- Voice drill answer matching ------------------------------------------

suite('voice: accepted phrases come from the meaning, not the notes', () => {
  deepEq(voiceAccepted('at / in / on — place, not motion'), ['at', 'in', 'on'],
    'explanation after the dash is not an answer');
  ok(voiceAccepted('tag question / seeking agreement — "right?"').includes('right'),
    'quoted gloss after the dash is accepted');
  ok(voiceAccepted('want; also "about to"').includes('about to'), 'semicolon alternatives + quotes');
  ok(voiceAccepted('I / me (polite, neutral)').includes('me'), 'parentheticals dropped');
  ok(!voiceAccepted('I / me (polite, neutral)').includes('polite'), 'parenthetical not accepted');
});

suite('voice: saying the meaning is correct', () => {
  const cases = [
    ['friend', 'friend'], ['a friend', 'friend'], ['eating', 'to eat'], ['it means to eat', 'to eat'],
    ['shirt', 'clothes / a shirt or top'], ['me', 'I / me (polite, neutral)'],
    ['2', 'two'], ['1000', 'thousand'], ['Monday', 'Monday'], ['right', 'tag question / seeking agreement — "right?"'],
    ['what', 'what'], ['go back', 'to go back / return'],
  ];
  cases.forEach(([said, back]) =>
    eq(voiceClassifyAnswer(said, back).kind, 'correct', `"${said}" for "${back}"`));
});

suite('voice: wrong meanings are not marked correct', () => {
  eq(voiceClassifyAnswer('motion', 'at / in / on — place, not motion').kind, 'unclear', 'note word is not an answer');
  eq(voiceClassifyAnswer('kitchen', 'bathroom').kind, 'unclear', 'different word');
  eq(voiceClassifyAnswer('the', 'the other one').kind, 'unclear', 'stopword alone does not match a content gloss');
});

suite('voice: self-grades and commands', () => {
  deepEq(voiceClassifyAnswer("I don't know", 'friend'), { kind: 'grade', grade: 1 }, "don't know");
  deepEq(voiceClassifyAnswer("don't know", 'to know'), { kind: 'grade', grade: 1 }, "don't know beats the gloss 'know'");
  deepEq(voiceClassifyAnswer('easy', 'friend'), { kind: 'grade', grade: 4 }, 'easy');
  deepEq(voiceClassifyAnswer('hard', 'friend'), { kind: 'grade', grade: 2 }, 'hard');
  deepEq(voiceClassifyAnswer('good', 'friend'), { kind: 'grade', grade: 3 }, 'good');
  eq(voiceClassifyAnswer('good', 'good / nice').kind, 'correct', '"good" for a card meaning good');
  deepEq(voiceClassifyAnswer('repeat', 'friend'), { kind: 'command', cmd: 'repeat' }, 'repeat');
  deepEq(voiceClassifyAnswer('skip', 'friend'), { kind: 'command', cmd: 'skip' }, 'skip');
  deepEq(voiceClassifyAnswer('go back', 'friend'), { kind: 'command', cmd: 'undo' }, 'go back');
  deepEq(voiceClassifyAnswer('stop', 'friend'), { kind: 'command', cmd: 'stop' }, 'stop');
  eq(voiceClassifyAnswer('', 'friend').kind, 'silent', 'silence');
  eq(voiceClassifyAnswer('I think it means to stop the car', 'friend').kind, 'unclear',
    'a long answer containing "stop" is not a command');
});

suite('voice: right-or-wrong confirmation', () => {
  deepEq(voiceClassifyConfirm('right'), { kind: 'grade', grade: 3 }, 'right');
  deepEq(voiceClassifyConfirm('yes'), { kind: 'grade', grade: 3 }, 'yes');
  deepEq(voiceClassifyConfirm('wrong'), { kind: 'grade', grade: 1 }, 'wrong');
  deepEq(voiceClassifyConfirm('no'), { kind: 'grade', grade: 1 }, 'no');
  deepEq(voiceClassifyConfirm('almost'), { kind: 'grade', grade: 2 }, 'almost');
  deepEq(voiceClassifyConfirm('easy'), { kind: 'grade', grade: 4 }, 'easy');
  deepEq(voiceClassifyConfirm('stop'), { kind: 'command', cmd: 'stop' }, 'stop');
  eq(voiceClassifyConfirm('').kind, 'silent', 'silence');
  ok(voiceIsResume('ok resume'), 'resume');
  ok(!voiceIsResume('hello there'), 'not resume');
});

suite('voice: spoken gloss drops the notes', () => {
  eq(voiceSpokenGloss('clothes / a shirt or top'), 'clothes, or a shirt or top', 'slashes become "or"');
  eq(voiceSpokenGloss('at / in / on — place, not motion'), 'at, or in, or on', 'notes after the dash dropped');
  eq(voiceSpokenGloss('I / me (polite, neutral)'), 'I, or me', 'parentheticals dropped');
});

suite('voice: recognizer spellings of one-word grades', () => {
  deepEq(voiceClassifyAnswer('Good.', 'friend'), { kind: 'grade', grade: 3 }, 'Good. with punctuation');
  deepEq(voiceClassifyAnswer('Could', 'friend'), { kind: 'grade', grade: 3 }, '"could" heard for good');
  deepEq(voiceClassifyAnswer('Easy!', 'friend'), { kind: 'grade', grade: 4 }, 'Easy!');
  deepEq(voiceClassifyAnswer('Heart', 'friend'), { kind: 'grade', grade: 2 }, '"heart" heard for hard');
  eq(voiceClassifyAnswer('heart', 'heart / liver').kind, 'correct', 'but "heart" is the meaning for hati');
});

suite('voice: go back', () => {
  deepEq(voiceClassifyAnswer('go back', 'to go'), { kind: 'command', cmd: 'undo' }, '"go back" on pergi goes back');
  deepEq(voiceClassifyAnswer('back', 'friend'), { kind: 'command', cmd: 'undo' }, '"back" alone');
  deepEq(voiceClassifyAnswer('previous word', 'friend'), { kind: 'command', cmd: 'undo' }, 'previous word');
  eq(voiceClassifyAnswer('go back', 'to go back / return').kind, 'correct', 'but it is the answer for kembali');
  eq(voiceClassifyAnswer('back', 'back (of the body)').kind, 'correct', 'and "back" is the answer for punggung');
  deepEq(voiceClassifyConfirm('go back'), { kind: 'command', cmd: 'undo' }, 'go back at right-or-wrong');
});

suite('voice: sound-alikes and more ways to say right', () => {
  eq(voiceClassifyAnswer('See', 'sea').kind, 'correct', '"see" for laut (sea)');
  eq(voiceClassifyAnswer('weak', 'week').kind, 'correct', '"weak" for minggu (week)');
  eq(voiceClassifyAnswer('fair', 'fare, or charge').kind, 'correct', '"fair" for ongkos (fare)');
  eq(voiceClassifyAnswer('nose', 'nose').kind, 'correct', 'unchanged word still matches');
  eq(voiceClassifyAnswer('see', 'to look / watch').kind, 'unclear', 'sound-alikes do not widen unrelated cards');
  deepEq(voiceClassifyConfirm('Great'), { kind: 'grade', grade: 3 }, 'great');
  deepEq(voiceClassifyConfirm("that's right"), { kind: 'grade', grade: 3 }, "that's right");
  deepEq(voiceClassifyConfirm('not right'), { kind: 'grade', grade: 1 }, 'not right is wrong');
  deepEq(voiceClassifyConfirm('nah'), { kind: 'grade', grade: 1 }, 'nah');
});

suite('voice: fixes from the phone session log', () => {
  deepEq(voiceClassifyAnswer('Again.', 'umbrella'), { kind: 'grade', grade: 1 }, '"again" is a miss');
  deepEq(voiceClassifyConfirm('again'), { kind: 'grade', grade: 1 }, '"again" at right-or-wrong');
  deepEq(voiceClassifyConfirm('Again, but again.'), { kind: 'grade', grade: 1 }, 'repeated again');
  eq(voiceClassifyAnswer('Wether.', 'weather').kind, 'correct', 'wether for weather');
  eq(voiceClassifyAnswer('Meet.', 'meat').kind, 'correct', 'meet for meat');
  eq(voiceClassifyAnswer('umbrela', 'umbrella').kind, 'correct', 'one-letter slip on a long word');
  eq(voiceClassifyAnswer('cat', 'car').kind, 'unclear', 'no slips on short words');
  eq(voiceClassifyAnswer('thirty', 'thirsty').kind, 'correct', 'one letter off counts (accepted leniency: thirty passes for thirsty)');
  deepEq(voiceClassifyConfirm('Heart.'), { kind: 'grade', grade: 2 }, 'heart at confirm = hard');
  deepEq(voiceClassifyConfirm('Hot'), { kind: 'grade', grade: 2 }, 'hot at confirm = hard');
  eq(voiceClassifyAnswer('hot', 'cold').kind, 'unclear', 'but "hot" as an answer is still an answer');
  deepEq(voiceClassifyConfirm('All right.'), { kind: 'grade', grade: 3 }, 'all right');
});

suite('voice: a grade word inside an answer is not a grade', () => {
  eq(voiceClassifyAnswer('No problem.', 'friend').kind, 'unclear', '"no problem" is not "no"');
  eq(voiceClassifyAnswer('bad luck', 'friend').kind, 'unclear', '"bad luck" is not "bad"');
  deepEq(voiceClassifyAnswer('no', 'friend'), { kind: 'grade', grade: 1 }, 'plain "no" still is');
  deepEq(voiceClassifyAnswer("that's easy", 'friend'), { kind: 'grade', grade: 4 }, "that's easy");
  deepEq(voiceClassifyAnswer('too hard', 'friend'), { kind: 'grade', grade: 2 }, 'too hard');
  deepEq(voiceClassifyAnswer("I don't know.", 'friend'), { kind: 'grade', grade: 1 }, "don't know");
});

suite('voice: synonyms match as whole phrases', () => {
  eq(voiceClassifyAnswer('take a break', 'to rest', ['take a break']).kind, 'correct', 'whole phrase');
  eq(voiceClassifyAnswer('taking a break', 'to rest', ['take a break']).kind, 'correct', 'inflected phrase');
  eq(voiceClassifyAnswer('take', 'to rest', ['take a break']).kind, 'unclear', 'one word of it is not enough');
  eq(voiceClassifyAnswer('when', 'in terms of', ['when it comes to']).kind, 'unclear', '"when" alone is not "when it comes to"');
});

suite('voice: actually right / wrong', () => {
  deepEq(voiceClassifyAnswer('actually right', 'friend'), { kind: 'command', cmd: 'override-right' }, 'actually right');
  deepEq(voiceClassifyAnswer('that was wrong', 'friend'), { kind: 'command', cmd: 'override-wrong' }, 'that was wrong');
  deepEq(voiceClassifyConfirm('that was right'), { kind: 'grade', grade: 3 }, 'at right-or-wrong it answers the question');
  eq(voiceShortGloss('clothes / a shirt or top'), 'clothes', 'short gloss is the first meaning');
  eq(voiceShortGloss('key; to lock'), 'key', 'short gloss stops at a semicolon');
});

suite('shared order: every page picks the same next word', () => {
  srsClearRecent();
  const now = Date.now();
  const deck = ['satu', 'dua', 'tiga', 'empat', 'lima', 'enam'].map(front => ({ front }));
  const srs = { dua: { due: now - 5000, stability: 1, difficulty: 5 }, lima: { due: now - 90000, stability: 1, difficulty: 5 },
                enam: { due: now + 99999, stability: 1, difficulty: 5 } };
  const st = d => srs[d.front], id = d => d.front;
  const due = srsDuePool(deck, st, false);
  eq(srsPickInOrder(due, srsWordKeys, st, id).front, 'lima', 'most overdue review first');
  const shuffled = due.slice().reverse();
  eq(srsPickInOrder(shuffled, srsWordKeys, st, id).front, 'lima', 'same answer whatever order the pool comes in');
  srsNoteShown(srsWordKeys({ front: 'lima' }));
  eq(srsPickInOrder(due, srsWordKeys, st, id).front, 'dua', 'skips the word just shown');
  const fresh = deck.filter(d => !srs[d.front]);
  const a = srsQueueOrder(fresh, st, id).map(d => d.front).join();
  const b = srsQueueOrder(fresh.slice().reverse(), st, id).map(d => d.front).join();
  eq(a, b, 'new words come in one fixed order');
  srsClearRecent();
});

suite('shared order: a whole session still never loops a word', () => {
  const realNow = Date.now;
  let clock = Date.UTC(2026, 10, 23, 18);
  Date.now = () => clock;
  try {
    const deck = Array.from({ length: 200 }, (_, i) => ({ front: 'w' + i }));
    const srs = {};
    deck.forEach((d, i) => { if (i < 40) srs[d.front] = { difficulty: 5, stability: 3, due: clock - DAY_MS * (1 + i % 3), lastReview: clock - 4 * DAY_MS, reps: 2 }; });
    srsClearRecent();
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const shown = [], counts = {};
    let idle = 0;
    while (shown.length < 400 && idle < 120) {
      const due = srsDuePool(deck, d => srs[d.front], false);
      if (!due.length) { clock += 60000; idle++; continue; }
      const c = srsPickInOrder(due, srsWordKeys, d => srs[d.front], d => d.front);
      srsNoteShown(srsWordKeys(c));
      if (shown[shown.length - 1] === c.front) throw new Error('back-to-back ' + c.front);
      shown.push(c.front);
      counts[c.front] = (counts[c.front] || 0) + 1;
      srs[c.front] = fsrsNextState(srs[c.front], rnd() < 0.4 ? 1 : 3, clock);
      clock += 15000;
    }
    ok(Math.max(...Object.values(counts)) <= 2, 'no word more than twice');
  } finally {
    Date.now = realNow;
    srsClearRecent();
  }
});

// ---- Sync writes: one at a time, retried, extra files ride along -----------

// A gist that can be told to refuse writes, and that records whether two
// writes were ever in flight at once.
function flakyGist(gistId, refuse) {
  const g = { files: {}, patches: 0, inFlight: 0, maxInFlight: 0, keepalive: [] };
  globalThis.fetch = async (url, opts = {}) => {
    const res = (status, body) => ({ status, ok: status < 300, json: async () => body });
    if (!url.endsWith('/gists/' + gistId)) return res(404, {});
    if (opts.method !== 'PATCH') {
      const files = {};
      for (const [k, v] of Object.entries(g.files)) files[k] = { content: v };
      return res(200, { id: gistId, files });
    }
    g.inFlight++; g.maxInFlight = Math.max(g.maxInFlight, g.inFlight);
    g.keepalive.push(!!opts.keepalive);
    await new Promise(r => setTimeout(r, 5));
    g.inFlight--;
    g.patches++;
    const status = refuse.length ? refuse.shift() : 200;
    if (status === 200) for (const [k, v] of Object.entries(JSON.parse(opts.body).files)) g.files[k] = v.content;
    return res(status, {});
  };
  return g;
}

asyncSuite('sync: a refused write is retried before it counts as an error', async () => {
  localStorage.clear();
  localStorage.setItem(SYNC_TOKEN_KEY, 't'); localStorage.setItem(SYNC_GIST_KEY, 'g2');
  const saved = syncRetryDelays; syncRetryDelays = [0, 0, 0];
  try {
    const g = flakyGist('g2', [409, 403]);
    await syncRemotePush();
    eq(g.patches, 3, 'two refusals, then it went through');
    ok(g.files[SYNC_FILENAME], 'progress landed');
    eq(localStorage.getItem(SYNC_ERR_KEY), null, 'no error recorded');
    flakyGist('g2', [500, 500, 500, 500]);
    let msg = '';
    try { await syncRemotePush(); } catch (e) { msg = e.message; }
    ok(/HTTP 500/.test(msg), 'gives up after the retries, with the status');
    ok(/HTTP 500/.test(JSON.parse(localStorage.getItem(SYNC_ERR_KEY)).msg), 'and records it for the next look');
  } finally { syncRetryDelays = saved; localStorage.clear(); delete globalThis.fetch; }
});

asyncSuite('sync: writes never overlap, and attached files ride along', async () => {
  localStorage.clear();
  localStorage.setItem(SYNC_TOKEN_KEY, 't'); localStorage.setItem(SYNC_GIST_KEY, 'g3');
  const g = flakyGist('g3', []);
  syncAttachFile('voice-debug-log.json', '{"log":[1]}');
  await Promise.all([syncRemotePush(), syncRemotePush(), syncRemotePush()]);
  eq(g.maxInFlight, 1, 'one write at a time');
  eq(g.files['voice-debug-log.json'], '{"log":[1]}', 'the attached log went up with progress');
  const before = g.patches;
  await syncRemotePush();
  eq(g.patches, before + 1, 'a later push is one write');
  localStorage.clear(); delete globalThis.fetch;
});

asyncSuite('sync: the save on leaving works with a big progress file', async () => {
  localStorage.clear();
  localStorage.setItem(SYNC_TOKEN_KEY, 't'); localStorage.setItem(SYNC_GIST_KEY, 'g4');
  const log = {};
  for (let i = 0; i < 2000; i++) log[1e12 + i] = { g: 3, k: 'flash', n: 0, i: 'word' + i };
  localStorage.setItem('bahasa:reviewLog:v1', JSON.stringify(log));
  const g = flakyGist('g4', []);
  await syncRemoteFlush();
  eq(g.keepalive[0], false, 'no keepalive for a body over 64 KB (browsers refuse it)');
  ok(g.files[SYNC_FILENAME] && g.files[SYNC_FILENAME].length > 64000, 'the large file was sent');
  localStorage.clear(); delete globalThis.fetch;
});

suite('refresh: seen words, most likely forgotten first', () => {
  const now = Date.now();
  const st = {
    lupa: { stability: 2, lastReview: now - 30 * DAY_MS, due: now + 99 * DAY_MS, difficulty: 5 },     // long gone
    agak: { stability: 10, lastReview: now - 10 * DAY_MS, due: now + 99 * DAY_MS, difficulty: 5 },    // slipping
    baru: { stability: 50, lastReview: now - 1 * DAY_MS, due: now + 99 * DAY_MS, difficulty: 5 },     // fresh
    kini: { stability: 1, lastReview: now, due: now + DAY_MS, difficulty: 5 },                        // just seen
  };
  const items = ['baru', 'agak', 'kini', 'lupa', 'tidak-pernah'].map(front => ({ front }));
  const order = srsWeakestOrder(items, d => st[d.front], d => d.front).map(d => d.front);
  deepEq(order, ['lupa', 'agak'], 'weakest first; fresh, just-seen and never-seen words left out');
  ok(srsRecallNow(st.lupa) < srsRecallNow(st.agak), 'recall estimate falls with time since review');
  eq(srsRecallNow(undefined), 0, 'an unseen word has no recall estimate');
});

suite('new words: priority rank first, then the fixed hash order', () => {
  const now = Date.now();
  const st = { lama: { due: now - DAY_MS, stability: 3, lastReview: now - 4 * DAY_MS } };
  const items = [
    { front: 'zzz' }, { front: 'terima', rank: 1 }, { front: 'lama', rank: 50 },
    { front: 'kasih', rank: 0 }, { front: 'blank::kasih', rank: 100000 }, { front: 'yyy' },
  ];
  const order = srsQueueOrder(items, d => st[d.front], d => d.front).map(d => d.front);
  eq(order[0], 'lama', 'a due review still comes before any new word, whatever its rank');
  deepEq(order.slice(1, 4), ['kasih', 'terima', 'blank::kasih'], 'ranked new words in rank order, quiz offsets after');
  deepEq(order.slice(4).sort(), ['yyy', 'zzz'], 'unranked new words come last');
});

suite('merged duplicate cards keep their progress', () => {
  const saved = Object.assign({}, SRS_ALIASES);
  Object.keys(SRS_ALIASES).forEach(k => delete SRS_ALIASES[k]);
  Object.assign(SRS_ALIASES, { membaca: 'baca', begitu: 'gitu / begitu', mengirim: 'kirim' });
  const known = { stability: 40, due: 9e12, lastReview: 1 };
  const mine = { stability: 2, due: 9e12, lastReview: 2 };
  const store = { membaca: known, begitu: known, 'gitu / begitu': mine };
  ok(srsMigrateAliases(store, ''), 'reports a change');
  eq(store.baca, known, 'a word known under its removed name is known under the kept one');
  eq(store['gitu / begitu'], mine, 'never overwrites progress the kept card already has');
  ok(!('kirim' in store), 'no state is invented when the removed name had none');
  ok(!srsMigrateAliases(store, ''), 'second run is a no-op');
  const quiz = { 'blank::membaca': known };
  srsMigrateAliases(quiz, 'blank::');
  eq(quiz['blank::baca'], known, 'quiz progress moves with the prefix');
  Object.keys(SRS_ALIASES).forEach(k => delete SRS_ALIASES[k]);
  Object.assign(SRS_ALIASES, saved);
});

suite('a second way to say it waits until the first is learned', () => {
  const now = Date.now();
  const items = [
    { front: 'lalu', rank: 1, after: 'terus' }, { front: 'terus', rank: 2 },
    { front: 'kasih', rank: 3 }, { front: 'zzz' },
  ];
  let st = {};
  const order = () => srsQueueOrder(items, d => st[d.front], d => d.front).map(d => d.front);
  deepEq(order(), ['terus', 'kasih', 'zzz', 'lalu'],
    'unlearned first word: its synonym goes behind every other new word, even unranked ones');
  st = { terus: { stability: 1, due: now + 9e9, lastReview: now } };
  eq(order().indexOf('lalu'), 3, 'seen once but not yet learned (stability < 3 days): still held');
  st = { terus: { stability: 5, due: now + 9e9, lastReview: now } };
  deepEq(order().slice(1), ['lalu', 'kasih', 'zzz'], 'learned: the synonym goes back to its rank');
  st = { lalu: { stability: 2, due: now - 1, lastReview: now - DAY_MS } };
  eq(order()[0], 'lalu', 'a synonym already in review is never held back');
  eq(srsHeldBack({ front: 'x', after: 'y' }, () => null), true, 'held when the first word has no state');
  eq(srsHeldBack({ front: 'x' }, () => null), false, 'a word with no synonym group is never held');
});

// ---- Say it ----------------------------------------------------------------

suite('say it: spoken and formal forms count as the same word', () => {
  deepEq(sayWords('Saya nggak mau, udah!'), sayWords('saya tidak mau sudah'), 'nggak = tidak, udah = sudah, punctuation ignored');
  deepEq(sayWords('Saya makan dulu, lalu tidur.'), sayWords('saya makan dulu terus tidur'), 'same-meaning group: lalu = terus');
  deepEq(sayWords('makan dulu, habis itu tidur'), sayWords('makan dulu terus tidur'), 'a two-word form (habis itu) matches as one word');
  deepEq(sayWords('Saya punya 2 anak'), ['saya', 'punya', 'dua', 'anak'], 'recogniser digits become number words');
  deepEq(sayWords('Jalan-jalan, yuk'), ['jalan-jalan', 'yuk'], 'hyphenated words stay whole');
});

suite('say it: comparing an answer with the model', () => {
  const model = 'Saya makan dulu, terus tidur.';
  let r = sayCompare('saya makan dulu terus tidur', model);
  eq(r.off, 0, 'exact answer: nothing off'); eq(r.grade, 3, 'suggests Good');
  r = sayCompare('aku makan dulu, lalu tidur', model);
  eq(r.off, 0, 'aku/saya and lalu/terus still a match');
  r = sayCompare('saya makan terus tidur', model);
  eq(r.off, 1, 'one word left out'); eq(r.grade, 2, 'suggests Hard');
  deepEq(r.modelMarks.filter(x => !x.ok).map(x => x.w), ['dulu'], 'marks the missing word');
  r = sayCompare('saya minum dulu terus tidur', model);
  eq(r.off, 1, 'one wrong word counts as one off, not two');
  deepEq(r.extra, ['minum'], 'and lists what you said instead');
  r = sayCompare('tidur', model);
  eq(r.grade, 1, 'mostly missing: suggests Again');
  eq(sayCompare('', model).off, 5, 'nothing said: everything missing');
});

suite('say it, hands-free: one utterance is an attempt, a command or "don\'t know"', () => {
  const model = 'Saya makan dulu, terus tidur.';
  eq(sayClassify([], model).kind, 'silent', 'nothing heard');
  eq(sayClassify(['', '  '], model).kind, 'silent', 'only blanks heard');
  let r = sayClassify(['aku makan dulu lalu tidur'], model);
  eq(r.kind, 'compared', 'a sentence is an attempt'); eq(r.grade, 3, 'and a match is Good');
  r = sayClassify(['saya makan tidur', 'saya makan dulu terus tidur'], model);
  eq(r.grade, 3, 'of several recognizer guesses, the closest one is scored');
  eq(r.said, 'saya makan dulu terus tidur', 'and reported as what was heard');
  deepEq(sayClassify(['nggak tahu'], model), { kind: 'grade', grade: 1 }, 'nggak tahu = don\'t know = Again');
  deepEq(sayClassify(["I don't know"], model), { kind: 'grade', grade: 1 }, 'English don\'t know too');
  eq(sayClassify(['ulang'], model).cmd, 'repeat', 'ulang repeats');
  eq(sayClassify(['Lewat.'], model).cmd, 'skip', 'lewat skips');
  eq(sayClassify(['berhenti'], model).cmd, 'stop', 'berhenti stops');
  eq(sayClassify(['go back'], model).cmd, 'undo', 'English commands still work');
  eq(sayClassify(['actually right'], model).cmd, 'override-right', 'actually right regrades the one before');
  eq(sayClassify(['saya kembali'], model).kind, 'compared', 'a command word inside a sentence is part of the attempt');
  eq(sayClassify(['Saya tidak tahu.'], 'Saya tidak tahu.').grade, 3, 'saying a sentence that IS "saya tidak tahu" is right, not don\'t know');
});
