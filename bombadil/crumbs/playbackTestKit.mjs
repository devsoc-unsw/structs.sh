// Helpers shared by the unit tests of the playback toolbar (3a.5): the toolbar
// as the page shows it, places, watches and events, all written out by hand
// from the contract, never from bombadil/crumbs or client/.
import assert from 'node:assert/strict';
import { deepFreeze, show } from './crumbsTestKit.mjs';

/** The number of steps in most runs below. */
export const OF = 12;
const PARTS = ['start', 'back', 'play', 'next', 'end', 'slider'];
const allParts = (value) => Object.fromEntries(PARTS.map((part) => [part, value]));
export { PARTS };

/** The toolbar with a run loaded: all on, `Step step of of`, the slider and Play's label. */
export const shows = (label, step, slider, of = OF) =>
  ({ on: allParts(true), label, caption: `Step ${step} of ${of}`, slider, speed: '1×' });
/** The toolbar with no run on the stages: all off, no steps, slider 0, Play. */
export const idleShows = () => ({ on: allParts(false), label: 'Play', caption: 'No steps yet', slider: 0, speed: '1×' });
/** A copy of `seen` with `change` made to it. */
export const changed = (seen, change) => {
  const copy = structuredClone(seen);
  change(copy);
  return copy;
};

export const place = (step, slider, of = OF) => ({ step, of, slider });
export const IDLE = { status: 'idle' };
export const paused = (step, slider, exact, of = OF) => ({ status: 'paused', place: place(step, slider, of), exact });
export const playing = (at) => ({ status: 'playing', place: at });
export const complete = (of = OF) => ({ status: 'complete', place: place(of, 100, of) });
export const landing = (as, step, slider, exact, action) => ({ status: 'landing', landing: { as, step, slider, exact, action } });

export const CLEARED = { type: 'cleared' };
export const LOADED = { type: 'loaded' };
export const acted = (type, stages = 'one', to) => ({ type: 'acted', action: to === undefined ? { type } : { type, to }, stages });
export const slide = (min, max, stages = 'one') => acted('slide', stages, { min, max });
export const seenEvent = (seen) => ({ type: 'seen', seen });
export const ACTIONS = ['toggle', 'next', 'back', 'start', 'end'];
/** Every action with both kinds of stages, slides too. */
export const EVERY_ACTION = ['one', 'two'].flatMap((stages) => [
  ...ACTIONS.map((type) => acted(type, stages)),
  slide(30, 34, stages), slide(99.6, 100, stages),
]);

/** Checks for one transition function, on deep-frozen inputs. */
export function transitionChecks(name, transition) {
  const run = (state, ...events) => events.reduce((now, event) => transition(deepFreeze(now), deepFreeze(event)), deepFreeze(structuredClone(state)));
  return {
    run,
    /** `event` on `state` gives back the very same object. */
    same(state, event, why) {
      const frozen = deepFreeze(structuredClone(state));
      const got = transition(frozen, deepFreeze(event));
      assert.equal(got, frozen, `${name}(${show(state)}, ${show(event)}) should return the same object because ${why}; got ${show(got)}`);
    },
    /** The events on `state` end in `expected`. */
    after(state, events, expected, why) {
      const got = run(state, ...events);
      assert.deepEqual(got, expected, `${name}(${show(state)}, then ${show(events)}) should be ${show(expected)} because ${why}; got ${show(got)}`);
      return got;
    },
  };
}
