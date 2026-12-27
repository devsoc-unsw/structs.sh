// mousePhone.ts: pure phone-drawing and viewport-resize helpers for the
// drawing mouse spec on a phone (3a.8e): turning between 390x844, 844x390 and
// 320x844, scrolling off-screen drawings into view, checking that drawing
// wheel turns never scroll window.scrollY across two states, and choosing
// dead-wheel directions that scroll the page on a phone. Inputs are frozen.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { FOLLOWING_W, movedTo, view } from './cameraTestKit.mjs';
import { deepFreeze, show } from './crumbsTestKit.mjs';
import { turnTo } from './reach.ts';

const {
  NO_RESIZE,
  NO_WHEEL_SCROLL,
  PHONE_SIZES,
  cameraMetStep,
  deadWheelDelta,
  drawingScrollDocY,
  nextPhoneSize,
  phoneSizeOf,
  resizeTransition,
  shouldResize,
  wheelScrollTransition,
  wheelScrollWaiting,
} = await import('./mousePhone.ts');

const allSeen = () => 1;
const noneSeen = () => 0;
const onlyOwed = (...words) => (w) => (words.includes(w) ? 0 : 1);

describe('phoneSizeOf and PHONE_SIZES', () => {
  it('recognises portrait, landscape and narrow phone viewports, and rejects desktop', () => {
    assert.deepEqual(PHONE_SIZES.portrait, { width: 390, height: 844 });
    assert.deepEqual(PHONE_SIZES.landscape, { width: 844, height: 390 });
    assert.deepEqual(PHONE_SIZES.narrow, { width: 320, height: 844 });
    assert.equal(phoneSizeOf(deepFreeze({ width: 390, height: 844 })), 'portrait');
    assert.equal(phoneSizeOf(deepFreeze({ width: 844, height: 390 })), 'landscape');
    assert.equal(phoneSizeOf(deepFreeze({ width: 320, height: 844 })), 'narrow');
    assert.equal(phoneSizeOf(deepFreeze({ width: 1280, height: 800 })), null);
  });
});

describe('nextPhoneSize and shouldResize', () => {
  it('always returns to portrait from landscape or narrow', () => {
    assert.equal(nextPhoneSize(PHONE_SIZES.landscape, noneSeen, 0.9), 'portrait');
    assert.equal(nextPhoneSize(PHONE_SIZES.narrow, noneSeen, 0.1), 'portrait');
    assert.equal(shouldResize(deepFreeze({ phone: true, viewport: PHONE_SIZES.landscape }), false, 0.99), true);
    assert.equal(shouldResize(deepFreeze({ phone: true, viewport: PHONE_SIZES.narrow }), false, 0.99), true);
  });

  it('prefers owed landscape or narrow from portrait, then splits evenly', () => {
    assert.equal(nextPhoneSize(PHONE_SIZES.portrait, onlyOwed('resize:landscape'), 0.9), 'landscape');
    assert.equal(nextPhoneSize(PHONE_SIZES.portrait, onlyOwed('resize:narrow'), 0.1), 'narrow');
    assert.equal(nextPhoneSize(PHONE_SIZES.portrait, allSeen, 0.2), 'landscape');
    assert.equal(nextPhoneSize(PHONE_SIZES.portrait, allSeen, 0.8), 'narrow');
  });

  it('never resizes on desktop and respects owed/roll on portrait phone', () => {
    assert.equal(shouldResize(deepFreeze({ phone: false, viewport: { width: 1280, height: 800 } }), true, 0), false);
    assert.equal(shouldResize(deepFreeze({ phone: true, viewport: PHONE_SIZES.portrait }), true, 0.99), true);
    assert.equal(shouldResize(deepFreeze({ phone: true, viewport: PHONE_SIZES.portrait }), false, 0.2), true);
    assert.equal(shouldResize(deepFreeze({ phone: true, viewport: PHONE_SIZES.portrait }), false, 0.5), false);
  });
});

