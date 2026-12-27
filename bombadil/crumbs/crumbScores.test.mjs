// crumbScores.ts: what a try of an arrangement comes to (3a.3). readoutsAfter
// gives the readouts a crumb shows once a run ended, in order; triedOf whether
// the try solved the crumb, its score and whether it reached the goal, or why it
// missed. TABLE was made once with the real evaluator (the crumbs wasm the
// client scores with), for arrangements of each crumb's own numbers that miss,
// solve below the goal, just reach it and pass it; the tests do not need the
// wasm. Other arrangements are compared with the separate reference in
// crumbsScoreKit.mjs, which is itself checked against TABLE here. Every input is
// deep-frozen, so a function that mutates one throws.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ARRAY_NAMES, LOCKED_OF, NOT_ARRAY_NAMES, START_OF, deepFreeze, expectCall, seededRandom, show, shuffledFree } from './crumbsTestKit.mjs';
import { RULES_OF, scoredByHand } from './crumbsScoreKit.mjs';

const { avlPreorder, bstPreorder, readoutsAfter, triedOf } = await import('./crumbScores.ts');

/** Each crumb's readout labels after a run, in order, by hand. */
const LABELS = {
  quicksort: ['Comparisons'],
  bubble: ['Swaps', 'Passes', 'Target passes'],
  insertion: ['Out-of-order pairs', 'Insertion comparisons', 'Merge comparisons'],
  avl: ['Rotations'],
  'forced-order': ['Increasing run'],
  upset: ['Margin', 'BST nodes passed', 'AVL nodes passed'],
};

/**
 * Arrangements and what the evaluator made of them: the readouts' numbers in
 * order (Margin is AVL - BST), then the try as its chip shows it (`30`, `34 ⭐`
 * at or past the goal) or, when it missed, the reason. Goals: quicksort 34,
 * bubble 11 (4 passes), insertion 10, avl 6, forced-order 5, upset 4.
 */
