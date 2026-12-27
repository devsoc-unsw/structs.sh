// endChecks.ts: what /crumbs must show once the game is over (3a.4).
// shareTextOf is what Share copies; endDifference checks the Score, badge,
// reason and last word; streakDifference the streak badge; shareDifference the
// share note and the texts the clipboard's stand-in holds. Each is null for the
// right page and says something for a page with one thing wrong; the words are
// not pinned. The right page is written out by hand in endTestKit.mjs from the
// contract. Every input is deep-frozen, so a mutation throws.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { copy, deepFreeze, show } from './crumbsTestKit.mjs';
import {
  ALL_MISSED, AWAY, BADGE, DATED_ARRAY, GAMES, HEADER_OF, LOADING, NOTE_OF, daysWith, missed, over, ready, rightEnd, running,
  shareByHand, solved, streakBadge, streakByHand,
} from './endTestKit.mjs';

const { endDifference, shareDifference, shareTextOf, streakDifference } = await import('./endChecks.ts');

const ARRAY = [...DATED_ARRAY, 'undated'];
const CHECKS = {
  endDifference: (watch, _share, _days, seen) => endDifference(watch, seen),
  streakDifference: (watch, _share, days, seen) => streakDifference(watch, days, seen),
  shareDifference: (watch, share, days, seen) => shareDifference(watch, share, days, seen),
};
const run = (name, watch, share, days, seen) => CHECKS[name](...[watch, share, days, seen].map(deepFreeze));
const call = (name, watch, share, days, seen) => `${name}(${show(watch)}, ${show(share)}, ${show(days)}, ${show(seen)})`;
const right = (name, watch, share, days, seen, why) =>
  assert.equal(run(name, watch, share, days, seen), null, `${call(name, watch, share, days, seen)} should be null: ${why}`);
const wrong = (name, watch, share, days, seen, why) => {
  const said = run(name, watch, share, days, seen);
  assert.ok(typeof said === 'string' && said.length > 0, `${call(name, watch, share, days, seen)} should say what is wrong: ${why}; got ${show(said)}`);
};
const share = (status, asked) => ({ status, asked });
const COPIED = share('copied', 1);
/** A game over with the days already holding it, as the extractor gives them. */
const ended = (reply, tries = GAMES[reply], before = []) => {
  const watch = over(reply, tries);
  const days = reply === 'undated' ? daysWith(...before) : { ...daysWith(...before), [reply]: { values: watch.board.values, tries } };
  return { watch, days };
};
/** The right page with one part changed. */
const changed = (seen, part, value) => ({ ...copy(seen), [part]: value });

describe('shareTextOf', () => {
  it('copies the contract\'s example exactly', () => {
    const text = shareTextOf('bubble', deepFreeze([solved(9, false), solved(11, true), missed('Took 5 passes — needed 4')]), 2);
    assert.equal(text, 'Structs CRUMBS #21 · Bubble sort · Goal 11\n9\n11 ⭐\n✗\nStreak: 2 days 🔥\nstructs.sh/crumbs', `the example in the contract; got ${show(text)}`);
  });
  it('has each crumb\'s number, title and goal, slow- replies too', () => {
    const tries = [solved(1, false), solved(2, false), solved(3, false)];
    for (const reply of [...ARRAY, ...ARRAY.map((name) => `slow-${name}`)]) {
      const plainName = reply.replace(/^slow-/, '');
      const streak = plainName === 'undated' ? null : 1;
      const want = [HEADER_OF[plainName], '1', '2', '3', ...(streak === null ? [] : ['Streak: 1 day 🔥']), 'structs.sh/crumbs'].join('\n');
      assert.equal(shareTextOf(reply, deepFreeze(tries), streak), want, `${reply}'s share text`);
    }
  });
  it('one line per try as its chip, a star at the goal and a cross for a miss', () => {
    for (const reply of DATED_ARRAY) {
      assert.equal(shareTextOf(reply, deepFreeze(GAMES[reply]), 3), shareByHand(reply, GAMES[reply], 3), `${reply}'s tries ${show(GAMES[reply])}`);
    }
    assert.equal(shareTextOf('bubble', deepFreeze(ALL_MISSED), 1), 'Structs CRUMBS #21 · Bubble sort · Goal 11\n✗\n✗\n✗\nStreak: 1 day 🔥\nstructs.sh/crumbs', 'three misses');
  });
  it('the streak line says 1 day, N days, and is not there for an undated crumb', () => {
    const tries = deepFreeze(GAMES.avl);
    const lines = (streak) => shareTextOf('avl', tries, streak).split('\n');
    assert.equal(lines(1).at(-2), 'Streak: 1 day 🔥', 'one day, not days');
    assert.equal(lines(2).at(-2), 'Streak: 2 days 🔥', 'two days');
    assert.equal(lines(6).at(-2), 'Streak: 6 days 🔥', 'six days');
    assert.deepEqual(shareTextOf('undated', deepFreeze(GAMES.undated), null).split('\n'), [HEADER_OF.undated, '34 ⭐', '30', '31', 'structs.sh/crumbs'], 'no streak line for the undated crumb');
  });
});

