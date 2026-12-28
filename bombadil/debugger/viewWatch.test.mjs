// viewWatch.ts: what the drawing's view should show (2c.5). The page starts
// locked at 100%, centred on the drawing; unlocked, a wheel notch zooms by
// x1.045 (held to 25..400) around the centre and a drag moves the view against
// all of it, at the units per px of the pane it was made in. Locking always
// centres on the drawing. The watch records a settled pan until the next step
// for action coverage. The numbers are the ones measured at 1280x800 (pane 489x350).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze, expectCall, expectProblem, expectSameFirst, load, show } from './configTestKit.mjs';

const { NO_VIEW, MIN_SCALE, MAX_SCALE, viewTransition, centredBox, observeHome, zoomedScale, viewDifference } = await load('./viewWatch.ts');

// Boxes, states, events ---------------------------------------------------------
const box = (x, y, width, height) => ({ x, y, width, height });
/** The view when the page loads, centred on the drawn nodes (333.3, 250). */
const START = box(-166.7, -250, 1000, 1000);
/** `shown` moved by (dx, dy) and grown by (dw, dh). */
const moved = (shown, dx, dy, dw = 0, dh = 0) => box(shown.x + dx, shown.y + dy, shown.width + dw, shown.height + dh);
/** A width x height box with the same centre as `shown`. */
const around = (shown, width, height) => box(shown.x + (shown.width - width) / 2, shown.y + (shown.height - height) / 2, width, height);
/** The measured pane: 1000 units fill its 350px height at 100%, so UNITS units per px. */
const PANE = { width: 489, height: 350 };
const UNITS = 1000 / 350;
/** START after a drag of (60, 40) at 100% in PANE: moved by -UNITS per px. */
const DRAGGED = moved(START, -60 * UNITS, -40 * UNITS);
/** A box with whole numbers, for the 1.5 tolerance's edges. */
const PLAIN = box(-500, -500, 1000, 1000);

const ABSENT = { status: 'absent' };
const locked = () => ({ status: 'locked' });
const UNLOCKING = { status: 'unlocking' };
const unlocked = (shown = START, scale = 100, hasPanned = false) => ({ status: 'unlocked', box: shown, scale, panned: hasPanned });
const panning = (from = START, by = { x: 60, y: 40 }, scale = 100, units = (UNITS * 100) / scale) => ({ status: 'panning', from, scale, by, units });

const GONE = { type: 'gone' };
const SEEN = { type: 'seen' };
const STEPPED = { type: 'stepped' };
const LOCKED = { type: 'locked' };
const unlockedAt = (shown = START) => ({ type: 'unlocked', box: shown });
const zoomed = (notches) => ({ type: 'zoomed', notches });
const paneResized = (width, height) => ({ type: 'resized', pane: { width, height } });
const panned = (x, y, pane = PANE) => ({ type: 'panned', by: { x, y }, pane });
const rested = (shown = DRAGGED) => ({ type: 'rested', box: shown });

/** Every status, including an unlocked view before and after a pan. */
const STATES = {
  absent: ABSENT,
  locked: locked(),
  unlocking: UNLOCKING,
  unlocked: unlocked(),
  afterPan: unlocked(DRAGGED, 125, true),
  panning: panning(),
};
const EVENTS = {
  GONE, SEEN, STEPPED, unlockInMotion: unlockedAt(null), unlocked: unlockedAt(PLAIN), LOCKED, zoomedIn: zoomed(5),
  panned: panned(60, 40), rested: rested(), resized: paneResized(799, 600),
};

// Assertions --------------------------------------------------------------------
const next = (state, event, expected, why) => expectCall('viewTransition', viewTransition, [state, event], expected, why);
const same = (state, event, why) => expectSameFirst('viewTransition', viewTransition, [state, event], why);

/** Whether `actual` equals `expected`, numbers within 1e-6 (float maths may differ in the last bits). */
function close(actual, expected) {
  if (typeof expected === 'number') return typeof actual === 'number' && Math.abs(actual - expected) <= 1e-6;
  if (expected === null || typeof expected !== 'object') return actual === expected;
  if (actual === null || typeof actual !== 'object') return false;
  const keys = Object.keys(expected);
  return keys.length === Object.keys(actual).length && keys.every((key) => close(actual[key], expected[key]));
}
/** `fn` on frozen `args` gives `expected`, its numbers within 1e-6. Returns it. */
function closeCall(name, fn, args, expected, why) {
  const frozen = args.map(deepFreeze);
  const actual = fn(...frozen);
  assert.ok(close(actual, expected), `${name}(${frozen.map(show).join(', ')}) should be ${show(expected)} (numbers within 1e-6) because ${why}; got ${show(actual)}`);
  return actual;
}
const zoomedTo = (state, notches, expected, why) => closeCall('viewTransition', viewTransition, [state, zoomed(notches)], expected, why);

