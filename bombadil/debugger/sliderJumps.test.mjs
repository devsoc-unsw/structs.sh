import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { insideRail, jumpFromKey, jumpsFromMove, jumpsFromPointer, pressOnStep, SLIDER_KEY_CODES as KEY } from './sliderJumps.ts';

// The slider as measured on the page at 1280x800, with 30 steps loaded.
const BOX = { left: 517.546875, width: 672.453125 };
const at = (fraction, box = BOX) => box.left + box.width * fraction;

describe('jumpsFromPointer', () => {
  it('is the nearest step, as measured on the page', () => {
    for (const [fraction, step] of [[0.1, 3], [0.33, 10], [0.77, 22], [0.999, 29], [0.6, 17]]) {
      assert.deepEqual(jumpsFromPointer(at(fraction), BOX, 29), [step], `${fraction} of 29 steps`);
    }
  });
  it('is both neighbours only within a pixel of halfway', () => {
    const box = { left: 0, width: 100 };
    for (const [x, expected] of [[5, [0, 1]], [4.1, [0, 1]], [5.9, [0, 1]], [3.9, [0]], [6.1, [1]], [95, [9, 10]], [10, [1]]]) {
      assert.deepEqual(jumpsFromPointer(x, box, 10), expected, `x ${x} with 10px per step`);
    }
  });
  it('stays on the timeline past either end', () => {
    for (const [x, expected] of [[at(0) - 50, [0]], [at(1) + 60, [29]], [at(0) - 0.55 * (BOX.width / 29), [0]], [at(1) + 0.5 * (BOX.width / 29), [29]]]) {
      assert.deepEqual(jumpsFromPointer(x, BOX, 29), expected, `x ${x}`);
    }
  });
  it('is step 0 with a single step or no width', () => {
    assert.deepEqual(jumpsFromPointer(at(0.8), BOX, 0), [0]);
    assert.deepEqual(jumpsFromPointer(10, { left: 0, width: 0 }, 29), [0]);
  });
});

describe('jumpFromKey', () => {
  it('moves from the value shown and stays on the timeline', () => {
    for (const [key, value, expected] of [
      ['arrowRight', 5, 6], ['arrowUp', 5, 6], ['arrowLeft', 5, 4], ['arrowDown', 5, 4],
      ['pageUp', 5, 15], ['pageDown', 15, 5], ['home', 15, 0], ['end', 15, 29],
      ['arrowRight', 29, 29], ['arrowLeft', 0, 0], ['pageUp', 25, 29], ['pageDown', 4, 0],
    ]) assert.equal(jumpFromKey(KEY[key], value, 29), expected, `${key} at ${value} of 29`);
  });
  it('is null for a key the slider ignores', () => {
    for (const code of [8, 13, 32, 41, 65]) assert.equal(jumpFromKey(code, 5, 29), null, `key ${code}`);
  });
});

describe('pressOnStep', () => {
  it('lands on that step alone, also on the narrow slider of a phone', () => {
    for (const box of [BOX, { left: 24, width: 270 }]) {
      for (const latest of [1, 2, 29, 30, 89]) {
        for (const step of [0, 1, Math.round(latest / 2), latest]) {
          assert.deepEqual(jumpsFromMove(pressOnStep(step, latest), latest, latest, box), [step], `step ${step} of ${latest} on a slider ${box.width}px wide`);
        }
      }
    }
  });
});

describe('insideRail', () => {
  // The slider as measured on a desktop and on a phone. The thumb's centre is on either end at the first and last step.
  const boxes = [BOX, { left: 24, width: 265.59375 }];
  const pressesAt = (x, box, expected, why) => {
    const actual = insideRail(x, box);
    assert.ok(Math.abs(actual - expected) < 1e-6, `x ${x} on a slider from ${box.left}, ${box.width}px wide: expected a press at ${expected} (${why}), got ${actual}`);
  };

  it('is 1px inside when the thumb is at either end', () => {
    for (const box of boxes) {
      pressesAt(at(0, box), box, box.left + 1, 'first step, 1px inside the left end');
      pressesAt(at(1, box), box, box.left + box.width - 1, 'last step, 1px inside the right end');
    }
  });
  it('is 1px inside the nearest end from beyond it, or from less than 1px inside', () => {
    for (const box of boxes) {
      for (const past of [60, 0.5, -0.5]) {
        pressesAt(at(0, box) - past, box, box.left + 1, `${past}px past the left end`);
        pressesAt(at(1, box) + past, box, box.left + box.width - 1, `${past}px past the right end`);
      }
    }
  });
  it('is the same point when it is at least 1px inside both ends', () => {
    for (const box of boxes) {
      for (const x of [box.left + 1, box.left + 1.5, at(0.33, box), at(0.5, box), box.left + box.width - 1.5, box.left + box.width - 1]) {
        pressesAt(x, box, x, 'already inside, so unchanged');
      }
    }
  });
});

describe('jumpsFromMove', () => {
  it('is where a press at that fraction, or that key, lands', () => {
    for (const [move, value, expected, why] of [
      [{ click: 0.1 }, 29, [3], 'a press goes by the rail, not by the step shown'],
      [{ click: 0.5 }, 29, [14, 15], 'halfway between two steps'],
      [{ key: KEY.home }, 29, [0], 'Home'],
      [{ key: KEY.pageDown }, 29, [19], 'Page Down moves from the step shown'],
      [{ key: KEY.end }, 29, [29], 'End at the last step'],
      [{ key: 65 }, 29, [29], 'a key the slider ignores'],
    ]) assert.deepEqual(jumpsFromMove(move, value, 29, BOX), expected, `${JSON.stringify(move)} at ${value} of 29: ${why}`);
  });
});