describe('nothing to compare', () => {
  const someSeen = rightEnd(over('bubble', GAMES.bubble), daysWith('bubble'), COPIED);
  it('away or loading: every check is null, whatever the page shows', () => {
    for (const watch of [AWAY, LOADING]) {
      for (const name of Object.keys(CHECKS)) {
        for (const seen of [null, someSeen]) right(name, watch, COPIED, daysWith('bubble'), seen, `${watch.status}: no game to compare`);
      }
    }
  });
  it('ready or running: endDifference and shareDifference are null, whatever the page shows', () => {
    for (const watch of [ready('bubble', []), ready('bubble', [solved(11, true)], 'after'), running('bubble', [solved(11, true), solved(9, false)])]) {
      for (const name of ['endDifference', 'shareDifference']) {
        for (const seen of [null, someSeen]) right(name, watch, COPIED, daysWith('bubble'), seen, `${watch.status}: not over yet`);
      }
    }
  });
  it('over with no page to compare is a difference for each check', () => {
    const { watch, days } = ended('bubble');
    for (const name of Object.keys(CHECKS)) wrong(name, watch, COPIED, days, null, 'the game is over, yet the page shows nothing');
  });
  it('ready or running with no page is a difference for the streak', () => {
    for (const watch of [ready('bubble', []), running('bubble', [])]) wrong('streakDifference', watch, COPIED, {}, null, `${watch.status}: a game is being played`);
  });
});

describe('the right page gives null', () => {
  const games = { ...GAMES, allMissed: ALL_MISSED };
  const shares = [[share('quiet', 0), null], [share('quiet', 0), 'copies'], [share('copied', 1), 'copies'], [share('copied', 3), 'copies'],
    [share('failed', 1), 'refuses'], [share('failed', 2), 'refuses'], [share('failed', 0), 'missing'], [share('failed', 0), 'copies']];
  for (const [label, tries] of Object.entries(games)) {
    const reply = label === 'allMissed' ? 'bubble' : label;
    it(`${label}: every share note and stand-in, with and without earlier days`, () => {
      for (const before of [[], ['quicksort'], ['quicksort', 'bubble', 'insertion', 'avl', 'forced-order'].filter((name) => name !== reply)]) {
        const { watch, days } = ended(reply, tries, before);
        for (const [shared, mode] of shares) {
          const seen = rightEnd(watch, days, shared, mode);
          for (const name of Object.keys(CHECKS)) right(name, watch, shared, days, seen, `${label} after ${show(before)}, ${show(shared)}`);
        }
      }
    });
  }
  it('the contract\'s example: the best is not last, a miss after a solved goal try shows the badge and the reason', () => {
    const tries = [solved(9, false), solved(11, true), missed('Took 5 passes — needed 4')];
    const { watch, days } = ended('bubble', tries, ['quicksort']);
    const seen = {
      score: 'Highest 11', badge: 'Goal reached ⭐', miss: 'Took 5 passes — needed 4',
      messages: ['Copied!', 'You reached the goal! Your highest score was 11.'], streak: '2 days 🔥',
      clipboard: { mode: 'copies', texts: ['Structs CRUMBS #21 · Bubble sort · Goal 11\n9\n11 ⭐\n✗\nStreak: 2 days 🔥\nstructs.sh/crumbs'] },
    };
    for (const name of Object.keys(CHECKS)) right(name, watch, COPIED, days, seen, 'written out by hand from the contract');
  });
  it('the best try first, solved but short of the goal, and all three missed', () => {
    const cases = [
      ['quicksort', [solved(36, true), solved(30, false), solved(34, true)], { score: 'Highest 36', badge: BADGE, miss: null, word: 'You reached the goal! Your highest score was 36.' }],
      ['insertion', [missed('Insertion made 20 comparisons — merge made 17'), solved(9, false), solved(8, false)], { score: 'Highest 9', badge: null, miss: null, word: 'Out of tries. Your highest score was 9.' }],
      ['bubble', ALL_MISSED, { score: null, badge: null, miss: 'Took 3 passes — needed 4', word: 'Out of tries.' }],
    ];
    for (const [reply, tries, { score, badge, miss, word }] of cases) {
      const { watch, days } = ended(reply, tries);
      right('endDifference', watch, COPIED, days, { score, badge, miss, messages: ['Copied!', word], streak: '1 day 🔥', clipboard: null }, `${reply} ${show(tries)} by hand`);
    }
  });
  it('endDifference checks only the second message; shareDifference only the first', () => {
    const { watch, days } = ended('avl', GAMES.avl);
    const seen = rightEnd(watch, days, COPIED);
    right('endDifference', watch, COPIED, days, changed(seen, 'messages', ['Couldn’t copy — try again.', seen.messages[1]]), 'the share note is not endDifference\'s');
    right('shareDifference', watch, COPIED, days, changed(seen, 'messages', ['Copied!', 'Out of tries.']), 'the last word is not shareDifference\'s');
    right('endDifference', watch, COPIED, days, changed(seen, 'streak', null), 'the streak is not endDifference\'s');
    right('shareDifference', watch, COPIED, days, changed(seen, 'score', 'Highest 1'), 'the score is not shareDifference\'s');
  });
});

