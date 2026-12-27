// stripChecks.ts (3a.8a): the phone's score strip. Up to STRIP_WIDTH (860px)
// the strip must be there, wider it must not; nothing is checked while away or
// loading or when the page shows no game. Then, in order: its value is the
// page's first readout's, its goal `/ <goal>`, its mark ⭐ when the shown score
// reaches the goal, else ✗ when the latest try missed and no run is under way,
// else ''; `n left` is 3 less the tries. The shown score is, once over, the
// best solved try's; before, the latest try's if it solved the crumb, and it
// stays through the next run. The comparison must be the Step card's, only
// quicksort's, and true to itself (`<a> <op> <b> <✓|✗>`). Goals are written
// out by hand from the fixtures; tries are one below the goal, at it, or
// missed. The words of a difference are only checked to name what is seen
// and what is wanted, as firstDifference does. Inputs are frozen.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { START_OF, deepFreeze, show } from './crumbsTestKit.mjs';

const { STRIP_WIDTH, stripDifference, stripUnlike } = await import('./stripChecks.ts');

// By hand from the fixtures ---------------------------------------------------------
const GOAL_OF = { quicksort: 34, undated: 34, bubble: 11, insertion: 10, avl: 6, 'forced-order': 5, upset: 4 };
const ONE_STAGE = ['quicksort', 'bubble', 'avl', 'forced-order'];
const TWO_STAGE = ['insertion', 'upset'];
const FIRST_LABEL = { quicksort: 'Comparisons', undated: 'Comparisons', bubble: 'Swaps', insertion: 'Out-of-order pairs', avl: 'Rotations', 'forced-order': 'Increasing run', upset: 'Margin' };
const plain = (reply) => reply.replace(/^slow-/, '');
const STAR = '⭐';
const CROSS = '✗';
const PHONE = 390;

// Tries: B one below the goal, G at the goal exactly, M missed.
const tryOf = (reply, kind) => {
  const goal = GOAL_OF[plain(reply)];
  if (kind === 'B') return { kind: 'solved', score: goal - 1, goal: false };
  if (kind === 'G') return { kind: 'solved', score: goal, goal: true };
  return { kind: 'missed', reason: 'Took 5 passes — needed 4' };
};
const board = (reply) => ({ status: 'free', reply, values: START_OF[plain(reply)], announced: '' });
/** A watch of `status` with tries written as a string of B, G and M. */
function watchOf(reply, status, kinds) {
  const tries = [...kinds].map((kind) => tryOf(reply, kind));
  switch (status) {
    case 'ready': return { status, board: board(reply), tries, stages: tries.length === 0 ? 'before' : 'after' };
    case 'running': return { status, board: board(reply), tries, begun: true };
    case 'over': return { status, board: board(reply), tries };
    default: return { status };
  }
}
/** The page with its first readout showing `first` (the rest is not the strip's to check). */
const seenOf = (reply, first) => ({
  slots: [], announced: '', drawings: [],
  readouts: [{ label: FIRST_LABEL[plain(reply)], value: first }, { label: 'Other', value: '5' }],
  triesLeft: '3', chips: ['–', '–', '–'], run: 'on', skip: 'off', share: 'missing', score: null,
  caption: 'No steps yet', badge: null, miss: null, messages: [''],
});
const stripOf = (reply, value, mark, left, comparison = null) => ({ value, goal: `/ ${GOAL_OF[plain(reply)]}`, mark, comparison, left });

const call = (args) => stripDifference(...args.map(deepFreeze));
const none = (args, why) => {
  const got = call(args);
  assert.equal(got, null, `stripDifference(${args.map(show).join(', ')}) should be null because ${why}; got ${show(got)}`);
};
/** A difference, in words that name each of `named`. */
const differs = (args, why, ...named) => {
  const got = call(args);
  assert.equal(typeof got, 'string', `stripDifference(${args.map(show).join(', ')}) should be words because ${why}; got ${show(got)}`);
  assert.ok(got.length > 0, `stripDifference for "${why}" should say something`);
  for (const text of named) assert.ok(got.includes(text), `stripDifference(${args.map(show).join(', ')}) for "${why}" should name ${show(text)}; got ${show(got)}`);
  return got;
};
const withStrip = (strip, change) => ({ ...strip, ...change });

