// playbackWatch.ts: placeOf reads a place off the toolbar, and
// playbackDifference says how the toolbar differs from the watch (3a.5): idle
// all off with no steps; otherwise all on with a step of the run; paused exactly
// where it was (0.1 of slack); playing never behind the place last seen;
// complete at the last step, slider 100, Replay; landing always a difference
// that names the action. The words are not pinned, except how a landing's
// begin. Inputs are frozen.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze, expectCall, show } from './crumbsTestKit.mjs';
import { IDLE, OF, PARTS, changed, complete, idleShows, landing, paused, place, playing, shows } from './playbackTestKit.mjs';

const { placeOf, playbackDifference } = await import('./playbackWatch.ts');

const P5 = paused(5, 40, true);
const PL5 = playing(place(5, 40));
const PLNULL = playing(null);
const C = complete();

const differenceOf = (watch, seen) => playbackDifference(deepFreeze(structuredClone(watch)), deepFreeze(structuredClone(seen)));
const expectNull = (watch, seen, why) => {
  const got = differenceOf(watch, seen);
  assert.equal(got, null, `playbackDifference(${show(watch)}, ${show(seen)}) should be null because ${why}; it said ${show(got)}`);
};
const expectDiff = (watch, seen, wrong) => {
  const got = differenceOf(watch, seen);
  assert.equal(typeof got, 'string', `playbackDifference(${show(watch)}, ${show(seen)}) should name a difference: ${wrong}; got ${show(got)}`);
  assert.ok(got.length > 0, `the difference for "${wrong}" should say something`);
  return got;
};

describe('placeOf', () => {
  it('reads the step, the number of steps and the slider', () => {
    for (const [seen, expected] of [
      [shows('Play', 3, 25.3), place(3, 25.3)],
      [shows('Pause', 0, 0, 58), place(0, 0, 58)],
      [shows('Replay', 58, 100, 58), place(58, 100, 58)],
      [shows('Play', 11, 99.8), place(11, 99.8)],
    ]) expectCall('placeOf', placeOf, [seen], expected, `the caption is "${seen.caption}" and the slider ${seen.slider}`);
  });
  it('is null with no steps, any other text, or no slider', () => {
    for (const caption of ['No steps yet', '', 'Step 3 of', 'step 3 of 12', 'Step 3 of 12 more', 'Step three of 12', 'Steps 3 of 12']) {
      expectCall('placeOf', placeOf, [{ ...shows('Play', 3, 25), caption }], null, `"${caption}" is no step`);
    }
    expectCall('placeOf', placeOf, [{ ...shows('Play', 3, 25), slider: null }], null, 'there is no slider');
    expectCall('placeOf', placeOf, [idleShows()], null, 'an idle toolbar has no steps');
  });
});

describe('playbackDifference: the right toolbar', () => {
  const RIGHT = [
    ['idle shows all off, no steps, slider 0 and Play', IDLE, idleShows()],
    ['paused shows Play where it paused', P5, shows('Play', 5, 40)],
    ['paused at 0', paused(0, 0, true), shows('Play', 0, 0)],
    ['paused in a long run', paused(30, 51.7, false, 58), shows('Play', 30, 51.7, 58)],
    ['paused may be 0.1 off upwards', P5, shows('Play', 5, 40.1)],
    ['paused may be 0.1 off downwards', P5, shows('Play', 5, 39.9)],
    ['playing shows Pause at the place last seen', PL5, shows('Pause', 5, 40)],
    ['playing may have moved on', PL5, shows('Pause', 6, 50)],
    ['playing may already be at the end', PL5, shows('Replay', OF, 100)],
    ['playing with no place yet may be anywhere', PLNULL, shows('Pause', 0, 0)],
    ['playing with no place yet may be far on', PLNULL, shows('Pause', 9, 77)],
    ['playing with no place yet may already be at the end', PLNULL, shows('Replay', OF, 100)],
    ['complete shows Replay at the last step and slider 100', C, shows('Replay', OF, 100)],
    ['complete in a long run', complete(58), shows('Replay', 58, 100, 58)],
  ];
  for (const [why, watch, seen] of RIGHT) it(why, () => expectNull(watch, seen, why));
});