describe('drawingScrollDocY', () => {
  const SCROLL_TOP = deepFreeze({ y: 0, max: 500, height: 844 });
  const SCROLL_MID = deepFreeze({ y: 200, max: 500, height: 844 });
  const SCROLL_BOT = deepFreeze({ y: 500, max: 500, height: 844 });
  const LANDSCAPE = deepFreeze({ y: 0, max: 600, height: 390 });

  it('never scrolls on desktop or when stage is missing', () => {
    const off = deepFreeze({ x: 19, y: 900, width: 347, height: 200 });
    assert.equal(drawingScrollDocY(off, deepFreeze({ phone: false, scroll: SCROLL_TOP })), null);
    assert.equal(drawingScrollDocY(undefined, deepFreeze({ phone: true, scroll: SCROLL_TOP })), null);
  });

  it('returns null when stage is comfortably on screen', () => {
    const on = deepFreeze({ x: 19, y: 260, width: 347, height: 200 });
    assert.equal(drawingScrollDocY(on, deepFreeze({ phone: true, scroll: SCROLL_TOP })), null);
  });

  it('returns document y when stage lies off screen and the page can scroll that way', () => {
    const below = deepFreeze({ x: 19, y: 780, width: 347, height: 200 });
    assert.equal(drawingScrollDocY(below, deepFreeze({ phone: true, scroll: SCROLL_TOP })), 880);
    const above = deepFreeze({ x: 19, y: -120, width: 347, height: 200 });
    assert.equal(drawingScrollDocY(above, deepFreeze({ phone: true, scroll: SCROLL_MID })), 76);
    const landBelow = deepFreeze({ x: 36, y: 310, width: 765, height: 200 });
    assert.equal(drawingScrollDocY(landBelow, deepFreeze({ phone: true, scroll: LANDSCAPE })), 410);
  });

  it('returns null when the page has no room to scroll toward the stage', () => {
    const belowAtBot = deepFreeze({ x: 19, y: 780, width: 347, height: 200 });
    assert.equal(drawingScrollDocY(belowAtBot, deepFreeze({ phone: true, scroll: SCROLL_BOT })), null);
    const aboveAtTop = deepFreeze({ x: 19, y: -40, width: 347, height: 200 });
    assert.equal(drawingScrollDocY(aboveAtTop, deepFreeze({ phone: true, scroll: SCROLL_TOP })), null);
  });

  it('floors fractional positions just below the top edge so turnTo still scrolls up', () => {
    for (const y of [3.75, 3.99]) {
      const stage = deepFreeze({ x: 19, y, width: 347, height: 200 });
      const docY = drawingScrollDocY(stage, deepFreeze({ phone: true, scroll: SCROLL_MID }));
      assert.equal(docY, 199, `stage.y=${y} should floor to 199, got ${docY}`);
      assert.equal(turnTo(docY, SCROLL_MID).way, 'up');
    }
  });
});

