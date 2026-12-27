// placeMemory.ts: the same place looks the same (3a.5). remember keeps the
// first view (caption, drawings, readouts) of each paused or complete place of
// one run, by slider value, and says how a new view differs: the same place
// looks different, the step went down as the slider went up, or a count but
// Margin did. A new run forgets the old one; at most 60 views are kept. How
// the views are keyed is the module's own business, so the memory is checked
// by what it says next. Views are written out by hand; inputs are frozen.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze, show } from './crumbsTestKit.mjs';

const { remember } = await import('./placeMemory.ts');

const NONE = { run: '', views: {} };
const BARS = (labels) => [{ id: 'visualiser-canvas', labels }];
/** A bubble sort view: Swaps and Passes count up, Target passes is fixed. */
const bubble = (step, swaps, passes, of = 40) => ({
  caption: `Step ${step} of ${of}`,
  drawings: BARS(['2', '6', '8', '1']),
  readouts: [{ label: 'Swaps', value: String(swaps) }, { label: 'Passes', value: String(passes) }, { label: 'Target passes', value: '4' }],
});
/** An upset view: Margin may go either way, the nodes passed count up. */
const upset = (step, margin, bst, avl, of = 30) => ({
  caption: `Step ${step} of ${of}`,
  drawings: [{ id: 'crumbs-bst-canvas', labels: ['3'] }, { id: 'crumbs-avl-canvas', labels: ['3'] }],
  readouts: [{ label: 'Margin', value: String(margin) }, { label: 'BST nodes passed', value: String(bst) }, { label: 'AVL nodes passed', value: String(avl) }],
});

/** remember on frozen inputs. */
const recall = (memory, run, slider, view) => remember(deepFreeze(memory), run, slider, deepFreeze(structuredClone(view)));
/** Remembers each [run, slider, view] in turn, each with no difference, and gives the memory. */
function memoryOf(...places) {
  return places.reduce((memory, [run, slider, view]) => {
    const { memory: next, difference } = recall(memory, run, slider, view);
    assert.equal(difference, null, `remembering ${show(view)} at ${slider} of ${run} should be no difference; it said ${show(difference)}`);
    return next;
  }, NONE);
}
const expectNone = (memory, run, slider, view, why) => {
  const { difference } = recall(memory, run, slider, view);
  assert.equal(difference, null, `${why}: ${show(view)} at ${slider} should be no difference; it said ${show(difference)}`);
};
const expectDiff = (memory, run, slider, view, wrong) => {
  const { difference } = recall(memory, run, slider, view);
  assert.equal(typeof difference, 'string', `${wrong}: ${show(view)} at ${slider} should be a difference; got ${show(difference)}`);
  assert.ok(difference.length > 0, `the difference for "${wrong}" should say something`);
};

describe('remember: the first view of a run', () => {
  it('is kept, with no difference', () => {
    const { memory, difference } = recall(NONE, 'r1', 40, bubble(10, 3, 1));
    assert.equal(difference, null, 'nothing was remembered before');
    assert.equal(memory.run, 'r1', 'the memory is of this run');
    assert.deepEqual(Object.values(memory.views), [bubble(10, 3, 1)], 'the one view is kept as it was seen');
  });
});

describe('remember: the same place again', () => {
  const memory = memoryOf(['r1', 40, bubble(10, 3, 1)], ['r1', 60, bubble(15, 5, 2)]);
  it('looking the same is no difference, and the memory stays the same object', () => {
    for (const [slider, view] of [[40, bubble(10, 3, 1)], [60, bubble(15, 5, 2)]]) {
      const got = recall(memory, 'r1', slider, view);
      assert.equal(got.difference, null, `the place at ${slider} looks as it did`);
      assert.equal(got.memory, memory, `nothing new to keep at ${slider}`);
    }
  });
  const WRONG = [
    ['another caption', { ...bubble(10, 3, 1), caption: 'Step 11 of 40' }],
    ['the bars in another order', { ...bubble(10, 3, 1), drawings: BARS(['6', '2', '8', '1']) }],
    ['one bar fewer', { ...bubble(10, 3, 1), drawings: BARS(['2', '6', '8']) }],
    ['no drawings', { ...bubble(10, 3, 1), drawings: [] }],
    ['a count one more', bubble(10, 4, 1)],
    ['a count one less', bubble(10, 2, 1)],
    ['a fixed readout changed', { ...bubble(10, 3, 1), readouts: [...bubble(10, 3, 1).readouts.slice(0, 2), { label: 'Target passes', value: '5' }] }],
    ['a readout missing', { ...bubble(10, 3, 1), readouts: bubble(10, 3, 1).readouts.slice(0, 2) }],
  ];
  for (const [wrong, view] of WRONG) it(`looking different is a difference: ${wrong}`, () => expectDiff(memory, 'r1', 40, view, wrong));
  it('the first view stays the one kept', () => {
    const { memory: after } = recall(memory, 'r1', 40, bubble(10, 4, 1));
    expectNone(after, 'r1', 40, bubble(10, 3, 1), 'the first view is still the one kept');
    expectDiff(after, 'r1', 40, bubble(10, 4, 1), 'the second view was never kept');
  });
});

