// toolKeyPlan.ts (3a.7b): its pure paths and two of its choices. toolPath gives the fewest Left
// or Right presses from one toolbar button to another, round the ends where
// that is shorter; litPath the fewest Up or Down presses from one speed to
// another in the open Speed list, the same way (down on a tie, though five
// buttons and eleven speeds have none). [] when already there. The whole
// toolbar table and the speed pairs are written out by hand; every pair of
// speeds is also walked round the list to check it lands and is shortest.
// A digit is typed in the open list only as a visit's last key: each needs a
// 1.5s wait, and a list open for over 2s counts as covering the controls.
// Inputs are frozen strings.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { show } from './crumbsTestKit.mjs';
import { BUTTON_ORDER, LABELS } from './toolKeyTestKit.mjs';

const { litPath, openOptions, slideOptions, toolPath } = await import('./toolKeyPlan.ts');
const times = (n, way) => Array.from({ length: n }, () => way);
/** 'R2' is two Rights, 'L1' one Left, '' none. */
const pathOf = (code) => (code === '' ? [] : times(Number(code.slice(1)), code[0] === 'R' ? 'right' : 'left'));

describe('toolPath', () => {
  /** From each row's button to each column's, in the order start, back, play, next, end; by hand. */
  const TABLE = {
    start: ['', 'R1', 'R2', 'L2', 'L1'],
    back: ['L1', '', 'R1', 'R2', 'L2'],
    play: ['L2', 'L1', '', 'R1', 'R2'],
    next: ['R2', 'L2', 'L1', '', 'R1'],
    end: ['R1', 'R2', 'L2', 'L1', ''],
  };
  it('every pair of buttons: the fewest presses, round the ends where shorter', () => {
    for (const from of BUTTON_ORDER) {
      BUTTON_ORDER.forEach((to, i) => {
        const wanted = pathOf(TABLE[from][i]);
        const got = toolPath(from, to);
        assert.deepEqual(got, wanted, `toolPath(${show(from)}, ${show(to)}) should be ${show(wanted)}; got ${show(got)}`);
      });
    }
  });
});

describe('litPath', () => {
  /** [from, to, wanted], by hand from the eleven labels. */
  const CASES = [
    ['1×', '1×', []],
    ['1×', '2×', times(4, 'down')],
    ['1×', '5×', times(4, 'up')],
    ['1×', '0.25×', times(3, 'up')],
    ['0.25×', '5×', ['up']],
    ['5×', '0.25×', ['down']],
    ['0.5×', '3×', times(4, 'up')],
    ['0.25×', '1.5×', times(5, 'down')],
    ['0.25×', '1.75×', times(5, 'up')],
    ['1.75×', '0.25×', times(5, 'down')],
    ['2×', '1.25×', times(3, 'up')],
    ['4×', '0.5×', times(3, 'down')],
  ];
  it('the fewest presses, round the ends where shorter', () => {
    for (const [from, to, wanted] of CASES) {
      const got = litPath(from, to);
      assert.deepEqual(got, wanted, `litPath(${show(from)}, ${show(to)}) should be ${show(wanted)}; got ${show(got)}`);
    }
  });
  it('every pair of speeds: one way only, lands on `to`, and no longer than five', () => {
    for (const from of LABELS) {
      for (const to of LABELS) {
        const got = litPath(from, to);
        const step = { down: 1, up: LABELS.length - 1 };
        const landed = got.reduce((at, way) => (at + step[way]) % LABELS.length, LABELS.indexOf(from));
        const ahead = (LABELS.indexOf(to) - LABELS.indexOf(from) + LABELS.length) % LABELS.length;
        const fewest = Math.min(ahead, LABELS.length - ahead);
        assert.ok(new Set(got).size <= 1, `litPath(${show(from)}, ${show(to)}) should go one way; got ${show(got)}`);
        assert.equal(LABELS[landed], to, `litPath(${show(from)}, ${show(to)}) should land on ${to}; got ${show(got)}, landing on ${LABELS[landed]}`);
        assert.equal(got.length, fewest, `litPath(${show(from)}, ${show(to)}) should take ${fewest} presses; got ${show(got)}`);
      }
    }
  });
});

describe('openOptions', () => {
  const keysOf = (last) => openOptions(() => 1, '1×', last).map(([, key]) => key);
  it('a digit only as the last key of a visit, so the list is not held open by two', () => {
    assert.deepEqual(keysOf(false).filter((key) => key.startsWith('digit:')), []);
    assert.ok(keysOf(true).some((key) => key.startsWith('digit:')));
  });
  it('the other keys either way', () => {
    const others = ['up', 'down', 'pageUp', 'pageDown', 'home', 'end', 'left', 'right'];
    assert.deepEqual(keysOf(false), others);
    assert.deepEqual(keysOf(true).slice(0, 6), others.slice(0, 6));
  });
});

describe('slideOptions', () => {
  const weightOf = (key, slider, seen) => {
    const at = { from: 'paused', stages: 'one', phase: 'replay', exact: true, slider, slowNext: false, backAtEnd: true };
    return slideOptions((word) => (seen.includes(word) ? 0 : 1), at).find(([, name]) => name === key)?.[0];
  };
  it('PageUp and PageDown from the middle weigh more until pressed there', () => {
    for (const key of ['pageUp', 'pageDown']) {
      const owed = [`slide:${key}:paused`];
      assert.equal(weightOf(key, 50, [`slide:${key}:playing`]), weightOf(key, 50, []), `${key} at 50, paused, does not owe the one while playing`);
      assert.ok(weightOf(key, 50, owed) > weightOf(key, 50, []), `${key} at 50`);
      assert.equal(weightOf(key, 5, owed), weightOf(key, 5, []), `${key} at 5`);
    }
  });
});
