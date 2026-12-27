// cameraWatch.ts (3a.7e): the mouse on a drawing's camera on /crumbs. A drag
// pans it by exactly the pointer's (dx, dy), at any scale; a wheel zooms it by
// exp(-deltaY * 0.0015) about the pointer (not the stage's centre), held to at
// most 3 and at least the smaller of 0.3 and the scale it had. Like a key, a
// drag or a wheel stops following (a wheel even at a limit), and from
// following while a run plays it is guessed until a view seen says which place
// it started from; a click with no drag leaves the camera alone. Wanted views
// are worked out by hand from the contract, or are the measured walk on
// quicksort's stage in Chromium, checked within its rounding (6 significant
// digits). Inputs are frozen; an event that changes nothing returns the same
// object.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze, show } from './crumbsTestKit.mjs';
import {
  FOLLOWING_W, REFITTED, expectCamera, expectSameCamera, guessedAt, movedTo, seenView, view, viewNear,
} from './cameraTestKit.mjs';

const { FOLLOWING, WHEEL_RATE, cameraTransition, pannedBy, wheelShows, zoomedAround } = await import('./cameraWatch.ts');
const after = (state, events, wanted, why, xy, s) => expectCamera(cameraTransition, state, events, wanted, why, xy, s);
const same = (state, event, why) => expectSameCamera(cameraTransition, state, event, why);

const dragged = (dx, dy, shown, playing = false) => ({ type: 'dragged', dx, dy, shown, playing });
const wheeled = (deltaY, point, shown, playing = false) => ({ type: 'wheeled', deltaY, point, shown, playing });
const pt = (x, y) => ({ x, y });

/** fn on frozen inputs is `wanted` within `xy` and `s`. */
function expectView(name, fn, args, wanted, why, xy = 1e-9, s = 1e-12) {
  const got = fn(...args.map(deepFreeze));
  assert.ok(viewNear(got, wanted, xy, s), `${name}(${args.map(show).join(', ')}) should be ${show(wanted)} because ${why}; got ${show(got)}`);
  return got;
}
/** fn on frozen inputs returns its first argument, the very same view. */
function expectSameView(name, fn, args, why) {
  const frozen = args.map(deepFreeze);
  const got = fn(...frozen);
  assert.equal(got, frozen[0], `${name}(${frozen.map(show).join(', ')}) should return the same view object because ${why}; got ${show(got)}${got === frozen[0] ? '' : ' (a different object)'}`);
}
const pan = (args, wanted, why, xy, s) => expectView('pannedBy', pannedBy, args, wanted, why, xy, s);
const zoom = (args, wanted, why, xy, s) => expectView('zoomedAround', zoomedAround, args, wanted, why, xy, s);
/** The view about `p` by `ratio` from `v`, as the contract writes it. */
const about = (v, p, scale) => view(p.x - (p.x - v.x) * (scale / v.scale), p.y - (p.y - v.y) * (scale / v.scale), scale);

describe('WHEEL_RATE', () => {
  it('is 0.0015 per unit of deltaY', () => assert.equal(WHEEL_RATE, 0.0015, `WHEEL_RATE should be 0.0015, as the client zooms by exp(-deltaY * 0.0015); got ${show(WHEEL_RATE)}`));
});

describe('pannedBy: a drag moves the picture by exactly (dx, dy), the scale stays', () => {
  it('no move gives back the same view', () => {
    expectSameView('pannedBy', pannedBy, [view(37.1641, -142.605, 1.25), 0, 0], 'a drag of (0, 0) moves nothing');
    expectSameView('pannedBy', pannedBy, [view(0, 0, 3), 0, 0], 'at the upper limit too');
  });
  it('by (dx, dy) at any scale, on X or Y alone or both', () => {
    pan([view(10, 20, 1), 60, -35], view(70, -15, 1), 'X+60, Y-35');
    pan([view(10, 20, 3), -5, 0], view(5, 20, 3), 'only X, at 3: a drag is not divided by the scale');
    pan([view(10, 20, 0.3), 0, 12], view(10, 32, 0.3), 'only Y, at 0.3');
    pan([view(-1.5, 2.25, 0.2), 0.5, -0.25], view(-1, 2, 0.2), 'fractions, below 0.3');
  });
});