const TABLE = {
  quicksort: [
    [[8, 1, 6, 3, 2, 7, 4, 5], [30], '30'],
    [[8, 1, 5, 3, 2, 7, 4, 6], [34], '34 ⭐'],
    [[8, 1, 6, 3, 2, 5, 4, 7], [36], '36 ⭐'],
    [[8, 1, 5, 3, 2, 6, 4, 7], [36], '36 ⭐'],
    [[5, 1, 8, 3, 2, 7, 4, 6], [25], '25'],
    [[6, 1, 8, 3, 2, 7, 4, 5], [31], '31'],
    [[3, 1, 8, 6, 2, 7, 4, 5], [30], '30'],
    [[8, 1, 3, 6, 2, 5, 4, 7], [33], '33'],
    [[8, 1, 3, 5, 2, 6, 4, 7], [33], '33'],
    [[8, 1, 6, 7, 2, 5, 4, 3], [34], '34 ⭐'],
    [[8, 1, 6, 5, 2, 3, 4, 7], [35], '35 ⭐'],
  ],
  bubble: [
    [[6, 2, 8, 1, 5, 3, 7, 4], [14, 5, 4], 'Took 5 passes — needed 4'],
    [[4, 2, 8, 1, 5, 3, 7, 6], [11, 4, 4], '11 ⭐'],
    [[8, 2, 6, 4, 5, 3, 7, 1], [18, 7, 4], 'Took 7 passes — needed 4'],
    [[1, 2, 3, 4, 5, 6, 7, 8], [0, 1, 4], 'Took 1 pass — needed 4'],
    [[6, 2, 1, 4, 5, 3, 7, 8], [8, 4, 4], '8'],
    [[1, 2, 8, 4, 5, 3, 7, 6], [8, 4, 4], '8'],
    [[3, 2, 8, 1, 5, 4, 7, 6], [10, 4, 4], '10'],
    [[8, 2, 1, 4, 5, 3, 7, 6], [11, 4, 4], '11 ⭐'],
    [[8, 2, 3, 1, 5, 4, 7, 6], [11, 4, 4], '11 ⭐'],
    [[8, 2, 4, 1, 5, 3, 7, 6], [12, 4, 4], '12 ⭐'],
    [[6, 2, 8, 1, 5, 4, 7, 3], [15, 6, 4], 'Took 6 passes — needed 4'],
    [[6, 2, 8, 3, 5, 4, 7, 1], [16, 7, 4], 'Took 7 passes — needed 4'],
    [[6, 2, 1, 3, 5, 4, 7, 8], [7, 3, 4], 'Took 3 passes — needed 4'],
    [[1, 2, 4, 3, 5, 6, 7, 8], [1, 2, 4], 'Took 2 passes — needed 4'],
  ],
  insertion: [
    [[5, 3, 8, 1, 7, 2, 6, 4], [15, 20, 17], 'Insertion made 20 comparisons — merge made 17'],
    [[5, 3, 1, 6, 7, 2, 8, 4], [11, 16, 16], 'Insertion made 16 comparisons — merge made 16'],
    [[5, 3, 2, 6, 7, 1, 4, 8], [11, 15, 16], '11 ⭐'],
    [[5, 3, 1, 2, 7, 4, 6, 8], [8, 13, 14], '8'],
    [[1, 3, 6, 2, 7, 4, 5, 8], [6, 13, 16], '6'],
    [[5, 3, 1, 4, 7, 2, 6, 8], [9, 14, 15], '9'],
    [[1, 3, 2, 8, 7, 4, 6, 5], [9, 16, 17], '9'],
    [[5, 3, 1, 6, 7, 2, 4, 8], [10, 15, 16], '10 ⭐'],
    [[2, 3, 1, 8, 7, 4, 6, 5], [10, 16, 17], '10 ⭐'],
    [[6, 3, 2, 4, 7, 1, 5, 8], [11, 15, 16], '11 ⭐'],
    [[5, 3, 1, 2, 7, 6, 4, 8], [9, 14, 14], 'Insertion made 14 comparisons — merge made 14'],
    [[1, 3, 8, 2, 7, 5, 4, 6], [10, 17, 17], 'Insertion made 17 comparisons — merge made 17'],
    [[5, 3, 8, 6, 7, 1, 4, 2], [18, 23, 16], 'Insertion made 23 comparisons — merge made 16'],
    [[5, 3, 1, 2, 7, 8, 6, 4], [11, 16, 13], 'Insertion made 16 comparisons — merge made 13'],
  ],
  avl: [
    [[5, 1, 3, 8, 6, 7, 2, 4], [5], '5'],
    [[5, 1, 2, 8, 6, 7, 3, 4], [7], '7 ⭐'],
    [[5, 1, 3, 8, 2, 7, 6, 4], [4], '4'],
    [[5, 8, 1, 4, 3, 7, 2, 6], [3], '3'],
    [[5, 3, 4, 8, 2, 7, 6, 1], [5], '5'],
    [[5, 1, 2, 3, 4, 7, 8, 6], [6], '6 ⭐'],
    [[5, 1, 4, 8, 3, 7, 2, 6], [6], '6 ⭐'],
    [[5, 1, 2, 3, 4, 7, 6, 8], [7], '7 ⭐'],
  ],
  'forced-order': [
    [[3, 6, 9, 1, 2, 5, 4, 7, 8, 10], [4], 'That order builds a different tree from the target.'],
    [[6, 3, 9, 5, 1, 2, 4, 7, 8, 10], [6], '6 ⭐'],
    [[6, 9, 3, 1, 2, 4, 5, 7, 8, 10], [7], 'That order builds a different tree from the target.'],
    [[1, 2, 3, 4, 5, 6, 7, 8, 9, 10], [10], 'That order builds a different tree from the target.'],
    [[6, 3, 9, 1, 5, 7, 2, 10, 4, 8], [3], '3'],
    [[6, 3, 1, 9, 7, 5, 4, 2, 10, 8], [2], '2'],
    [[6, 3, 9, 1, 5, 7, 10, 2, 4, 8], [4], '4'],
    [[6, 3, 1, 5, 9, 10, 7, 8, 2, 4], [4], '4'],
    [[6, 3, 9, 1, 5, 7, 8, 10, 2, 4], [5], '5 ⭐'],
    [[6, 3, 1, 9, 2, 5, 7, 8, 10, 4], [5], '5 ⭐'],
    [[6, 3, 9, 1, 2, 5, 7, 8, 10, 4], [6], '6 ⭐'],
    [[2, 1, 6, 5, 9, 8, 3, 10, 4, 7], [2], 'That order builds a different tree from the target.'],
  ],
  upset: [
    [[3, 2, 13, 6, 14, 1, 8, 10, 5, 12, 11, 7, 4, 9], [-4, 42, 38], 'BST passed 42 nodes — AVL passed 38'],
    [[3, 2, 8, 13, 14, 1, 10, 9, 6, 12, 11, 7, 4, 5], [4, 37, 41], '4 ⭐'],
    [[3, 2, 13, 8, 6, 1, 10, 11, 9, 12, 14, 7, 4, 5], [1, 40, 41], '1'],
    [[3, 2, 8, 11, 9, 1, 10, 13, 5, 12, 6, 7, 4, 14], [1, 36, 37], '1'],
    [[3, 2, 6, 10, 8, 1, 13, 11, 9, 12, 14, 7, 4, 5], [3, 38, 41], '3'],
    [[3, 2, 8, 11, 10, 1, 6, 13, 14, 12, 5, 7, 4, 9], [3, 36, 39], '3'],
    [[3, 2, 10, 13, 14, 1, 8, 9, 6, 12, 11, 7, 4, 5], [4, 37, 41], '4 ⭐'],
    [[3, 2, 10, 13, 11, 1, 6, 8, 9, 12, 14, 7, 4, 5], [5, 36, 41], '5 ⭐'],
    [[3, 2, 9, 13, 14, 1, 11, 10, 6, 12, 8, 7, 4, 5], [5, 36, 41], '5 ⭐'],
    [[3, 2, 13, 14, 8, 1, 10, 9, 6, 12, 11, 7, 4, 5], [0, 40, 40], 'BST passed 40 nodes — AVL passed 40'],
    [[3, 2, 6, 10, 13, 1, 14, 11, 9, 12, 8, 7, 4, 5], [0, 39, 39], 'BST passed 39 nodes — AVL passed 39'],
    [[3, 2, 13, 6, 14, 1, 8, 9, 5, 12, 10, 7, 4, 11], [-6, 44, 38], 'BST passed 44 nodes — AVL passed 38'],
    [[3, 2, 13, 6, 14, 1, 11, 10, 8, 12, 9, 7, 4, 5], [-3, 43, 40], 'BST passed 43 nodes — AVL passed 40'],
  ],
};
LABELS.undated = LABELS.quicksort;
TABLE.undated = TABLE.quicksort;

