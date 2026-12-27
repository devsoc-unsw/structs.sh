import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isFadeStuck, readFade, watchFade } from './fadeChecks.ts';

// JSON.stringify turns NaN and Infinity into null, which would hide a result that is not JSON-safe.
const show = (value) =>
  JSON.stringify(value, (_key, v) => (typeof v === 'number' && !Number.isFinite(v) ? String(v) : v));

/** Asserts one table row, naming the call with its inputs, the rule being checked, and the actual result. */
const expectResult = (call, actual, expected, why) =>
  assert.deepEqual(actual, expected, `${call} should be ${show(expected)} because ${why}; got ${show(actual)}`);

// ---------- Fixtures ----------

const PAGE = 1766700000123.4;
const RELOADED = 1766700009876.5;

const still = { status: 'still' };
const fading = (newest, page = PAGE) => ({ status: 'fading', page, newest });

/** A node with its own timeline. Like svg.js, `active` reads `this`, so it throws when called detached. */
const animated = (isActive, _runnerIds) => ({
  instance: {
    _timeline: {
      isActive,
      _runnerIds,
      active() {
        return this.isActive;
      },
    },
  },
});

// ---------- readFade ----------

describe('readFade', () => {
  const cases = [
    [[], still, 'an empty drawing has nothing to fade'],
    [
      [{}, { instance: {} }, { instance: { _timeline: {} } }, { instance: { _timeline: { _runnerIds: [4] } } }],
      still,
      'nodes without an instance, a timeline or an `active` method are not animating',
    ],
    [[animated(false, [4]), animated(false, [])], still, 'a timeline that is not active has stopped'],
    [[animated(true, [0])], fading(0), 'animation number 0 is a real number'],
    [[animated(true, [3, 8, 5])], fading(8), 'the highest number on a timeline is the newest, wherever it is listed'],
    [
      [{}, animated(true, [6]), animated(true, [11, 12]), animated(true, [2]), { instance: {} }],
      fading(12),
      'the newest number is the highest over all active timelines',
    ],
    [
      [animated(false, [40]), animated(true, [7]), animated(false, [2])],
      fading(7),
      'numbers on stopped timelines do not count',
    ],
    [
      [animated(true, []), animated(true, [5]), animated(true, undefined)],
      fading(5),
      'active timelines without numbers do not hide the ones that have them',
    ],
    [[animated(true, [])], fading(-1), 'an active timeline with no numbers left is still fading'],
    [[animated(true, undefined)], fading(-1), 'an active timeline with missing numbers is still fading'],
    [[animated(true, []), animated(false, [9])], fading(-1), 'a stopped timeline cannot supply the missing number'],
  ];

  // Every row must hold for any input order, and for an iterable that can be read only once.
  const forms = [
    ['array', (nodes) => nodes],
    ['reversed array', (nodes) => nodes.toReversed()],
    ['one-shot iterable', (nodes) => nodes.values()],
  ];

  for (const [nodes, expected, why] of cases) {
    it(`reads ${show(expected)}: ${why}`, () => {
      for (const [form, toInput] of forms) {
        const actual = readFade(toInput(nodes), PAGE);
        expectResult(`readFade(${form} of ${show(nodes)}, ${PAGE})`, actual, expected, why);
      }
    });
  }
});

// ---------- watchFade ----------

/** Frozen, so an implementation that mutates its arguments throws. */
const watching = (newest, since, page = PAGE) => Object.freeze({ ...fading(newest, page), since });

describe('watchFade', () => {
  const cases = [
    [still, still, still, 'nothing is fading'],
    [watching(5, 2000), still, still, 'the watched fade ended'],
    [still, fading(5), watching(5, 2600), 'a first sighting starts the clock now'],
    [watching(5, 2000), fading(6), watching(6, 2600), 'a newer fade gets its own clock'],
    [watching(5, 2000), fading(5, RELOADED), watching(5, 2600, RELOADED), 'a reload is a new fade even with the same number'],
    [watching(5, 2000), fading(1, RELOADED), watching(1, 2600, RELOADED), 'a reload replaces a higher number from the old page'],
    [watching(5, 2000), fading(5), watching(5, 2000), 'the same fade keeps its first sighting'],
    [watching(5, 2000), fading(4), watching(5, 2000), 'a lower number is the same fade, still known by its highest number'],
    [watching(5, 2000), fading(-1), watching(5, 2000), 'losing every number does not forget the highest one'],
  ];
  for (const [watch, seen, expected, why] of cases) {
    it(`${show(watch)} seeing ${show(seen)}: ${why}`, () => {
      const actual = watchFade(Object.freeze({ ...watch }), Object.freeze({ ...seen }), 2600);
      expectResult(`watchFade(${show(watch)}, ${show(seen)}, 2600)`, actual, expected, why);
    });
  }
});

// ---------- isFadeStuck ----------

describe('isFadeStuck', () => {
  // Times are literal, so these rows also pin the limit at 1000ms.
  const cases = [
    [still, 9000, false, 'nothing is fading'],
    [watching(5, 2000), 3000, false, 'being seen for exactly the limit is fine'],
    [watching(5, 2000), 3001, true, 'the fade has been seen for more than the limit'],
  ];
  for (const [watch, now, expected, why] of cases) {
    it(`${expected} when ${why}`, () => {
      const actual = isFadeStuck(watch, now);
      expectResult(`isFadeStuck(${show(watch)}, ${now})`, actual, expected, why);
    });
  }
});

// ---------- Watching a sequence of observations ----------

describe('watching the drawing over time', () => {
  /** Folds `watchFade` over `[time, seen]` pairs and returns every time at which the fade was stuck. */
  const stuckTimes = (observed) => {
    let watch = still;
    return observed.flatMap(([now, seen]) => {
      watch = watchFade(watch, seen, now);
      return isFadeStuck(watch, now) ? [now] : [];
    });
  };

  // 20 restarts, 900ms apart: the last one is first seen at 22100.
  const restarts = Array.from({ length: 20 }, (_, i) => [5000 + i * 900, fading(i)]);

  const cases = [
    [
      [[5000, fading(5)], [5400, fading(5)], [6000, fading(5)], [6001, fading(5)], [9000, fading(5)]],
      [6001, 9000],
      'a stuck fade is caught once past the limit and stays caught',
    ],
    [restarts, [], 'a long chain of restarts closer together than the limit is never stuck'],
    [
      [...restarts, [23100, fading(19)], [23101, fading(19)]],
      [23101],
      'a stuck fade after a chain is counted from the last restart',
    ],
    [
      [[5000, fading(5)], [6300, fading(5, RELOADED)], [16300, fading(5, PAGE)]],
      [],
      'a reload seen after a long gap is a new fade even with the identical number',
    ],
    [[[5000, fading(5)], [15000, still]], [], 'a fade that ended unseen during a long gap was not stuck'],
    [
      [[5000, fading(5)], [5500, fading(-1)], [5900, fading(5)], [6001, fading(5)]],
      [6001],
      'a number that dips and returns is still counted from the first sighting',
    ],
    [
      [[5000, fading(7)], [5400, fading(6)], [5800, fading(5)], [6001, fading(4)], [6100, still]],
      [6001],
      'parts finishing one by one do not restart the clock, and it stops once still',
    ],
  ];
  for (const [observed, expected, why] of cases) {
    it(`stuck at ${show(expected)}: ${why}`, () => {
      const actual = stuckTimes(observed);
      expectResult(`stuck times watching ${show(observed)}`, actual, expected, why);
    });
  }
});
