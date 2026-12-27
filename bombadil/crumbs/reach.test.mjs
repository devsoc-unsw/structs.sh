// reach.ts (3a.8a): scrolling to a control before clicking it on a phone. A
// click wanted anywhere is kept with its place in the page (docY = point.y +
// scroll.y) until it is made or dropped. reachStep says what to do: nothing
// while idle; the click once docY is on screen (0 <= y < height), at docY -
// scroll.y; else a scroll toward the place that puts docY in the middle of the
// window, held to 0..max, by at least 1 whole px. reachable says whether
// scrolling can bring a window y on screen (0 <= y + scroll.y < max + height).
// runnerDifference is null when the runner is missing, taller than the window,
// or within it with 1px of slack each side; else words that name both ends
// and the height (only that they are named is pinned). The pages are the
// measured ones at 390x844. Wanted values are worked out by hand from the
// contract. Inputs are frozen; an event that changes nothing returns the same
// object.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze, expectCall, show } from './crumbsTestKit.mjs';
import { transitionChecks } from './playbackTestKit.mjs';

const { IDLE, onScreen, reachStep, reachTransition, reachable, runnerDifference, turnTo } = await import('./reach.ts');
const { same, after } = transitionChecks('reachTransition', reachTransition);

const H = 844;
const fingerprint = (testId) => ({
  testId, id: null, role: 'button', accessibleName: testId, tag: 'button', href: null,
  nameAttr: null, placeholder: null, inputType: null, textContent: null, structuralPath: null,
});
const target = (testId, x, y) => ({ fingerprint: fingerprint(testId), point: { x, y } });
const scroll = (y, max, height = H) => ({ y, max, height });
const HERE = '/crumbs:1:1';
const scrolling = (t, docY, where = HERE) => ({ status: 'scrolling', target: t, docY, where });
const wanted = (t, s, where = HERE) => ({ type: 'wanted', target: t, scroll: s, where });
const DROPPED = { type: 'dropped' };
const free = { kind: 'free' };
const click = (t, y) => ({ kind: 'click', target: { fingerprint: t.fingerprint, point: { x: t.point.x, y } } });
const scrollBy = (way, distance) => ({ kind: 'scroll', way, distance });
const step = (state, s, expected, why) => expectCall('reachStep', reachStep, [state, s], expected, why);
/** The measured pages at 390x844: how far each scrolls. */
const MAX = { quicksort: 106, bubble: 159, forcedOrder: 347, insertion: 435, upset: 506 };

const RUN_UPSET = target('crumbs-run', 195, 965);
const SLOT_UPSET = target('crumbs-slot-3', 120, 300);

describe('turnTo', () => {
  it('turns the wheel until a place is in the middle, as far as the page goes', () => {
    assert.deepEqual(turnTo(895, scroll(0, 505)), { way: 'down', distance: 473 }, 'the rail of upset: 895 - 422');
    assert.deepEqual(turnTo(0, scroll(335, 505)), { way: 'up', distance: 335 }, 'the top of the page');
    assert.deepEqual(turnTo(1300, scroll(400, 505)), { way: 'down', distance: 105 }, 'not past the end');
  });
});

describe('IDLE', () => {
  it('is idle', () => assert.deepEqual(IDLE, { status: 'idle' }, `IDLE should be {status: 'idle'}; got ${show(IDLE)}`));
});