/** `scale` after `notches` wheel notches, one at a time, as the client does them. */
function stepwise(scale, notches) {
  let s = scale;
  for (let i = 0; i < Math.abs(notches); i += 1) s = notches > 0 ? Math.min(400, s * 1.045) : Math.max(25, s / 1.045);
  return s;
}
/** `shown` resized by old / new scale around its centre. */
function resized(shown, oldScale, newScale) {
  const factor = oldScale / newScale;
  const [cx, cy] = [shown.x + shown.width / 2, shown.y + shown.height / 2];
  return box(cx - (shown.width * factor) / 2, cy - (shown.height * factor) / 2, shown.width * factor, shown.height * factor);
}

describe('the constants', () => {
  it('NO_VIEW is absent and the scale is held to 25..400', () => {
    assert.deepEqual({ ...NO_VIEW }, ABSENT, `NO_VIEW should be ${show(ABSENT)} because nothing is seen before the page loads; got ${show(NO_VIEW)}`);
    assert.equal(MIN_SCALE, 25, `MIN_SCALE should be 25 because the client stops zooming out at 25%; got ${show(MIN_SCALE)}`);
    assert.equal(MAX_SCALE, 400, `MAX_SCALE should be 400 because the client stops zooming in at 400%; got ${show(MAX_SCALE)}`);
  });
});

describe('viewTransition: every event in every status', () => {
  const large = box(-465.7, -350, 1598, 1200);
  // For each status the expected result of each event; `undefined` means the same object.
  const TABLE = {
    absent: { SEEN: locked() },
    locked: { GONE: ABSENT, unlockInMotion: UNLOCKING, unlocked: unlocked(PLAIN) },
    unlocking: { GONE: ABSENT, LOCKED: locked(), unlocked: unlocked(PLAIN) },
    unlocked: {
      GONE: ABSENT, LOCKED: locked(), zoomedIn: unlocked(resized(START, 100, stepwise(100, 5)), stepwise(100, 5)),
      panned: panning(), resized: unlocked(large),
    },
    afterPan: {
      GONE: ABSENT, STEPPED: unlocked(DRAGGED, 125), LOCKED: locked(),
      zoomedIn: unlocked(resized(DRAGGED, 125, stepwise(125, 5)), stepwise(125, 5), true), panned: panning(DRAGGED, { x: 60, y: 40 }, 125),
      resized: unlocked(around(DRAGGED, 1278.4, 960), 125, true),
    },
    panning: { GONE: ABSENT, LOCKED: locked(), rested: unlocked(DRAGGED, 100, true), resized: panning(large) },
  };
  for (const [status, state] of Object.entries(STATES)) {
    it(`in ${status}`, () => {
      for (const [name, event] of Object.entries(EVENTS)) {
        const expected = TABLE[status][name];
        if (expected === undefined) same(state, event, `${name} changes nothing in ${status}, so the watch must stay the very same object`);
        else closeCall('viewTransition', viewTransition, [state, event], expected, `${name} in ${status} is in the contract's table`);
      }
    });
  }
});

