// playbackWatch.ts: the playback toolbar as the player uses it (3a.5). The
// watch is idle (no run on the stages), paused (exact when at the very start of
// its step), playing (the last place seen), complete (at the end) or landing
// (an action was taken and the toolbar does not show yet where it must land).
// An action lands once the toolbar's label, step and slider are within what it
// allows. What a landing holds inside is the module's own business, so each
// action is checked by what the toolbar may and may not show after it. Places
// are written out by hand; inputs are frozen, and an event that changes
// nothing must return the same object.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze, seededRandom, show } from './crumbsTestKit.mjs';
import {
  CLEARED, EVERY_ACTION, IDLE, LOADED, OF, acted, complete, idleShows, paused, place, playing, seenEvent, shows, slide, transitionChecks,
} from './playbackTestKit.mjs';

const { leftInPlace, playbackTransition } = await import('./playbackWatch.ts');
const { run, same, after } = transitionChecks('playbackTransition', playbackTransition);

const P5 = paused(5, 40, true); // at the very start of step 5
const P5MID = paused(5, 42, false); // part way into step 5
const P0 = paused(0, 0, true);
const P11 = paused(11, 95, true); // at the start of the last step before the end
const PL5 = playing(place(5, 40));
const PL11 = playing(place(11, 95));
const PLNULL = playing(null);
const C = complete();
const seen = (label, step, slider, of) => seenEvent(shows(label, step, slider, of));

