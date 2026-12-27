// playEvents.ts: what the last click or drag did to the playback toolbar
// (3a.5), by where it landed among the parts of the state before. The rail
// here runs from x 100 to 500 at y 300 (4px a percent), the thumb at 40%.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze } from './crumbsTestKit.mjs';

const { playbackActionOf, toolbarClickOf } = await import('./playEvents.ts');

const box = (left, top, right, bottom) => ({ left, top, right, bottom });
const BUTTONS = ['start', 'back', 'play', 'next', 'end'];
const ON = { start: true, back: true, play: true, next: true, end: true, slider: true };
const before = (changes = {}) => deepFreeze({
  spots: {
    buttons: Object.fromEntries(BUTTONS.map((name, i) => [name, { box: box(i * 20, 290, i * 20 + 18, 310), target: null, clickable: true }])),
    rail: { box: box(100, 295, 500, 305), fingerprint: {}, y: 300, thumbX: 260, clickable: true },
    menu: { box: box(520, 290, 580, 310), target: null },
    options: [],
    ...changes.spots,
  },
  slider: 40,
  on: ON,
  ...changes.rest,
});
const click = (x, y = 300) => ({ Click: { fingerprint: {}, point: { x, y } } });
const drag = (from, to, y = 300) => ({ MouseDrag: { from: { x: from, y }, to: { x: to, y }, steps: 3, delayMillis: 10 } });
const of = (action, state = before()) => toolbarClickOf(action, state);
const inside = (range, value) => range.min <= value && value <= range.max;

describe('toolbarClickOf: buttons and the Speed menu', () => {
  it('tells each button by its box, and whether it was on', () => {
    BUTTONS.forEach((name, i) => assert.deepEqual(of(click(i * 20 + 9)), { kind: 'button', name, on: true }));
    assert.deepEqual(of(click(9), before({ rest: { on: { ...ON, start: false } } })), { kind: 'button', name: 'start', on: false });
  });
  it('an open Speed list lies over the rest', () => {
    const open = before({ spots: { options: [{ label: '2×', box: box(0, 280, 60, 320), target: null }] } });
    assert.deepEqual(of(click(9), open), { kind: 'option', label: '2×' }, 'over Back to the start');
    assert.deepEqual(of(click(550), open), { kind: 'menu' }, 'beside the list');
  });
  it('is null for what did not touch the toolbar', () => {
    for (const action of [null, 'Wait', 'Reload', click(300, 100), click(510), drag(300, 400, 100)]) assert.equal(of(action), null, JSON.stringify(action));
  });
});

describe('toolbarClickOf: the slider', () => {
  it('a click on the rail lands where it was clicked', () => {
    const got = of(click(420));
    assert.deepEqual([got.kind, got.how, got.on], ['slide', 'click', true]);
    assert.ok(inside(got.to, 80) && !inside(got.to, 79) && !inside(got.to, 81), JSON.stringify(got.to));
  });
  it('a click on the thumb may leave it where it is', () => {
    const got = of(click(268));
    assert.equal(got.how, 'thumbClick');
    assert.ok(inside(got.to, 40) && inside(got.to, 42) && !inside(got.to, 50), JSON.stringify(got.to));
  });
  it('the thumb reaches 11px either way', () => {
    assert.deepEqual([249, 271].map((x) => of(click(x)).how), ['thumbClick', 'thumbClick']);
    assert.deepEqual([248, 272].map((x) => of(click(x)).how), ['click', 'click']);
  });
  it('a drag from the thumb lands near where it was let go, one from the rail right there', () => {
    const thumb = of(drag(260, 420));
    assert.ok(thumb.how === 'thumbDrag' && inside(thumb.to, 77.3) && inside(thumb.to, 82.7) && !inside(thumb.to, 85), JSON.stringify(thumb));
    const rail = of(drag(140, 420));
    assert.ok(rail.how === 'drag' && inside(rail.to, 80) && !inside(rail.to, 82), JSON.stringify(rail));
  });
  it('past the right end it is the end, but by the thumb it may stop short; past the left end the start', () => {
    assert.deepEqual([of(drag(140, 530)).how, of(drag(140, 530)).to.max], ['pastEnd', 100]);
    assert.ok(!inside(of(drag(140, 530)).to, 99) && inside(of(drag(260, 530)).to, 97), 'by the rail and by the thumb');
    assert.deepEqual([of(drag(140, 80)).how, of(drag(140, 80)).to.min], ['pastStart', 0]);
  });
});

describe('playbackActionOf', () => {
  it('a part that was on does what it is for, one that was off nothing', () => {
    assert.deepEqual(BUTTONS.map((name) => playbackActionOf({ kind: 'button', name, on: true }).type), ['start', 'back', 'toggle', 'next', 'end']);
    assert.equal(playbackActionOf({ kind: 'button', name: 'next', on: false }), null);
    const to = { min: 10, max: 11 };
    assert.deepEqual(playbackActionOf({ kind: 'slide', how: 'click', to, on: true }), { type: 'slide', to });
    assert.equal(playbackActionOf({ kind: 'slide', how: 'click', to, on: false }), null);
  });
  it('the Speed menu is no playback action', () => {
    assert.equal(playbackActionOf({ kind: 'menu' }), null);
    assert.equal(playbackActionOf({ kind: 'option', label: '2×' }), null);
  });
});