describe('resizeTransition', () => {
  const MOVED = deepFreeze(movedTo(view(40, -10, 1.5)));
  const settled = (over) =>
    deepFreeze({
      type: 'seen', viewport: PHONE_SIZES.landscape, inGame: true, observed: true, count: 1,
      cameras: [FOLLOWING_W], blank: [false], cameraOk: true, fitOk: true, glideOk: true, ...over,
    });

  it('confirms the observed viewport before settling or crediting', () => {
    const s0 = resizeTransition(NO_RESIZE, deepFreeze({ type: 'started', size: 'landscape', cameras: [FOLLOWING_W] }));
    const wrongVp = resizeTransition(s0.state, settled({ viewport: PHONE_SIZES.portrait }));
    assert.equal(wrongVp.state.status, 'resizing');
    assert.deepEqual(wrongVp.words, []);
    const rightVp = resizeTransition(wrongVp.state, settled({ viewport: PHONE_SIZES.landscape }));
    assert.deepEqual(rightVp, { state: NO_RESIZE, words: ['resize:landscape'] });
  });

  it('tracks following refits separately from manual preservation and skips blank drawings', () => {
    const movedStart = resizeTransition(NO_RESIZE, deepFreeze({ type: 'started', size: 'narrow', cameras: [MOVED] }));
    const movedDone = resizeTransition(movedStart.state, settled({ viewport: PHONE_SIZES.narrow, cameras: [MOVED] }));
    assert.deepEqual(movedDone.words, ['resize:moved'], 'moved-only camera must not credit resize:narrow');

    const blankStart = resizeTransition(NO_RESIZE, deepFreeze({ type: 'started', size: 'narrow', cameras: [FOLLOWING_W] }));
    const blankDone = resizeTransition(blankStart.state, settled({ viewport: PHONE_SIZES.narrow, blank: [true] }));
    assert.deepEqual(blankDone.words, [], 'blank drawing must not credit resize:narrow');

    const twoStart = resizeTransition(NO_RESIZE, deepFreeze({ type: 'started', size: 'landscape', cameras: [FOLLOWING_W, MOVED] }));
    const twoDone = resizeTransition(twoStart.state, settled({ count: 2, cameras: [FOLLOWING_W, MOVED], blank: [false, false] }));
    assert.deepEqual(twoDone.words, ['resize:landscape', 'resize:moved', 'resize:two']);
  });

  it('holds expected stage count across transient disappearance until all original moved views match', () => {
    const s0 = resizeTransition(NO_RESIZE, deepFreeze({ type: 'started', size: 'landscape', cameras: [MOVED] }));
    const gone = resizeTransition(s0.state, settled({ count: 0, cameras: [MOVED], cameraOk: false }));
    assert.equal(gone.state.status, 'resizing');
    assert.equal(gone.state.expectedCount, 1);
    const wrongCam = resizeTransition(gone.state, settled({ count: 1, cameras: [MOVED], cameraOk: false }));
    assert.equal(wrongCam.state.status, 'resizing');
    assert.deepEqual(wrongCam.words, []);
    const matched = resizeTransition(wrongCam.state, settled({ count: 1, cameras: [MOVED], cameraOk: true }));
    assert.deepEqual(matched, { state: NO_RESIZE, words: ['resize:moved'] });
  });

  it('requires an actual observation before crediting resize or marking cameras met', () => {
    const s0 = resizeTransition(NO_RESIZE, deepFreeze({ type: 'started', size: 'landscape', cameras: [MOVED] }));
    const unseen = resizeTransition(s0.state, settled({ observed: false, cameras: [MOVED] }));
    assert.equal(unseen.state.status, 'resizing', 'unobserved frame must not settle or credit resize:moved');
    assert.deepEqual(unseen.words, []);

    const m0 = cameraMetStep(deepFreeze([false]), deepFreeze([null]), false);
    assert.deepEqual(m0, { held: -1, met: [false] }, 'unobserved null difference must not mark met');
    const m1 = cameraMetStep(deepFreeze(m0.met), deepFreeze(['still settling']), true);
    assert.deepEqual(m1, { held: -1, met: [false] }, 'first mismatched observation after missing game must not fail cameraHolds');
    const m2 = cameraMetStep(deepFreeze(m1.met), deepFreeze([null]), true);
    assert.deepEqual(m2, { held: -1, met: [true] });
    const m3 = cameraMetStep(deepFreeze(m2.met), deepFreeze(['drifted after settling']), true);
    assert.equal(m3.held, 0, 'mismatch after a real observed match still fails cameraHolds');
  });
});

