import { describe, expect, it } from 'vitest';
import { MAX_SCALE, MIN_SCALE, transition, viewSize, type Size, type ViewState } from './viewState';

const locked = Object.freeze({ status: 'locked' } as const);
const center = Object.freeze({ x: 300, y: 250 });
const home = Object.freeze({ center, scale: 100 });
const toggle = Object.freeze({ type: 'toggle', home } as const);
/** A 500x400 pane shows 1000x1000 units at 100%, so its height limits it to 2.5 units per px. */
const PANE = Object.freeze({ width: 500, height: 400 });
const panBy = (x: number, y: number, pane: Size = PANE) =>
  Object.freeze({
    type: 'pan',
    delta: Object.freeze({ x, y }),
    pane: Object.freeze({ ...pane }),
  } as const);
const pan = panBy(40, -20);
const unlockedAt = (scale: number): ViewState =>
  Object.freeze({ status: 'unlocked', center, scale });

describe('debugger drawing view', () => {
  it('ignores pan and zoom while locked', () => {
    expect(transition(locked, pan), 'dragging while locked should have no effect').toBe(locked);
    (['in', 'out'] as const).forEach((direction) => {
      expect(
        transition(locked, { type: 'zoom', direction }),
        `zooming ${direction} while locked should have no effect`
      ).toBe(locked);
    });
  });

  it('takes a snapshot of the home view, centre and scale, when unlocked', () => {
    const drawing = { center: { x: 100, y: 200 }, scale: 78.5 };
    const manual = transition(locked, { type: 'toggle', home: drawing });
    drawing.center.x = 500;
    drawing.scale = 40;
    expect(
      manual,
      'unlocking at home (100, 200) at 78.5%, then moving the drawing, should leave the view at (100, 200) at 78.5%'
    ).toEqual({
      status: 'unlocked',
      center: { x: 100, y: 200 },
      scale: 78.5,
    });
  });

  it('unlocks at the home scale whatever it is, and locks whatever home is given', () => {
    [25, 56.17977528, 100].forEach((scale) => {
      const atHome = Object.freeze({ center: Object.freeze({ x: -70, y: 820 }), scale });
      expect(
        transition(locked, Object.freeze({ type: 'toggle', home: atHome } as const)),
        `unlocking at home (-70, 820) at ${scale}% should give that centre and scale`
      ).toEqual({ status: 'unlocked', center: { x: -70, y: 820 }, scale });
    });
    const other = Object.freeze({
      type: 'toggle',
      home: Object.freeze({ center: Object.freeze({ x: 9, y: 9 }), scale: 30 }),
    } as const);
    expect(
      transition(unlockedAt(150), other),
      'locking an unlocked view at 150% should give locked, ignoring the home (9, 9) at 30% in the event'
    ).toStrictEqual(locked);
  });

  it('zooms out from a home scale below 100% and is held to MIN_SCALE and MAX_SCALE', () => {
    expect(MIN_SCALE, 'MIN_SCALE should be 25, the lowest manual zoom').toBe(25);
    expect(MAX_SCALE, 'MAX_SCALE should be 400, the highest manual zoom').toBe(400);
    let state = transition(locked, { type: 'toggle', home: { center, scale: 30 } });
    for (let i = 0; i < 10; i += 1) state = transition(state, { type: 'zoom', direction: 'out' });
    expect(state, 'ten notches out from an unlocked home at 30% should stop at 25%').toEqual({
      status: 'unlocked',
      center,
      scale: 25,
    });
    state = transition(state, { type: 'zoom', direction: 'in' });
    expect(state, 'one notch in from 25% should give 26.125%').toEqual({
      status: 'unlocked',
      center,
      scale: 25 * 1.045,
    });
  });

  it('accumulates drag deltas without moving the drawing centre across locks (B43)', () => {
    const start = Object.freeze(transition(locked, toggle));
    const first = Object.freeze(transition(start, pan));
    const second = transition(first, pan);
    expect(first, 'the second drag should leave the first view unchanged').toEqual({
      status: 'unlocked',
      center: { x: 200, y: 300 },
      scale: 100,
    });
    expect(
      second,
      'two (40, -20) moves in a 500x400 pane at 100% should shift the view by (-200, 100)'
    ).toEqual({
      status: 'unlocked',
      center: { x: 100, y: 350 },
      scale: 100,
    });
    expect(start, 'panning should preserve the initial view').toEqual({
      status: 'unlocked',
      center,
      scale: 100,
    });
    const zoomed = transition(second, { type: 'zoom', direction: 'in' });
    const relocked = transition(zoomed, toggle);
    expect(relocked, 'locking should discard the manual centre and zoom').toStrictEqual(locked);
    expect(transition(relocked, toggle), 'unlocking again should start at home at 100%').toEqual(
      start
    );
  });

  it.each([
    {
      pane: { width: 489, height: 350 },
      scale: 100,
      size: { width: 1000, height: 1000 },
      why: 'the 1280x800 pane, both sides below 500',
    },
    {
      pane: { width: 799, height: 600 },
      scale: 100,
      size: { width: 1598, height: 1200 },
      why: 'the 1900x1300 pane, both sides above 500',
    },
    {
      pane: { width: 364, height: 638 },
      scale: 100,
      size: { width: 1000, height: 1276 },
      why: 'the phone pane, only the width below 500',
    },
    {
      pane: { width: 799, height: 600 },
      scale: 200,
      size: { width: 799, height: 600 },
      why: 'at 200% a unit is a px',
    },
    {
      pane: { width: 0, height: 0 },
      scale: 25,
      size: { width: 4000, height: 4000 },
      why: 'an empty pane at 25%',
    },
  ] as const)('viewSize: $why', ({ pane, scale, size }) => {
    expect(
      viewSize(Object.freeze({ ...pane }), scale),
      `a ${pane.width}x${pane.height} pane at ${scale}% should show 2 * max(side, 500) * 100 / scale units`
    ).toEqual(size);
  });

  it('viewSize divides by the exact zoom after several notches', () => {
    const scale = 100 * 1.045 ** 5;
    const size = viewSize({ width: 489, height: 350 }, scale);
    expect(size.width, `a 489x350 pane at ${scale}% should be 100000 / ${scale} wide`).toBeCloseTo(
      100000 / scale,
      9
    );
    expect(size.height, `a 489x350 pane at ${scale}% should be 100000 / ${scale} high`).toBeCloseTo(
      100000 / scale,
      9
    );
  });

  it.each([
    { name: 'height-limited 500x400', pane: { width: 500, height: 400 }, scale: 100, units: 2.5 },
    { name: 'width-limited 250x625', pane: { width: 250, height: 625 }, scale: 100, units: 4 },
    {
      name: '1000x400, wider than 500 and height-limited',
      pane: { width: 1000, height: 400 },
      scale: 100,
      units: 2.5,
    },
    {
      name: '800x600, both sides above 500',
      pane: { width: 800, height: 600 },
      scale: 200,
      units: 1,
    },
    {
      name: '1280x800 desktop 489x350',
      pane: { width: 489, height: 350 },
      scale: 100,
      units: 1000 / 350,
    },
    {
      name: '1900x1300 desktop 799x600 (one notch in)',
      pane: { width: 799, height: 600 },
      scale: 100 * 1.045,
      units: 2 / 1.045,
    },
    {
      name: 'phone 364x638 (five notches in)',
      pane: { width: 364, height: 638 },
      scale: 100 * 1.045 ** 5,
      units: 1000 / 364 / 1.045 ** 5,
    },
    {
      name: 'phone 364x638 (400%)',
      pane: { width: 364, height: 638 },
      scale: 400,
      units: 1000 / 364 / 4,
    },
    {
      name: '1280x800 desktop 489x350 (25%)',
      pane: { width: 489, height: 350 },
      scale: 25,
      units: 4000 / 350,
    },
  ] as const)('a $name pane pans so the drawing follows the pointer', ({ pane, scale, units }) => {
    const event = panBy(30, -12, pane);
    const next = transition(unlockedAt(scale), event);
    const context = `a (30, -12) drag in a ${pane.width}x${pane.height} pane at ${scale}%`;
    expect(next.status, `${context} should stay unlocked`).toBe('unlocked');
    if (next.status !== 'unlocked') return;
    expect(next.scale, `${context} should keep the zoom`).toBe(scale);
    expect(
      next.center.x,
      `${context} should move the centre by -30 * ${units} units on x`
    ).toBeCloseTo(300 - 30 * units, 9);
    expect(
      next.center.y,
      `${context} should move the centre by +12 * ${units} units on y`
    ).toBeCloseTo(250 + 12 * units, 9);
  });

  it.each([
    { width: 0, height: 350 },
    { width: 489, height: 0 },
    { width: 0, height: 0 },
  ])('a pan in a $width x $height pane changes nothing', (pane) => {
    const state = unlockedAt(100);
    expect(
      transition(state, panBy(40, -20, pane)),
      `a (40, -20) drag in a ${pane.width}x${pane.height} pane has no px to measure, so the view should be the same object`
    ).toBe(state);
  });

  it('a pan by nothing changes nothing', () => {
    const state = unlockedAt(100);
    expect(
      transition(state, panBy(0, 0)),
      'holding the pointer still sends a (0, 0) pan each frame, so the view should be the same object'
    ).toBe(state);
  });

  it('reads its frozen inputs only', () => {
    const state = unlockedAt(150);
    const event = panBy(-7, 9, { width: 799, height: 600 });
    expect(
      () => transition(state, event),
      'a pan should not change its frozen state, delta or pane'
    ).not.toThrow();
    expect(
      () => viewSize(Object.freeze({ width: 364, height: 638 }), 150),
      'viewSize should not change its frozen pane'
    ).not.toThrow();
  });

  it.each([
    [100, 'in', 100 * 1.045],
    [100, 'out', 100 / 1.045],
    [390, 'in', 400],
    [26, 'out', 25],
  ] as const)('zooms from %d%% %s to %d%% around the same centre', (scale, direction, expected) => {
    const state: ViewState = Object.freeze({ status: 'unlocked', center, scale });
    expect(
      transition(state, { type: 'zoom', direction }),
      `one notch ${direction} from ${scale}% should keep the centre and reach ${expected}%`
    ).toEqual({ status: 'unlocked', center, scale: expected });
  });
});