describe('viewTransition: one event at a time', () => {
  it('gone empties the watch from every status, and keeps an empty one', () => {
    for (const state of [locked(), unlocked(), panning()]) next(state, GONE, ABSENT, 'the page went away (a reload or another page)');
    same(NO_VIEW, GONE, 'nothing was shown already');
    same({ status: 'absent' }, GONE, 'any absent watch is left as it is, not swapped for NO_VIEW');
  });
  it('seen starts locked at the drawing, once', () => {
    next(NO_VIEW, SEEN, locked(), 'the page starts locked, centred on the drawing');
    for (const state of [locked(), unlocked(), panning()]) same(state, SEEN, 'the view was seen already');
  });
  it('stepped clears only the settled pan marker', () => {
    next(unlocked(DRAGGED, 150, true), STEPPED, unlocked(DRAGGED, 150), 'a step leaves the unlocked box and scale alone');
    for (const state of [locked(), unlocked(), panning(), NO_VIEW]) same(state, STEPPED, 'there is no settled pan to clear');
  });
  it('unlocked starts at the current box at 100% with no pan recorded', () => {
    next(locked(), unlockedAt(START), unlocked(START), 'the view stays where it is at 100%');
    next(locked(), unlockedAt(DRAGGED), unlocked(DRAGGED), 'the watch records the box supplied by the unlock event');
    for (const state of [NO_VIEW, unlocked(), panning()]) same(state, unlockedAt(PLAIN), 'there is no unlock to start or complete');
  });
  it('locked discards the unlocked box, scale and pan history', () => {
    next(unlocked(), LOCKED, locked(), 'locking returns to the drawing');
    next(unlocked(DRAGGED, 200, true), LOCKED, locked(), 'locking after a pan and zoom returns to the drawing');
    next(panning(), LOCKED, locked(), 'locking while a drag settles returns to the drawing');
    for (const state of [NO_VIEW, locked()]) same(state, LOCKED, 'only an unlocked view can be locked');
  });
  it('zoomed changes only an unlocked view', () => {
    for (const state of [NO_VIEW, locked(), panning()]) {
      for (const notches of [1, -1, 12, -40]) same(state, zoomed(notches), 'a locked view ignores the wheel, and the generator never zooms while panning');
    }
    same(unlocked(), zoomed(0), 'no notch, no change');
  });
  it('resized keeps the settled pan and exact wheel scale on a narrow phone', () => {
    const scale = 100 * 1.045;
    const before = unlocked(resized(DRAGGED, 100, scale), scale, true);
    const phone = around(DRAGGED, 1000, 1236);
    closeCall('viewTransition', viewTransition, [before, paneResized(390, 618)], unlocked(resized(phone, 100, scale), scale, true),
      'a 390x618 pane uses the 500px minimum only for width and keeps the dragged centre at 104.5%');
  });
  it('resized keeps the pending drag relative to the new pane at the same scale', () => {
    const by = { x: -30, y: 45 };
    const before = panning(box(0, -100, 500, 500), by, 200);
    next(before, paneResized(700, 350), panning(box(-100, -100, 700, 500), by, 200),
      'at 200% the drag starts from a 700x500 box centred at (250, 150), with the same pixel offset');
    next(panning(), paneResized(799, 600), panning(around(START, 1598, 1200)), 'the drag moved by 1000/350 units per px in the 489x350 pane, though the 799x600 pane has 2');
  });
  it('panned starts panning from the shown box and scale, at the units per px of the pane the drag was made in', () => {
    next(unlocked(), panned(60, 40), panning(), 'the measured drag at 100%');
    next(unlocked(DRAGGED, 125, true), panned(-30, 0), panning(DRAGGED, { x: -30, y: 0 }, 125), 'a second pan, leftwards, at 125%');
    for (const state of [NO_VIEW, locked(), panning()]) same(state, panned(60, 40), 'a locked view ignores drags, and one drag is watched at a time');
    const units = (pane, scale, expected, why) => closeCall('viewTransition', viewTransition, [unlocked(START, scale), panned(60, 40, pane)], panning(START, undefined, scale, expected), why);
    units(PANE, 100, 1000 / 350, 'the 1000-unit view fills the 350px height of the 1280x800 pane');
    units({ width: 364, height: 638 }, 100, 1000 / 364, 'the 1000x1276 view fills the 364px width of the phone pane');
    units({ width: 799, height: 600 }, 100, 2, 'the 1598x1200 view fills both sides of the 1900x1300 pane');
    units({ width: 799, height: 600 }, 200, 1, 'at 200% the 1900x1300 pane shows a unit per px');
    units(PANE, 100 * 1.045 ** 5, 1000 / 350 / 1.045 ** 5, 'five notches in divide the units by 1.045^5');
    units(PANE, 25, 4000 / 350, 'at 25% the view is four times as large');
    units({ width: 1000, height: 400 }, 100, 2.5, 'wider than 500, but the 2000x1000 view fills the 400px height');
    for (const pane of [{ width: 0, height: 350 }, { width: 489, height: 0 }, { width: 0, height: 0 }]) same(unlocked(), panned(60, 40, pane), `the client does not pan in a ${pane.width}x${pane.height} svg`);
  });
  it('panned needs at least 3px, as framer-motion does', () => {
    const started = (x, y) => next(unlocked(), panned(x, y), panning(START, { x, y }), `a drag of ${Math.hypot(x, y)}px is at least 3px long`);
    started(3, 0);
    started(0, -3);
    started(-1.8, 2.4);
    started(3.01, 0);
    for (const [x, y] of [[0, 0], [2.99, 0], [0, -2.99], [2, 2], [-2.1, 2.1], [1.79, -2.4]]) {
      same(unlocked(), panned(x, y), `a drag of ${Math.hypot(x, y).toFixed(3)}px is shorter than 3px, so the view did not move`);
    }
  });
  it('rested records a pan at the final box and keeps the scale', () => {
    next(panning(), rested(DRAGGED), unlocked(DRAGGED, 100, true), 'the view is where the drag left it');
    next(panning(START, { x: 5, y: 5 }, 300), rested(PLAIN), unlocked(PLAIN, 300, true), 'the scale is kept after the drag');
    for (const state of [NO_VIEW, locked(), unlocked()]) same(state, rested(PLAIN), 'only a panning view comes to rest');
  });
});