describe('remember: the step and the counts never go down as the slider goes up', () => {
  const memory = memoryOf(['r1', 40, bubble(10, 3, 1)]);
  const RIGHT = [
    ['a later place with a later step and more counts', 60, bubble(15, 5, 2)],
    ['a later place with the same step and counts', 41, bubble(10, 3, 1)],
    ['an earlier place with an earlier step and fewer counts', 20, bubble(5, 1, 0)],
    ['the start', 0, bubble(0, 0, 0)],
    ['the end', 100, bubble(40, 9, 4)],
  ];
  for (const [why, slider, view] of RIGHT) it(`no difference: ${why}`, () => expectNone(memory, 'r1', slider, view, why));
  const WRONG = [
    ['the step went down as the slider went up', 60, bubble(9, 5, 2)],
    ['a count went down as the slider went up', 60, bubble(15, 2, 2)],
    ['another count went down as the slider went up', 60, bubble(15, 5, 0)],
    ['the step went up as the slider went down', 20, bubble(11, 1, 0)],
    ['a count went up as the slider went down', 20, bubble(5, 4, 0)],
  ];
  for (const [wrong, slider, view] of WRONG) it(`a difference: ${wrong}`, () => expectDiff(memory, 'r1', slider, view, wrong));
  it('Margin may go down as the slider goes up, the other counts may not', () => {
    const upsets = memoryOf(['u1', 40, upset(10, 3, 12, 9)]);
    expectNone(upsets, 'u1', 60, upset(14, -2, 15, 13), 'Margin went down, the nodes passed went up');
    expectNone(upsets, 'u1', 20, upset(5, 7, 6, 4), 'Margin went up as the slider went down');
    expectDiff(upsets, 'u1', 60, upset(14, 5, 11, 13), 'BST nodes passed went down as the slider went up');
    expectDiff(upsets, 'u1', 60, upset(14, 5, 15, 8), 'AVL nodes passed went down as the slider went up');
  });
  it('is checked against every place remembered, not only the last', () => {
    const three = memoryOf(['r1', 20, bubble(5, 1, 0)], ['r1', 60, bubble(15, 5, 2)], ['r1', 30, bubble(7, 2, 1)]);
    expectDiff(three, 'r1', 50, bubble(16, 4, 1), 'step 16 at 50 is past step 15 at 60');
    expectDiff(three, 'r1', 50, bubble(12, 6, 1), 'six swaps at 50 is more than five at 60');
    expectDiff(three, 'r1', 10, bubble(6, 0, 0), 'step 6 at 10 is past step 5 at 20');
    expectNone(three, 'r1', 50, bubble(12, 4, 2), 'step 12 at 50 lies between its neighbours');
  });
});

describe('remember: a new run forgets the old one', () => {
  const memory = memoryOf(['r1', 40, bubble(10, 3, 1)], ['r1', 60, bubble(15, 5, 2)]);
  it('another view at an old place is no difference, and only the new view is kept', () => {
    const { memory: next, difference } = recall(memory, 'r2', 40, bubble(12, 4, 2));
    assert.equal(difference, null, 'the place belongs to another run');
    assert.equal(next.run, 'r2', 'the memory is of the new run');
    assert.deepEqual(Object.values(next.views), [bubble(12, 4, 2)], 'the old run\'s views are forgotten');
  });
  it('the order of the old run is forgotten too', () => {
    const next = memoryOf(['r1', 40, bubble(10, 3, 1)], ['r1', 60, bubble(15, 5, 2)], ['r2', 70, bubble(2, 0, 0)]);
    expectNone(next, 'r2', 80, bubble(3, 1, 0), 'only r2\'s place at 70 counts');
    expectDiff(next, 'r2', 80, bubble(1, 1, 0), 'step 1 at 80 is behind step 2 at 70 of the same run');
  });
});

describe('remember: at most 60 views', () => {
  const view = (k) => bubble(k, k, 0, 200);
  const places = (n) => Array.from({ length: n }, (_, k) => ['r1', k + 1, view(k + 1)]);
  it('keeps every place up to 60, and catches a change at the first', () => {
    const memory = memoryOf(...places(60));
    assert.equal(Object.keys(memory.views).length, 60, 'each of the 60 places is kept');
    expectDiff(memory, 'r1', 1, { ...view(1), caption: 'Step 1 of 201' }, 'the first place looks different');
  });
  it('never keeps more than 60', () => {
    const memory = memoryOf(...places(100));
    assert.ok(Object.keys(memory.views).length <= 60, `at most 60 views, not ${Object.keys(memory.views).length}`);
    expectNone(memory, 'r1', 100, view(100), 'the place just seen looks the same');
  });
  it('still checks the order against the views it keeps once full', () => {
    const memory = memoryOf(...places(100));
    expectDiff(memory, 'r1', 0.5, view(150), 'step 150 at 0.5 is past every step kept');
    expectDiff(memory, 'r1', 99.5, view(0), 'step 0 at 99.5 is behind the steps kept before it');
  });
});