describe('zoomedAround: a wheel zooms by exp(-deltaY * 0.0015) about the pointer', () => {
  const IN = Math.exp(100 * 0.0015);
  it('in by -100 about two points off the centre: each keeps the drawing point under it', () => {
    const a = zoom([view(0, 0, 1), -100, pt(100, 50)], view(100 - 100 * IN, 50 - 50 * IN, IN), 'ratio exp(0.15) about (100, 50)');
    const b = zoom([view(0, 0, 1), -100, pt(500, 350)], view(500 - 500 * IN, 350 - 350 * IN, IN), 'ratio exp(0.15) about (500, 350)');
    assert.ok(Math.abs(a.x - b.x) > 1, `zoomedAround about (100, 50) and (500, 350) should differ, as the anchor is the pointer, not the stage centre; got ${show(a)} and ${show(b)}`);
    for (const [got, p] of [[a, pt(100, 50)], [b, pt(500, 350)]]) {
      const before = [(p.x - 0) / 1, (p.y - 0) / 1];
      const kept = [(p.x - got.x) / got.scale, (p.y - got.y) / got.scale];
      assert.ok(Math.abs(kept[0] - before[0]) < 1e-9 && Math.abs(kept[1] - before[1]) < 1e-9, `zoomedAround(view(0, 0, 1), -100, ${show(p)}) should keep drawing point ${show(before)} under the pointer; it is ${show(kept)} after (got ${show(got)})`);
    }
  });
  it('out by +100 from a moved view, about a point', () => {
    const scale = 2 * Math.exp(-100 * 0.0015);
    zoom([view(-40, 30, 2), 100, pt(200, 80)], about(view(-40, 30, 2), pt(200, 80), scale), 'ratio exp(-0.15) about (200, 80)');
  });
  it('held to 3 at most, and to 0.3 at least', () => {
    zoom([view(0, 0, 2), -1000, pt(100, 50)], view(100 - 100 * 1.5, 50 - 50 * 1.5, 3), '2 * exp(1.5) is over 3; the ratio is 3/2');
    zoom([view(0, 0, 1), 1000, pt(100, 50)], view(100 - 100 * 0.3, 50 - 50 * 0.3, 0.3), 'exp(-1.5) is under 0.3; the ratio is 0.3');
  });
  it('nothing changes with no wheel or at a limit: the same view back', () => {
    expectSameView('zoomedAround', zoomedAround, [view(5, 6, 1.25), 0, pt(100, 50)], 'deltaY 0 multiplies by 1');
    expectSameView('zoomedAround', zoomedAround, [view(5, 6, 3), -120, pt(100, 50)], 'already at 3, zooming in');
    expectSameView('zoomedAround', zoomedAround, [view(5, 6, 0.3), 120, pt(100, 50)], 'already at 0.3, zooming out');
  });
  it('below 0.3 (a fit that small) out is held at the scale it had, and in still zooms', () => {
    expectSameView('zoomedAround', zoomedAround, [view(10, 20, 0.2), 100, pt(100, 50)], 'the least is the smaller of 0.3 and 0.2');
    const scale = 0.2 * IN;
    zoom([view(10, 20, 0.2), -100, pt(100, 50)], about(view(10, 20, 0.2), pt(100, 50), scale), '0.2 * exp(0.15) is within the limits');
  });
});

describe('the measured walk on quicksort before a run (stage at 65.984375, 290.671875)', () => {
  const STAGE = pt(65.984375, 290.671875);
  const at = (x, y) => pt(x - STAGE.x, y - STAGE.y);
  it('drag (+60, -35), drag (-333, +25), wheel -120, wheel +200', () => {
    pan([view(37.1641, -142.605, 1.25), 60, -35], view(97.1641, -177.605, 1.25), 'measured in Chromium', 1e-4, 0);
    pan([view(97.1641, -177.605, 1.25), -333, 25], view(-235.836, -152.605, 1.25), 'measured in Chromium', 0.01, 0);
    zoom([view(-235.836, -152.605, 1.25), -120, at(359, 377)], view(-340.135, -199.727, 1.49652), 'measured in Chromium, about the pointer at (359, 377)', 0.01, 1e-4);
    zoom([view(-340.135, -199.727, 1.49652), 200, at(409, 407)], view(-163.075, -117.811, 1.10865), 'measured in Chromium, about the pointer at (409, 407)', 0.01, 1e-4);
  });
});

describe('cameraTransition: a drag', () => {
  const S = view(37.1641, -142.605, 1.25);
  it('a click with no drag leaves the camera as it was', () => {
    same(FOLLOWING, dragged(0, 0, S), 'a plain click on a drawing does not stop following');
    same(FOLLOWING, dragged(0, 0, S, true), 'nor while a run plays');
    same(movedTo(S), dragged(0, 0, S), 'a moved camera stays where it is');
    same(guessedAt(S, view(0, 0, 1)), dragged(0, 0, S, true), 'a guessed camera stays guessed');
  });
  it('from following, idle: moved by the drag from the view shown', () => {
    assert.deepEqual(FOLLOWING, FOLLOWING_W, `FOLLOWING should be ${show(FOLLOWING_W)}; got ${show(FOLLOWING)}`);
    after(FOLLOWING, [dragged(60, -35, S)], movedTo(view(97.1641, -177.605, 1.25)), 'the drag stops following');
  });
  it('from following while a run plays: guessed from the view shown, until a view seen settles it', () => {
    const V = view(97.1641, -177.605, 1.25);
    const g = guessedAt(V, S);
    after(FOLLOWING, [dragged(60, -35, S, true)], g, 'the run may have gone a step on');
    after(FOLLOWING, [dragged(60, -35, S, true), seenView(V, false)], movedTo(V), 'the page shows the guessed view');
    after(FOLLOWING, [dragged(60, -35, S, true), seenView(S, true)], g, 'the page still shows where the drag started');
    after(FOLLOWING, [dragged(60, -35, S, true), seenView(view(80, -150, 1.4), true)], movedTo(view(80, -150, 1.4)), 'the run went a step on first, so the drag started there');
    after(FOLLOWING, [dragged(60, -35, S, true), seenView(view(80, -150, 1.4), false)], g, 'with no step gone another view is just wrong');
  });
  it('from moved: pans the view kept, not the one shown', () => {
    after(movedTo(view(10, 20, 2)), [dragged(-5, 7, S)], movedTo(view(5, 27, 2)), 'the camera keeps its own view');
  });
  it('from guessed: pans the guessed view and keeps where it started', () => {
    after(guessedAt(view(10, 20, 2), S), [dragged(-5, 7, S, true)], guessedAt(view(5, 27, 2), S), 'from stays the place the first move started from');
  });
  it('a refit after a drag follows again', () => {
    after(FOLLOWING, [dragged(60, -35, S), REFITTED], FOLLOWING_W, 'Run, a swap or 0 places it again');
    after(FOLLOWING, [dragged(60, -35, S, true), REFITTED], FOLLOWING_W, 'also from guessed');
  });
});

