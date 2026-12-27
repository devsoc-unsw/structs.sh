// cameraWatch.ts (3a.7c): where a drawing's camera must be on /crumbs. A
// drawing follows the run until a zoom or pan key moves it; then it must show
// exactly the view the keys made, worked out by movedBy (pans by 40px, zooms by
// 1.2 about the stage's centre, held to at most 3 and at least the smaller of
// 0.3 and the scale it had). A key from following in a state where the run went
// a step on is guessed until the page shows which place it went from.
// cameraDifference says how the page differs. Wanted views are worked out by
// hand from the contract, on a 600x400 stage, or are the measured walk on
// quicksort's stage (836.8282x216), checked within its rounding (6 significant
// digits). The words of a difference are not pinned, only that they name the
// views by their X. Inputs are frozen; an event that changes nothing returns
// the same object.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze, show } from './crumbsTestKit.mjs';
import {
  FOLLOWING_W, REFITTED, SIZE, WALK_SIZE, expectCamera, expectSameCamera, guessedAt, keyed, movedTo, runCamera, seenView, view, viewNear,
} from './cameraTestKit.mjs';

const { FOLLOWING, cameraDifference, cameraTransition, movedBy, sameView, viewToLeave } = await import('./cameraWatch.ts');
const after = (state, events, wanted, why, xy, s) => expectCamera(cameraTransition, state, events, wanted, why, xy, s);
const same = (state, event, why) => expectSameCamera(cameraTransition, state, event, why);

/** movedBy on frozen inputs is `wanted` within `xy` and `s`. */
function expectMoved(from, key, size, wanted, why, xy = 1e-6, s = 1e-6) {
  const got = movedBy(deepFreeze(from), key, deepFreeze(size));
  assert.ok(viewNear(got, wanted, xy, s), `movedBy(${show(from)}, ${key}, ${show(size)}) should be ${show(wanted)} because ${why}; got ${show(got)}`);
}

describe('FOLLOWING', () => {
  it('is the following status', () => assert.deepEqual(FOLLOWING, FOLLOWING_W, `FOLLOWING should be ${show(FOLLOWING_W)}; got ${show(FOLLOWING)}`));
});

describe('movedBy: the pan keys move by 40px, the scale stays', () => {
  const START = view(37.1641, -142.605, 1.25);
  const cases = [
    ['up', view(37.1641, -102.605, 1.25), 'w moves the picture down: Y+40'],
    ['down', view(37.1641, -182.605, 1.25), 's moves it up: Y-40'],
    ['left', view(77.1641, -142.605, 1.25), 'a moves it right: X+40'],
    ['right', view(-2.8359, -142.605, 1.25), 'd moves it left: X-40'],
  ];
  for (const [key, wanted, why] of cases) it(key, () => expectMoved(START, key, WALK_SIZE, wanted, why, 1e-9, 0));
  it('the same at any scale and on any stage', () => {
    expectMoved(view(0, 0, 3), 'up', SIZE, view(0, 40, 3), 'at the upper limit', 1e-9, 0);
    expectMoved(view(-5, 7, 0.3), 'right', SIZE, view(-45, 7, 0.3), 'at the lower limit', 1e-9, 0);
  });
});