/** [why, start, action, what the toolbar then shows, the watch once landed] */
const LANDS = [
  // From paused at the very start of step 5 (slider 40).
  ['Play from paused goes on from there', P5, acted('toggle'), seen('Pause', 5, 41), playing(place(5, 41))],
  ['Play from paused may have moved on by the time it is seen', P5, acted('toggle'), seen('Pause', 6, 50), playing(place(6, 50))],
  ['Next with one stage pauses at the next step, at its start', P5, acted('next'), seen('Play', 6, 45), paused(6, 45, true)],
  ['Next with two stages jumps to the next step', P5, acted('next', 'two'), seen('Play', 6, 45), paused(6, 45, true)],
  ['Previous from the start of a step goes to the one before', P5, acted('back'), seen('Play', 4, 35), paused(4, 35, true)],
  ['Previous may show the same slider in a long run, where two steps share a tenth', P5, acted('back'), seen('Play', 4, 40), paused(4, 40, true)],
  ['Previous with two stages may jump three steps back', P5, acted('back', 'two'), seen('Play', 2, 20), paused(2, 20, true)],
  ['Previous with two stages may go just one step back', P5, acted('back', 'two'), seen('Play', 4, 35), paused(4, 35, true)],
  ['Back to the start is step 0, slider 0', P5, acted('start'), seen('Play', 0, 0), paused(0, 0, true)],
  ['Skip to the end is complete', P5, acted('end'), seen('Replay', OF, 100), C],
  ['a slider click pauses where it was clicked, not at a step start', P5, slide(60, 64), seen('Play', 7, 62), paused(7, 62, false)],
  ['a slide to the end shown at the end is complete', P5, slide(99.6, 100), seen('Replay', OF, 100), C],
  ['a slide to 99.8 shows the step before the end, paused', P5, slide(99.6, 100), seen('Play', 11, 99.8), paused(11, 99.8, false)],
  ['a slide to exactly the end completes the run', P5, slide(100, 100), seen('Replay', OF, 100), C],
  ['a slide to 0 is not exact, though it is a step start', P5, slide(0, 0.5), seen('Play', 0, 0), paused(0, 0, false)],
  ['a slide with two stages is the same', P5, slide(60, 64, 'two'), seen('Play', 7, 62), paused(7, 62, false)],
  // From part way into step 5 (slider 42).
  ['Previous from the middle of a step goes to its start, still that step', P5MID, acted('back'), seen('Play', 5, 40), paused(5, 40, true)],
  ['Previous just past the start of a step may show the same slider', P5MID, acted('back'), seen('Play', 5, P5MID.place.slider), paused(5, P5MID.place.slider, true)],
  ['Previous less than 25ms into a step goes to the one before', P5MID, acted('back'), seen('Play', 4, 36), paused(4, 36, true)],
  ['Previous from the middle with two stages may go three steps back', P5MID, acted('back', 'two'), seen('Play', 2, 25), paused(2, 25, true)],
  ['Next from the middle of a step pauses at the next one', P5MID, acted('next'), seen('Play', 6, 45), paused(6, 45, true)],
  // At 0 and at the end.
  ['Previous at 0 stays at 0', P0, acted('back'), seen('Play', 0, 0), P0],
  ['Previous at 0 with two stages stays at 0', P0, acted('back', 'two'), seen('Play', 0, 0), P0],
  ['Previous part way into step 0 goes to 0', paused(0, 0.4, false), acted('back'), seen('Play', 0, 0), P0],
  ['Next into the last step is complete', P11, acted('next'), seen('Replay', OF, 100), C],
  ['Next into the last step with two stages is complete', P11, acted('next', 'two'), seen('Replay', OF, 100), C],
  ['Next into the last of 58 steps is complete', paused(57, 99, true, 58), acted('next'), seen('Replay', 58, 100, 58), complete(58)],
  // From complete.
  ['Replay plays from the start', C, acted('toggle'), seen('Pause', 0, 0.5), playing(place(0, 0.5))],
  ['Replay may have moved on by the time it is seen', C, acted('toggle'), seen('Pause', 3, 20), playing(place(3, 20))],
  ['Previous from the end goes to the step before it', C, acted('back'), seen('Play', 11, 95), paused(11, 95, true)],
  ['Previous from the end with two stages may go three steps back', C, acted('back', 'two'), seen('Play', 9, 80), paused(9, 80, true)],
  ['Back to the start from the end', C, acted('start'), seen('Play', 0, 0), P0],
  ['Skip to the end at the end is still complete', C, acted('end'), seen('Replay', OF, 100), C],
  ['a slider click from the end pauses there', C, slide(30, 34), seen('Play', 4, 32), paused(4, 32, false)],
  // From playing at step 5 (slider 40): open above, as it may have moved on.
  ['Pause pauses where it is', PL5, acted('toggle'), seen('Play', 5, 40), paused(5, 40, false)],
  ['Pause may land later than the place last seen', PL5, acted('toggle'), seen('Play', 7, 55), paused(7, 55, false)],
  ['Next while playing pauses at the next step', PL5, acted('next'), seen('Play', 6, 45), paused(6, 45, true)],
  ['Next while playing may land further on', PL5, acted('next'), seen('Play', 8, 70), paused(8, 70, true)],
  ['Next while playing with two stages', PL5, acted('next', 'two'), seen('Play', 6, 45), paused(6, 45, true)],
  ['Previous while playing goes back one', PL5, acted('back'), seen('Play', 4, 33), paused(4, 33, true)],
  ['Previous while playing may land later, as it moved on', PL5, acted('back'), seen('Play', 6, 50), paused(6, 50, true)],
  ['Previous while playing at step 0 stays at 0', playing(place(0, 1)), acted('back'), seen('Play', 0, 0), P0],
  ['Back to the start while playing', PL5, acted('start'), seen('Play', 0, 0), P0],
  ['Skip to the end while playing', PL5, acted('end'), seen('Replay', OF, 100), C],
  ['a slider click while playing pauses there, even behind', PL5, slide(20, 24), seen('Play', 3, 22), paused(3, 22, false)],
  ['Next while playing into the last step is complete', PL11, acted('next'), seen('Replay', OF, 100), C],
  // From playing before any place was seen: every bound open.
  ['Pause before a place was seen, at 0', PLNULL, acted('toggle'), seen('Play', 0, 0), paused(0, 0, false)],
  ['Pause before a place was seen, far on', PLNULL, acted('toggle'), seen('Play', 9, 77), paused(9, 77, false)],
  ['Next before a place was seen, at step 1', PLNULL, acted('next'), seen('Play', 1, 5), paused(1, 5, true)],
  ['Next before a place was seen, far on', PLNULL, acted('next'), seen('Play', 9, 77), paused(9, 77, true)],
  ['Previous before a place was seen, at 0', PLNULL, acted('back'), seen('Play', 0, 0), P0],
  ['Previous before a place was seen, far on', PLNULL, acted('back'), seen('Play', 9, 77), paused(9, 77, true)],
  ['Back to the start before a place was seen', PLNULL, acted('start'), seen('Play', 0, 0), P0],
  ['Skip to the end before a place was seen', PLNULL, acted('end'), seen('Replay', OF, 100), C],
  ['a slider click before a place was seen', PLNULL, slide(60, 64), seen('Play', 7, 62), paused(7, 62, false)],
];

