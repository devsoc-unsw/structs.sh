// placeSettle.ts: when the view of a place is remembered (3a.5). Once the
// toolbar rests, the stages must look the same for 300ms; then a step's start
// or the end is kept by its step, a slider place by its value, and a place
// Pause landed on nowhere. Once settled, nothing may move until the next
// action. Inputs are frozen.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze } from './crumbsTestKit.mjs';
import { complete, landing, paused, place, playing } from './playbackTestKit.mjs';

const { NOT_SETTLING, settleTransition } = await import('./placeSettle.ts');

const view = (count) => ({ caption: 'Step 5 of 12', drawings: [], readouts: [{ label: 'Comparisons', value: String(count) }] });
const BY_SLIDER = landing('paused', { min: 0, max: 12 }, { min: 39, max: 41 }, false, 'a slider click').landing;
const BY_PAUSE = landing('paused', { min: 0, max: 12 }, { min: 0, max: 100 }, false, 'Pause').landing;
const EXACT = paused(5, 40, true);
const MIDDLE = paused(5, 40, false);
/** Feeds inputs, each `{ at, watch, count, landing?, run?, acted? }`, and gives every answer. */
function feed(...inputs) {
  let settling = NOT_SETTLING;
  return inputs.map(({ at, watch, count, landing: from = null, run = 'r1', acted = false }) => {
    const answer = settleTransition(deepFreeze(settling), deepFreeze({ watch, landing: from, run, view: count === null ? null : view(count), now: at, acted }));
    settling = answer.settling;
    return answer;
  });
}
const last = (...inputs) => feed(...inputs).at(-1);
/** Rests at a watch from `at` to 300ms later, showing `count`. */
const rest = (watch, at, count, more = {}) => [{ at, watch, count, ...more }, { at: at + 300, watch, count, ...more }];
const GO = (at) => ({ at, watch: playing(place(6, 50)), count: 9 });

describe('settleTransition: settling', () => {
  it('takes the same view for 300ms', () => {
    assert.equal(last({ at: 0, watch: EXACT, count: 3 }).settling.status, 'settling', 'just landed');
    assert.equal(last({ at: 0, watch: EXACT, count: 3 }, { at: 299, watch: EXACT, count: 3 }).settling.status, 'settling', '299ms');
    assert.equal(last(...rest(EXACT, 0, 3)).settling.status, 'settled', '300ms');
  });
  it('starts again when the view still changes, and is no difference', () => {
    const answers = feed({ at: 0, watch: EXACT, count: 3 }, { at: 200, watch: EXACT, count: 4 }, { at: 400, watch: EXACT, count: 4 }, { at: 500, watch: EXACT, count: 4 });
    assert.deepEqual(answers.map((answer) => answer.settling.status), ['settling', 'settling', 'settling', 'settled']);
    assert.ok(answers.every((answer) => answer.moved === null && answer.difference === null), 'the stages may take a moment');
  });
  it('waits for a view', () => assert.equal(last(...rest(EXACT, 0, null)).settling.status, 'settling', 'the stages are not shown'));
  it('is moving while playing, landing or idle', () => {
    for (const watch of [playing(place(5, 40)), { status: 'landing', landing: BY_PAUSE }, { status: 'idle' }]) {
      assert.equal(last(...rest(EXACT, 0, 3), { at: 400, watch, count: 3 }).settling.status, 'moving', watch.status);
    }
  });
  it('an action on the same place settles again', () => {
    assert.equal(last(...rest(EXACT, 0, 3), { at: 400, watch: EXACT, count: 3, acted: true }).settling.status, 'settling');
  });
});

describe('settleTransition: once settled', () => {
  it('a view that changes with no action moved', () => {
    assert.match(last(...rest(EXACT, 0, 3), { at: 400, watch: EXACT, count: 4 }).moved, /changed while paused at step 5/);
    assert.equal(last(...rest(EXACT, 0, 3), { at: 9000, watch: EXACT, count: 3 }).moved, null, 'the same view may stay');
  });
  it('also where Pause landed, though that place is not kept', () => {
    const at = { landing: BY_PAUSE };
    assert.deepEqual(last(...rest(MIDDLE, 0, 3, at)).words, ['settled']);
    assert.notEqual(last(...rest(MIDDLE, 0, 3, at), { at: 400, watch: MIDDLE, count: 4, ...at }).moved, null);
  });
});

describe('settleTransition: places kept', () => {
  it('a step\'s start must look the same when seen again', () => {
    assert.deepEqual(last(...rest(EXACT, 0, 3)).words, ['kept:steps']);
    const same = last(...rest(EXACT, 0, 3), GO(400), ...rest(EXACT, 500, 3));
    assert.deepEqual([same.words, same.difference], [['seenAgain:steps'], null]);
    assert.notEqual(last(...rest(EXACT, 0, 3), GO(400), ...rest(EXACT, 500, 2)).difference, null, 'another count');
  });
  it('so must the end', () => {
    assert.deepEqual(last(...rest(complete(), 0, 9)).words, ['kept:steps']);
    assert.notEqual(last(...rest(complete(), 0, 9), GO(400), ...rest(complete(), 500, 8)).difference, null, 'another count');
  });
  it('and a slider place, by its value, apart from the steps', () => {
    const at = { landing: BY_SLIDER };
    assert.deepEqual(last(...rest(MIDDLE, 0, 3, at)).words, ['kept:slides']);
    assert.notEqual(last(...rest(MIDDLE, 0, 3, at), GO(400), ...rest(MIDDLE, 500, 2, at)).difference, null, 'another count');
    const both = last(...rest(EXACT, 0, 3), GO(400), ...rest(MIDDLE, 500, 4, at));
    assert.deepEqual([both.words, both.difference], [['kept:slides'], null], 'the middle of a step may show the slider of its start');
  });
  it('where Pause landed is compared with nothing', () => {
    const at = { landing: BY_PAUSE };
    assert.equal(last(...rest(MIDDLE, 0, 3, at), GO(400), ...rest(MIDDLE, 500, 2, at)).difference, null);
  });
  it('another run forgets them', () => {
    const again = last(...rest(EXACT, 0, 3), GO(400), ...rest(EXACT, 500, 2, { run: 'r2' }));
    assert.deepEqual([again.words, again.difference], [['kept:steps'], null]);
  });
});