describe('movedBy: a zoom about the stage centre', () => {
  it('by 1.2 in and 1/1.2 out, X and Y kept about the centre (W/2, H/2)', () => {
    expectMoved(view(0, 0, 1), 'zoomIn', SIZE, view(300 - 300 * 1.2, 200 - 200 * 1.2, 1.2), 'ratio 1.2 about (300, 200)');
    expectMoved(view(0, 0, 1.2), 'zoomOut', SIZE, view(300 - 300 / 1.2, 200 - 200 / 1.2, 1), 'ratio 1/1.2 about (300, 200)');
    expectMoved(view(300, 200, 2), 'zoomIn', SIZE, view(300, 200, 2.4), 'a picture placed at the centre stays there');
  });
  it('held to 3 at most: the last step in is short of 1.2', () => {
    expectMoved(view(0, 0, 2.8), 'zoomIn', SIZE, view(300 - 300 * (3 / 2.8), 200 - 200 * (3 / 2.8), 3), '2.8 * 1.2 is over 3; the ratio is 3/2.8');
  });
  it('held to 0.3 at least: the last step out is short of 1/1.2', () => {
    expectMoved(view(0, 0, 0.33), 'zoomOut', SIZE, view(300 - 300 * (0.3 / 0.33), 200 - 200 * (0.3 / 0.33), 0.3), '0.33 / 1.2 is under 0.3; the ratio is 0.3/0.33');
  });
  it('at a limit nothing changes', () => {
    expectMoved(view(-496.586, -493.452, 3), 'zoomIn', WALK_SIZE, view(-496.586, -493.452, 3), 'already at 3');
    expectMoved(view(326.914, 47.8548, 0.3), 'zoomOut', WALK_SIZE, view(326.914, 47.8548, 0.3), 'already at 0.3');
  });
  it('below 0.3 (a fit that small) out is held at the scale it had, and in still zooms', () => {
    expectMoved(view(10, 20, 0.2), 'zoomOut', SIZE, view(10, 20, 0.2), 'the least is the smaller of 0.3 and 0.2');
    expectMoved(view(0, 0, 0.2), 'zoomIn', SIZE, view(300 - 300 * 1.2, 200 - 200 * 1.2, 0.24), '0.2 * 1.2 is within the limits');
  });
  it('every step of the measured walk on quicksort before a run', () => {
    const IN = [
      [view(37.1641, -142.605, 1.25), view(-39.0859, -192.726, 1.5)],
      [view(-39.0859, -192.726, 1.5), view(-130.586, -252.871, 1.8)],
      [view(-130.586, -252.871, 1.8), view(-240.386, -325.045, 2.16)],
      [view(-240.386, -325.045, 2.16), view(-372.146, -411.654, 2.592)],
      [view(-372.146, -411.654, 2.592), view(-496.586, -493.452, 3)],
      [view(-496.586, -493.452, 3), view(-496.586, -493.452, 3)],
    ];
    const OUT = [
      [view(-496.586, -493.452, 3), view(-344.086, -393.21, 2.5)],
      [view(-344.086, -393.21, 2.5), view(-217.003, -309.675, 2.08333)],
      [view(-217.003, -309.675, 2.08333), view(-111.1, -240.062, 1.73611)],
      [view(315.791, 40.5432, 0.33647), view(326.914, 47.8548, 0.3)],
      [view(326.914, 47.8548, 0.3), view(326.914, 47.8548, 0.3)],
    ];
    for (const [from, wanted] of IN) expectMoved(from, 'zoomIn', WALK_SIZE, wanted, 'measured in Chromium', 0.01, 1e-4);
    for (const [from, wanted] of OUT) expectMoved(from, 'zoomOut', WALK_SIZE, wanted, 'measured in Chromium', 0.01, 1e-4);
  });
});

describe('sameView: X and Y within 0.05, the scale within 0.0005', () => {
  const A = view(37.1641, -142.605, 1.25);
  const cases = [
    [view(37.1641, -142.605, 1.25), true, 'equal'],
    [view(37.2041, -142.605, 1.25), true, 'X 0.04 off'], [view(37.2241, -142.605, 1.25), false, 'X 0.06 off'],
    [view(37.1641, -142.645, 1.25), true, 'Y 0.04 off'], [view(37.1641, -142.545, 1.25), false, 'Y 0.06 off'],
    [view(37.1641, -142.605, 1.2504), true, 'scale 0.0004 off'], [view(37.1641, -142.605, 1.2494), false, 'scale 0.0006 off'],
  ];
  for (const [b, wanted, why] of cases) {
    it(why, () => {
      assert.equal(sameView(deepFreeze(A), deepFreeze(b)), wanted, `sameView(${show(A)}, ${show(b)}) should be ${wanted}: ${why}`);
      assert.equal(sameView(deepFreeze(b), deepFreeze(A)), wanted, `sameView(${show(b)}, ${show(A)}) should be ${wanted} either way round: ${why}`);
    });
  }
});