describe('zoomedScale', () => {
  const scaled = (scale, notches, expected, why) => closeCall('zoomedScale', zoomedScale, [scale, notches], expected, why);
  const exactly = (scale, notches, expected, why) => expectCall('zoomedScale', zoomedScale, [scale, notches], expected, why);
  it('one notch is x1.045 in and /1.045 out', () => {
    exactly(100, 0, 100, 'no notch, no zoom');
    scaled(100, 1, 104.5, 'one notch in');
    scaled(100, -1, 100 / 1.045, 'one notch out');
    scaled(100, 5, 100 * 1.045 ** 5, 'five notches in, measured as 125%');
    assert.equal(Math.round(zoomedScale(100, 5)), 125, 'five notches in from 100 should show 125%, as measured');
    scaled(100, -12, 100 / 1.045 ** 12, 'twelve notches out');
    scaled(237, 3, 237 * 1.045 ** 3, 'three notches in from any scale');
  });
  it('is held to 400 going in', () => {
    scaled(100, 31, 100 * 1.045 ** 31, '31 notches stay just below 400 (391.4)');
    exactly(100, 32, 400, 'the 32nd notch would pass 400, so it stops at 400');
    exactly(100, 40, 400, 'more notches stay at 400');
    exactly(400, 1, 400, 'at the limit a notch in does nothing');
    exactly(390, 3, 400, 'the first notch passes 400 and is held there');
    exactly(25, 64, 400, 'all the way from the bottom to the top');
    scaled(400, -1, 400 / 1.045, 'zooming out from the top limit works at once');
  });
  it('is held to 25 going out', () => {
    scaled(100, -31, 100 / 1.045 ** 31, '31 notches stay just above 25 (25.55)');
    exactly(100, -32, 25, 'the 32nd notch would pass 25, so it stops at 25');
    exactly(100, -40, 25, 'more notches stay at 25');
    exactly(25, -1, 25, 'at the limit a notch out does nothing');
    exactly(26, -3, 25, 'the first notch passes 25 and is held there');
    exactly(400, -64, 25, 'all the way from the top to the bottom');
    scaled(25, 1, 26.125, 'zooming in from the bottom limit works at once');
  });
  it('a limit reached on the way is not undone: in, then out, is not the start', () => {
    scaled(zoomedScale(390, 3), -3, 400 / 1.045 ** 3, '390 is held at 400, then three notches out start from 400');
  });
});

describe('viewTransition: zooming the box', () => {
  it('five notches in from the measured start: 802.5 wide, 125%, same centre', () => {
    const scale = 100 * 1.045 ** 5;
    const after = zoomedTo(unlocked(), 5, unlocked(resized(START, 100, scale), scale), 'the size is times old scale / new scale around the same centre');
    assert.ok(Math.abs(after.box.width - 802.5) < 0.1 && Math.abs(after.box.height - 802.5) < 0.1, `5 notches in should give 802.5 x 802.5 as measured; got ${show(after.box)}`);
    const centre = [after.box.x + after.box.width / 2, after.box.y + after.box.height / 2];
    assert.ok(Math.abs(centre[0] - 333.3) < 1e-6 && Math.abs(centre[1] - 250) < 1e-6, `zooming should keep the centre at (333.3, 250); got ${show(centre)}`);
  });
  it('a box of another shape keeps its shape', () => {
    zoomedTo(unlocked(box(0, 0, 300, 200), 390), 3, unlocked(box(3.75, 2.5, 292.5, 195), 400), 'held at 400: both sides times 390/400 around (150, 100)');
    zoomedTo(unlocked(box(10, 20, 1400, 1000), 100, true), -1, unlocked(resized(box(10, 20, 1400, 1000), 100, 100 / 1.045), 100 / 1.045, true), 'zooming keeps the pan marker');
  });
  it('40 notches in reach 400, then stop, then zoom out from there', () => {
    const top = zoomedTo(unlocked(), 40, unlocked(box(208.3, 125, 250, 250), 400), 'held at 400: 1000 * 100/400 = 250 around (333.3, 250)');
    for (const notches of [1, 3, 40]) same(top, zoomed(notches), 'already at 400, so the scale and the box do not change');
    zoomedTo(top, -1, unlocked(box(333.3 - 130.625, 250 - 130.625, 261.25, 261.25), 400 / 1.045), 'one notch out from the limit: 250 * 1.045');
  });
  it('40 notches out reach 25, then stop, then zoom in from there', () => {
    const bottom = zoomedTo(unlocked(), -40, unlocked(box(-1666.7, -1750, 4000, 4000), 25), 'held at 25: 1000 * 100/25 = 4000 around (333.3, 250)');
    for (const notches of [-1, -12]) same(bottom, zoomed(notches), 'already at 25, so the scale and the box do not change');
    const width = 4000 / 1.045;
    zoomedTo(bottom, 1, unlocked(box(333.3 - width / 2, 250 - width / 2, width, width), 26.125), 'one notch in from the limit');
  });
  it('many notches one after another give the same as all at once', () => {
    let state = unlocked();
    for (const notches of [3, 12, -3, 12, 40, -12, -40, -40, 3]) state = viewTransition(deepFreeze(state), zoomed(notches));
    const scale = stepwise(stepwise(stepwise(stepwise(stepwise(stepwise(stepwise(stepwise(stepwise(100, 3), 12), -3), 12), 40), -12), -40), -40), 3);
    assert.ok(close(state, unlocked(resized(START, 100, scale), scale)), `zooming 3, 12, -3, 12, 40, -12, -40, -40, 3 should end at ${scale}% with the centre kept; got ${show(state)}`);
  });
});