const plain = (reply) => reply.replace(/^slow-/, '');
const NAMES = [...ARRAY_NAMES, ...ARRAY_NAMES.map((name) => `slow-${name}`)];
/** A table row's try: a score with an optional star, or a reason. */
const triedOfRow = (outcome) => {
  const solved = /^(\d+)( ⭐)?$/.exec(outcome);
  return solved ? { kind: 'solved', score: Number(solved[1]), goal: solved[2] !== undefined } : { kind: 'missed', reason: outcome };
};
const readoutsOfRow = (reply, numbers) => LABELS[plain(reply)].map((label, i) => ({ label, value: String(numbers[i]) }));
/** Any order of all of a crumb's numbers, locked slots moved too. */
const shuffledAll = (values, random) => shuffledFree(values, [], random);

describe('readoutsAfter and triedOf: the evaluator\'s table', () => {
  for (const name of NAMES) {
    it(`give ${name} what the evaluator gave`, () => {
      for (const [values, numbers, outcome] of TABLE[plain(name)]) {
        expectCall('readoutsAfter', readoutsAfter, [name, values], readoutsOfRow(name, numbers), `the evaluator counted ${show(numbers)} for ${show(values)}`);
        expectCall('triedOf', triedOf, [name, values], triedOfRow(outcome), `the evaluator made ${show(outcome)} of ${show(values)}`);
      }
    });
  }
  it('holds every outcome each crumb can have, so the cases above cover them', () => {
    for (const name of ARRAY_NAMES) {
      const goal = RULES_OF[name].goal;
      const tries = TABLE[name].map(([, , outcome]) => triedOfRow(outcome));
      const has = (what, test) => assert.ok(tries.some(test), `the table should hold a ${name} try that ${what}`);
      has('solves below the goal', (t) => t.kind === 'solved' && t.score < goal - 1);
      has('solves one below the goal', (t) => t.kind === 'solved' && t.score === goal - 1 && !t.goal);
      has('just reaches the goal', (t) => t.kind === 'solved' && t.score === goal && t.goal);
      has('passes the goal', (t) => t.kind === 'solved' && t.score > goal && t.goal);
      if (!['quicksort', 'undated', 'avl'].includes(name)) has('misses', (t) => t.kind === 'missed');
    }
  });
});