/** [why, start, action, what the toolbar shows that is not where it must land] */
const WAITS = [
  ['Play from paused has not started while the label is still Play', P5, acted('toggle'), seen('Play', 5, 40)],
  ['Play from paused goes on from there, never back', P5, acted('toggle'), seen('Pause', 4, 30)],
  ['a step under way at Next with one stage still shows Pause', P5, acted('next'), seen('Pause', 6, 45)],
  ['Next has not landed while the toolbar shows no steps', P5, acted('next'), seenEvent(idleShows())],
  ['Next has not landed while the toolbar has no slider', P5, acted('next'), seenEvent({ ...shows('Play', 6, 45), slider: null })],
  ['Next goes exactly one step on, not two', P5, acted('next'), seen('Play', 7, 50)],
  ['Next with two stages goes exactly one step on', P5, acted('next', 'two'), seen('Play', 7, 50)],
  ['Next has not moved yet', P5, acted('next'), seen('Play', 5, 40)],
  ['Previous from the start of a step goes back exactly one with one stage', P5, acted('back'), seen('Play', 3, 30)],
  ['Previous from the start of a step must leave it', P5, acted('back'), seen('Play', 5, 40)],
  ['Previous must not bring the slider past its own', P5, acted('back'), seen('Play', 4, 45)],
  ['Previous with two stages goes back at most three', P5, acted('back', 'two'), seen('Play', 1, 10)],
  ['Previous from the start of a step with two stages must leave it too', P5, acted('back', 'two'), seen('Play', 5, 38)],
  ['Previous from the middle goes back at most one with one stage', P5MID, acted('back'), seen('Play', 3, 30)],
  ['Previous from the middle must not bring the slider past its own', P5MID, acted('back'), seen('Play', 5, 42.1)],
  ['Previous never goes forward', P5MID, acted('back'), seen('Play', 6, 50)],
  ['Previous from the middle with two stages goes back at most three', P5MID, acted('back', 'two'), seen('Play', 1, 10)],
  ['Previous at 0 keeps the slider at 0', P0, acted('back'), seen('Play', 0, 3)],
  ['Back to the start is step 0', P5, acted('start'), seen('Play', 1, 5)],
  ['Back to the start is step 0, even with the slider at 0', P5, acted('start'), seen('Play', 1, 0)],
  ['Back to the start is slider 0', P5, acted('start'), seen('Play', 0, 3)],
  ['Back to the start is paused', P5, acted('start'), seen('Pause', 0, 0)],
  ['Skip to the end shows Replay, not Play', P5, acted('end'), seen('Play', 11, 99.8)],
  ['Skip to the end shows Replay, not Pause', P5, acted('end'), seen('Pause', OF, 100)],
  ['Skip to the end shows the last step', P5, acted('end'), seen('Replay', 11, 100)],
  ['a slider click lands within what was clicked, not past it', P5, slide(60, 64), seen('Play', 7, 70)],
  ['a slider click lands within what was clicked, not before it', P5, slide(60, 64), seen('Play', 7, 59)],
  ['a slider click pauses', P5, slide(60, 64), seen('Pause', 7, 62)],
  ['a slider click short of the end is not the end', P5, slide(40, 44), seen('Replay', OF, 100)],
  ['Next into the last step shows Replay', P11, acted('next'), seen('Play', OF, 100)],
  ['Replay has not started yet while the label is still Replay', C, acted('toggle'), seen('Replay', OF, 100)],
  ['Previous from the end must leave the end', C, acted('back'), seen('Replay', OF, 100)],
  ['Previous from the end goes back one with one stage', C, acted('back'), seen('Play', 10, 90)],
  ['Back to the start from the end must leave the end', C, acted('start'), seen('Replay', OF, 100)],
  ['a slide to exactly the end is not done at 100 short of the last step', P5, slide(100, 100), seen('Play', OF - 1, 100)],
  ['a slide to exactly the end is not done while it can still play', P5, slide(100, 100), seen('Play', OF, 100)],
  ['a slider click from the end must leave the end', C, slide(30, 34), seen('Replay', OF, 100)],
  ['a slider click from the end lands where it was clicked', C, slide(30, 34), seen('Play', 4, 50)],
  ['Pause never lands before the place last seen', PL5, acted('toggle'), seen('Play', 4, 38)],
  ['Pause never lands with the slider behind the one last seen', PL5, acted('toggle'), seen('Play', 5, 35)],
  ['Pause shows Play', PL5, acted('toggle'), seen('Pause', 6, 50)],
  ['Next while playing must reach the next step', PL5, acted('next'), seen('Play', 5, 41)],
  ['Next while playing with one stage plays to it first', PL5, acted('next'), seen('Pause', 6, 45)],
  ['Next while playing with two stages must reach the next step', PL5, acted('next', 'two'), seen('Play', 5, 41)],
  ['Previous while playing that lands on the step last seen lands at its start, not past the slider seen', PL5, acted('back'), seen('Play', 5, 40.1)],
  ['Previous while playing at step 0 lands at 0', playing(place(0, 1.6)), acted('back'), seen('Play', 0, 1.6)],
  ['Previous while playing goes back at most one with one stage', PL5, acted('back'), seen('Play', 3, 30)],
  ['a slider click while playing lands where it was clicked', PL5, slide(20, 24), seen('Play', 7, 62)],
  ['Pause before a place was seen still shows Play', PLNULL, acted('toggle'), seen('Pause', 9, 77)],
  ['Next before a place was seen with one stage plays to it first', PLNULL, acted('next'), seen('Pause', 9, 77)],
];

