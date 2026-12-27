// viewWatch.ts: what the drawing's view should show (2c.5). The page starts
// locked at 100%, centred on the drawing; unlocked, a wheel notch zooms by
// x1.045 (held to 25..400) around the centre and a drag moves the view against
// it by 175/scale units per px. `home` says where locking takes the view: the
// drawing's centre, or somewhere off it after a pan (B43) until the next step.
// The numbers are the ones measured on /debugger at 1280x800 (pane 489x350).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze, expectCall, expectProblem, expectSameFirst, load, show } from './configTestKit.mjs';

const { NO_VIEW, MIN_SCALE, MAX_SCALE, viewTransition, centredBox, zoomedScale, viewDifference } = await load('./viewWatch.ts');

// Boxes, states, events ---------------------------------------------------------
const box = (x, y, width, height) => ({ x, y, width, height });
/** The view when the page loads, centred on the drawn nodes (333.3, 250). */
const START = box(-166.7, -250, 1000, 1000);
/** START after a drag of (60, 40) at 100%: moved by -1.75 units per px. */
const DRAGGED = box(-271.7, -320, 1000, 1000);
/** `shown` moved by (dx, dy) and grown by (dw, dh). */
const moved = (shown, dx, dy, dw = 0, dh = 0) => box(shown.x + dx, shown.y + dy, shown.width + dw, shown.height + dh);
/** A box with whole numbers, for the 1.5 tolerance's edges. */
const PLAIN = box(-500, -500, 1000, 1000);

const ABSENT = { status: 'absent' };
const locked = (home = 'drawing') => ({ status: 'locked', home });
const unlocked = (shown = START, scale = 100, home = 'drawing') => ({ status: 'unlocked', home, box: shown, scale });
const panning = (from = START, by = { x: 60, y: 40 }, scale = 100, home = 'shifted') => ({ status: 'panning', home, from, scale, by });

const GONE = { type: 'gone' };
const SEEN = { type: 'seen' };
const STEPPED = { type: 'stepped' };
const LOCKED = { type: 'locked' };
const unlockedAt = (shown = START) => ({ type: 'unlocked', box: shown });
const zoomed = (notches) => ({ type: 'zoomed', notches });
const panned = (x, y) => ({ type: 'panned', by: { x, y } });
const rested = (shown = DRAGGED) => ({ type: 'rested', box: shown });