describe('triedOf: the rules at their edges', () => {
  const tried = (name, values, expected, why) => expectCall('triedOf', triedOf, [name, values], expected, why);
  const solved = (score, goal) => ({ kind: 'solved', score, goal });
  const missed = (reason) => ({ kind: 'missed', reason });
  it('quicksort and avl always solve; the score is the count, and the goal is reached at it exactly', () => {
    tried('quicksort', [8, 1, 6, 3, 2, 7, 4, 5], solved(30, false), 'the start makes 30 comparisons, below the goal of 34');
    tried('quicksort', [8, 1, 5, 3, 2, 7, 4, 6], solved(34, true), '34 comparisons reach the goal of 34 exactly');
    tried('avl', [5, 1, 3, 8, 6, 7, 2, 4], solved(5, false), '5 rotations, one below the goal of 6');
    tried('avl', [5, 1, 2, 8, 6, 7, 3, 4], solved(7, true), 'two double rotations make 7, past the goal');
  });
  it('bubble solves only at exactly the target passes, and says pass for one', () => {
    tried('bubble', [6, 2, 8, 1, 5, 3, 7, 4], missed('Took 5 passes — needed 4'), '5 passes, though its 14 swaps pass the goal');
    tried('bubble', [6, 2, 1, 3, 5, 4, 7, 8], missed('Took 3 passes — needed 4'), 'too few passes miss too');
    tried('bubble', [1, 2, 3, 4, 5, 6, 7, 8], missed('Took 1 pass — needed 4'), 'a sorted list takes one pass, said in the singular');
    tried('bubble', [8, 2, 6, 4, 5, 3, 7, 1], missed('Took 7 passes — needed 4'), 'the empty eighth outer loop is not a pass');
    tried('bubble', [4, 2, 8, 1, 5, 3, 7, 6], solved(11, true), '4 passes solve it; the score is the 11 swaps, the goal');
  });
  it('insertion solves only when it compares strictly less than merge; a tie misses', () => {
    tried('insertion', [5, 3, 8, 1, 7, 2, 6, 4], missed('Insertion made 20 comparisons — merge made 17'), 'insertion compares more');
    tried('insertion', [5, 3, 1, 6, 7, 2, 8, 4], missed('Insertion made 16 comparisons — merge made 16'), 'a tie is not a win');
    tried('insertion', [5, 3, 2, 6, 7, 1, 4, 8], solved(11, true), '15 < 16; the score is the 11 out-of-order pairs');
  });
  it('forced-order solves only when the plain BST is the target tree; the score is the increasing run', () => {
    tried('forced-order', [6, 3, 9, 5, 1, 2, 4, 7, 8, 10], solved(6, true), 'it builds the target and its run is 6');
    tried('forced-order', [6, 9, 3, 1, 2, 4, 5, 7, 8, 10], missed('That order builds a different tree from the target.'), 'a longer run, but 4 and 5 sit wrongly');
    tried('forced-order', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], missed('That order builds a different tree from the target.'), 'a chain to the right');
  });
  it('upset solves only when the BST passes fewer nodes; a tie misses; the score is the margin', () => {
    tried('upset', [3, 2, 13, 6, 14, 1, 8, 10, 5, 12, 11, 7, 4, 9], missed('BST passed 42 nodes — AVL passed 38'), 'the BST passes more');
    tried('upset', [3, 2, 13, 14, 8, 1, 10, 9, 6, 12, 11, 7, 4, 5], missed('BST passed 40 nodes — AVL passed 40'), 'a tie is not a win');
    tried('upset', [3, 2, 8, 13, 14, 1, 10, 9, 6, 12, 11, 7, 4, 5], solved(4, true), '41 - 37 = 4 reaches the goal; rotations do not count');
    tried('upset', [3, 2, 13, 8, 6, 1, 10, 11, 9, 12, 14, 7, 4, 5], solved(1, false), 'a margin of 1 solves it, below the goal');
  });
});

