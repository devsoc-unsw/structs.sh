// Helpers shared by the camera tests (3a.7c): views, camera watches and
// events written out as the contract gives them, the key codes, the stage of
// the measured walk, and checks that compare views within float noise (a
// zoom multiplies by 1.2, which no float holds exactly). Inputs are frozen.
import assert from 'node:assert/strict';
import { deepFreeze, show } from './crumbsTestKit.mjs';

export const view = (x, y, scale) => ({ x, y, scale });
export const FOLLOWING_W = { status: 'following' };
export const movedTo = (v) => ({ status: 'moved', view: v });
export const guessedAt = (v, from) => ({ status: 'guessed', view: v, from });
export const REFITTED = { type: 'refitted' };
export const keyed = (key, shown, size, playing = false) => ({ type: 'keyed', key, shown, size, playing });
export const seenView = (v, stepped = true) => ({ type: 'seen', view: v, stepped });

/** The camera keys' codes, by hand from the contract. */
export const CAM = { zoomIn: 187, zoomOut: 189, fit: 48, up: 87, left: 65, down: 83, right: 68 };
export const CAMERA_KEY_NAMES = Object.keys(CAM);
/**
 * Keys that are no camera key: what the contract names as dead on a drawing,
 * and some it does not. The number pad's + and - (107, 109) are left out: the
 * contract leaves them uncovered.
 */
export const OTHER = {
  enter: 13, space: 32, escape: 27, left: 37, up: 38, right: 39, down: 40, pageUp: 33, pageDown: 34,
  home: 36, end: 35, one: 49, nine: 57, q: 81, e: 69,
};
export const TAB = 9;

/** The stage of the measured walk (quicksort before a run, 1280x800). */
export const WALK_SIZE = { width: 836.8282, height: 216 };
/** A plain stage, for sums done by hand. */
export const SIZE = { width: 600, height: 400 };

/** Whether two views are equal within `xy` on X and Y and `s` on the scale. */
export const viewNear = (a, b, xy = 1e-6, s = 1e-6) =>
  a !== null && b !== null && typeof a === 'object' && typeof b === 'object' &&
  Math.abs(a.x - b.x) <= xy && Math.abs(a.y - b.y) <= xy && Math.abs(a.scale - b.scale) <= s &&
  Object.keys(a).sort().join() === 'scale,x,y';

/** Whether two watches are equal, their views within float noise. */
export function watchNear(got, wanted, xy = 1e-6, s = 1e-6) {
  if (got === null || typeof got !== 'object' || got.status !== wanted.status) return false;
  if (Object.keys(got).sort().join() !== Object.keys(wanted).sort().join()) return false;
  return ['view', 'from'].every((field) => !(field in wanted) || viewNear(got[field], wanted[field], xy, s));
}

/** Runs `transition` over frozen events from a frozen copy of `state`. */
export const runCamera = (transition, state, events) =>
  events.reduce((now, event) => transition(deepFreeze(now), deepFreeze(event)), deepFreeze(structuredClone(state)));

/** The events on `state` end in `wanted`, views within float noise. */
export function expectCamera(transition, state, events, wanted, why, xy, s) {
  const got = runCamera(transition, state, events);
  assert.ok(watchNear(got, wanted, xy, s), `cameraTransition(${show(state)}, then ${show(events)}) should be ${show(wanted)} because ${why}; got ${show(got)}`);
  return got;
}

/** `event` on `state` gives back the very same object. */
export function expectSameCamera(transition, state, event, why) {
  const frozen = deepFreeze(structuredClone(state));
  const got = transition(frozen, deepFreeze(event));
  assert.equal(got, frozen, `cameraTransition(${show(state)}, ${show(event)}) should return the same object because ${why}; got ${show(got)}${got === frozen ? '' : ' (a different object)'}`);
}