describe('cameraTransition: every status with every event', () => {
  const SHOWN = view(10, 20, 1);
  const V1 = view(-50, 30, 1.5);
  const F2 = view(5, -55, 2);
  const V2 = view(5, -15, 2);
  const ELSE = view(123, 45, 1.25);
  const STATES = { following: FOLLOWING_W, moved: movedTo(V1), guessed: guessedAt(V2, F2) };
  const k = (key, stepped = false) => keyed(key, SHOWN, SIZE, stepped);
  const EVENTS = {
    refitted: REFITTED, fit: k('fit'), fitStepped: k('fit', true),
    up: k('up'), upStepped: k('up', true), down: k('down'), left: k('left'), right: k('right'),
    zoomIn: k('zoomIn'), zoomInStepped: k('zoomIn', true), zoomOut: k('zoomOut'),
    seenNull: seenView(null), seenV1: seenView(V1), seenV2: seenView(V2), seenF2: seenView(F2), seenElse: seenView(ELSE),
  };
  // By hand: a zoom in on 600x400 is X' = 300 - (300 - X) * 1.2, Y' = 200 - (200 - Y) * 1.2.
  const fromShown = {
    up: view(10, 60, 1), down: view(10, -20, 1), left: view(50, 20, 1), right: view(-30, 20, 1),
    zoomIn: view(-48, -16, 1.2), zoomOut: view(300 - 290 / 1.2, 200 - 180 / 1.2, 1 / 1.2),
  };
  const fromV1 = {
    up: view(-50, 70, 1.5), down: view(-50, -10, 1.5), left: view(-10, 30, 1.5), right: view(-90, 30, 1.5),
    zoomIn: view(-120, -4, 1.8), zoomOut: view(300 - 350 * (1.25 / 1.5), 200 - 170 * (1.25 / 1.5), 1.25),
  };
  const fromV2 = {
    up: view(5, 25, 2), down: view(5, -55, 2), left: view(45, -15, 2), right: view(-35, -15, 2),
    zoomIn: view(-54, -58, 2.4), zoomOut: view(300 - 295 / 1.2, 200 - 215 / 1.2, 2 / 1.2),
  };
  /** The changes; every pair not listed is the same object. */
  const CHANGES = {
    following: {
      up: movedTo(fromShown.up), down: movedTo(fromShown.down), left: movedTo(fromShown.left), right: movedTo(fromShown.right),
      zoomIn: movedTo(fromShown.zoomIn), zoomOut: movedTo(fromShown.zoomOut),
      upStepped: guessedAt(fromShown.up, SHOWN), zoomInStepped: guessedAt(fromShown.zoomIn, SHOWN),
    },
    moved: {
      refitted: FOLLOWING_W, fit: FOLLOWING_W, fitStepped: FOLLOWING_W,
      up: movedTo(fromV1.up), upStepped: movedTo(fromV1.up), down: movedTo(fromV1.down), left: movedTo(fromV1.left), right: movedTo(fromV1.right),
      zoomIn: movedTo(fromV1.zoomIn), zoomInStepped: movedTo(fromV1.zoomIn), zoomOut: movedTo(fromV1.zoomOut),
    },
    guessed: {
      refitted: FOLLOWING_W, fit: FOLLOWING_W, fitStepped: FOLLOWING_W,
      up: guessedAt(fromV2.up, F2), upStepped: guessedAt(fromV2.up, F2), down: guessedAt(fromV2.down, F2),
      left: guessedAt(fromV2.left, F2), right: guessedAt(fromV2.right, F2),
      zoomIn: guessedAt(fromV2.zoomIn, F2), zoomInStepped: guessedAt(fromV2.zoomIn, F2), zoomOut: guessedAt(fromV2.zoomOut, F2),
      seenV2: movedTo(V2), seenV1: movedTo(V1), seenElse: movedTo(ELSE),
    },
  };
  for (const [name, state] of Object.entries(STATES)) {
    it(`in ${name}`, () => {
      for (const [eventName, event] of Object.entries(EVENTS)) {
        const wanted = CHANGES[name][eventName];
        if (wanted === undefined) same(state, event, `${eventName} changes nothing in ${name}`);
        else after(state, [event], wanted, `${eventName} in ${name} is in the contract (a moved or guessed watch goes on from its own view, never from shown)`);
      }
    });
  }
});