describe('playbackTransition: an action lands once the toolbar shows where', () => {
  for (const [why, start, action, shown, expected] of LANDS) {
    it(why, () => after(start, [action, shown], expected, why));
  }
});

describe('playbackTransition: an action has not landed until then', () => {
  for (const [why, start, action, shown] of WAITS) {
    it(why, () => {
      const acting = run(start, action);
      same(acting, shown, `${why}: ${show(shown.seen)} is not where ${show(action.action)} lands`);
    });
  }
  it('a landing waits through several wrong toolbars, then lands', () => {
    const acting = run(P5, acted('next'));
    for (const shown of [seen('Play', 5, 40), seen('Pause', 5, 43), seen('Pause', 6, 44)]) same(acting, shown, 'the step is still under way');
    after(acting, [seen('Play', 6, 45)], paused(6, 45, true), 'now it has paused at the next step');
  });
});

describe('playbackTransition: a slider action that may land where it was taken from', () => {
  // From step 5, slider 40: an arrow that may stay there or go a tenth back (B58).
  const stayed = { ...paused(5, 40, false), late: { min: 39.9, max: 40 } };
  const there = seen('Play', 5, 40);
  it('seen there it may still move, once, within its range', () => {
    after(P5, [slide(39.9, 40), there], stayed, 'it may not have moved yet');
    after(stayed, [there, there], stayed, 'nothing new');
    after(stayed, [seen('Play', 4, 39.9)], paused(4, 39.9, false), 'it moved late');
    after(stayed, [seen('Play', 4, 40)], paused(4, 40, false), 'a step back within the same tenth');
    after(stayed, [seen('Play', 4, 40), seen('Play', 4, 39.9)], paused(4, 40, false), 'only once');
  });
  it('never out of its range, and not by playing', () => {
    for (const shown of [seen('Play', 4, 39.8), seen('Play', 5, 40.1), seen('Pause', 5, 39.9), seen('Play', 5, 39.9, OF + 1)]) same(stayed, shown, show(shown.seen));
  });
  it('one that must go elsewhere, or landed elsewhere, does not move again', () => {
    after(P5, [slide(39.9, 40), seen('Play', 4, 39.9), there], paused(4, 39.9, false), 'landed at once');
    after(P5, [slide(39.9, 39.9), there, seen('Play', 4, 39.9), there], paused(4, 39.9, false), 'it could not stay');
  });
});

describe('playbackTransition: a slide that can only mean the very start', () => {
  // Paused just past the start: the slider shows 0 already.
  const AT0 = paused(0, 0, false);
  it('lands on step 0 alone, at once', () => {
    after(AT0, [slide(0, 0), seen('Play', 0, 0)], paused(0, 0, false), 'the start');
    after(P5, [slide(0, 0), seen('Play', 1, 0), seen('Play', 0, 0)], paused(0, 0, false), 'step 1 is not the start, though the slider shows 0');
  });
  it('never lands on a later step that shows 0, nor moves to one afterwards', () => {
    const acting = run(AT0, slide(0, 0));
    same(acting, seen('Play', 1, 0), 'a step on at once');
    same(run(acting, seen('Play', 0, 0)), seen('Play', 1, 0), 'a step on later');
  });
});

