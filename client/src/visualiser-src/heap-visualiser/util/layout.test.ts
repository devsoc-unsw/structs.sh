// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { actualNodeDiameter } from '@/visualiser-src/common/constants';
import { lineDiffY } from '@/visualiser-src/common/settings';
import { boxWidth, whitespace } from '@/visualiser-src/sorting-visualiser/util/constants';
import { getX, getY } from '@/visualiser-src/sorting-visualiser/util/helpers';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { boxText, contains, pointBox, show } from '@/test/heapScene';
import { barsOffset, restingBounds, stepFocus, treeSlot } from './layout';

afterEach(() => setCanvasTheme());

const round = (v: number) => Math.round(v * 1000) / 1000 + 0;
const SLOTS = Array.from({ length: 15 }, (_, i) => i);
const COUNTS = Array.from({ length: 15 }, (_, i) => i + 1);
const depth = (i: number) => Math.floor(Math.log2(i + 1));
const LEAF_PITCH = 2 * (boxWidth + whitespace);
const TREE_TO_BARS_GAP = 40;
const NODE_RADIUS = actualNodeDiameter / 2;
const SCALES = [
  { name: 'default canvas theme (sortBarScale 1)', theme: {} },
  { name: 'light theme (sortBarScale 2.2)', theme: canvasThemes.light },
  { name: 'dark theme (sortBarScale 2.2)', theme: canvasThemes.dark },
];
const SCALED_COUNTS = SCALES.flatMap(({ name, theme }) =>
  COUNTS.map((count) => ({ name, theme, count }))
);

describe('treeSlot', () => {
  it.each(SLOTS)('treeSlot(%i) sits lineDiffY (75) per level below the root', (i) => {
    const dy = treeSlot(i).y - treeSlot(0).y;
    expect(
      round(dy),
      `treeSlot(${i}).y - treeSlot(0).y: slot ${i} is on level ${depth(i)}, so want ${depth(i)} * lineDiffY ${lineDiffY}`
    ).toBe(depth(i) * lineDiffY);
  });

  it('leaves 7..14 are 120 apart, left to right', () => {
    const gaps = SLOTS.slice(8).map((i) => round(treeSlot(i).x - treeSlot(i - 1).x));
    expect(
      gaps,
      `treeSlot(i).x - treeSlot(i - 1).x for leaves i = 8..14: want 2 * (boxWidth + whitespace) = ${LEAF_PITCH} each`
    ).toEqual(Array(7).fill(LEAF_PITCH));
  });

  it.each(SLOTS.slice(0, 7))('parent slot %i sits halfway between its two child slots', (i) => {
    const [l, r] = [treeSlot(2 * i + 1), treeSlot(2 * i + 2)];
    expect(
      round(treeSlot(i).x),
      `treeSlot(${i}).x: want the midpoint of child slots ${2 * i + 1} (x ${l.x}) and ${2 * i + 2} (x ${r.x})`
    ).toBe(round((l.x + r.x) / 2));
  });

  it.each([-1, 15, 16, 1.5, NaN, Infinity])('treeSlot(%s) throws RangeError', (i) => {
    expect(() => treeSlot(i), `treeSlot(${i}): want RangeError, slots are 0..14`).toThrow(
      RangeError
    );
  });
});

describe('barsOffset', () => {
  it.each(SCALED_COUNTS)(
    '$name: barsOffset($count) centres the row under the root',
    ({ theme, count }) => {
      setCanvasTheme(theme);
      const o = barsOffset(count);
      const centre = o.x + (getX(0) + getX(count - 1) + boxWidth) / 2;
      expect(
        round(centre),
        `barsOffset(${count}) = ${show(o)}: centre of the ${count} bars (getX(0) to getX(${count - 1}) + boxWidth) plus offset x should be treeSlot(0).x`
      ).toBe(round(treeSlot(0).x));
    }
  );

  it.each(SCALED_COUNTS)(
    '$name: barsOffset($count) puts a key-99 bar 40 below the deepest circles',
    ({ theme, count }) => {
      setCanvasTheme(theme);
      const o = barsOffset(count);
      const deepest = depth(count - 1);
      const circlesBottom = treeSlot(2 ** deepest - 1).y + NODE_RADIUS;
      expect(
        round(getY(99) + o.y - circlesBottom),
        `barsOffset(${count}) = ${show(o)}: top of a key-99 bar (getY(99) ${round(getY(99))} + offset y) minus the bottom of level ${deepest}'s circles (${circlesBottom}) should be the ${TREE_TO_BARS_GAP} gap`
      ).toBe(TREE_TO_BARS_GAP);
    }
  );
});

describe('restingBounds and stepFocus', () => {
  it('are null for an empty heap', () => {
    expect(restingBounds(0), 'restingBounds(0): nothing to frame, want null').toBeNull();
    expect(stepFocus(0, []), 'stepFocus(0, []): nothing to frame, want null').toBeNull();
  });

  it.each([
    { what: 'new Array(1), one hole', indices: new Array<number>(1) },
    { what: '[0, <hole>, 2]', indices: Object.assign(new Array<number>(3), { 0: 0, 2: 2 }) },
    { what: '[<hole>, 3]', indices: Object.assign(new Array<number>(2), { 1: 3 }) },
  ])('stepFocus(7, $what) throws RangeError', ({ what, indices }) => {
    let outcome: string;
    try {
      outcome = `no error; it returned ${boxText(stepFocus(7, indices))}`;
    } catch (error) {
      outcome = error instanceof RangeError ? 'RangeError' : String(error);
    }
    expect(
      outcome,
      `stepFocus(7, ${what}): a hole is not an index, want RangeError rather than skipping it`
    ).toBe('RangeError');
  });

  it('stepFocus(15, [14]) is narrower than the whole drawing and leaves the root out', () => {
    setCanvasTheme(canvasThemes.light);
    const focus = stepFocus(15, [14]);
    const whole = restingBounds(15);
    expect(
      (focus?.width ?? Infinity) < (whole?.width ?? 0),
      `stepFocus(15, [14]) = ${boxText(focus)} should be narrower than restingBounds(15) = ${boxText(whole)}`
    ).toBe(true);
    [0, 7].forEach((slot) => {
      const s = treeSlot(slot);
      expect(
        contains(focus, pointBox(s)),
        `stepFocus(15, [14]) = ${boxText(focus)} should not reach slot ${slot}'s centre ${show(s)}`
      ).toBe(false);
    });
  });

  it('restingBounds follows the theme: taller bars in a 2.2 sortBarScale theme', () => {
    setCanvasTheme();
    const plain = restingBounds(15);
    setCanvasTheme(canvasThemes.light);
    const tall = restingBounds(15);
    expect(
      (tall?.height ?? 0) > (plain?.height ?? Infinity),
      `restingBounds(15) height: light theme (sortBarScale 2.2) ${boxText(tall)} should be taller than default (sortBarScale 1) ${boxText(plain)}`
    ).toBe(true);
  });
});