describe('cameraTransition: the zoom limits', () => {
  const TOP = view(-496.586, -493.452, 3);
  const LOW = view(326.914, 47.8548, 0.3);
  it('a zoom at a limit from moved: the same object', () => {
    same(movedTo(TOP), keyed('zoomIn', view(0, 0, 1), WALK_SIZE), 'in at 3 changes nothing');
    same(movedTo(LOW), keyed('zoomOut', view(0, 0, 1), WALK_SIZE), 'out at 0.3 changes nothing');
    same(movedTo(view(10, 20, 0.2)), keyed('zoomOut', view(0, 0, 1), SIZE), 'out below 0.3 is held at the scale it had');
  });
  it('a zoom at a limit from guessed: the same object too (nothing changes)', () => {
    same(guessedAt(TOP, view(-496.586, -533.452, 3)), keyed('zoomIn', view(0, 0, 1), WALK_SIZE, true), 'in at 3');
    same(guessedAt(LOW, view(326.914, 7.8548, 0.3)), keyed('zoomOut', view(0, 0, 1), WALK_SIZE), 'out at 0.3');
  });
  it('from following a key at a limit still moves it (the client stops following)', () => {
    after(FOLLOWING_W, [keyed('zoomIn', TOP, WALK_SIZE)], movedTo(TOP), 'in at 3 from where it was shown');
    after(FOLLOWING_W, [keyed('zoomOut', LOW, WALK_SIZE)], movedTo(LOW), 'out at 0.3 from where it was shown');
    after(FOLLOWING_W, [keyed('zoomIn', TOP, WALK_SIZE, true)], guessedAt(TOP, TOP), 'and guessed when the run went a step on');
  });
  it('the next step in past the limit lands on 3 exactly, out on 0.3', () => {
    after(movedTo(view(0, 0, 2.8)), [keyed('zoomIn', view(9, 9, 1), SIZE)], movedTo(view(300 - 300 * (3 / 2.8), 200 - 200 * (3 / 2.8), 3)), '2.8 * 1.2 is held to 3');
    after(movedTo(view(0, 0, 0.33)), [keyed('zoomOut', view(9, 9, 1), SIZE)], movedTo(view(300 - 300 * (0.3 / 0.33), 200 - 200 * (0.3 / 0.33), 0.3)), '0.33 / 1.2 is held to 0.3');
  });
});

