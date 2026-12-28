import { describe, expect, it } from 'vitest';
import { transition, type ViewState } from './viewState';

const locked = Object.freeze({ status: 'locked' } as const);
const center = Object.freeze({ x: 300, y: 250 });
const toggle = Object.freeze({ type: 'toggle', center } as const);
const pan = Object.freeze({ type: 'pan', delta: Object.freeze({ x: 40, y: -20 }) } as const);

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

  it('takes a snapshot of the drawing centre when unlocked', () => {
    const drawing = { x: 100, y: 200 };
    const manual = transition(locked, { type: 'toggle', center: drawing });
    drawing.x = 500;
    expect(manual, 'moving the drawing after unlock should leave the view in place').toEqual({
      status: 'unlocked',
      center: { x: 100, y: 200 },
      scale: 100,
    });
  });

  it('accumulates drag deltas without moving the drawing centre across locks (B43)', () => {
    const start = Object.freeze(transition(locked, toggle));
    const first = Object.freeze(transition(start, pan));
    const second = transition(first, pan);
    expect(first, 'the second drag should leave the first view unchanged').toEqual({
      status: 'unlocked',
      center: { x: 230, y: 285 },
      scale: 100,
    });
    expect(second, 'two (40, -20) moves at 100% should shift the view by (-140, 70)').toEqual({
      status: 'unlocked',
      center: { x: 160, y: 320 },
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

  it('pans by 175 / scale units per pixel', () => {
    const state: ViewState = Object.freeze({ status: 'unlocked', center, scale: 200 });
    expect(
      transition(state, pan),
      'at 200% a (40, -20) drag moves the view by (-35, 17.5)'
    ).toEqual({
      status: 'unlocked',
      center: { x: 265, y: 267.5 },
      scale: 200,
    });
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