describe('endDifference reports each wrong part', () => {
  const { watch, days } = ended('quicksort', [solved(30, false), solved(36, true), solved(34, true)]);
  const seen = rightEnd(watch, days, COPIED);
  const cases = [
    ['score', 'Lowest 36', 'the label is Lowest, not Highest'],
    ['score', 'Highest 34', 'the last score instead of the best'],
    ['score', '36', 'the label is missing'],
    ['score', null, 'the score is missing'],
    ['badge', null, 'the badge is missing'],
    ['badge', 'Goal reached', 'the badge has no star'],
    ['miss', 'Took 5 passes — needed 4', 'a reason though the last try solved'],
    ['messages', ['Copied!', 'Out of tries. Your highest score was 36.'], 'the goal was reached'],
    ['messages', ['Copied!', 'You reached the goal! Your highest score was 34.'], 'the last score instead of the best'],
    ['messages', ['Copied!', 'You reached the goal! Your lowest score was 36.'], 'lowest instead of highest'],
    ['messages', ['Copied!', ''], 'the last word is empty'],
    ['messages', ['You reached the goal! Your highest score was 36.'], 'the share note is missing'],
    ['messages', ['Copied!', 'You reached the goal! Your highest score was 36.', ''], 'one message too many'],
    ['messages', [], 'no messages'],
  ];
  for (const [part, value, why] of cases) it(`${part}: ${why}`, () => wrong('endDifference', watch, COPIED, days, changed(seen, part, value), why));

  it('no goal reached: an extra badge, and the wrong last word', () => {
    const short = ended('insertion', [solved(8, false), solved(9, false), solved(7, false)]);
    const page = rightEnd(short.watch, short.days, COPIED);
    wrong('endDifference', short.watch, COPIED, short.days, changed(page, 'badge', BADGE), 'no try reached the goal');
    wrong('endDifference', short.watch, COPIED, short.days, changed(page, 'messages', ['Copied!', 'You reached the goal! Your highest score was 9.']), 'no try reached the goal');
    wrong('endDifference', short.watch, COPIED, short.days, changed(page, 'messages', ['Copied!', 'Out of tries.']), 'a try solved');
    wrong('endDifference', short.watch, COPIED, short.days, changed(page, 'score', 'Highest 7'), 'the last score instead of the best');
  });
  it('a miss after a solved goal try: the badge and the reason must both be there', () => {
    const { watch: game, days: had } = ended('bubble');
    const page = rightEnd(game, had, COPIED);
    wrong('endDifference', game, COPIED, had, changed(page, 'badge', null), 'the best try reached the goal');
    wrong('endDifference', game, COPIED, had, changed(page, 'miss', null), 'the last try missed');
    wrong('endDifference', game, COPIED, had, changed(page, 'miss', 'Took 4 passes — needed 4'), 'the reason is not the last try\'s');
    wrong('endDifference', game, COPIED, had, changed(page, 'messages', ['Copied!', 'Out of tries. Your highest score was 11.']), 'the best try reached the goal');
  });
  it('all three missed: no score, no badge, the last reason, Out of tries.', () => {
    const { watch: game, days: had } = ended('bubble', ALL_MISSED);
    const page = rightEnd(game, had, COPIED);
    wrong('endDifference', game, COPIED, had, changed(page, 'score', 'Highest 0'), 'nothing solved');
    wrong('endDifference', game, COPIED, had, changed(page, 'badge', BADGE), 'nothing solved');
    wrong('endDifference', game, COPIED, had, changed(page, 'miss', 'Took 5 passes — needed 4'), 'the first reason instead of the last');
    wrong('endDifference', game, COPIED, had, changed(page, 'messages', ['Copied!', 'Out of tries. Your highest score was 0.']), 'nothing solved');
  });
});