describe('playbackTransition: Next at the end, and actions while idle', () => {
  it('Next at the end changes nothing', () => {
    for (const stages of ['one', 'two']) same(C, acted('next', stages), 'there is no step past the end');
  });
  it('no action changes idle', () => {
    for (const action of EVERY_ACTION) same(IDLE, action, 'every button and the slider are off with no run');
  });
});

describe('playbackTransition: cleared and loaded in every state', () => {
  const LANDING = run(P5, acted('next'));
  const STATES = { idle: IDLE, paused: P5, pausedMid: P5MID, playing: PL5, playingNull: PLNULL, complete: C, landing: LANDING };
  for (const [name, state] of Object.entries(STATES)) {
    it(`cleared from ${name} is idle`, () => {
      if (name === 'idle') same(state, CLEARED, 'it is idle already');
      else after(state, [CLEARED], IDLE, 'arriving, leaving or a swap clears the stages');
    });
    it(`loaded from ${name} is playing with no place yet`, () => {
      if (name === 'playingNull') same(state, LOADED, 'it is already playing a new run with no place seen');
      else after(state, [LOADED], PLNULL, 'Run plays the new run from step 0');
    });
  }
});

describe('leftInPlace: whether Previous seems to have done nothing', () => {
  const landingOf = (state, stages = 'one') => run(state, acted('back', stages)).landing;
  it('when it lands on the step and slider it was taken from, from the middle of a step or while playing', () => {
    assert.equal(leftInPlace(landingOf(P5MID), P5MID.place), true, 'from the middle');
    assert.equal(leftInPlace(landingOf(PL5), PL5.place), true, 'while playing');
    assert.equal(leftInPlace(landingOf(P5MID, 'two'), P5MID.place), true, 'with two stages');
  });
  it('not when the slider or the step went back', () => {
    assert.equal(leftInPlace(landingOf(P5MID), place(5, P5MID.place.slider - 0.1)), false, 'to the start of the step');
    assert.equal(leftInPlace(landingOf(P5MID), place(4, P5MID.place.slider)), false, 'to the step before');
  });
  it('not at step 0, from a step\'s start, or after another action', () => {
    assert.equal(leftInPlace(landingOf(paused(0, 0, false)), place(0, 0)), false, 'there is nothing before step 0');
    assert.equal(leftInPlace(landingOf(P5), P5.place), false, 'that never lands');
    assert.equal(leftInPlace(run(P5MID, acted('next')).landing, P5MID.place), false, 'Next');
  });
  it('used once more it must leave the step', () => {
    const again = run(P5MID, acted('back'), seen('Play', 5, P5MID.place.slider), acted('back'));
    same(again, seen('Play', 5, P5MID.place.slider), 'a dead Previous is found out');
    after(again, [seen('Play', 4, 35)], paused(4, 35, true), 'a working one goes on back');
  });
});

describe('playbackTransition: seen while idle, paused or complete changes nothing', () => {
  const SEENS = [seen('Play', 5, 40), seen('Play', 6, 50), seen('Pause', 6, 50), seen('Play', 5, 40.2), seen('Replay', OF, 100), seen('Play', 0, 0), seenEvent(idleShows())];
  for (const [name, state] of Object.entries({ idle: IDLE, paused: P5, pausedMid: P5MID, complete: C, pausedAtZero: P0 })) {
    it(`${name} stays the same object whatever the toolbar shows`, () => {
      for (const shown of SEENS) same(state, shown, `a move while ${name} is a difference, never a new place`);
    });
  }
});

