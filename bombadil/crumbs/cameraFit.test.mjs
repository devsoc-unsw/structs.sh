// cameraFit.ts (3a.7c): whether a following drawing at rest is fitted. The
// box round its visible shapes is centred in the stage within 2px plus `loose`
// of the stage's width (or height), never outside the free margins (5% of the
// width at most 56px left and right, 8% of the height at most 56px top and
// bottom) by more than that, at scale 1.25 at most, and either at 1.25 or
// reaching both margins one way. Two stages: the measured one (836.8282x216 at
// (200, 300): margins 41.84141 and 17.28, so its free box is 753.14538 by
// 181.44 round the centre (618.4141, 408)) and a large one (1200x800 at
// (40, 0): both margins held to 56, centre (640, 400)). Every box is written
// out by hand round those centres. The words are not pinned, only that there
// are some. Inputs are frozen.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze, show } from './crumbsTestKit.mjs';

const { fitDifference, outsideDifference } = await import('./cameraFit.ts');

const STAGE = { x: 200, y: 300, width: 836.8282, height: 216 };
const BIG = { x: 40, y: 0, width: 1200, height: 800 };
const CX = 618.4141;
const CY = 408;
/** The widest and tallest a box may be on STAGE: the stage less both margins. */
const FREE_W = 753.14538;
const FREE_H = 181.44;
/** A box of `width` by `height` centred on (cx, cy). */
const boxAt = (cx, cy, width, height) => ({ x: cx - width / 2, y: cy - height / 2, width, height });
const SMALL = boxAt(CX, CY, 300, 120);

const call = (box, stage, scale, loose) => fitDifference(deepFreeze(box), deepFreeze(stage), scale, loose);
const fits = (box, stage, scale, loose, why) => {
  const got = call(box, stage, scale, loose);
  assert.equal(got, null, `fitDifference(${show(box)}, ${show(stage)}, ${scale}, ${loose}) should be null because ${why}; got ${show(got)}`);
};
const wrong = (box, stage, scale, loose, why) => {
  const got = call(box, stage, scale, loose);
  assert.equal(typeof got, 'string', `fitDifference(${show(box)}, ${show(stage)}, ${scale}, ${loose}) should be words because ${why}; got ${show(got)}`);
  assert.ok(got.length > 0, `fitDifference(${show(box)}, ${show(stage)}, ${scale}, ${loose}): the words are not empty`);
};

describe('fitDifference: fitted', () => {
  it('a small box centred at 1.25', () => fits(SMALL, STAGE, 1.25, 0, 'it fits at 1.25'));
  it('1.25 within 0.001', () => {
    fits(SMALL, STAGE, 1.2491, 0, '0.0009 under 1.25');
    fits(SMALL, STAGE, 1.2509, 0, '0.0009 over 1.25');
  });
  it('the centre within 2px', () => {
    fits(boxAt(CX + 1.5, CY - 1.5, 300, 120), STAGE, 1.25, 0, '1.5px off both ways');
    fits(boxAt(CX - 1.5, CY + 1.5, 300, 120), STAGE, 1.25, 0, '1.5px off the other ways');
  });
  it('smaller than 1.25, reaching the left and right margins', () => {
    fits(boxAt(CX, CY, FREE_W, 150), STAGE, 0.8, 0, 'as large as leaves 5% of the width free at each side');
    fits(boxAt(CX, CY, FREE_W - 3, 150), STAGE, 0.8, 0, '1.5px short of each margin');
    fits(boxAt(CX, CY, FREE_W + 3, 150), STAGE, 0.8, 0, '1.5px past each margin');
  });
  it('smaller than 1.25, reaching the top and bottom margins', () => {
    fits(boxAt(CX, CY, 400, FREE_H), STAGE, 0.6, 0, 'as large as leaves 8% of the height free at top and bottom');
    fits(boxAt(CX, CY, 400, FREE_H - 3), STAGE, 0.6, 0, '1.5px short of each margin');
  });
  it('at 1.25 and reaching the margins too', () => fits(boxAt(CX, CY, FREE_W, FREE_H), STAGE, 1.25, 0, 'it fits at 1.25 exactly'));
  it('the margins held to 56px on a large stage', () => {
    fits(boxAt(640, 400, 1088, 300), BIG, 0.9, 0, '5% of 1200 is 60, held to 56: 1200 - 112 = 1088 wide');
    fits(boxAt(640, 400, 500, 688), BIG, 0.9, 0, '8% of 800 is 64, held to 56: 800 - 112 = 688 high');
  });
  it('once over (loose 0.01): 1% of the stage more slack', () => {
    fits(boxAt(CX + 8, CY, 300, 120), STAGE, 1.25, 0.01, '8px off, within 2 + 8.368');
    fits(boxAt(CX, CY - 4, 300, 120), STAGE, 1.25, 0.01, '4px off, within 2 + 2.16');
    fits(boxAt(CX, CY, FREE_W - 12, 150), STAGE, 0.8, 0.01, '6px short of each margin, within 10.368');
    fits(boxAt(CX, CY, FREE_W + 12, 150), STAGE, 0.8, 0.01, '6px past each margin, within 10.368');
  });
});