describe('playbackDifference: one thing wrong', () => {
  const WRONG = [
    ['a paused toolbar moved by 0.2', P5, shows('Play', 5, 40.2)],
    ['a paused toolbar moved back by 0.2', P5, shows('Play', 5, 39.8)],
    ['a paused toolbar moved on a step', P5, shows('Play', 6, 40)],
    ['a paused toolbar went back a step', P5, shows('Play', 4, 40)],
    ['a paused toolbar plays', P5, shows('Pause', 5, 40)],
    ['a paused toolbar says Replay', P5, shows('Replay', 5, 40)],
    ['paused at 0 moved to 0.2', paused(0, 0, true), shows('Play', 0, 0.2)],
    ['playing shows Play', PL5, shows('Play', 6, 50)],
    ['playing went back a step', PL5, shows('Pause', 4, 45)],
    ['playing moved the slider back', PL5, shows('Pause', 5, 35)],
    ['playing says Replay short of the end', PL5, shows('Replay', 11, 99)],
    ['playing with no place yet shows Play', PLNULL, shows('Play', 0, 0)],
    ['complete shows Play', C, shows('Play', OF, 100)],
    ['complete shows Pause', C, shows('Pause', OF, 100)],
    ['complete shows the step before the end', C, shows('Replay', 11, 100)],
    ['complete shows the slider short of 100', C, shows('Replay', OF, 99)],
    ['idle has a step', IDLE, { ...idleShows(), caption: 'Step 0 of 12' }],
    ['idle has the slider moved', IDLE, { ...idleShows(), slider: 5 }],
    ['idle says Pause', IDLE, { ...idleShows(), label: 'Pause' }],
    ['idle says Replay', IDLE, { ...idleShows(), label: 'Replay' }],
  ];
  for (const [wrong, watch, seen] of WRONG) it(wrong, () => expectDiff(watch, seen, wrong));

  for (const part of PARTS) {
    it(`idle with ${part} on`, () => expectDiff(IDLE, changed(idleShows(), (s) => { s.on[part] = true; }), `${part} is on with no run`));
    it(`a run loaded with ${part} off`, () => {
      for (const [watch, seen] of [[P5, shows('Play', 5, 40)], [PL5, shows('Pause', 5, 40)], [PLNULL, shows('Pause', 2, 9)], [C, shows('Replay', OF, 100)]]) {
        expectDiff(watch, changed(seen, (s) => { s.on[part] = false; }), `${part} is off while ${watch.status}`);
      }
    });
  }

  it('a caption that is no step of the run', () => {
    for (const caption of ['No steps yet', 'Step 13 of 12', 'Step 0 of 0', 'Step 3', '']) {
      expectDiff(PLNULL, { ...shows('Pause', 3, 20), caption }, `the caption is "${caption}" while playing`);
      expectDiff(P5, { ...shows('Play', 5, 40), caption }, `the caption is "${caption}" while paused`);
    }
    expectDiff(C, { ...shows('Replay', OF, 100), caption: 'No steps yet' }, 'the caption has no steps at the end');
  });
  it('no slider while a run is loaded', () => {
    expectDiff(PLNULL, { ...shows('Pause', 3, 20), slider: null }, 'the slider is gone');
    expectDiff(P5, { ...shows('Play', 5, 40), slider: null }, 'the slider is gone');
  });
  it('no toolbar while a run is loaded', () => {
    for (const watch of [P5, PL5, PLNULL, C]) expectDiff(watch, null, `the toolbar is gone while ${watch.status}`);
  });
});

describe('playbackDifference: landing', () => {
  const NEXT = landing('paused', { min: 6, max: 6 }, { min: 40, max: 100 }, true, 'Next step');
  const SLIDE = landing('paused', { min: 0, max: OF }, { min: 60, max: 64 }, false, 'a slider click');
  it('names the action that has not landed', () => {
    for (const [watch, seen] of [[NEXT, shows('Pause', 5, 42)], [NEXT, shows('Play', 5, 40)], [SLIDE, shows('Play', 3, 20)], [SLIDE, idleShows()]]) {
      const got = expectDiff(watch, seen, 'the action has not landed');
      const begins = `${watch.landing.action} has not landed`;
      assert.ok(got.startsWith(begins), `the difference should begin "${begins}"; it said ${show(got)}`);
    }
  });
  it('is a difference with no toolbar too', () => {
    expectDiff(NEXT, null, 'the toolbar is gone while landing');
  });
});
