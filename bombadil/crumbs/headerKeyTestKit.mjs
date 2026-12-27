// Helpers shared by the unit tests of the header and Share by keyboard
// (3a.7d): About's watch states and events, the places of the leaving watch,
// and the header key effects, all written out by hand from the contract,
// never from bombadil/crumbs or client/.
import assert from 'node:assert/strict';
import { show } from './crumbsTestKit.mjs';

// About's watch (aboutWatch.ts) ---------------------------------------------------------
export const A_AWAY = { status: 'away' };
export const CLOSED = { status: 'closed' };
export const HOVERING = { status: 'hovering' };
export const BY_CLICK = { status: 'open', by: 'click' };
export const BY_HOVER = { status: 'open', by: 'hover' };
export const BY_KEY = { status: 'open', by: 'key' };
/** Every open watch, however it opened. */
export const OPEN_WATCHES = [BY_CLICK, BY_HOVER, BY_KEY];
/** Every watch on /crumbs; hovering is not open. */
export const ON_CRUMBS = [CLOSED, HOVERING, ...OPEN_WATCHES];
/** A watch's name: `closed`, `open by key`. */
export const aboutName = (watch) => `${watch.status}${watch.by ? ` by ${watch.by}` : ''}`;
export const isOpen = (watch) => watch.status === 'open';

export const TABBED_ON = { type: 'tabbedOn' };
export const TABBED_OFF = { type: 'tabbedOff' };
export const KEYED = { type: 'keyed' };
export const ESCAPED = { type: 'escaped' };
export const KEY_EVENTS = [TABBED_ON, TABBED_OFF, KEYED, ESCAPED];

/** Whether `value` is an AboutWatch as the contract writes it. */
export function isAboutWatch(value) {
  if (value === null || typeof value !== 'object') return false;
  if (['away', 'closed', 'hovering'].includes(value.status)) return Object.keys(value).length === 1;
  return value.status === 'open' && ['click', 'hover', 'key'].includes(value.by) && Object.keys(value).length === 2;
}

// The leaving watch (leaveWatch.ts) ------------------------------------------------------
export const STAYING = { status: 'staying' };
export const place = (path, idx) => ({ path, idx });
export const leaving = (by, to, how) => ({ status: 'leaving', by, to, how });
export const pressedOn = (by, from) => ({ type: 'pressed', by, from });
export const seenAt = (at) => ({ type: 'seen', at });
export const MOVED = { type: 'moved' };

// Header key effects (headerKeys.ts) -------------------------------------------------------
export const KEY = { tab: 9, enter: 13, escape: 27, space: 32, left: 37, right: 39 };
/** Keys the contract gives no part on the header or Share. */
export const OTHER_KEYS = { up: 38, down: 40, pageUp: 33, pageDown: 34, home: 36, end: 35, one: 49, nine: 57, w: 87, zoomIn: 187, fit: 48, q: 81 };
/** The five stops of the header and Share. */
export const HEADER_STOPS = ['goBack', 'home', 'about', 'theme', 'share'];
export const NOTHING = { toggled: false, about: null, leave: null, share: false, words: [] };
/** NOTHING with `change` made to it. */
export const effect = (change) => ({ ...NOTHING, ...change });
export const only = (...words) => effect({ words });

/** An effect with its words sorted, so their order is not pinned. */
const sortedWords = (value) => (value && Array.isArray(value.words) ? { ...value, words: [...value.words].sort() } : value);

/** `got` is `wanted`, the order of the words aside. */
export function expectEffectIs(got, wanted, call, why) {
  assert.deepEqual(sortedWords(got), sortedWords(wanted), `${call} should be ${show(wanted)} because ${why}; got ${show(got)}`);
}