describe('fitDifference: each way a page can be wrong', () => {
  it('no box round the visible shapes', () => wrong(null, STAGE, 1.25, 0, 'nothing visible'));
  it('an empty box', () => {
    wrong(boxAt(CX, CY, 0, 120), STAGE, 1.25, 0, 'no width');
    wrong(boxAt(CX, CY, 300, 0), STAGE, 1.25, 0, 'no height');
  });
  it('off centre left or right', () => {
    wrong(boxAt(CX + 3, CY, 300, 120), STAGE, 1.25, 0, '3px right');
    wrong(boxAt(CX - 3, CY, 300, 120), STAGE, 1.25, 0, '3px left');
    wrong(boxAt(CX + 11, CY, 300, 120), STAGE, 1.25, 0.01, '11px right, past 2 + 8.368');
  });
  it('off centre up or down', () => {
    wrong(boxAt(CX, CY + 3, 300, 120), STAGE, 1.25, 0, '3px down');
    wrong(boxAt(CX, CY - 3, 300, 120), STAGE, 1.25, 0, '3px up');
    wrong(boxAt(CX, CY + 5, 300, 120), STAGE, 1.25, 0.01, '5px down, past 2 + 2.16');
  });
  it('outside the left and right margins', () => {
    wrong(boxAt(CX, CY, FREE_W + 6, 120), STAGE, 1.25, 0, '3px past each side margin');
    wrong(boxAt(CX, CY, FREE_W + 24, 150), STAGE, 0.8, 0.01, '12px past each side margin, past 10.368');
    wrong(boxAt(640, 400, 1096, 300), BIG, 0.9, 0, '4px past the 56px margins');
  });
  it('outside the top and bottom margins', () => {
    wrong(boxAt(CX, CY, 300, FREE_H + 6), STAGE, 1.25, 0, '3px past top and bottom');
    wrong(boxAt(640, 400, 500, 696), BIG, 0.9, 0, '4px past the 56px margins');
  });
  it('larger than 1.25', () => {
    wrong(SMALL, STAGE, 1.3, 0, 'zoomed past the fit');
    wrong(SMALL, STAGE, 1.2512, 0, '0.0012 over 1.25');
    wrong(boxAt(CX, CY, FREE_W, 150), STAGE, 1.5, 0, 'reaching the margins is no excuse over 1.25');
  });
  it('smaller than 1.25 without reaching both margins one way', () => {
    wrong(SMALL, STAGE, 0.8, 0, 'it would fit larger');
    wrong(boxAt(CX, CY, FREE_W - 6, FREE_H - 6), STAGE, 0.8, 0, '3px short of every margin');
    wrong(boxAt(CX, CY, FREE_W - 24, 150), STAGE, 0.8, 0.01, '12px short of each side margin, past 10.368');
    wrong(boxAt(640, 400, 1080, 300), BIG, 0.9, 0, '4px short of the 56px margins (60px would be 5%: the hold matters)');
  });
});

describe('outsideDifference: a following drawing while a run plays', () => {
  const stage = { x: 100, y: 200, width: 600, height: 300 };
  const inside = { x: 150, y: 250, width: 400, height: 200 };
  const cases = [
    ['nothing shown yet', null, true],
    ['inside', inside, true],
    ['filling the stage', stage, true],
    ['2px out at the left', { ...inside, x: 98 }, true],
    ['3px out at the left', { ...inside, x: 97 }, false],
    ['3px out at the right', { ...inside, x: 303 }, false],
    ['3px out at the top', { ...inside, y: 197 }, false],
    ['3px out at the bottom', { ...inside, y: 303 }, false],
    ['wholly off the stage', { ...inside, x: 1284 }, false],
  ];
  for (const [name, box, fine] of cases) {
    it(name, () => {
      const got = outsideDifference(box, stage);
      assert.equal(got === null, fine, `${name}: got ${got}`);
    });
  }
});