describe('wheelScrollTransition', () => {
  const ROOM = deepFreeze({ y: 0, max: 400, height: 844 });
  const NO_ROOM = deepFreeze({ y: 0, max: 0, height: 800 });

  it('emits wheel:noPageScroll after two unchanged frames when the page had room to scroll', () => {
    const w0 = wheelScrollTransition(NO_WHEEL_SCROLL, deepFreeze({ type: 'wheeled', drawing: 0, scrollY: 0, deltaY: 160, scroll: ROOM }));
    assert.equal(w0.leaked, null);
    const w1 = wheelScrollTransition(w0.state, deepFreeze({ type: 'seen', scrollY: 0 }));
    assert.equal(w1.leaked, null);
    assert.equal(w1.word, null);
    const w2 = wheelScrollTransition(w1.state, deepFreeze({ type: 'seen', scrollY: 0 }));
    assert.equal(w2.leaked, null);
    assert.equal(w2.word, 'wheel:noPageScroll');
    assert.deepEqual(w2.state, NO_WHEEL_SCROLL);
  });

  it('does not emit wheel:noPageScroll when there was no room to scroll in that direction', () => {
    const w0 = wheelScrollTransition(NO_WHEEL_SCROLL, deepFreeze({ type: 'wheeled', drawing: 0, scrollY: 0, deltaY: -140, scroll: ROOM }));
    const w1 = wheelScrollTransition(w0.state, deepFreeze({ type: 'seen', scrollY: 0 }));
    const w2 = wheelScrollTransition(w1.state, deepFreeze({ type: 'seen', scrollY: 0 }));
    assert.equal(w2.leaked, null);
    assert.equal(w2.word, null);
    const d0 = wheelScrollTransition(NO_WHEEL_SCROLL, deepFreeze({ type: 'wheeled', drawing: 0, scrollY: 0, deltaY: 160, scroll: NO_ROOM }));
    const d2 = wheelScrollTransition(wheelScrollTransition(d0.state, deepFreeze({ type: 'seen', scrollY: 0 })).state, deepFreeze({ type: 'seen', scrollY: 0 }));
    assert.equal(d2.word, null);
  });

  it('reports leaked scroll on either the first or second frame after a drawing wheel', () => {
    const a0 = wheelScrollTransition(NO_WHEEL_SCROLL, deepFreeze({ type: 'wheeled', drawing: 1, scrollY: 0, deltaY: 160, scroll: ROOM }));
    const a1 = wheelScrollTransition(a0.state, deepFreeze({ type: 'seen', scrollY: 60 }));
    assert.equal(typeof a1.leaked, 'string', `expected leaked message, got ${show(a1)}`);
    assert.ok(a1.leaked.includes('drawing:1'));
    assert.deepEqual(a1.state, NO_WHEEL_SCROLL);

    const b0 = wheelScrollTransition(NO_WHEEL_SCROLL, deepFreeze({ type: 'wheeled', drawing: 0, scrollY: 100, deltaY: -140, scroll: deepFreeze({ y: 100, max: 400, height: 844 }) }));
    const b1 = wheelScrollTransition(b0.state, deepFreeze({ type: 'seen', scrollY: 100 }));
    const b2 = wheelScrollTransition(b1.state, deepFreeze({ type: 'seen', scrollY: 20 }));
    assert.equal(typeof b2.leaked, 'string');
    assert.deepEqual(b2.state, NO_WHEEL_SCROLL);
  });

  it('waits on a phone after an immediately settled camera so delayed scrolling on the second state is caught', () => {
    const w0 = wheelScrollTransition(NO_WHEEL_SCROLL, deepFreeze({ type: 'wheeled', drawing: 0, scrollY: 100, deltaY: 160, scroll: deepFreeze({ y: 100, max: 400, height: 844 }) }));
    const w1 = wheelScrollTransition(w0.state, deepFreeze({ type: 'seen', scrollY: 100 }));
    assert.equal(w1.leaked, null);
    assert.equal(wheelScrollWaiting(w1.state, true), true, 'phone must Wait for second observation');
    assert.equal(wheelScrollWaiting(w1.state, false), false, 'desktop does not Wait');
    const w2 = wheelScrollTransition(w1.state, deepFreeze({ type: 'seen', scrollY: 160 }));
    assert.equal(typeof w2.leaked, 'string');
    assert.equal(wheelScrollWaiting(w2.state, true), false);
  });

  it('reset clears any active watch without leaking or emitting a word', () => {
    const w0 = wheelScrollTransition(NO_WHEEL_SCROLL, deepFreeze({ type: 'wheeled', drawing: 0, scrollY: 0, deltaY: 160, scroll: ROOM }));
    const r = wheelScrollTransition(w0.state, deepFreeze({ type: 'reset' }));
    assert.deepEqual(r, { state: NO_WHEEL_SCROLL, leaked: null, word: null });
  });
});

describe('deadWheelDelta', () => {
  const MID = deepFreeze([{ x: 0, y: 0, scale: 1 }]);
  const MAXED = deepFreeze([{ x: 0, y: 0, scale: 3 }]);
  const MINNED = deepFreeze([{ x: 0, y: 0, scale: 0.3 }]);

  it('on desktop keeps the existing zoom-showing delta', () => {
    const s = deepFreeze({ y: 0, max: 0, height: 800 });
    assert.equal(deadWheelDelta(MID, false, s), -60);
    assert.equal(deadWheelDelta(MAXED, false, s), 60);
  });

  it('on phone prefers a direction that both scrolls the page and would zoom a drawing', () => {
    assert.equal(deadWheelDelta(MID, true, deepFreeze({ y: 0, max: 400, height: 844 })), 120, 'at top: scrolls down and zooms out');
    assert.equal(deadWheelDelta(MID, true, deepFreeze({ y: 400, max: 400, height: 844 })), -120, 'at bottom: scrolls up and zooms in');
    assert.equal(deadWheelDelta(MINNED, true, deepFreeze({ y: 200, max: 400, height: 844 })), -120, 'at min zoom with room both ways: scrolls up so zoom-in would show');
    assert.equal(deadWheelDelta(MAXED, true, deepFreeze({ y: 200, max: 400, height: 844 })), 120, 'at max zoom with room both ways: scrolls down so zoom-out would show');
  });
});