// [status, tries, mark, why], by hand from the contract.
const MARKS = [
  ['ready', '', '', 'no try yet'],
  ['ready', 'B', '', 'the latest solved below the goal'],
  ['ready', 'G', STAR, 'the latest reached the goal'],
  ['ready', 'M', CROSS, 'the latest missed and no run is under way'],
  ['ready', 'GM', CROSS, 'the latest missed: an earlier goal is not the shown score'],
  ['ready', 'GB', '', 'the latest solved below the goal: it is shown, not the earlier one'],
  ['ready', 'BG', STAR, 'the latest reached the goal'],
  ['ready', 'MB', '', 'the latest solved below the goal'],
  ['ready', 'MG', STAR, 'the latest reached the goal'],
  ['running', '', '', 'the first run: no score, and a run is under way'],
  ['running', 'G', STAR, 'the goal shown stays through the next run'],
  ['running', 'BG', STAR, 'the goal shown stays through the next run'],
  ['running', 'B', '', 'below the goal'],
  ['running', 'M', '', 'the latest missed, but a run is under way'],
  ['running', 'GM', '', 'the latest missed, but a run is under way'],
  ['running', 'GB', '', 'the latest solved below the goal'],
  ['over', 'BMG', STAR, 'the best solved try reached the goal'],
  ['over', 'GBM', STAR, 'the best solved try reached the goal, though the latest missed'],
  ['over', 'BGB', STAR, 'the best solved try reached the goal, though the latest is below'],
  ['over', 'BBM', CROSS, 'the best is below the goal and the latest missed'],
  ['over', 'MMM', CROSS, 'nothing solved and the latest missed'],
  ['over', 'MBB', '', 'the best is below the goal and the latest solved'],
  ['over', 'BMB', '', 'the best is below the goal and the latest solved'],
];
/** The mark the table above wants for `status` after `kinds`. */
const markOf = (status, kinds) => MARKS.find(([s, k]) => s === status && k === kinds)[2];
const VALUES = { ready: '30', running: '17', over: '33' };
/** Each mark case for `reply`: the watch, the page, the right strip, and why. */
const marksOf = (reply) => MARKS.map(([status, kinds, mark, why]) => {
  const value = plain(reply) === 'upset' && status === 'running' ? '-2' : VALUES[status];
  return { watch: watchOf(reply, status, kinds), seen: seenOf(reply, value), strip: stripOf(reply, value, mark, `${3 - kinds.length} left`), why: `${reply} ${status} after ${show(kinds)}: ${why}` };
});

describe('STRIP_WIDTH', () => {
  it('is 860', () => assert.equal(STRIP_WIDTH, 860, `STRIP_WIDTH should be 860; got ${show(STRIP_WIDTH)}`));
});

describe('nothing to check', () => {
  const right = stripOf('quicksort', '0', '', '3 left');
  it('while away or loading, whatever is seen', () => {
    for (const status of ['away', 'loading']) {
      for (const strip of [null, right, withStrip(right, { mark: STAR, left: '9 left' })]) {
        for (const width of [PHONE, 860, 861, 1280]) none([{ status }, seenOf('quicksort', '0'), strip, width, '3 < 5 ✓'], `the watch is ${status}`);
        none([{ status }, null, strip, PHONE, null], `the watch is ${status} and no game is seen`);
      }
    }
  });
  it('when the page shows no game (editorDifference says so)', () => {
    for (const [status, kinds] of [['ready', ''], ['running', 'G'], ['over', 'BMG']]) {
      for (const strip of [null, right]) none([watchOf('quicksort', status, kinds), null, strip, PHONE, null], `${status}: no game seen`);
    }
  });
});

