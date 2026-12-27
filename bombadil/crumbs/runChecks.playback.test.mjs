// runChecks.ts: stagesDifference with a playback watch, its new third argument
// (3a.5). Once a try ended the toolbar can move the run back and forth, so
// while ready (after a run) or over, a playback watch that is paused, playing
// or landing checks the stages as for a run under way: the drawings' ids, the
// readouts' labels, fixed readouts at their value, counts never past their
// final value, and a step of the run. Complete, or no playback watch, checks
// them as before (the end of the run); idle checks them as before any run.
// The pages are written out here by hand, with the counts after a run from the
// separate reference in crumbsScoreKit.mjs; inputs are frozen.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ARRAY_NAMES, LOCKED_OF, START_OF, deepFreeze, show } from './crumbsTestKit.mjs';
import { longestIncreasingRun, outOfOrderPairs, scoredByHand } from './crumbsScoreKit.mjs';
import { IDLE, complete, landing, paused, place, playing } from './playbackTestKit.mjs';

const { stagesDifference } = await import('./runChecks.ts');

// The pages, by hand ----------------------------------------------------------------
const DRAWING_IDS = {
  quicksort: ['visualiser-canvas'],
  undated: ['visualiser-canvas'],
  bubble: ['visualiser-canvas'],
  insertion: ['crumbs-insertion-canvas', 'crumbs-merge-canvas'],
  avl: ['visualiser-canvas'],
  'forced-order': ['visualiser-canvas'],
  upset: ['crumbs-bst-canvas', 'crumbs-avl-canvas'],
};
const TREES = ['avl', 'forced-order', 'upset'];
const FIXED = ['Out-of-order pairs', 'Increasing run', 'Target passes'];
const zero = (label) => ({ label, value: '0' });
const READOUTS_BEFORE = {
  quicksort: () => [zero('Comparisons')],
  bubble: () => [zero('Swaps'), zero('Passes'), { label: 'Target passes', value: '4' }],
  insertion: (v) => [{ label: 'Out-of-order pairs', value: String(outOfOrderPairs(v)) }, zero('Insertion comparisons'), zero('Merge comparisons')],
  avl: () => [zero('Rotations')],
  'forced-order': (v) => [{ label: 'Increasing run', value: String(longestIncreasingRun(v)) }],
  upset: () => [zero('Margin'), zero('BST nodes passed'), zero('AVL nodes passed')],
};
READOUTS_BEFORE.undated = READOUTS_BEFORE.quicksort;
const finals = (name, values) => scoredByHand(name, values).readouts;
const sorted = (values) => [...values].sort((a, b) => a - b).map(String);

/** The stages before any run: the arrangement, nothing counted, no steps. */
const before = (name, values) => ({
  drawings: DRAWING_IDS[name].map((id) => ({ id, labels: TREES.includes(name) ? [] : values.map(String) })),
  readouts: READOUTS_BEFORE[name](values),
  caption: 'No steps yet',
});
/** The stages part way: fixed readouts final, Margin negative, the rest half way, step 17 of 58. */
const midway = (name, values) => ({
  drawings: DRAWING_IDS[name].map((id) => ({ id, labels: values.slice(0, 3).map(String) })),
  readouts: finals(name, values).map(({ label, value }) =>
    ({ label, value: FIXED.includes(label) ? value : label === 'Margin' ? '-2' : String(Math.floor(Number(value) / 2)) })),
  caption: 'Step 17 of 58',
});
/** The stages at the run's very start: counts at 0, step 0. */
const atStart = (name, values) => ({
  ...midway(name, values),
  readouts: finals(name, values).map(({ label, value }) => ({ label, value: FIXED.includes(label) ? value : '0' })),
  caption: 'Step 0 of 58',
});
/** The stages at the run's end: the numbers in rising order, the final counts, the last step. */
const atEnd = (name, values) => ({
  drawings: DRAWING_IDS[name].map((id) => ({ id, labels: sorted(values) })),
  readouts: finals(name, values),
  caption: 'Step 58 of 58',
});

// Watches -----------------------------------------------------------------------------
const free = (reply, values) => ({ status: 'free', reply, values, announced: '' });
const BELOW = { kind: 'solved', score: 30, goal: false };
const MISS = { kind: 'missed', reason: 'Took 5 passes — needed 4' };
const GOAL = { kind: 'solved', score: 36, goal: true };
/** The start with the first and last free slots swapped. */
const movedOf = (name) => {
  const slots = START_OF[name].map((_, i) => i).filter((i) => !LOCKED_OF[name].includes(i));
  const [a, b] = [slots[0], slots.at(-1)];
  return START_OF[name].map((v, k) => (k === a ? START_OF[name][b] : k === b ? START_OF[name][a] : v));
};
const ENDED = {
  readyAfter: (name) => ({ status: 'ready', board: free(name, movedOf(name)), tries: [BELOW], stages: 'after' }),
  over: (name) => ({ status: 'over', board: free(name, movedOf(name)), tries: [BELOW, MISS, GOAL] }),
};
const readyBefore = (name) => ({ status: 'ready', board: free(name, START_OF[name]), tries: [], stages: 'before' });
const running = (name) => ({ status: 'running', board: free(name, START_OF[name]), tries: [MISS], begun: true });

const MOVING = {
  paused: paused(17, 30, false, 58),
  pausedAtZero: paused(0, 0, true, 58),
  playing: playing(place(17, 30, 58)),
  playingNull: playing(null),
  landing: landing('paused', { min: 16, max: 16 }, { min: 0, max: 30 }, true, 'Previous step'),
};