describe('streakDifference reports each wrong badge', () => {
  const pageWith = (streak) => ({ score: null, badge: null, miss: null, messages: ['', ''], streak, clipboard: null });
  it('right while ready, running and over, as the days are', () => {
    const cases = [
      [ready('bubble', []), {}, null], [ready('bubble', []), daysWith('quicksort'), '1 day 🔥'],
      [running('insertion', [solved(1, false)]), daysWith('quicksort', 'bubble'), '2 days 🔥'],
      [running('insertion', []), daysWith('quicksort', 'bubble', 'insertion', 'avl'), '3 days 🔥'],
      [ready('undated', []), daysWith(...DATED_ARRAY), null], [over('undated', GAMES.undated), daysWith(...DATED_ARRAY), null],
      [over('avl', GAMES.avl), daysWith('bubble', 'insertion', 'avl'), '3 days 🔥'],
    ];
    for (const [watch, days, badge] of cases) {
      assert.equal(streakBadge(streakByHand(days, watch.board.reply)), badge, 'the case agrees with the hand count');
      right('streakDifference', watch, COPIED, days, pageWith(badge), `${watch.board.reply} ${watch.status} after ${show(Object.keys(days))}`);
    }
  });
  const cases = [
    [ready('bubble', []), {}, '0 days 🔥', 'a streak of 0 is not shown'],
    [ready('bubble', []), daysWith('quicksort'), null, 'the day before is finished'],
    [ready('bubble', []), daysWith('quicksort'), '1 days 🔥', 'one day, not days'],
    [ready('bubble', []), daysWith('quicksort'), '1 day', 'no fire'],
    [ready('bubble', []), daysWith('quicksort'), '2 days 🔥', 'bubble is not finished yet'],
    [ready('insertion', []), daysWith('quicksort', 'bubble'), '2 day 🔥', 'two days, not day'],
    [ready('quicksort', []), daysWith('bubble', 'insertion'), '2 days 🔥', 'later days do not count'],
    [running('avl', []), daysWith('quicksort', 'insertion'), '2 days 🔥', 'bubble is a gap'],
    [over('avl', GAMES.avl), daysWith('insertion', 'avl'), '1 day 🔥', 'avl\'s own day counts once over'],
    [over('avl', GAMES.avl), daysWith('insertion', 'avl'), null, 'a streak of two is shown'],
    [ready('undated', []), daysWith('quicksort'), '1 day 🔥', 'an undated crumb never has a streak'],
  ];
  for (const [watch, days, badge, why] of cases) {
    it(`${watch.board.reply} ${watch.status}, ${show(badge)}: ${why}`, () => {
      wrong('streakDifference', watch, COPIED, days, pageWith(badge), why);
    });
  }
});