describe('reachTransition', () => {
  it('wanted in any status keeps the target with its place in the page', () => {
    const states = { idle: IDLE, scrollingRun: scrolling(RUN_UPSET, 965), scrollingSlot: scrolling(SLOT_UPSET, 300) };
    const cases = [
      [RUN_UPSET, scroll(0, MAX.upset), 965, 'Run below the window at the top'],
      [SLOT_UPSET, scroll(0, MAX.upset), 300, 'a slot on screen already: still kept'],
      [target('crumbs-slot-0', 30, -150), scroll(400, MAX.upset), 250, 'a slot above the window, scrolled to 400'],
      [target('crumbs-run', 195, 459), scroll(506, MAX.upset), 965, 'Run on screen at the bottom of upset'],
      [target('crumbs-run', 195, 900.25), scroll(0.75, MAX.insertion), 901, 'fractional places add up'],
      [target('crumbs-go-back', 40, 0), scroll(0, 0), 0, 'y 0 on a page that does not scroll'],
    ];
    for (const [name, state] of Object.entries(states)) {
      for (const [t, s, docY, why] of cases) after(state, [wanted(t, s)], scrolling(t, docY), `${why}, from ${name}`);
    }
  });
  it('dropped is idle; the same object when idle already', () => {
    same(IDLE, DROPPED, 'idle already');
    same({ status: 'idle' }, DROPPED, 'idle already');
    assert.equal(reachTransition(IDLE, DROPPED), IDLE, 'IDLE itself comes back');
    after(scrolling(RUN_UPSET, 965), [DROPPED], { status: 'idle' }, 'the click was made');
    after(scrolling(SLOT_UPSET, 300), [DROPPED], { status: 'idle' }, 'the click is wanted no more');
  });
  it('a click chosen on another arrival is dropped, one of this arrival is kept', () => {
    after(scrolling(RUN_UPSET, 965), [{ type: 'at', where: '/crumbs:1:2' }], { status: 'idle' }, 'the crumb was loaded again');
    after(scrolling(RUN_UPSET, 965), [{ type: 'at', where: '/:away' }], { status: 'idle' }, 'the page was left');
    same(scrolling(RUN_UPSET, 965), { type: 'at', where: HERE }, 'still here');
    same(IDLE, { type: 'at', where: HERE }, 'nothing is wanted');
    after(scrolling(RUN_UPSET, 965), [wanted(SLOT_UPSET, scroll(0, MAX.upset), '/crumbs:1:2')], scrolling(SLOT_UPSET, 300, '/crumbs:1:2'), 'a new click takes its own arrival');
  });
});

describe('onScreen and reachable', () => {
  const check = (name, fn, y, s, expected, why) => {
    const got = fn(y, deepFreeze(s));
    assert.equal(got, expected, `${name}(${y}, ${show(s)}) should be ${expected} because ${why}; got ${show(got)}`);
  };
  it('onScreen: 0 <= y < height, wherever the page is scrolled', () => {
    for (const s of [scroll(0, 0), scroll(0, MAX.upset), scroll(MAX.upset, MAX.upset), scroll(200.5, 435.5)]) {
      for (const [y, expected, why] of [[0, true, 'the top edge'], [843.5, true, 'just inside the bottom'], [422, true, 'the middle'],
        [H, false, 'y = height is past the bottom'], [-0.5, false, 'just above the top'], [-300, false, 'far above'], [1500, false, 'far below']]) {
        check('onScreen', onScreen, y, s, expected, why);
      }
    }
    check('onScreen', onScreen, 799, scroll(0, 0, 800), true, 'a window 800 high');
    check('onScreen', onScreen, 800, scroll(0, 0, 800), false, 'a window 800 high');
  });
  it('reachable: 0 <= y + scroll.y < max + height', () => {
    const cases = [
      [scroll(0, MAX.quicksort), 949, true, 'the last px of quicksort\'s 950px page'],
      [scroll(0, MAX.quicksort), 950, false, 'past the end of the page'],
      [scroll(0, MAX.quicksort), 0, true, 'the top of the page'],
      [scroll(0, MAX.quicksort), -0.5, false, 'above the page'],
      [scroll(MAX.quicksort, MAX.quicksort), -106, true, 'the top of the page, scrolled to the bottom'],
      [scroll(MAX.quicksort, MAX.quicksort), -106.5, false, 'above the page, scrolled to the bottom'],
      [scroll(MAX.quicksort, MAX.quicksort), 843.5, true, 'the last half px, scrolled to the bottom'],
      [scroll(MAX.quicksort, MAX.quicksort), H, false, 'past the end, scrolled to the bottom'],
      [scroll(0, 0), 843.5, true, 'max 0: the window is the page'],
      [scroll(0, 0), H, false, 'max 0: nothing below the window'],
      [scroll(0, 0), -0.5, false, 'max 0: nothing above'],
      [scroll(0, 435.5), 1279, true, 'a fractional max: 1279 < 1279.5'],
      [scroll(0, 435.5), 1279.5, false, 'a fractional max: 1279.5 is the end'],
      [scroll(200, MAX.upset), 1149.5, true, 'upset at 200: doc 1349.5'],
      [scroll(200, MAX.upset), 1150, false, 'upset at 200: doc 1350 is the end'],
    ];
    for (const [s, y, expected, why] of cases) check('reachable', reachable, y, s, expected, why);
  });
});