describe('cameraTransition: the measured walks', () => {
  it('quicksort before a run: = five times to 3, once more the same; - twelve times to 0.33647, then 0.3, then the same', () => {
    const stale = view(0, 0, 1);
    const zoom = (state, key) => cameraTransition(deepFreeze(state), deepFreeze(keyed(key, stale, WALK_SIZE)));
    let state = runCamera(cameraTransition, FOLLOWING_W, [keyed('zoomIn', view(37.1641, -142.605, 1.25), WALK_SIZE)]);
    const near = (wanted, why) => assert.ok(state.status === 'moved' && viewNear(state.view, wanted, 0.01, 1e-4), `${why}: should be moved to ${show(wanted)}; got ${show(state)}`);
    near(view(-39.0859, -192.726, 1.5), 'the first = from following goes from where it was shown');
    for (const wanted of [view(-130.586, -252.871, 1.8), view(-240.386, -325.045, 2.16), view(-372.146, -411.654, 2.592), view(-496.586, -493.452, 3)]) {
      state = zoom(state, 'zoomIn');
      near(wanted, '= from moved goes on from its own view');
    }
    assert.equal(zoom(state, 'zoomIn'), state, `= at 3 should give back the same object; got ${show(zoom(state, 'zoomIn'))}`);
    const OUT = { 1: view(-344.086, -393.21, 2.5), 2: view(-217.003, -309.675, 2.08333), 3: view(-111.1, -240.062, 1.73611), 12: view(315.791, 40.5432, 0.33647), 13: view(326.914, 47.8548, 0.3) };
    for (let n = 1; n <= 13; n += 1) {
      state = zoom(state, 'zoomOut');
      if (OUT[n]) near(OUT[n], `- number ${n}`);
    }
    assert.equal(zoom(state, 'zoomOut'), state, `- at 0.3 should give back the same object; got ${show(zoom(state, 'zoomOut'))}`);
  });
  it('a moved drawing stays through every step: no seen view moves the watch', () => {
    const state = movedTo(view(-39.0859, -192.726, 1.5));
    for (const seen of [view(-39.0859, -192.726, 1.5), view(37.1641, -142.605, 1.25), view(0, -105.016, 0.9), null]) {
      same(state, seenView(seen), `the page showing ${show(seen)} is for cameraDifference, not the watch`);
    }
  });
  it('Run, a swap, a new page (refitted) or 0 bring it back to following', () => {
    const state = movedTo(view(-39.0859, -192.726, 1.5));
    after(state, [REFITTED], FOLLOWING_W, 'refitted');
    after(state, [keyed('fit', view(1, 2, 3), WALK_SIZE)], FOLLOWING_W, '0 on the drawing');
    same(FOLLOWING_W, REFITTED, 'already following');
  });
  it('insertion, step 3: a key while the second drawing goes from Y -64.25 to -105.016', () => {
    // X and the scale are not given; 52 and 1.25 stand in for them.
    const before = view(52, -64.25, 1.25);
    const stepped = view(52, -105.016, 1.25);
    const guess = after(FOLLOWING_W, [keyed('up', before, WALK_SIZE, true)], guessedAt(view(52, -24.25, 1.25), before), 'w from following after a step: guessed from where the state before showed it');
    same(guess, seenView(null), 'no view yet');
    same(guess, seenView(before), 'the page still shows the place before: nothing moved yet');
    after(guess, [seenView(view(52, -24.25, 1.25))], movedTo(view(52, -24.25, 1.25)), 'the key went from the place before');
    after(guess, [seenView(view(52, -65.016, 1.25))], movedTo(view(52, -65.016, 1.25)), 'it followed the step first, then w: moved with that seen view');
    same(guess, seenView(view(52, -65.016, 1.25), false), 'no step has gone: another place is just wrong');
    after(guess, [seenView(view(52, -24.25, 1.25), false)], movedTo(view(52, -24.25, 1.25)), 'the key went from the place before, no step needed');
    const twice = after(guess, [keyed('up', stepped, WALK_SIZE)], guessedAt(view(52, 15.75, 1.25), before), 'a second w goes on from the guessed view, keeping from');
    after(twice, [seenView(view(52, -25.016, 1.25))], movedTo(view(52, -25.016, 1.25)), 'it followed the step first, then w twice');
  });
  it('a seen view within sameView of the guess or of from counts as it', () => {
    const guess = guessedAt(view(52, -24.25, 1.25), view(52, -64.25, 1.25));
    same(guess, seenView(view(52.01, -64.26, 1.2501)), 'the place before, within rounding');
    after(guess, [seenView(view(52.01, -24.24, 1.2501))], movedTo(view(52, -24.25, 1.25)), 'the guess, within rounding: moved with the watch\'s own view');
  });
});