describe('the right strip', () => {
  for (const reply of [...ONE_STAGE, ...TWO_STAGE]) {
    it(`passes for ${reply} in every status, at 390 and at 860 exactly`, () => {
      for (const { watch, seen, strip, why } of marksOf(reply)) {
        for (const width of [PHONE, STRIP_WIDTH]) none([watch, seen, strip, width, null], `${why}, ${width}px wide`);
      }
    });
  }
  it('is not displayed wider than 860, whatever the game', () => {
    for (const reply of [...ONE_STAGE, ...TWO_STAGE]) {
      for (const { watch, seen, why } of marksOf(reply)) {
        for (const width of [861, 1280]) none([watch, seen, null, width, reply === 'quicksort' ? '3 < 5 ✓' : null], `${why}, ${width}px wide: no strip, and the Step card stays in the page`);
      }
    }
  });
  it('reads the goal of slow and undated replies as their crumb\'s', () => {
    for (const reply of ['undated', 'slow-quicksort', 'slow-bubble', 'slow-insertion', 'slow-avl', 'slow-forced-order', 'slow-upset']) {
      none([watchOf(reply, 'ready', 'G'), seenOf(reply, '30'), stripOf(reply, '30', STAR, '2 left'), PHONE, null], `${reply}: goal ${GOAL_OF[plain(reply)]}`);
    }
  });
  it('a first try at the goal followed by a running second one', () => {
    for (const [reply, live] of [['quicksort', '12'], ['avl', '2'], ['upset', '-3']]) {
      const card = reply === 'quicksort' ? '2 < 8 ✓' : null;
      const steps = [
        ['ready', '', '0', '', '3 left', null, 'before the first run'],
        ['running', '', live, '', '3 left', card, 'the first run'],
        ['ready', 'G', String(GOAL_OF[reply]), STAR, '2 left', null, 'the first try reached the goal'],
        ['running', 'G', live, STAR, '2 left', card, 'the second run: the star stays'],
        ['ready', 'GB', String(GOAL_OF[reply] - 1), '', '1 left', null, 'the second try is below the goal: its score is shown'],
      ];
      for (const [status, kinds, value, mark, left, comparison, why] of steps) {
        const args = [watchOf(reply, status, kinds), seenOf(reply, value), stripOf(reply, value, mark, left, comparison), PHONE, comparison];
        none(args, `${reply}: ${why}`);
        if (status === 'running' && kinds === 'G') differs([...args.slice(0, 2), stripOf(reply, value, '', left, comparison), PHONE, comparison], `${reply}: the star went during the second run`, STAR);
      }
    }
  });
});