const check = (watch, seen, ...playback) => stagesDifference(deepFreeze(watch), deepFreeze(structuredClone(seen)), ...playback.map(deepFreeze));
const expectNull = (watch, seen, playback, why) => {
  const got = check(watch, seen, ...playback);
  assert.equal(got, null, `stagesDifference should be null for ${watch.status} with ${show(playback[0])} because ${why}; it said ${show(got)}`);
};
const expectDiff = (watch, seen, playback, wrong) => {
  const got = check(watch, seen, ...playback);
  assert.equal(typeof got, 'string', `stagesDifference should name a difference for ${watch.status} with ${show(playback[0])}: ${wrong}; got ${show(got)}`);
  assert.ok(got.length > 0, `the difference for "${wrong}" should say something`);
};
/** Each ended watch of each reply, with its board's values. */
const forEachEnded = (fn) => {
  for (const name of ARRAY_NAMES) for (const [kind, make] of Object.entries(ENDED)) fn(make(name), `${name} ${kind}`, name, movedOf(name));
};
const changedPage = (page, change) => { const copy = structuredClone(page); change(copy); return copy; };

describe('stagesDifference: the toolbar moves a run that ended', () => {
  for (const [moving, playback] of Object.entries(MOVING)) {
    it(`while ${moving}, any place of the run is right`, () => {
      forEachEnded((watch, what, name, values) => {
        for (const [where, page] of [['part way', midway(name, values)], ['at its start', atStart(name, values)], ['at its end', atEnd(name, values)]]) {
          expectNull(watch, page, [playback], `${what}: the toolbar shows the run ${where}`);
        }
      });
    });
    it(`while ${moving}, the stages are still checked as for a run under way`, () => {
      forEachEnded((watch, what, name, values) => {
        const page = midway(name, values);
        const wrong = (how, change) => expectDiff(watch, changedPage(page, change), [playback], `${what}: ${how}`);
        finals(name, values).forEach(({ label, value }, i) => {
          if (FIXED.includes(label)) wrong(`${label} is one less, though a run never changes it`, (s) => { s.readouts[i].value = String(Number(value) - 1); });
          else if (label !== 'Margin') wrong(`${label} is past its final ${value}`, (s) => { s.readouts[i].value = String(Number(value) + 1); });
          wrong(`${label} is not a whole number`, (s) => { s.readouts[i].value = '1.5'; });
          wrong(`${label} is labelled ${label}s`, (s) => { s.readouts[i].label = `${label}s`; });
        });
        wrong('a readout is missing', (s) => { s.readouts.pop(); });
        wrong('a drawing is missing', (s) => { s.drawings.pop(); });
        wrong('a drawing has another id', (s) => { s.drawings[0].id = 'crumbs-extra-canvas'; });
        for (const caption of ['No steps yet', 'Step 59 of 58', 'Step 0 of 0', '']) wrong(`the caption is "${caption}"`, (s) => { s.caption = caption; });
      });
    });
  }
});

describe('stagesDifference: complete, or no playback watch, is as before', () => {
  for (const [kind, playback] of [['no third argument', []], ['undefined', [undefined]], ['complete', [complete(58)]]]) {
    it(`with ${kind}, the end of the run is right`, () => {
      forEachEnded((watch, what, name, values) => expectNull(watch, atEnd(name, values), playback, `${what}: the run is shown at its end`));
    });
    it(`with ${kind}, a place part way is a difference`, () => {
      forEachEnded((watch, what, name, values) => {
        expectDiff(watch, midway(name, values), playback, `${what}: the run is shown part way`);
        expectDiff(watch, { ...atEnd(name, values), caption: 'Step 57 of 58' }, playback, `${what}: the step before the end`);
      });
    });
  }
});

describe('stagesDifference: idle is as before any run', () => {
  it('the arrangement with nothing counted is right', () => {
    forEachEnded((watch, what, name, values) => expectNull(watch, before(name, values), [IDLE], `${what}: no run is on the stages`));
    for (const name of ARRAY_NAMES) expectNull(readyBefore(name), before(name, START_OF[name]), [IDLE], `${name}: a fresh crumb`);
  });
  it('a run on the stages is a difference', () => {
    forEachEnded((watch, what, name, values) => {
      expectDiff(watch, atEnd(name, values), [IDLE], `${what}: the stages still show the end of the run`);
      expectDiff(watch, midway(name, values), [IDLE], `${what}: the stages still show the run part way`);
    });
  });
});

describe('stagesDifference: other moments keep their checks', () => {
  it('ready before a run is checked as before a run, whatever the toolbar', () => {
    for (const name of ARRAY_NAMES) {
      for (const playback of [[], [IDLE]]) {
        expectNull(readyBefore(name), before(name, START_OF[name]), playback, `${name}: the arrangement`);
        expectDiff(readyBefore(name), midway(name, START_OF[name]), playback, `${name}: a run before Run`);
      }
    }
  });
  it('running is checked as a run under way, whatever the toolbar', () => {
    for (const name of ARRAY_NAMES) {
      for (const playback of [[], ...Object.values(MOVING).map((p) => [p]), [complete(58)]]) {
        expectNull(running(name), midway(name, START_OF[name]), playback, `${name}: the try is under way`);
        const past = changedPage(midway(name, START_OF[name]), (s) => { s.caption = 'Step 59 of 58'; });
        expectDiff(running(name), past, playback, `${name}: the caption is past the run`);
      }
    }
  });
  it('away and loading look at nothing', () => {
    for (const watch of [{ status: 'away' }, { status: 'loading' }]) {
      for (const playback of [[], [IDLE], [MOVING.paused], [complete(58)]]) {
        assert.equal(check(watch, null, ...playback), null, `${watch.status} with ${show(playback)}`);
        assert.equal(check(watch, midway('bubble', START_OF.bubble), ...playback), null, `${watch.status} with ${show(playback)}`);
      }
    }
  });
});
