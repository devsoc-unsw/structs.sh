// headerReach.ts: pure phone-scrolling helpers for the header and loading
// specs (3a.8d): keeping a pending header aside while scrolling the header
// back onto screen on a phone, choosing a safe hover origin off drawings,
// and deciding when to scroll down before leaving /crumbs so Go back and the
// home link are exercised from a scrolled-down page too. Inputs are frozen.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze, show } from './crumbsTestKit.mjs';
import { transitionChecks } from './playbackTestKit.mjs';

const {
  FREE_HEADER,
  headerReachTransition,
  headerScrollDocY,
  hoverOrigin,
  shouldScrollDownBeforeLeave,
} = await import('./headerReach.ts');

const { same, after } = transitionChecks('headerReachTransition', headerReachTransition);

const WANT_THEME = { status: 'want', what: 'theme', where: '/crumbs:1:1' };
const WANT_HOVER = { status: 'want', what: 'hover', where: '/crumbs:1:1' };
const WANT_BACK = { status: 'want', what: 'goBack', where: '/crumbs:1:1' };

describe('headerReachTransition', () => {
  it('stores a pending header action and keeps it on the same arrival', () => {
    after(FREE_HEADER, [{ type: 'wanted', what: 'theme', where: '/crumbs:1:1' }], WANT_THEME, 'wanted stores the action and arrival');
    same(WANT_THEME, { type: 'at', where: '/crumbs:1:1' }, 'same arrival keeps the pending action');
    after(WANT_THEME, [{ type: 'wanted', what: 'hover', where: '/crumbs:1:1' }], WANT_HOVER, 'a new wanted action replaces the old one');
  });

  it('drops the pending action on another arrival or when dropped explicitly', () => {
    after(WANT_THEME, [{ type: 'at', where: '/crumbs:1:2' }], FREE_HEADER, 'a new arrival drops the pending action');
    after(WANT_BACK, [{ type: 'at', where: '/:away' }], FREE_HEADER, 'leaving /crumbs drops it');
    after(WANT_HOVER, [{ type: 'dropped' }], FREE_HEADER, 'dropped clears it');
  });

  it('returns the same object when already free and nothing changes', () => {
    same(FREE_HEADER, { type: 'at', where: '/crumbs:1:1' }, 'free stays free on at');
    same(FREE_HEADER, { type: 'dropped' }, 'free stays free on dropped');
  });
});

const spotAt = (y) => deepFreeze({
  box: { left: 250, top: y - 10, right: 270, bottom: y + 10 },
  target: { fingerprint: 'btn', point: { x: 260, y } },
  clickable: true,
});
const PHONE_TOP = deepFreeze({ phone: true, scroll: { y: 0, max: 500, height: 844 } });
const PHONE_DOWN = deepFreeze({ phone: true, scroll: { y: 350, max: 500, height: 844 } });
const DESKTOP = deepFreeze({ phone: false, scroll: { y: 0, max: 0, height: 800 } });
const DESKTOP_SCROLLED = deepFreeze({ phone: false, scroll: { y: 200, max: 500, height: 800 } });

describe('headerScrollDocY', () => {
  it('never scrolls on the desktop, even if a spot is off screen', () => {
    assert.equal(headerScrollDocY(spotAt(-170), DESKTOP_SCROLLED), null);
    assert.equal(headerScrollDocY(spotAt(32), DESKTOP), null);
  });

  it('returns null when the spot is missing, unclickable, or already on screen on a phone', () => {
    assert.equal(headerScrollDocY(null, PHONE_DOWN), null);
    assert.equal(headerScrollDocY(deepFreeze({ box: { left: 0, top: -50, right: 20, bottom: -30 }, target: null, clickable: false }), PHONE_DOWN), null);
    assert.equal(headerScrollDocY(spotAt(32), PHONE_TOP), null);
    assert.equal(headerScrollDocY(spotAt(0), PHONE_DOWN), null);
  });

  it('returns the document y to scroll to when a header control lies above or below the phone window', () => {
    assert.equal(headerScrollDocY(spotAt(-318), PHONE_DOWN), 32);
    assert.equal(headerScrollDocY(spotAt(-370), PHONE_DOWN), 0, 'clamps to 0 when slightly negative in document coords');
    assert.equal(headerScrollDocY(spotAt(900), PHONE_TOP), 900);
  });
});

describe('hoverOrigin', () => {
  it('uses the desktop empty place on desktop and the safe gutter point on a phone', () => {
    const gutter = deepFreeze({ x: 6, y: 422 });
    assert.deepEqual(hoverOrigin(deepFreeze({ phone: false, wheelFrom: gutter })), { x: 20, y: 500 });
    assert.deepEqual(hoverOrigin(deepFreeze({ phone: true, wheelFrom: gutter })), { x: 6, y: 422 });
  });
});

describe('shouldScrollDownBeforeLeave', () => {
  const CASES = [
    ['desktop never scrolls down before leaving', DESKTOP, true, 0, false],
    ['phone with short page (max <= 100) does not scroll', deepFreeze({ phone: true, scroll: { y: 0, max: 80, height: 844 } }), true, 0, false],
    ['phone already scrolled down does not scroll again', PHONE_DOWN, true, 0, false],
    ['phone at top of tall page always scrolls when owed', PHONE_TOP, true, 0.99, true],
    ['phone at top of tall page scrolls probabilistically once covered', PHONE_TOP, false, 0.2, true],
    ['phone at top of tall page skips when roll is high and nothing owed', PHONE_TOP, false, 0.5, false],
  ];
  for (const [why, view, owed, roll, expected] of CASES) {
    it(why, () => {
      const got = shouldScrollDownBeforeLeave(view, owed, roll);
      assert.equal(got, expected, `shouldScrollDownBeforeLeave(${show(view)}, ${owed}, ${roll}) -> ${got}, expected ${expected}`);
    });
  }
});