describe('each way the strip can be wrong', () => {
  const READY = () => [watchOf('quicksort', 'ready', 'B'), seenOf('quicksort', '33'), stripOf('quicksort', '33', '', '2 left'), PHONE, null];
  const wrong = (change, why, ...named) => { const args = READY(); args[2] = withStrip(args[2], change); return differs(args, why, ...named); };
  it('missing at 860 or less', () => {
    for (const width of [PHONE, 860]) { const args = READY(); args[2] = null; differs(args, `${width}px wide: the strip must be there`); }
  });
  it('displayed wider than 860', () => {
    for (const width of [861, 1280]) { const args = READY(); args[3] = width; differs(args, `${width}px wide: the strip must not be displayed`); }
  });
  it('the value is not the first readout\'s', () => {
    for (const value of ['32', '34', '', '33 ', '5']) wrong({ value }, `the strip says ${show(value)}, the readout 33`, value, '33');
    for (const reply of TWO_STAGE) {
      const args = [watchOf(reply, 'running', ''), seenOf(reply, '9'), stripOf(reply, '5', '', '3 left'), PHONE, null];
      differs(args, `${reply}: the strip shows the second readout`, '9', '5');
    }
  });
  it('the goal is not `/ <goal>`', () => {
    for (const goal of ['34', '/34', '/ 35', '/ 11', '', '/  34', '/ 34 ']) wrong({ goal }, `the goal reads ${show(goal)}`, goal, '/ 34');
    differs([watchOf('bubble', 'ready', ''), seenOf('bubble', '0'), stripOf('quicksort', '0', '', '3 left'), PHONE, null], 'bubble shows quicksort\'s goal', '/ 34', '/ 11');
  });
  it('the mark is not the one wanted, in every case', () => {
    for (const reply of [...ONE_STAGE, ...TWO_STAGE]) {
      for (const { watch, seen, strip, why } of marksOf(reply)) {
        for (const mark of ['', STAR, CROSS, '✓']) {
          if (mark !== strip.mark) differs([watch, seen, withStrip(strip, { mark }), PHONE, null], `${why}; the strip shows ${show(mark)}, not ${show(strip.mark)}`, ...[mark, strip.mark].filter((m) => m !== ''));
        }
      }
    }
  });
  it('n left is not 3 less the tries', () => {
    for (const left of ['3 left', '1 left', '2', '2 left ', '2 tries left', '']) wrong({ left }, `it says ${show(left)} after one try`, '2 left');
    differs([watchOf('avl', 'over', 'BMG'), seenOf('avl', '6'), stripOf('avl', '6', STAR, '1 left'), PHONE, null], 'over: 0 left', '0 left');
    differs([watchOf('avl', 'running', ''), seenOf('avl', '1'), stripOf('avl', '1', '', '2 left'), PHONE, null], 'the first run: 3 left', '3 left');
  });
  it('the first difference in order is the one named', () => {
    const got = wrong({ value: '99', left: '7 left' }, 'the value and n left are wrong', '99');
    assert.ok(!got.includes('7 left'), `the value comes before n left; got ${show(got)}`);
    const goal = wrong({ goal: '/ 99', mark: STAR }, 'the goal and the mark are wrong', '/ 99');
    assert.ok(!goal.includes(STAR), `the goal comes before the mark; got ${show(goal)}`);
    const mark = wrong({ mark: CROSS, left: '8 left' }, 'the mark and n left are wrong', CROSS);
    assert.ok(!mark.includes('8 left'), `the mark comes before n left; got ${show(mark)}`);
  });
});

describe('the comparison', () => {
  const QUICK = (status, kinds, comparison, card) =>
    [watchOf('quicksort', status, kinds), seenOf('quicksort', '17'), stripOf('quicksort', '17', markOf(status, kinds), `${3 - kinds.length} left`, comparison), PHONE, card];
  const TRUE_TO_ITSELF = ['3 < 5 ✓', '5 < 3 ✗', '3 < 3 ✗', '3 ≤ 3 ✓', '4 ≤ 3 ✗', '2 ≤ 9 ✓', '7 > 2 ✓', '2 > 2 ✗', '2 > 7 ✗', '2 ≥ 2 ✓', '1 ≥ 2 ✗', '0 < 10 ✓', '12 > 8 ✓', '8 ≥ 12 ✗'];
  const FALSE_TO_ITSELF = ['3 < 5 ✗', '5 < 3 ✓', '3 < 3 ✓', '3 ≤ 3 ✗', '4 ≤ 3 ✓', '2 > 2 ✓', '7 > 2 ✗', '2 ≥ 2 ✗', '1 ≥ 2 ✓', '10 < 9 ✓'];
  const NOT_A_COMPARISON = ['', '3 < 5', '3 <5 ✓', '3< 5 ✓', '3  < 5 ✓', '3 < 5 ✓ ', ' 3 < 5 ✓', '3 <= 5 ✓', '3 >= 5 ✗', '3 = 3 ✓', '3 ≠ 5 ✓', 'a < b ✓', '1.5 < 2 ✓', '3 < 5 ⭐', '3 < 5 ✓✓', '3 < 5 x', '< 5 ✓', '3 < ✓'];
  it('null for quicksort with no Step card or one that says none', () => {
    for (const [status, kinds] of [['ready', ''], ['running', ''], ['running', 'G'], ['ready', 'B'], ['over', 'BMG']]) none(QUICK(status, kinds, null, null), `${status}: no comparison on either`);
  });
  it('the Step card\'s comparison when it is true to itself', () => {
    for (const text of TRUE_TO_ITSELF) for (const [status, kinds] of [['running', ''], ['running', 'G'], ['ready', 'B']]) none(QUICK(status, kinds, text, text), `${show(text)} on both, ${status}`);
  });
  it('a difference when it is not true to itself, though the card says the same', () => {
    for (const text of FALSE_TO_ITSELF) differs(QUICK('running', '', text, text), `${show(text)}: the mark is wrong for the numbers`, text);
  });
  it('a difference for any other text, though the card says the same', () => {
    for (const text of NOT_A_COMPARISON) differs(QUICK('running', '', text, text), `${show(text)} is not <a> <op> <b> <✓ or ✗>`);
  });
  it('a difference when it is not the Step card\'s', () => {
    differs(QUICK('running', '', '3 < 5 ✓', '4 < 5 ✓'), 'the card compares 4 and 5', '3 < 5 ✓', '4 < 5 ✓');
    differs(QUICK('running', '', '3 < 5 ✓', '3 ≤ 5 ✓'), 'the card uses ≤', '3 < 5 ✓', '3 ≤ 5 ✓');
    differs(QUICK('running', '', null, '3 < 5 ✓'), 'the strip shows none while the card does', '3 < 5 ✓');
    differs(QUICK('running', '', '3 < 5 ✓', null), 'the strip shows one while the card says none', '3 < 5 ✓');
  });
  it('a difference for a comparison on any crumb but quicksort', () => {
    for (const reply of ['bubble', 'insertion', 'avl', 'forced-order', 'upset', 'slow-upset']) {
      const strip = stripOf(reply, '4', '', '3 left', '3 < 5 ✓');
      for (const card of [null, '3 < 5 ✓']) differs([watchOf(reply, 'running', ''), seenOf(reply, '4'), strip, PHONE, card], `${reply} has no comparison (card ${show(card)})`, '3 < 5 ✓');
    }
  });
});