describe('centredBox', () => {
  const centred = (nodes, pane, expected, why) => closeCall('centredBox', centredBox, [nodes, pane], expected, why);
  it('centres on the mean of the nodes, (0, 0) with none', () => {
    centred([], PANE, box(-500, -500, 1000, 1000), 'nothing is drawn, so the centre is (0, 0)');
    centred([{ x: 200, y: 100 }], PANE, box(-300, -400, 1000, 1000), 'one node is its own mean');
    centred([{ x: 200, y: 100 }, { x: 400, y: 100 }, { x: 400, y: 550 }], PANE, box(1000 / 3 - 500, -250, 1000, 1000), 'the mean is (333.3, 250), the measured start');
    centred([{ x: -300, y: 40 }, { x: 100, y: -80 }], PANE, box(-600, -520, 1000, 1000), 'negative places too: the mean is (-100, -20)');
  });
  it('is twice the pane, but at least 1000 on each side', () => {
    const at = (width, height, size, why) => centred([], { width, height }, box(-size[0] / 2, -size[1] / 2, ...size), why);
    at(489, 350, [1000, 1000], 'the measured pane is below 500 both ways');
    at(500, 500, [1000, 1000], 'exactly 500 is twice 500');
    at(499, 501, [1000, 1002], 'width below 500 uses 500; height above uses itself');
    at(700, 350, [1400, 1000], 'a wide pane');
    at(799, 600, [1598, 1200], 'the pane at 1900x1300, measured after a reload (B49)');
  });
});

describe('observeHome', () => {
  const moving = { status: 'moving' };
  const measuring = (box, since) => ({ status: 'measuring', box, since });
  const stable = (box, since) => ({ status: 'stable', box, since });
  const sample = (state, home, now, expected, why) => expectCall('observeHome', observeHome, [state, home, now], expected, why);

  it('requires 300ms at the same box even when an intermediate drawing has valid nodes', () => {
    const middle = moved(START, 30, 0);
    const first = sample(moving, middle, 100, measuring(middle, 100), 'a valid drawing can still be in motion');
    const changed = sample(first, START, 399, measuring(START, 399), 'a new centre restarts the interval at 299ms');
    const early = sample(changed, { ...START }, 400, measuring(START, 399), 'only the old centre has had 300ms');
    const waiting = sample(early, { ...START }, 698, measuring(START, 399), 'the current centre has held for 299ms');
    const settled = sample(waiting, { ...START }, 699, stable(START, 399), '300ms at the same centre preserves the start time');
    sample(settled, { ...START }, 800, stable(START, 399), 'an unchanged drawing remains stable');
    sample(settled, middle, 900, measuring(middle, 900), 'a settled drawing can move again');
  });
  it('a missing drawing clears the box and its start time at any stage', () => {
    for (const state of [moving, measuring(START, 100), stable(START, 100)]) {
      sample(state, null, 500, moving, 'a missing drawing breaks the interval');
    }
  });
});