/** One state of each status, and both homes where there is one. */
const STATES = {
  absent: ABSENT,
  lockedDrawing: locked(),
  lockedShifted: locked('shifted'),
  unlockedDrawing: unlocked(),
  unlockedShifted: unlocked(DRAGGED, 125, 'shifted'),
  panningShifted: panning(),
  panningDrawing: panning(START, { x: 60, y: 40 }, 100, 'drawing'),
};
const EVENTS = { GONE, SEEN, STEPPED, unlocked: unlockedAt(PLAIN), LOCKED, zoomedIn: zoomed(5), panned: panned(60, 40), rested: rested() };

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
  // For each status the expected result of each event; `undefined` means the same object.
  const shiftedStep = (state) => ({ ...state, home: 'drawing' });
  const TABLE = {
    absent: { SEEN: locked() },
    lockedDrawing: { GONE: ABSENT, unlocked: unlocked(PLAIN) },
    lockedShifted: { GONE: ABSENT, STEPPED: locked(), unlocked: unlocked(PLAIN, 100, 'shifted') },
    unlockedDrawing: { GONE: ABSENT, LOCKED: locked(), zoomedIn: unlocked(resized(START, 100, stepwise(100, 5)), stepwise(100, 5)), panned: panning() },
    unlockedShifted: {
      GONE: ABSENT, STEPPED: shiftedStep(STATES.unlockedShifted), LOCKED: locked('shifted'),
      zoomedIn: unlocked(resized(DRAGGED, 125, stepwise(125, 5)), stepwise(125, 5), 'shifted'), panned: panning(DRAGGED, { x: 60, y: 40 }, 125),
    },
    panningShifted: { GONE: ABSENT, STEPPED: shiftedStep(STATES.panningShifted), LOCKED: locked('shifted'), rested: unlocked(DRAGGED, 100, 'shifted') },
    panningDrawing: { GONE: ABSENT, LOCKED: locked(), rested: unlocked(DRAGGED, 100, 'drawing') },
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
    for (const state of [locked('shifted'), unlocked(), panning()]) same(state, SEEN, 'the view was seen already');
  });
  it('stepped brings home back to the drawing and keeps the rest', () => {
    next(locked('shifted'), STEPPED, locked(), 'a new step glides a locked view back to the drawing\'s centre (B43 ends)');
    next(unlocked(DRAGGED, 150, 'shifted'), STEPPED, unlocked(DRAGGED, 150), 'steps leave an unlocked view alone, but the next lock goes to the drawing again');
    next(panning(START, { x: -7, y: 3 }, 80), STEPPED, panning(START, { x: -7, y: 3 }, 80, 'drawing'), 'the drag still moves the view; only home changes');
    for (const state of [locked(), unlocked(), panning(START, { x: 60, y: 40 }, 100, 'drawing'), NO_VIEW]) same(state, STEPPED, 'home is already the drawing, or nothing is shown');
  });
  it('unlocked keeps the view where it is, at 100%, and keeps home (B43)', () => {
    next(locked(), unlockedAt(START), unlocked(START), 'the view stays where it is at 100%');
    next(locked('shifted'), unlockedAt(DRAGGED), unlocked(DRAGGED, 100, 'shifted'), 'an unlock does not move the page\'s centre back');
    for (const state of [NO_VIEW, unlocked(), panning()]) same(state, unlockedAt(PLAIN), 'only a locked view can be unlocked');
  });
  it('locked keeps home, from unlocked and from panning', () => {
    next(unlocked(), LOCKED, locked(), 'nothing was panned, so it glides back to the drawing');
    next(unlocked(DRAGGED, 200, 'shifted'), LOCKED, locked('shifted'), 'after a pan the lock goes off the drawing\'s centre (B43)');
    next(panning(), LOCKED, locked('shifted'), 'locking during a drag\'s settling still lands off the centre');
    next(panning(START, { x: 60, y: 40 }, 100, 'drawing'), LOCKED, locked(), 'a step during the drag made home the drawing again');
    for (const state of [NO_VIEW, locked(), locked('shifted')]) same(state, LOCKED, 'only an unlocked view can be locked');
  });
  it('zoomed changes only an unlocked view', () => {
    for (const state of [NO_VIEW, locked(), locked('shifted'), panning()]) {
      for (const notches of [1, -1, 12, -40]) same(state, zoomed(notches), 'a locked view ignores the wheel, and the generator never zooms while panning');
    }
    same(unlocked(), zoomed(0), 'no notch, no change');
  });
  it('panned starts panning from the shown box and scale, and makes home shifted', () => {
    next(unlocked(), panned(60, 40), panning(START, { x: 60, y: 40 }, 100, 'shifted'), 'the measured drag; locking now misses the centre (B43)');
    next(unlocked(DRAGGED, 125, 'shifted'), panned(-30, 0), panning(DRAGGED, { x: -30, y: 0 }, 125), 'a second pan, leftwards, at 125%');
    for (const state of [NO_VIEW, locked(), locked('shifted'), panning()]) same(state, panned(60, 40), 'a locked view ignores drags, and one drag is watched at a time');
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
  it('rested ends panning where the view came to rest, keeping scale and home', () => {
    next(panning(), rested(DRAGGED), unlocked(DRAGGED, 100, 'shifted'), 'the view is where the drag left it');
    next(panning(START, { x: 5, y: 5 }, 300, 'drawing'), rested(PLAIN), unlocked(PLAIN, 300, 'drawing'), 'the scale is kept; a step made home the drawing');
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
    zoomedTo(unlocked(box(10, 20, 1400, 1000), 100, 'shifted'), -1, unlocked(resized(box(10, 20, 1400, 1000), 100, 100 / 1.045), 100 / 1.045, 'shifted'), 'zooming keeps home');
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
  const PANE = { width: 489, height: 350 };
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
  it('locked off the drawing (B43): only the size is asked, if known', () => {
    for (const shown of [PLAIN, DRAGGED, box(-376.7, 9000, 1000, 1000)]) matches(locked('shifted'), seenAs(shown), START, 'anywhere is fine after a pan, but at the size of 100%');
    matches(locked('shifted'), seenAs(box(1, 2, 3, 4)), null, 'the drawing is not at rest, so nothing is asked of the box');
    matches(locked('shifted'), seenAs(moved(PLAIN, 0, 0, 1.5, -1.5)), PLAIN, 'the size within 1.5');
    for (const shown of [moved(PLAIN, 0, 0, 1.6), moved(PLAIN, 0, 0, 0, -1.6), box(0, 0, 802.5, 802.5)]) {
      differs(locked('shifted'), seenAs(shown), PLAIN, 'the size is not that of 100%');
    }
    differs(locked('shifted'), seenAs(PLAIN, 100, false), PLAIN, 'the button says unlocked');
    differs(locked('shifted'), seenAs(PLAIN, 101), null, 'a locked view is at 100%', ['101', '100']);
    differs(locked('shifted'), seenAs(PLAIN, null), null, 'the percent label is missing');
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

  describe('panning: moved against the drag by t * 175/scale per px, t from 0.6 to 1', () => {
    const DRAG = panning();
    const seen = (shown, percent = 100) => seenAs(shown, percent, false);
    /** START moved by t times the drag of (60, 40) at 100%: (-105, -70). */
    const atT = (t) => moved(START, -105 * t, -70 * t);
    it('the measured drag, at both ends of t and between', () => {
      matches(DRAG, seen(DRAGGED), null, '(60, 40) at 100% from -166.7 -250 gives -271.7 -320 (t = 1)');
      for (const t of [0.6, 0.75, 0.9, 1]) matches(DRAG, seen(atT(t)), null, `t = ${t} is within 0.6 to 1 (fast drags lose their last moves)`);
      matches(DRAG, seen(atT(1.01)), null, 'a little past t = 1, but within 1.5 of it on each axis');
      matches(DRAG, seen(moved(atT(0.6), 1.4, 0)), null, 'within 1.5 of the t = 0.6 point');
      differs(DRAG, seen(atT(0.58)), null, 'too little movement: 2.1 short of t = 0.6 on x');
      differs(DRAG, seen(atT(1.02)), null, 'too much movement: 2.1 past t = 1 on x');
      differs(DRAG, seen(atT(0.3)), null, 'half the least movement');
      differs(DRAG, seen(atT(1.5)), null, 'half as much again as the drag');
    });
    it('no movement, or movement with the drag, is a difference', () => {
      differs(DRAG, seen(START), null, 'the view did not move at all');
      differs(DRAG, seen(moved(START, 105, 70)), null, 'the view moved with the drag, not against it');
      differs(DRAG, seen(moved(START, -105, 70)), null, 'x moved right, y the wrong way');
    });
    it('one t for both axes', () => {
      differs(DRAG, seen(box(atT(0.6).x, atT(1).y, 1000, 1000)), null, 'x is at t = 0.6 and y at t = 1: no single t fits both');
      differs(DRAG, seen(box(atT(1).x, atT(0.6).y, 1000, 1000)), null, 'x is at t = 1 and y at t = 0.6');
    });
    it('sideways to the drag', () => {
      // (70, -105) / 126.2 is at right angles to the move (-105, -70).
      const side = (by) => moved(atT(0.8), (70 * by) / Math.hypot(70, 105), (-105 * by) / Math.hypot(70, 105));
      matches(DRAG, seen(side(1)), null, '1 unit sideways is within 1.5 on each axis');
      matches(DRAG, seen(side(-1)), null, '1 unit to the other side');
      differs(DRAG, seen(side(3)), null, '3 units sideways: 2.5 off on y whatever t');
      differs(DRAG, seen(side(-3)), null, '3 units to the other side');
    });
    it('along a diagonal, straight down, and at other scales', () => {
      // (-48, 48) at 200%: 0.875 units per px, so the move is (42, -42).
      const diagonal = panning(PLAIN, { x: -48, y: 48 }, 200);
      for (const t of [0.6, 0.75, 1]) matches(diagonal, seen(moved(PLAIN, 42 * t, -42 * t), 200), null, `t = ${t} along the diagonal`);
      differs(diagonal, seen(moved(PLAIN, 42 * 0.75, 42 * 0.75), 200), null, 'right on x but the wrong way on y');
      differs(diagonal, seen(moved(PLAIN, 42 * 0.75, -42 * 0.75 + 4), 200), null, 'right on x, 4 short on y');
      const down = panning(START, { x: 0, y: 80 }, 100 * 1.045 ** 5);
      const dy = (-80 * 175) / (100 * 1.045 ** 5);
      matches(down, seen(moved(START, 0, dy), 125), null, 'a straight drag down moves the view up by 80 * 175 / 124.6');
      matches(down, seen(moved(START, 1.4, dy * 0.6), 125), null, 'x may wander by up to 1.5');
      differs(down, seen(moved(START, 1.6, dy), 125), null, 'x must stay within 1.5 when the drag has no x');
      const top = panning(PLAIN, { x: 80, y: 0 }, 400);
      matches(top, seen(moved(PLAIN, -35, 0), 400), null, 'at 400% a px is 0.4375 units: 80px is 35');
      differs(top, seen(moved(PLAIN, -140, 0), 400), null, 'moved as if at 100%');
      const bottom = panning(box(-1666.7, -1750, 4000, 4000), { x: -20, y: 10 }, 25);
      matches(bottom, seen(box(-1666.7 + 140, -1750 - 70, 4000, 4000), 25), null, 'at 25% a px is 7 units');
    });
    it('the lock, the percent and the size must still agree', () => {
      differs(DRAG, seenAs(DRAGGED, 100, true), null, 'the button says locked while panning');
      differs(DRAG, seen(DRAGGED, 105), null, 'a drag does not zoom', ['105', '100']);
      differs(DRAG, seen(DRAGGED, null), null, 'the percent label is missing');
      matches(panning(START, { x: 60, y: 40 }, 104.5), seen(moved(START, -100.48, -66.99), 105), null, 'Math.round(104.5) is 105; 60 * 175 / 104.5 is 100.48');
      matches(DRAG, seen(moved(DRAGGED, 0, 0, 1.5, -1.5)), null, 'the size within 1.5 of the start');
      differs(DRAG, seen(moved(DRAGGED, 0, 0, 1.6)), null, 'the width changed during a drag');
      differs(DRAG, seen(moved(DRAGGED, 0, 0, 0, -2)), null, 'the height changed during a drag');
      differs(DRAG, seen(box(-271.7, -320, 802.5, 802.5)), null, 'zoomed while dragging');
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
    bad({ box: START, percent: 105, locked: false }, home, 'the glide won after unlocking (B46)');

    go(panned(60, 40), panning(zoomedBox, { x: 60, y: 40 }, scale), 'a drag of (60, 40)');
    const end = moved(zoomedBox, (-60 * 175) / scale, (-40 * 175) / scale);
    ok({ box: end, percent: 125, locked: false }, home, 'moved against the drag by 175/124.6 per px');
    bad({ box: zoomedBox, percent: 125, locked: false }, home, 'not moved yet');
    go(rested(end), unlocked(end, scale, 'shifted'), 'the view came to rest');

    go(STEPPED, unlocked(end, scale), 'a step: the unlocked view stays, but the lock will go to the drawing again');
    ok({ box: end, percent: 125, locked: false }, home, 'steps leave an unlocked view alone');
    go(LOCKED, locked(), 'clicked the lock button');
    ok({ box: START, percent: 100, locked: true }, home, 'glided back to the drawing at 100%');
    bad({ box: end, percent: 125, locked: true }, home, 'still gliding');

    go(unlockedAt(START), unlocked(START), 'unlocked again');
    go(panned(60, 40), panning(), 'the measured drag at 100%');
    ok({ box: DRAGGED, percent: 100, locked: false }, home, '-271.7 -320');
    go(rested(DRAGGED), unlocked(DRAGGED, 100, 'shifted'), 'at rest');
    go(LOCKED, locked('shifted'), 'locked after a pan (B43)');
    ok({ box: box(-236.7, -285, 1000, 1000), percent: 100, locked: true }, home, 'off the centre by the first move, which B43 allows');
    bad({ box: zoomedBox, percent: 100, locked: true }, home, 'a locked view is 1000 wide');
    go(STEPPED, locked(), 'the next step glides it back to the drawing');
    bad({ box: box(-236.7, -285, 1000, 1000), percent: 100, locked: true }, home, 'after a step it must be at the centre again');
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
