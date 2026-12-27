// Helpers shared by the unit tests of 3a.7b (the playback toolbar, the slider
// and the Speed menu by keyboard): toolbar focus watches and events, Speed
// menu watches and events, the key codes, and effects, all written out by hand
// from the contract, never from bombadil/crumbs or client/.
import assert from 'node:assert/strict';
import { deepFreeze, show } from './crumbsTestKit.mjs';

// The toolbar focus watch (toolFocus.ts) ------------------------------------------------
/** The toolbar's buttons in order, and the name each tooltip shows (Play has none). */
export const BUTTON_ORDER = ['start', 'back', 'play', 'next', 'end'];
export const NAME_OF = { start: 'Back to the start', back: 'Previous step', next: 'Next step', end: 'Skip to the end' };
export const outside = (stop) => ({ status: 'outside', stop });
export const inside = (stop, named) => ({ status: 'inside', stop, named });
export const OUT_START = outside('start');
export const T_ARRIVED = { type: 'arrived' };
export const ENTERED = { type: 'entered' };
export const T_LEFT = { type: 'left' };
export const movedWay = (way) => ({ type: 'moved', way });
export const PRESSED = { type: 'pressed' };
/** Where each way goes from each button, by hand: round the ends for left and right. */
export const MOVES = {
  start: { left: 'end', right: 'back', home: 'start', end: 'end' },
  back: { left: 'start', right: 'play', home: 'start', end: 'end' },
  play: { left: 'back', right: 'next', home: 'start', end: 'end' },
  next: { left: 'play', right: 'end', home: 'start', end: 'end' },
  end: { left: 'next', right: 'start', home: 'start', end: 'end' },
};
/** The page's toolbar: the Tab stops, the button focused, the tooltips shown. */
export const seenTools = (stops, focused, names = []) => ({ stops, focused, names });

// The Speed menu by keys (speedKeys.ts) -------------------------------------------------
/** The Speed list as the page shows it, by hand. */
export const LABELS = ['0.25×', '0.5×', '0.75×', '1×', '1.25×', '1.5×', '1.75×', '2×', '3×', '4×', '5×'];
export const closed = (speed) => ({ status: 'closed', speed });
export const open = (speed, lit) => ({ status: 'open', speed, lit });
export const S_ARRIVED = { type: 'arrived' };
export const opened = (at) => ({ type: 'opened', at });
export const movedBy = (by) => ({ type: 'moved', by });
export const typed = (digit) => ({ type: 'typed', digit: String(digit) });
export const CHOSE = { type: 'chose' };
export const DROPPED = { type: 'dropped' };
/** The Speed menu as the page shows it; closed by default with nothing listed. */
export const seenMenu = (label, isOpen, more = {}) => ({
  label, open: isOpen, options: isOpen ? LABELS : [], lit: null, ring: false, chosen: [], ...more,
});

// Keys and effects (toolKeys.ts) ------------------------------------------------------
/** The key codes, by hand from the contract's list. */
export const K = { tab: 9, enter: 13, escape: 27, space: 32, pageUp: 33, pageDown: 34, end: 35, home: 36, left: 37, up: 38, right: 39, down: 40 };
export const digitCode = (digit) => 48 + digit;
/** A key no part of 3a.7b presses: the letter a. */
export const LETTER = 65;
export const effect = (tools, speed, playback, words) => ({ tools, speed, playback, words });
export const deadTool = () => effect(null, null, null, ['deadTool']);
export const deadSlide = () => effect(null, null, null, ['deadSlide']);
export const deadSpeed = () => effect(null, null, null, ['deadSpeed']);
export const slideTo = (min, max) => ({ type: 'slide', to: { min, max } });
/** The state of the page a key is pressed in; the toolbar on `start` with its name shown, Speed closed at 1×, no run. */
export const atOf = (focus, more = {}) => ({
  focus, tools: inside('start', true), speed: closed('1×'), playback: { status: 'idle' }, slider: null, drift: 0, between: false, ...more,
});

/** An effect with its words sorted and every number rounded to 1e-6, so the order of words and float noise are not pinned. */
export function settled(value) {
  if (typeof value === 'number') return Math.round(value * 1e6) / 1e6 + 0;
  if (Array.isArray(value)) return value.map(settled);
  if (value && typeof value === 'object') {
    const out = Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, settled(inner)]));
    if (Array.isArray(value.words)) out.words = [...value.words].sort();
    return out;
  }
  return value;
}
/** `fn(...args)` on deep-frozen args equals `wanted`, up to the order of words and float noise. */
export function expectSettled(name, fn, args, wanted, why) {
  const frozen = args.map((arg) => deepFreeze(structuredClone(arg)));
  const got = fn(...frozen);
  assert.deepEqual(settled(got), settled(wanted),
    `${name}(${frozen.map(show).join(', ')}) should be ${show(wanted)} because ${why}; got ${show(got)}`);
  return got;
}
/** `fn(watch, seen)` on frozen inputs is null. */
export function expectMatch(name, fn, watch, seen, why) {
  const got = fn(deepFreeze(structuredClone(watch)), deepFreeze(structuredClone(seen)));
  assert.equal(got, null, `${name}(${show(watch)}, ${show(seen)}) should be null because ${why}; got ${show(got)}`);
}
/** `fn(watch, seen)` on frozen inputs is some words. */
export function expectDiffers(name, fn, watch, seen, why) {
  const got = fn(deepFreeze(structuredClone(watch)), seen === null ? null : deepFreeze(structuredClone(seen)));
  assert.equal(typeof got, 'string', `${name}(${show(watch)}, ${show(seen)}) should be words because ${why}; got ${show(got)}`);
  assert.ok(got.length > 0, `${name}(${show(watch)}, ${show(seen)}): the words are not empty because ${why}`);
}