describe('readoutsAfter: the readouts of a run that ended', () => {
  it('show a negative margin when the BST passes more', () => {
    expectCall('readoutsAfter', readoutsAfter, ['upset', START_OF.upset],
      [{ label: 'Margin', value: '-4' }, { label: 'BST nodes passed', value: '42' }, { label: 'AVL nodes passed', value: '38' }], 'Margin is AVL - BST = 38 - 42');
  });
  it('keep the fixed readouts of the arrangement and the target passes', () => {
    expectCall('readoutsAfter', readoutsAfter, ['bubble', [1, 2, 3, 4, 5, 6, 7, 8]],
      [{ label: 'Swaps', value: '0' }, { label: 'Passes', value: '1' }, { label: 'Target passes', value: '4' }], 'a sorted list: no swaps, one pass, target 4');
    expectCall('readoutsAfter', readoutsAfter, ['forced-order', [10, 9, 8, 7, 6, 5, 4, 3, 2, 1]], [{ label: 'Increasing run', value: '1' }], 'nothing increases');
  });
});

describe('the reference in crumbsScoreKit.mjs', () => {
  it('agrees with the evaluator\'s table, so the random cases can trust it', () => {
    for (const name of ARRAY_NAMES) {
      for (const [values, numbers, outcome] of TABLE[name]) {
        assert.deepEqual(scoredByHand(name, values), { readouts: readoutsOfRow(name, numbers), tried: triedOfRow(outcome) }, `the reference for ${name} ${show(values)}`);
      }
    }
  });
});

describe('readoutsAfter and triedOf: any arrangement', () => {
  it('match the reference for many arrangements of each crumb\'s numbers, locked slots moved or not', () => {
    const random = seededRandom(3303);
    const seen = {};
    for (const name of NAMES) {
      const start = START_OF[plain(name)];
      for (let round = 0; round < 60; round += 1) {
        const values = round % 2 === 0 ? shuffledFree(start, LOCKED_OF[plain(name)], random) : shuffledAll(start, random);
        const expected = scoredByHand(name, values);
        expectCall('readoutsAfter', readoutsAfter, [name, values], expected.readouts, `the reference counts ${show(expected.readouts)}`);
        expectCall('triedOf', triedOf, [name, values], expected.tried, `the reference makes ${show(expected.tried)} of it`);
        seen[expected.tried.kind] = (seen[expected.tried.kind] ?? 0) + 1;
      }
    }
    assert.ok(seen.solved > 100 && seen.missed > 100, `the arrangements should both solve and miss often; got ${show(seen)}`);
  });
  it('leave the values as they were, even when not frozen', () => {
    for (const name of NAMES) {
      const values = [...START_OF[plain(name)]];
      readoutsAfter(name, values);
      triedOf(name, values);
      assert.deepEqual(values, START_OF[plain(name)], `${name}: the values are not changed`);
    }
  });
  it('do not depend on an earlier call', () => {
    const before = triedOf('upset', deepFreeze([...START_OF.upset]));
    for (const name of ARRAY_NAMES) triedOf(name, deepFreeze([...START_OF[name]]));
    assert.deepEqual(triedOf('upset', deepFreeze([...START_OF.upset])), before, 'the same arrangement gives the same try');
  });
});

describe('bstPreorder and avlPreorder: exact tree shapes for forced-order and upset', () => {
  it('match the documented fixture trees for forced-order and upset', () => {
    assert.deepEqual(
      bstPreorder(deepFreeze([6, 3, 9, 5, 1, 2, 4, 7, 8, 10])),
      [6, 3, 1, 2, 5, 4, 9, 7, 8, 10],
    );
    assert.deepEqual(
      bstPreorder(deepFreeze([3, 2, 13, 6, 14, 1, 8, 10, 5, 12, 11, 7, 4, 9])),
      [3, 2, 1, 13, 6, 5, 4, 8, 7, 10, 9, 12, 11, 14],
    );
    assert.deepEqual(
      avlPreorder(deepFreeze([3, 2, 13, 6, 14, 1, 8, 10, 5, 12, 11, 7, 4, 9])),
      [8, 3, 2, 1, 6, 5, 4, 7, 11, 10, 9, 13, 12, 14],
    );
    assert.deepEqual(avlPreorder(deepFreeze([5, 1, 3, 8, 6, 7, 2, 4])), [6, 3, 1, 2, 5, 4, 8, 7]);
  });
});

describe('readoutsAfter and triedOf: replies with no array crumb', () => {
  it('throw', () => {
    for (const name of NOT_ARRAY_NAMES) {
      assert.throws(() => readoutsAfter(name, deepFreeze([...START_OF.quicksort])), Error, `${show(name)} serves no array crumb, so readoutsAfter throws`);
      assert.throws(() => triedOf(name, deepFreeze([...START_OF.quicksort])), Error, `${show(name)} serves no array crumb, so triedOf throws`);
    }
  });
});