describe('shareDifference reports each wrong note and text', () => {
  const { watch, days } = ended('bubble', GAMES.bubble, ['quicksort']);
  const text = shareByHand('bubble', GAMES.bubble, 2);
  const page = (shared, mode = 'copies') => rightEnd(watch, days, shared, mode);
  const withTexts = (shared, texts, mode = 'copies') => changed(page(shared, mode), 'clipboard', { mode, texts });
  const lines = text.split('\n');
  const lastWord = () => 'You reached the goal! Your highest score was 11.';
  const cases = [
    [share('copied', 1), changed(page(share('copied', 1)), 'messages', ['', lastWord()]), 'the note is empty after Copied'],
    [share('copied', 1), changed(page(share('copied', 1)), 'messages', [NOTE_OF.failed, lastWord()]), 'the note failed though it copied'],
    [share('failed', 1), changed(page(share('failed', 1), 'refuses'), 'messages', ['Copied!', lastWord()]), 'Copied! though it refused'],
    [share('failed', 0), changed(page(share('failed', 0), 'missing'), 'messages', ['Couldn\'t copy — try again.', lastWord()]), 'a straight apostrophe'],
    [share('failed', 0), changed(page(share('failed', 0), 'missing'), 'messages', ['Couldn’t copy - try again.', lastWord()]), 'a hyphen, not an em dash'],
    [share('quiet', 0), changed(page(share('quiet', 0), null), 'messages', ['Copied!', lastWord()]), 'a note before any Share'],
    [share('copied', 1), changed(page(share('copied', 1)), 'messages', [lastWord()]), 'the note is missing'],
    [share('copied', 1), changed(page(share('copied', 1)), 'messages', []), 'no messages'],
    [share('copied', 1), withTexts(share('copied', 1), []), 'the copied text is missing'],
    [share('copied', 1), withTexts(share('copied', 1), [text, text]), 'one text too many'],
    [share('copied', 2), withTexts(share('copied', 2), [text]), 'one text too few'],
    [share('copied', 2), withTexts(share('copied', 2), [shareByHand('bubble', GAMES.bubble, 1), text]), 'one text stale: the streak before this game'],
    [share('failed', 2), withTexts(share('failed', 2), [text, shareByHand('bubble', ALL_MISSED, 2)], 'refuses'), 'one text of other tries'],
    [share('copied', 1), withTexts(share('copied', 1), [lines.filter((line) => !line.startsWith('Streak')).join('\n')]), 'the streak line is missing'],
    [share('copied', 1), withTexts(share('copied', 1), [text.replace('Streak: 2 days', 'Streak: 1 day')]), 'the streak line is wrong'],
    [share('copied', 1), withTexts(share('copied', 1), [text.replace('Streak: 2 days', 'Streak: 2 day')]), 'two days, not day'],
    [share('copied', 1), withTexts(share('copied', 1), [`${text}\n`]), 'a line at the end'],
    [share('copied', 1), withTexts(share('copied', 1), [text.replace('Bubble sort', 'Bubble Sort')]), 'the title is wrong'],
    [share('copied', 1), withTexts(share('copied', 1), [text.replace('11 ⭐', '11')]), 'the star is missing'],
    [share('copied', 1), changed(page(share('copied', 1)), 'clipboard', null), 'a text was asked, yet no stand-in'],
    [share('failed', 0), withTexts(share('failed', 0), [text], 'missing'), 'nothing was asked of a missing clipboard'],
    [share('quiet', 0), withTexts(share('quiet', 0), [text]), 'nothing was asked of a new stand-in'],
  ];
  for (const [shared, seen, why] of cases) it(`${show(shared)}: ${why}`, () => wrong('shareDifference', watch, shared, days, seen, why));

  it('one day: the streak line says 1 day, and a first day with 2 days is wrong', () => {
    const first = ended('avl', GAMES.avl);
    const one = shareByHand('avl', GAMES.avl, 1);
    assert.ok(one.includes('\nStreak: 1 day 🔥\n'), 'the hand text has the one-day line');
    const seen = rightEnd(first.watch, first.days, COPIED);
    right('shareDifference', first.watch, COPIED, first.days, seen, 'avl alone is a streak of one');
    wrong('shareDifference', first.watch, COPIED, first.days, changed(seen, 'clipboard', { mode: 'copies', texts: [one.replace('1 day', '1 days')] }), 'one day, not days');
    wrong('shareDifference', first.watch, COPIED, first.days, changed(seen, 'clipboard', { mode: 'copies', texts: [shareByHand('avl', GAMES.avl, 2)] }), 'only one day is finished');
  });
  it('the undated crumb: a streak line is wrong', () => {
    const undated = ended('undated', GAMES.undated, ['quicksort']);
    const seen = rightEnd(undated.watch, undated.days, COPIED);
    wrong('shareDifference', undated.watch, COPIED, undated.days, changed(seen, 'clipboard', { mode: 'copies', texts: [shareByHand('quicksort', GAMES.undated, 1)] }), 'an undated crumb has no streak line');
  });
});