describe('viewDifference', () => {
  const seenAs = (shown, percent = 100, isLocked = true) => ({ box: shown, percent, locked: isLocked });
  const matches = (watch, seen, home, why) => expectCall('viewDifference', viewDifference, [watch, seen, home], null, why);
  const differs = (watch, seen, home, why, parts = []) => expectProblem('viewDifference', viewDifference, [watch, seen, home], parts, why);
  /** Each of x, y, width and height moved by `by` in turn. */
  const eachSide = (shown, by) => [moved(shown, by, 0), moved(shown, 0, by), moved(shown, 0, 0, by), moved(shown, 0, 0, 0, by)];

  it('absent: nothing is asked', () => {
    for (const seen of [seenAs(PLAIN), seenAs(START, null, false), seenAs(DRAGGED, 400, true)]) {
      for (const home of [null, PLAIN]) matches(NO_VIEW, seen, home, 'the watch has not seen the view yet');
    }
  });
  it('locked at the drawing: locked, 100%, and the home box within 1.5', () => {
    matches(locked(), seenAs(PLAIN), PLAIN, 'the view is at the drawing\'s centre');
    matches(locked(), seenAs(START), box(-166.5, -249, 1001, 999), 'each side within 1.5');
    for (const shown of [...eachSide(PLAIN, 1.5), ...eachSide(PLAIN, -1.5)]) matches(locked(), seenAs(shown), PLAIN, 'a difference of exactly 1.5 is allowed');
    for (const shown of [...eachSide(PLAIN, 1.6), ...eachSide(PLAIN, -1.6)]) differs(locked(), seenAs(shown), PLAIN, 'one side is more than 1.5 off the drawing\'s centre');
    differs(locked(), seenAs(DRAGGED), START, 'the view is still where a pan left it');
    differs(locked(), seenAs(PLAIN), null, 'the drawing is not at rest, so there is no centre to be at');
    differs(locked(), seenAs(PLAIN, 100, false), PLAIN, 'the button says unlocked');
    differs(locked(), seenAs(PLAIN, 125), PLAIN, 'a locked view is at 100%', ['125', '100']);
    differs(locked(), seenAs(PLAIN, null), PLAIN, 'the percent label is missing');
  });
  it('locking after a pan checks the full home box immediately, even without a step (B43)', () => {
    const drag = [SEEN, unlockedAt(), panned(60, 40)];
    for (const events of [[...drag, rested(), LOCKED], [...drag, LOCKED]]) {
      const watch = events.reduce((state, event) => viewTransition(deepFreeze(state), deepFreeze(event)), NO_VIEW);
      matches(watch, seenAs(START), START, 'locking returns to the drawing at 100%');
      differs(watch, seenAs(box(-236.7, -285, 1000, 1000)), START, 'B43 left the view offset by the first drag move');
      for (const shown of eachSide(START, 1.6)) differs(watch, seenAs(shown), START, 'each side must be within 1.5 after a pan');
      differs(watch, seenAs(START), null, 'the drawing is still moving');
      differs(watch, seenAs(START, 100, false), START, 'the button says unlocked after the pan');
      differs(watch, seenAs(START, 101), START, 'a locked view returns to 100% after the pan', ['101', '100']);
    }
  });
  it('unlocking cannot match the visible box while the nodes are moving', () => {
    differs(UNLOCKING, seenAs(START, 100, false), null, 'the button has changed but the drawing has no settled centre yet');
  });
  it('an unlock during motion uses the settled drawing after a resize and step', () => {
    const pending = next(locked(), unlockedAt(null), UNLOCKING, 'moving nodes have no reliable centre');
    same(pending, paneResized(700, 350), 'resizing gives the pane size but no settled centre');
    same(pending, STEPPED, 'stepping can move the nodes again');
    const home = centredBox(deepFreeze([{ x: 200, y: 100 }]), deepFreeze({ width: 700, height: 350 }));
    const watch = next(pending, unlockedAt(home), unlocked(box(-500, -400, 1400, 1000)),
      'at 100% the resized pane is centred on the settled node at (200, 100)');
    matches(watch, seenAs(home, 100, false), null, 'the unlocked view keeps its centre when the nodes move again');
    differs(watch, seenAs(moved(home, 100, 0), 100, false), null, 'a transient centre 100 units away must fail the check');
  });
  it('unlocked: unlocked, the rounded scale, and the watched box within 1.5', () => {
    for (const home of [null, PLAIN, DRAGGED]) matches(unlocked(START), seenAs(START, 100, false), home, 'the home box is not used once unlocked');
    for (const shown of [...eachSide(PLAIN, 1.5), ...eachSide(PLAIN, -1.5)]) matches(unlocked(PLAIN), seenAs(shown, 100, false), null, 'a difference of exactly 1.5 is allowed');
    for (const shown of [...eachSide(PLAIN, 1.6), ...eachSide(PLAIN, -1.6)]) differs(unlocked(PLAIN), seenAs(shown, 100, false), PLAIN, 'one side is more than 1.5 off');
    differs(unlocked(START), seenAs(START, 100, true), null, 'the button says locked');
    differs(unlocked(START), seenAs(START, null, false), null, 'the percent label is missing');
  });
  it('unlocked: percent is Math.round(scale)', () => {
    const at = (scale, percent) => matches(unlocked(PLAIN, scale), seenAs(PLAIN, percent, false), null, `Math.round(${scale}) is ${percent}`);
    const wrong = (scale, percent) => differs(unlocked(PLAIN, scale), seenAs(PLAIN, percent, false), null, `Math.round(${scale}) is not ${percent}`, [String(percent)]);
    at(100 * 1.045 ** 5, 125);
    wrong(100 * 1.045 ** 5, 124);
    at(104.5, 105);
    wrong(104.5, 104);
    at(100 / 1.045, 96);
    wrong(100 / 1.045, 95);
    at(400, 400);
    at(25, 25);
    wrong(25, 26);
  });

  describe('panning: moved against the whole drag by its units per px, within 2px of pointer rounding', () => {
    const DRAG = panning();
    const seen = (shown, percent = 100) => seenAs(shown, percent, false);
    const part = (t) => moved(START, -60 * UNITS * t, -40 * UNITS * t);
    it('the whole drag, give or take 2px a side', () => {
      matches(DRAG, seen(DRAGGED), null, '(60, 40) in the 489x350 pane at 100% moves the view by (-171.4, -114.3)');
      for (const [x, y] of [[1.9, 0], [0, -1.9], [-1.9, 1.9], [1.9, 1.9]]) matches(DRAG, seen(moved(DRAGGED, x * UNITS, y * UNITS)), null, `${x},${y}px off is pointer rounding`);
      for (const [x, y] of [[2.1, 0], [0, -2.1], [-2.1, 2.1]]) differs(DRAG, seen(moved(DRAGGED, x * UNITS, y * UNITS)), null, `${x},${y}px off is more than pointer rounding`);
      // (2, -3) / 3.6 is at right angles to the move (-3, -2).
      const side = (by) => moved(DRAGGED, (2 * by) / Math.hypot(2, 3), (-3 * by) / Math.hypot(2, 3));
      for (const by of [5, -5]) matches(DRAG, seen(side(by)), null, `${by} units sideways is 4.2 on y, within 2px of 2.86 units`);
      for (const by of [8, -8]) differs(DRAG, seen(side(by)), null, `${by} units sideways is 6.7 on y, more than 2px`);
    });
    it('a pan that loses part of the drag, or none or the wrong way, is a difference', () => {
      differs(DRAG, seen(moved(START, -60 * 1.75, -40 * 1.75)), null, 'B48: 175/scale units per px moved the drawing 61% as far as the pointer at 1280x800');
      differs(panning(START, undefined, 104.5), seen(moved(START, (-60 * 175) / 104.5, (-40 * 175) / 104.5), 105), null, 'B48 at 104.5%: 61% of the drag too');
      differs(panning(START, { x: 60, y: 30 }), seen(moved(START, 0, 8.7 * UNITS)), null, 'B48: out of the pane and back moved the drawing (0, -8.7)px for (60, 30)px');
      for (const t of [0.6, 0.9, 0.95]) differs(DRAG, seen(part(t)), null, `only ${t} of the drag: the last moves were lost`);
      differs(DRAG, seen(part(1.05)), null, '5% past the drag');
      differs(DRAG, seen(box(part(1).x, part(0.9).y, 1000, 1000)), null, 'x has the whole drag, y only 90%');
      differs(DRAG, seen(START), null, 'the view did not move at all');
      differs(DRAG, seen(moved(START, 60 * UNITS, 40 * UNITS)), null, 'the view moved with the drag, not against it');
      differs(DRAG, seen(moved(START, -60 * UNITS, 40 * UNITS)), null, 'x moved right, y the wrong way');
    });
    it('along a diagonal, straight down, and at other scales and panes', () => {
      // (-48, 48) at 200%: 1000/700 units per px, so the move is (68.6, -68.6) and 2px is 2.9 units.
      const diagonal = panning(PLAIN, { x: -48, y: 48 }, 200);
      matches(diagonal, seen(moved(PLAIN, 24 * UNITS, -24 * UNITS), 200), null, 'the whole diagonal');
      differs(diagonal, seen(moved(PLAIN, 24 * UNITS, 24 * UNITS), 200), null, 'right on x but the wrong way on y');
      differs(diagonal, seen(moved(PLAIN, 24 * UNITS, -24 * UNITS + 3), 200), null, 'right on x, 3 units (2.1px) short on y');
      const scale = 100 * 1.045 ** 5;
      const units = (UNITS * 100) / scale;
      const down = panning(START, { x: 0, y: 80 }, scale);
      matches(down, seen(moved(START, 0, -80 * units), 125), null, `a straight drag down moves the view up by 80 * ${units}`);
      matches(down, seen(moved(START, 1.9 * units, -80 * units), 125), null, 'x may wander by 1.9px');
      differs(down, seen(moved(START, 2.1 * units, -80 * units), 125), null, 'x must stay within 2px when the drag has no x');
      const top = panning(PLAIN, { x: 80, y: 0 }, 400);
      matches(top, seen(moved(PLAIN, -20 * UNITS + 1.45, 0), 400), null, 'at 400% 80px is 57.1 units; 2px is 1.43 units, so the 1.5 floor applies');
      differs(top, seen(moved(PLAIN, -20 * UNITS + 1.6, 0), 400), null, 'past the 1.5 floor');
      const bottom = panning(box(-1666.7, -1750, 4000, 4000), { x: -20, y: 10 }, 25);
      matches(bottom, seen(box(-1666.7 + 80 * UNITS, -1750 - 40 * UNITS, 4000, 4000), 25), null, 'at 25% a px is 11.4 units');
      const phone = panning(START, undefined, 100, 1000 / 364);
      matches(phone, seen(moved(START, -60000 / 364, -40000 / 364)), null, 'the phone pane is width-limited: 1000/364 units per px');
      differs(phone, seen(DRAGGED), null, 'the phone moved at the 1280x800 rate');
      const resizedDrag = viewTransition(deepFreeze(DRAG), deepFreeze(paneResized(799, 600)));
      matches(resizedDrag, seen(moved(around(START, 1598, 1200), -60 * UNITS, -40 * UNITS)), null, 'a resize mid-drag keeps the 489x350 pane\'s units per px');
      differs(resizedDrag, seen(moved(around(START, 1598, 1200), -120, -80)), null, 'the new pane\'s 2 units per px is not how far the drag went');
    });
    it('the lock, the percent and the size must still agree', () => {
      differs(DRAG, seenAs(DRAGGED, 100, true), null, 'the button says locked while panning');
      differs(DRAG, seen(DRAGGED, 105), null, 'a drag does not zoom', ['105', '100']);
      differs(DRAG, seen(DRAGGED, null), null, 'the percent label is missing');
      matches(panning(START, undefined, 104.5), seen(moved(START, (-6000 * UNITS) / 104.5, (-4000 * UNITS) / 104.5), 105), null, 'Math.round(104.5) is 105');
      matches(DRAG, seen(moved(DRAGGED, 0, 0, 1.5, -1.5)), null, 'the size within 1.5 of the start');
      differs(DRAG, seen(moved(DRAGGED, 0, 0, 1.6)), null, 'the width changed during a drag');
      differs(DRAG, seen(moved(DRAGGED, 0, 0, 0, -2)), null, 'the height changed during a drag');
      differs(DRAG, seen(box(DRAGGED.x, DRAGGED.y, 802.5, 802.5)), null, 'zoomed while dragging');
    });
  });
});