describe('reachStep', () => {
  it('idle is free, wherever the page is', () => {
    for (const s of [scroll(0, 0), scroll(0, MAX.upset), scroll(300.5, MAX.upset), scroll(435.5, 435.5)]) step(IDLE, s, free, 'nothing is wanted');
  });
  it('the click once docY is on screen, at docY - scroll.y with the target\'s x', () => {
    step(scrolling(RUN_UPSET, 965), scroll(506, MAX.upset), click(RUN_UPSET, 459), 'upset scrolled to the bottom: Run at 459');
    step(scrolling(RUN_UPSET, 965), scroll(200, MAX.upset), click(RUN_UPSET, 765), 'part way: Run at 765');
    step(scrolling(RUN_UPSET, 965), scroll(121.5, MAX.upset), click(RUN_UPSET, 843.5), 'the last half px of the window');
    step(scrolling(SLOT_UPSET, 300), scroll(300, MAX.upset), click(SLOT_UPSET, 0), 'y 0 is on screen');
    step(scrolling(SLOT_UPSET, 300), scroll(0, MAX.upset), click(SLOT_UPSET, 300), 'on screen from the start: clicked where it was');
    const goBack = target('crumbs-go-back', 40, 24);
    step(scrolling(goBack, 24), scroll(0, 0), click(goBack, 24), 'a page that does not scroll');
  });
  it('else a scroll toward docY in the middle of the window, held to 0..max', () => {
    // [state, scroll, way, distance, why]; the middle is docY - 422.
    const cases = [
      [scrolling(RUN_UPSET, 965), scroll(0, MAX.upset), 'down', 506, 'the middle would be 543: held to max 506'],
      [scrolling(RUN_UPSET, 965), scroll(121, MAX.upset), 'down', 385, 'Run at 844 is just off screen; 543 is held to 506'],
      [scrolling(target('crumbs-run', 195, 895), 895), scroll(0, MAX.insertion), 'down', 435, 'insertion\'s Run: 473 held to 435'],
      [scrolling(target('crumbs-skip', 250, 900), 900), scroll(0, 1000), 'down', 478, 'a long page: the middle itself, 478'],
      [scrolling(SLOT_UPSET, 300), scroll(MAX.upset, MAX.upset), 'up', 506, 'a slot above at the bottom: -122 held to 0'],
      [scrolling(target('crumbs-slot-7', 300, 0), 500), scroll(MAX.upset, MAX.upset, 400), 'up', 206, 'a 400px window: 500 at 506 is above; the middle is 300'],
      [scrolling(target('crumbs-slot-7', 300, 0), 1100), scroll(0, 1000), 'down', 678, 'a far place, not held'],
      [scrolling(target('crumbs-run', 195, 0), 1060.4), scroll(0, 1000), 'down', 638, '638.4 rounds to 638'],
      [scrolling(target('crumbs-run', 195, 0), 1060.6), scroll(0, 1000), 'down', 639, '638.6 rounds to 639'],
      [scrolling(target('crumbs-run', 195, 0), 1279.3), scroll(435.1, 435.5), 'down', 1, 'the middle is held to 435.5, 0.4px away: at least 1'],
      [scrolling(target('crumbs-run', 195, 0), 1279.3), scroll(434.25, 435.5), 'down', 1, '1.25px rounds to 1'],
      [scrolling(target('crumbs-run', 195, 0), 1279.3), scroll(432.75, 435.5), 'down', 3, '2.75px rounds to 3'],
      [scrolling(target('crumbs-slot-0', 30, 0), 50), scroll(50.25, 435.5), 'up', 50, 'docY 50 is a quarter px above the window: held to 0, 50.25 rounds to 50'],
    ];
    for (const [state, s, way, distance, why] of cases) step(state, s, scrollBy(way, distance), why);
  });
  it('a target at y = height is not on screen yet', () => {
    step(scrolling(RUN_UPSET, 965), scroll(965 - H, MAX.upset), scrollBy('down', 385), 'Run at 844 of 844: scroll from 121 to 506');
  });
});