describe('playbackTransition: seen while playing', () => {
  it('takes the new place', () => {
    after(PL5, [seen('Pause', 6, 50)], playing(place(6, 50)), 'playback moved on');
    after(PLNULL, [seen('Pause', 0, 0)], playing(place(0, 0)), 'the first place of the run');
    after(PLNULL, [seen('Pause', 4, 30)], playing(place(4, 30)), 'the first place seen may be part way');
    after(PL5, [seen('Pause', 5, 40.5)], playing(place(5, 40.5)), 'the slider moved within the step');
  });
  it('is the same object when the place is the same', () => {
    same(PL5, seen('Pause', 5, 40), 'nothing moved');
  });
  it('is the same object when the toolbar shows no step', () => {
    for (const state of [PL5, PLNULL]) {
      same(state, seenEvent(idleShows()), 'No steps yet is no place');
      same(state, seenEvent({ ...shows('Pause', 6, 50), caption: 'Step 6' }), 'a caption that is no step is no place');
      same(state, seenEvent({ ...shows('Pause', 6, 50), slider: null }), 'with no slider there is no place');
    }
  });
  it('is complete once Replay shows the last step', () => {
    after(PL5, [seen('Replay', OF, 100)], C, 'playback reached the end by itself');
    after(PLNULL, [seen('Replay', OF, 100)], C, 'even before any other place was seen');
  });
  it('is not complete at the last step while it still shows Pause', () => {
    after(PL5, [seen('Pause', OF, 100)], playing(place(OF, 100)), 'only Replay at the last step is the end');
  });
  it('never becomes paused by itself', () => {
    for (const shown of [seen('Play', 6, 50), seen('Play', 5, 40), seen('Replay', 11, 99)]) {
      const got = run(PL5, shown);
      assert.equal(got.status, 'playing', `playing, then ${show(shown.seen)}, should still be playing; got ${show(got)}`);
    }
  });
});

describe('playbackTransition: an action while landing', () => {
  const LANDINGS = {
    next: run(P5, acted('next')),
    pause: run(PL5, acted('toggle')),
    replay: run(C, acted('toggle')),
    slide: run(P5, slide(60, 64)),
    end: run(PL5, acted('end')),
  };
  for (const [name, landingNow] of Object.entries(LANDINGS)) {
    it(`never throws for any action while landing after ${name}`, () => {
      assert.equal(landingNow.status, 'landing', `${name} should be landing; got ${show(landingNow)}`);
      for (const action of EVERY_ACTION) {
        assert.doesNotThrow(() => playbackTransition(deepFreeze(landingNow), deepFreeze(action)), `${show(action)} while landing after ${name}`);
      }
    });
    it(`Back to the start, Skip to the end and a slider click land as usual while landing after ${name}`, () => {
      after(landingNow, [acted('start'), seen('Play', 0, 0)], P0, 'Back to the start is 0 whatever was under way');
      after(landingNow, [acted('end'), seen('Replay', OF, 100)], C, 'Skip to the end is the end whatever was under way');
      after(landingNow, [slide(60, 64), seen('Play', 7, 62)], paused(7, 62, false), 'a slider click pauses where it was clicked');
    });
    it(`cleared and loaded still work while landing after ${name}`, () => {
      after(landingNow, [CLEARED], IDLE, 'a swap clears the stages');
      after(landingNow, [LOADED], PLNULL, 'Run during a replay starts the next try');
    });
  }
});

