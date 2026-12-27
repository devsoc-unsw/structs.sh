// playReach.ts (3a.8c): scrolling to the playback toolbar on a phone before
// it is used. scrollFirst gives the place in the page (window y + scroll.y)
// of the part the act uses next when that lies off screen, else null: a
// button's or the Speed menu's middle, the rail's y; Play for a hold that must
// play while paused; the button of a wait for the end while paused; none for
// the Speed menu while its list is open, nor for acts off the toolbar.
// toolbarBelow holds when Play and the rail both lie below the window with the
// page at its top. The places are the measured ones at 390x844: upset's
// toolbar is at 831 to 871, its rail at 895; insertion's at 759 to 799 and 823.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze } from './crumbsTestKit.mjs';

const { scrollFirst, toolbarBelow, toolbarUsable } = await import('./playReach.ts');

const H = 844;
const box = (top, bottom, y) => ({ left: 28, right: 68, top: top - y, bottom: bottom - y });
/** The toolbar's parts with the page scrolled to y. */
const spotsAt = (top, bottom, railY, y) => {
  const button = { box: box(top, bottom, y), target: null, clickable: true };
  return {
    buttons: { start: button, back: button, play: button, next: button, end: button },
    rail: { box: box(railY - 5, railY + 5, y), fingerprint: {}, y: railY - y, thumbX: 45, clickable: true },
    menu: { box: box(top, bottom, y), target: null }, options: [],
  };
};
const PLAYING = { phone: true, playback: { status: 'playing' }, choice: { status: 'closed', speed: '1×' } };
const PAUSED = { playback: { status: 'paused' } };
const upset = (y, changes = {}) => deepFreeze({ spots: spotsAt(831, 871, 895, y), scroll: { y, max: 505, height: H }, ...PLAYING, ...changes });
const insertion = (y) => deepFreeze({ spots: spotsAt(759, 799, 823, y), scroll: { y, max: 434, height: H }, ...PLAYING });
const NONE = deepFreeze({ spots: { buttons: {}, rail: null, menu: null, options: [] }, scroll: { y: 0, max: 0, height: H }, ...PLAYING, ...PAUSED });
const BUTTON = { type: 'button', name: 'next' };

describe('scrollFirst', () => {
  it('gives the place of a part below the window', () => {
    assert.equal(scrollFirst(BUTTON, upset(0)), 851, 'a button');
    assert.equal(scrollFirst({ type: 'rail', at: 'any' }, upset(0)), 895, 'the rail, for a click');
    assert.equal(scrollFirst({ type: 'drag', to: 'pastEnd' }, upset(0)), 895, 'the rail, for a drag');
    assert.equal(scrollFirst({ type: 'menu' }, upset(0)), 851, 'the Speed menu');
    assert.equal(scrollFirst({ type: 'choose', speed: '2×' }, upset(0)), 851, 'the Speed menu, to open its list again');
  });
  it('gives the place in the page, not in the window', () => {
    assert.equal(scrollFirst({ type: 'rail', at: 'any' }, upset(30)), 895, 'the rail is at 865 in the window');
    assert.equal(scrollFirst({ type: 'button', name: 'play' }, deepFreeze({ ...upset(0), spots: spotsAt(100, 140, 164, 200), scroll: { y: 200, max: 505, height: H } })), 120, 'above the window');
  });
  it('is null for a part on screen', () => {
    assert.equal(scrollFirst(BUTTON, upset(335)), null);
    assert.equal(scrollFirst(BUTTON, upset(30)), null, 'the buttons are at 821, though the rail is not on screen');
    assert.equal(scrollFirst({ type: 'rail', at: 'any' }, insertion(0)), null);
  });
  it('is Play for a hold that must play, and the button of a wait for the end, only while paused', () => {
    const paused = upset(0, PAUSED);
    assert.equal(scrollFirst({ type: 'untilEnd', by: 'play' }, upset(0, { playback: { status: 'complete' } })), 851, 'the end is at rest too');
    assert.equal(scrollFirst({ type: 'hold', ms: 900, playing: true }, paused), 851);
    assert.equal(scrollFirst({ type: 'hold', ms: 900, playing: true }, upset(0)), null, 'it plays already');
    assert.equal(scrollFirst({ type: 'hold', ms: 900, playing: false }, paused), null, 'it only waits');
    assert.equal(scrollFirst({ type: 'untilEnd', by: 'next' }, paused), 851);
    assert.equal(scrollFirst({ type: 'untilEnd', by: 'play' }, upset(0)), null);
  });
  it('is null while the Speed list is open, off the toolbar, and with no toolbar', () => {
    assert.equal(scrollFirst({ type: 'choose', speed: '2×' }, upset(0, { choice: { status: 'open', speed: '1×' } })), null);
    for (const type of ['gameSkip', 'run', 'swap', 'away', 'nextCrumb', 'move', 'end', 'then']) assert.equal(scrollFirst({ type }, upset(0, PAUSED)), null, type);
    for (const act of [BUTTON, { type: 'rail', at: 'any' }, { type: 'menu' }]) assert.equal(scrollFirst(act, NONE), null, act.type);
  });
});

describe('toolbarBelow', () => {
  it('holds for upset wherever the page is scrolled', () => {
    for (const y of [0, 335, 505]) assert.equal(toolbarBelow(upset(y)), true, `scrolled to ${y}`);
  });
  it('does not for a toolbar on screen at the top, or none', () => {
    for (const y of [0, 263]) assert.equal(toolbarBelow(insertion(y)), false, `scrolled to ${y}`);
    assert.equal(toolbarBelow(NONE), false);
  });
  it('and scrollFirst never ask to scroll in a wider window, where it is a fault', () => {
    const desktop = upset(0, { phone: false });
    assert.equal(toolbarBelow(desktop), false);
    for (const act of [BUTTON, { type: 'rail', at: 'any' }, { type: 'menu' }]) assert.equal(scrollFirst(act, desktop), null, act.type);
  });
});

describe('toolbarUsable', () => {
  const TARGET = { fingerprint: {}, point: { x: 40, y: 500 } };
  const PARTS = { ...spotsAt(483, 523, 547, 0), menu: { box: box(483, 523, 0), target: TARGET } };
  const usable = (changes, listOpen = false) => toolbarUsable(deepFreeze({ ...PARTS, ...changes }), listOpen);
  it('holds when every button, the rail and the Speed menu can be clicked', () => {
    assert.equal(usable({}), true);
  });
  it('does not with the Speed menu covered or missing, unless its list is open', () => {
    for (const menu of [{ ...PARTS.menu, target: null }, null]) {
      assert.equal(usable({ menu }), false, 'the list is closed');
      assert.equal(usable({ menu }, true), true, 'the open list covers it');
    }
  });
  it('does not with a button or the rail covered, or no rail', () => {
    for (const name of Object.keys(PARTS.buttons)) {
      assert.equal(usable({ buttons: { ...PARTS.buttons, [name]: { ...PARTS.buttons[name], clickable: false } } }), false, name);
    }
    assert.equal(usable({ rail: { ...PARTS.rail, clickable: false } }), false);
    assert.equal(usable({ rail: null }), false);
  });
});