describe('cameraDifference: right', () => {
  it('following with any view', () => {
    for (const seen of [view(37.1641, -142.605, 1.25), view(-500, 40, 3), view(0, 0, 0.2)]) {
      assert.equal(cameraDifference(deepFreeze(FOLLOWING_W), deepFreeze(seen)), null, `following with ${show(seen)}: the client places it`);
    }
  });
  it('moved and the page shows the same view, within sameView', () => {
    const v = view(-39.0859, -192.726, 1.5);
    for (const seen of [v, view(-39.05, -192.76, 1.5004)]) {
      assert.equal(cameraDifference(deepFreeze(movedTo(v)), deepFreeze(seen)), null, `moved to ${show(v)} with ${show(seen)}: the same view`);
    }
  });
});

describe('cameraDifference: each way a page can be wrong', () => {
  const W = view(-39.0859, -192.726, 1.5);
  /** Words that name the views by their X (39 and 37 here, however rounded). */
  const differs = (watch, seen, why, ...named) => {
    const got = cameraDifference(deepFreeze(watch), deepFreeze(seen));
    assert.equal(typeof got, 'string', `cameraDifference(${show(watch)}, ${show(seen)}) should be words because ${why}; got ${show(got)}`);
    assert.ok(got.length > 0, `cameraDifference(${show(watch)}, ${show(seen)}): the words are not empty`);
    for (const name of named) assert.ok(got.includes(name), `cameraDifference(${show(watch)}, ${show(seen)}) should name ${name}; got ${show(got)}`);
  };
  it('following, but the svg has no camera style', () => differs(FOLLOWING_W, null, 'no view is always a difference'));
  it('moved, but the svg has no camera style', () => differs(movedTo(W), null, 'no view is always a difference', '39'));
  it('moved, but X is off', () => differs(movedTo(W), view(37.1641, -192.726, 1.5), 'X differs by 76', '39', '37'));
  it('moved, but X is off by just over 0.05', () => differs(movedTo(W), view(-39.0259, -192.726, 1.5), 'X differs by 0.06', '39'));
  it('moved, but Y is off', () => differs(movedTo(W), view(-39.0859, -192.666, 1.5), 'Y differs by 0.06', '39'));
  it('moved, but the scale is off', () => differs(movedTo(W), view(-39.0859, -192.726, 1.5006), 'the scale differs by 0.0006', '39'));
  it('moved, but the page followed the run (it fitted itself)', () => differs(movedTo(W), view(37.1641, -142.605, 1.25), 'a moved drawing stays exactly there', '39', '37'));
  it('guessed: a difference until it was seen to be one or the other', () => {
    const from = view(37.1641, -142.605, 1.25);
    differs(guessedAt(W, from), W, 'guessed is always a difference', '39');
    differs(guessedAt(W, from), from, 'guessed is always a difference', '37');
    differs(guessedAt(W, from), null, 'no view');
  });
});

describe('viewToLeave: the view a refit must take a drawing away from', () => {
  const at = view(-39.0859, -192.726, 1.5);
  const cases = [
    ['a following drawing: none', FOLLOWING_W, at, null],
    ['a moved one: where the keys left it', movedTo(at), view(37.1641, -142.605, 1.25), at],
    ['a moved one never seen placed: where the keys left it', movedTo(at), null, at],
    ['a guessed one: where the keys left it', guessedAt(at, view(1, 2, 1)), view(1, 2, 1), at],
    ['moved there and back: none, a refit may place it there again', movedTo(at), view(-39.05, -192.7, 1.5), null],
    ['1px off where it was placed: where the keys left it', movedTo(at), view(-40.0859, -192.726, 1.5), at],
  ];
  for (const [name, watch, fitted, wanted] of cases) {
    it(name, () => {
      assert.deepEqual(viewToLeave(deepFreeze(watch), deepFreeze(fitted)), wanted);
    });
  }
});