describe('playbackTransition: one action after another, before the first has landed', () => {
  const NEXT_NEXT = [P5, acted('next'), acted('next')];
  const NEXT_NEXT_TWO = [P5, acted('next', 'two'), acted('next', 'two')];
  const NEXT_THRICE = [P5, acted('next'), acted('next'), acted('next')];
  const MID_NEXT_NEXT = [P5MID, acted('next'), acted('next')];
  const P10 = paused(10, 90, true);
  const LANDS_AFTER = [
    ['Next twice in a row lands one step past the first Next', NEXT_NEXT, seen('Play', 7, 50), paused(7, 50, true)],
    ['Next twice in a row with two stages', NEXT_NEXT_TWO, seen('Play', 7, 50), paused(7, 50, true)],
    ['Next three times in a row lands three steps on', NEXT_THRICE, seen('Play', 8, 60), paused(8, 60, true)],
    ['Next twice from the middle of a step lands two steps on', MID_NEXT_NEXT, seen('Play', 7, 50), paused(7, 50, true)],
    ['Next twice into the last step is complete', [P10, acted('next'), acted('next')], seen('Replay', OF, 100), C],
    ['Next twice into the last step with two stages is complete', [P10, acted('next', 'two'), acted('next', 'two')], seen('Replay', OF, 100), C],
    ['Next three times past the end is complete', [P10, acted('next'), acted('next'), acted('next')], seen('Replay', OF, 100), C],
    ['Next twice into the last of 58 steps is complete', [paused(56, 97, true, 58), acted('next'), acted('next')], seen('Replay', 58, 100, 58), complete(58)],
    ['Next twice while playing into the last step is complete', [PL11, acted('next'), acted('next')], seen('Replay', OF, 100), C],
    ['Next three times while playing one step earlier is complete', [playing(place(10, 90)), acted('next'), acted('next'), acted('next')], seen('Replay', OF, 100), C],
    ['Play, then Next twice, near the end is complete', [P11, acted('toggle'), acted('next'), acted('next')], seen('Replay', OF, 100), C],
    ['Next twice while playing lands two steps on or further, as playback may have moved on', [PL5, acted('next'), acted('next')], seen('Play', 8, 60), paused(8, 60, true)],
    ['Previous right after Next goes back to where it was', [P5, acted('next'), acted('back')], seen('Play', 5, 40), paused(5, 40, true)],
    ['Next right after Pause pauses at the next step', [PL5, acted('toggle'), acted('next')], seen('Play', 6, 45), paused(6, 45, true)],
    ['Next right after Play may land further on, as Play may have moved on', [P5, acted('toggle'), acted('next')], seen('Play', 9, 70), paused(9, 70, true)],
    ['Back to the start right after Next', [P5, acted('next'), acted('start')], seen('Play', 0, 0), P0],
  ];
  for (const [why, [start, ...actions], shown, expected] of LANDS_AFTER) {
    it(why, () => after(start, [...actions, shown], expected, why));
  }
  /** [why, the actions, what the toolbar shows that is not where the last Next lands] */
  const WAITS_AFTER = [
    ['Next twice in a row has not landed while nothing moved', NEXT_NEXT, seen('Play', 5, 40)],
    ['Next twice in a row has not landed where the first Next lands', NEXT_NEXT, seen('Play', 6, 45)],
    ['Next twice in a row has not landed while the second step plays', NEXT_NEXT, seen('Pause', 6, 46)],
    ['Next twice in a row must not land three steps on', NEXT_NEXT, seen('Play', 8, 60)],
    ['Next twice in a row must not land further on', NEXT_NEXT, seen('Play', 9, 70)],
    ['Next twice with two stages must not land three steps on', NEXT_NEXT_TWO, seen('Play', 8, 60)],
    ['Next three times in a row must not land four steps on', NEXT_THRICE, seen('Play', 9, 70)],
    ['Next three times in a row has not landed two steps on', NEXT_THRICE, seen('Play', 7, 50)],
    ['Next twice from the middle of a step must not land three steps on', MID_NEXT_NEXT, seen('Play', 8, 60)],
    ['Next twice while playing has not landed one step on', [PL5, acted('next'), acted('next')], seen('Play', 6, 45)],
    ['Next twice into the last step has not landed before the end', [P10, acted('next'), acted('next')], seen('Play', 11, 95)],
  ];
  for (const [why, [start, ...actions], shown] of WAITS_AFTER) {
    it(why, () => same(run(start, ...actions), shown, `${why}: ${show(shown.seen)} is not where the last of ${actions.length} Next steps from ${show(start)} lands`));
  }
  it('Next after a Next that lands on the end still lands only there, now as a jump', () => {
    for (const stages of ['one', 'two']) {
      const next = acted('next', stages);
      const twice = run(P11, next, next);
      const why = `with ${stages} stage(s), the first Next from step 11 of ${OF} lands on the end, so there is no step for the second`;
      after(P11, [next, next, seen('Replay', OF, 100)], C, why);
      same(twice, seen('Play', 11, 95), `${why}: the place before has not landed it`);
      assert.equal(twice.landing.quick, true, `${why}, but it ends the last step at once: the landing should say so (quick), for the speed check; got ${show(twice)}`);
      same(twice, next, `${why}, nor for a third`);
    }
  });
});

describe('playbackTransition: a random walk', () => {
  it('never throws, and is always one of the five statuses', () => {
    const random = seededRandom(35);
    const pick = (list) => list[Math.floor(random() * list.length)];
    const labels = ['Play', 'Pause', 'Replay'];
    const events = () => [CLEARED, LOADED, ...EVERY_ACTION,
      seenEvent(shows(pick(labels), Math.floor(random() * 13), Math.round(random() * 1000) / 10)), seenEvent(idleShows())];
    let state = IDLE;
    for (let i = 0; i < 2000; i += 1) {
      const event = pick(events());
      state = playbackTransition(deepFreeze(state), deepFreeze(event));
      assert.ok(['idle', 'paused', 'playing', 'complete', 'landing'].includes(state.status), `step ${i}: ${show(state)}`);
    }
  });
});