describe('stripUnlike: the strip says what the cards say, in one state', () => {
  const unlike = (args) => stripUnlike(...args.map(deepFreeze));
  const running = watchOf('quicksort', 'running', '');
  const seen = seenOf('quicksort', '17');
  const strip = (value, comparison) => stripOf('quicksort', value, '', '3 left', comparison);
  it('null when both agree, with a comparison or none', () => {
    for (const text of [null, '3 < 5 ✓', '4 ≤ 3 ✗']) assert.equal(unlike([running, seen, strip('17', text), text]), null, `${show(text)} on both agrees`);
  });
  it('null while away or loading, with no game, and with no strip', () => {
    for (const status of ['away', 'loading']) assert.equal(unlike([{ status }, seen, strip('9', null), null]), null, `${status}: nothing to compare`);
    assert.equal(unlike([running, null, strip('9', null), null]), null, 'no game is shown');
    assert.equal(unlike([running, seen, null, '3 < 5 ✓']), null, 'no strip is shown');
  });
  it('null when only the goal, the mark or n left is wrong: those follow the watch', () => {
    const odd = { ...strip('17', null), goal: '/ 1', mark: STAR, left: '1 left' };
    assert.equal(unlike([running, seen, odd, null]), null, 'stripDifference tells those');
  });
  it('words when the value or the comparison differs from the card, or the comparison is false', () => {
    const cases = [
      [strip('16', null), null, ['16', '17']],
      [strip('17', null), '3 < 5 ✓', ['3 < 5 ✓']],
      [strip('17', '5 < 3 ✓'), '3 < 5 ✓', ['5 < 3 ✓', '3 < 5 ✓']],
      [strip('17', '3 < 5 ✗'), '3 < 5 ✗', ['3 < 5 ✗']],
    ];
    for (const [shown, card, named] of cases) {
      const got = unlike([running, seen, shown, card]);
      for (const text of named) assert.ok(got?.includes(text), `strip ${show(shown)} against card ${show(card)} should name ${show(text)}; got ${show(got)}`);
    }
  });
});