describe('cameraTransition: a wheel', () => {
  const S = view(-235.836, -152.605, 1.25);
  const P = pt(359 - 65.984375, 377 - 290.671875);
  const Z = view(-340.135, -199.727, 1.49652);
  it('from following, idle: moved by the wheel about the pointer', () => {
    after(FOLLOWING, [wheeled(-120, P, S)], movedTo(Z), 'measured in Chromium', 0.01, 1e-4);
  });
  it('from following at a limit: moved all the same, to the view shown', () => {
    const TOP = view(-496.586, -493.452, 3);
    after(FOLLOWING, [wheeled(-120, P, TOP)], movedTo(TOP), 'the client stops following on a wheel even at 3');
    after(FOLLOWING, [wheeled(120, P, view(326.914, 47.8548, 0.3))], movedTo(view(326.914, 47.8548, 0.3)), 'and even at 0.3');
  });
  it('from following while a run plays: guessed from the view shown', () => {
    after(FOLLOWING, [wheeled(-120, P, S, true)], guessedAt(Z, S), 'the run may have gone a step on', 0.01, 1e-4);
    after(FOLLOWING, [wheeled(-120, P, S, true), seenView(Z, false)], movedTo(Z), 'the page shows the guessed view', 0.01, 1e-4);
  });
  it('from moved: zooms the view kept about the pointer', () => {
    const from = view(0, 0, 1);
    after(movedTo(from), [wheeled(-100, pt(100, 50), S)], movedTo(about(from, pt(100, 50), Math.exp(0.15))), 'the camera keeps its own view');
    same(movedTo(view(5, 6, 3)), wheeled(-100, pt(100, 50), S), 'already at 3, nothing changes');
    same(movedTo(view(5, 6, 0.3)), wheeled(100, pt(100, 50), S), 'already at 0.3, nothing changes');
  });
  it('from guessed: zooms the guessed view and keeps where it started', () => {
    const from = view(0, 0, 1);
    after(guessedAt(from, S), [wheeled(-100, pt(100, 50), S, true)], guessedAt(about(from, pt(100, 50), Math.exp(0.15)), S), 'from stays put');
    same(guessedAt(view(5, 6, 3), S), wheeled(-100, pt(100, 50), S, true), 'already at 3, nothing changes');
  });
  it('drags and wheels in turn, then a refit follows again', () => {
    const got = after(FOLLOWING, [dragged(60, -35, view(37.1641, -142.605, 1.25)), dragged(-333, 25, S), wheeled(-120, P, S)], movedTo(Z), 'the walk so far, from the views the camera kept', 0.01, 1e-4);
    after(got, [wheeled(200, pt(409 - 65.984375, 407 - 290.671875), Z), REFITTED], FOLLOWING_W, 'a refit places it again');
  });
});

describe('wheelShows: whether a turn would zoom a drawing', () => {
  const cases = [
    [null, -60, false, 'a drawing with no view shows nothing'],
    [view(5, 5, 1), -60, true, 'it can grow'],
    [view(5, 5, 1), 60, true, 'it can shrink'],
    [view(5, 5, 3), -60, false, 'at 3 it cannot grow'],
    [view(5, 5, 2.9998), -60, false, 'a hair under 3 the change is too small to see'],
    [view(5, 5, 3), 60, true, 'at 3 it can shrink'],
    [view(5, 5, 0.3), 60, false, 'at 0.3 it cannot shrink'],
    [view(5, 5, 0.2), 60, false, 'a fit under 0.3 cannot shrink either'],
    [view(5, 5, 0.3), -60, true, 'at 0.3 it can grow'],
  ];
  for (const [shown, deltaY, wanted, why] of cases) {
    it(`${show(shown)}, deltaY ${deltaY}: ${wanted}`, () => assert.equal(wheelShows(deepFreeze(shown), deltaY), wanted, why));
  }
});