describe('a longer story: load, unlock, zoom, pan, step, lock', () => {
  it('follows the page and checks what it shows at each stage', () => {
    let watch = NO_VIEW;
    const go = (event, expected, why) => (watch = closeCall('viewTransition', viewTransition, [watch, event], expected, why));
    const ok = (seen, home, why) => expectCall('viewDifference', viewDifference, [watch, seen, home], null, why);
    const bad = (seen, home, why) => expectProblem('viewDifference', viewDifference, [watch, seen, home], [], why);
    const home = centredBox([{ x: 200, y: 100 }, { x: 400, y: 100 }, { x: 400, y: 550 }], { width: 489, height: 350 });

    go(SEEN, locked(), 'the page loaded');
    ok({ box: START, percent: 100, locked: true }, home, 'locked at the drawing\'s centre');
    bad({ box: START, percent: 100, locked: true }, null, 'the drawing is still moving');
    same(watch, STEPPED, 'home is the drawing already');
    same(watch, zoomed(3), 'a locked view ignores the wheel');
    same(watch, panned(60, 40), 'a locked view ignores drags');
    go(unlockedAt(START), unlocked(START), 'clicked the lock button');
    ok({ box: START, percent: 100, locked: false }, null, 'unlocked where it was');

    const scale = 100 * 1.045 ** 5;
    const zoomedBox = resized(START, 100, scale);
    go(zoomed(5), unlocked(zoomedBox, scale), 'zoomBy(5)');
    ok({ box: zoomedBox, percent: 125, locked: false }, home, '802.5 wide at 125%');
    bad({ box: START, percent: 125, locked: false }, home, 'the glide won after unlocking (B46)');

    go(panned(60, 40), panning(zoomedBox, { x: 60, y: 40 }, scale), 'a drag of (60, 40)');
    const end = moved(zoomedBox, (-60 * UNITS * 100) / scale, (-40 * UNITS * 100) / scale);
    ok({ box: end, percent: 125, locked: false }, home, 'moved against the drag by 1000/350/1.246 units per px');
    bad({ box: zoomedBox, percent: 125, locked: false }, home, 'not moved yet');
    go(rested(end), unlocked(end, scale, true), 'the view came to rest');

    go(STEPPED, unlocked(end, scale), 'a step clears only the pan marker');
    ok({ box: end, percent: 125, locked: false }, home, 'steps leave an unlocked view alone');
    go(LOCKED, locked(), 'clicked the lock button');
    ok({ box: START, percent: 100, locked: true }, home, 'glided back to the drawing at 100%');
    bad({ box: end, percent: 125, locked: true }, home, 'still gliding');

    go(unlockedAt(START), unlocked(START), 'unlocked again');
    go(panned(60, 40), panning(), 'the measured drag at 100%');
    ok({ box: DRAGGED, percent: 100, locked: false }, home, 'moved by the whole drag');
    go(rested(DRAGGED), unlocked(DRAGGED, 100, true), 'at rest');
    go(LOCKED, locked(), 'locked after a pan (B43)');
    ok({ box: START, percent: 100, locked: true }, home, 'centred again without stepping');
    bad({ box: box(-236.7, -285, 1000, 1000), percent: 100, locked: true }, home, 'off the centre by the first move');
    bad({ box: zoomedBox, percent: 100, locked: true }, home, 'a locked view is 1000 wide');
    same(watch, STEPPED, 'the lock keeps no pan history');
    go(GONE, ABSENT, 'the page reloaded');
  });
});

describe('inputs are never changed', () => {
  it('frozen states and events are only read', () => {
    for (const state of Object.values(STATES)) {
      for (const event of [...Object.values(EVENTS), zoomed(-40), panned(-1, 1)]) {
        assert.doesNotThrow(() => viewTransition(deepFreeze(state), deepFreeze(event)), `viewTransition(${show(state)}, ${show(event)}) should only read its frozen inputs`);
      }
    }
    assert.doesNotThrow(() => centredBox(deepFreeze([{ x: 1, y: 2 }]), deepFreeze({ width: 1, height: 2 })), 'centredBox should only read its frozen inputs');
  });
});