describe('reach: whole walks', () => {
  it('wanted, scroll, the page moves, click, dropped', () => {
    let state = after(IDLE, [wanted(RUN_UPSET, scroll(0, MAX.upset))], scrolling(RUN_UPSET, 965), 'Run is wanted at 965 below the window');
    step(state, scroll(0, MAX.upset), scrollBy('down', 506), 'scroll down to the bottom');
    step(state, scroll(100, MAX.upset), scrollBy('down', 406), 'the page moved by 100: Run at 865 is still off screen');
    step(state, scroll(240, MAX.upset), click(RUN_UPSET, 725), 'the page moved to 240: Run is on screen at 725');
    state = after(state, [DROPPED], IDLE, 'the click was made');
    step(state, scroll(240, MAX.upset), free, 'nothing is wanted');
  });
  it('a slot above the window after a run: scroll up, then click', () => {
    const slot = target('crumbs-slot-2', 160, -180);
    const state = after(IDLE, [wanted(slot, scroll(MAX.insertion, MAX.insertion))], scrolling(slot, 255), 'a slot at doc 255, insertion scrolled to its bottom');
    step(state, scroll(MAX.insertion, MAX.insertion), scrollBy('up', 435), 'the middle is -167: held to 0');
    step(state, scroll(300, MAX.insertion), scrollBy('up', 300), 'part way up: still above');
    step(state, scroll(0, MAX.insertion), click(slot, 255), 'at the top: on screen');
  });
  it('a click on screen already is clicked where it is', () => {
    const run = target('crumbs-run', 195, 619);
    const state = after(IDLE, [wanted(run, scroll(0, MAX.quicksort))], scrolling(run, 619), 'quicksort\'s Run at 619');
    step(state, scroll(0, MAX.quicksort), click(run, 619), 'no scroll needed');
  });
  it('a second click wanted on the way replaces the first', () => {
    let state = after(IDLE, [wanted(RUN_UPSET, scroll(0, MAX.upset))], scrolling(RUN_UPSET, 965), 'Run wanted');
    state = after(state, [wanted(target('crumbs-slot-4', 200, 100), scroll(300, MAX.upset))], scrolling(target('crumbs-slot-4', 200, 100), 400), 'a slot wanted part way');
    step(state, scroll(300, MAX.upset), click(target('crumbs-slot-4', 200, 100), 100), 'the slot is on screen');
  });
});

describe('runnerDifference', () => {
  const runner = (top, bottom) => ({ top, bottom });
  const none = (r, s, why) => {
    const got = runnerDifference(deepFreeze(r), deepFreeze(s));
    assert.equal(got, null, `runnerDifference(${show(r)}, ${show(s)}) should be null because ${why}; got ${show(got)}`);
  };
  const differs = (r, s, why) => {
    const got = runnerDifference(deepFreeze(r), deepFreeze(s));
    assert.equal(typeof got, 'string', `runnerDifference(${show(r)}, ${show(s)}) should be words because ${why}; got ${show(got)}`);
    for (const n of [r.top, r.bottom, s.height]) assert.ok(got.includes(String(n)), `runnerDifference(${show(r)}, ${show(s)}) should name ${n}; got ${show(got)}`);
  };
  it('null with no runner', () => {
    for (const s of [scroll(0, 0), scroll(300, MAX.upset)]) none(null, s, 'no runner on the page');
  });
  it('null when it is in view, with 1px of slack each side', () => {
    none(runner(16, 592), scroll(MAX.insertion, MAX.insertion), 'insertion after Run: 16 to 592 of 844');
    none(runner(0, H), scroll(0, MAX.upset), 'exactly the window');
    none(runner(-1, 843), scroll(0, MAX.upset), '1px above the top is slack');
    none(runner(1, 845), scroll(0, MAX.upset), '1px below the bottom is slack');
    none(runner(-0.5, 400), scroll(0, MAX.upset), 'half a px above');
    none(runner(300, 844.75), scroll(0, MAX.upset), 'three quarters of a px below');
  });
  it('null when it is taller than the window, wherever it is', () => {
    none(runner(-10, 835), scroll(0, MAX.upset), '845px tall');
    none(runner(500, 1400), scroll(0, MAX.upset), '900px tall, below the window');
    none(runner(-2000, -1000), scroll(0, MAX.upset), '1000px tall, far above');
    none(runner(0, 401), scroll(0, 0, 400), '401px in a 400px window');
  });
  it('words when it is out of view', () => {
    differs(runner(-2, 842), scroll(0, MAX.upset), 'exactly the window\'s height, 2px above: not taller, so it must fit');
    differs(runner(2, 846), scroll(0, MAX.upset), 'exactly the window\'s height, 2px below');
    differs(runner(-2, 500), scroll(MAX.upset, MAX.upset), '2px above the top');
    differs(runner(300, 846), scroll(0, MAX.upset), '2px below the bottom');
    differs(runner(895, 1471), scroll(0, MAX.insertion), 'insertion before Run scrolled: entirely below');
    differs(runner(-600, -24), scroll(MAX.insertion, MAX.insertion), 'entirely above');
    differs(runner(100, 402), scroll(0, 0, 400), 'a 400px window, 2px below');
  });
});
