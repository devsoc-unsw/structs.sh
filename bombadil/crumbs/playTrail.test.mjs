// playTrail.ts: how far playback came since the place seen before (3a.5),
// also across the actions that only play, and from 0 across Run and Replay;
// lost when we jumped or the run is gone. Inputs are frozen.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze } from './crumbsTestKit.mjs';

const { playbackTransition } = await import('./playbackWatch.ts');
const { LOST, movedOf, trailTransition } = await import('./playTrail.ts');

const at = (ms, slider, speed = 1) => ({ at: ms, frame: ms, slider, speed, before: { at: ms - 16, frame: ms - 16 } });
/** Feeds inputs; each is a sample with, if need be, what differs from playing on in run r1. */
function feed(...inputs) {
  let trail = LOST;
  return inputs.map(([sample, more = {}]) => {
    const answer = trailTransition(deepFreeze(trail), deepFreeze({ run: 'r1', sample, watch: 'playing', moved: 'on', ...more }));
    trail = answer.trail;
    return answer;
  });
}
const last = (...inputs) => feed(...inputs).at(-1).passed;

describe('trailTransition', () => {
  it('gives the place before and the one now, once it moved on', () => {
    assert.equal(last([at(0, 5)]), null, 'the first place');
    assert.deepEqual(last([at(0, 5)], [at(30, 6)]), { from: at(0, 5), to: at(30, 6), speed: 1 });
    assert.equal(last([at(0, 5)], [at(30, 4)]), null, 'playbackWatch.ts looks after going back');
  });
  it('counts a place from when it was first seen while playing, as a page may stall', () => {
    assert.deepEqual(last([at(0, 5)], [at(400, 5)], [at(430, 7)]).from, at(0, 5));
  });
  it('and while landing, as Next with one stage plays to the next step', () => {
    const next = { watch: 'landing' };
    assert.deepEqual(last([at(0, 5)], [at(50, 5), next], [at(400, 5), next], [at(450, 7), next]).from, at(0, 5));
  });
  it('but from when it was last seen while paused', () => {
    const paused = { watch: 'paused' };
    assert.deepEqual(last([at(0, 5), paused], [at(5000, 5), paused], [at(5030, 7)]).from, at(5000, 5));
  });
  it('takes the fastest speed since', () => {
    assert.equal(last([at(0, 5, 1)], [at(30, 6, 4)]).speed, 4, 'a faster one chosen');
    assert.equal(last([at(0, 5, 4)], [at(30, 6, 1)]).speed, 4, 'a slower one chosen');
    assert.equal(last([at(0, 5, 1)], [at(30, 5, 4)], [at(60, 6, 1)]).speed, 4, 'one chosen meanwhile');
  });
  it('is lost while a jump of ours is landing, so one that lands late is no difference', () => {
    const jumping = { watch: 'landing', moved: 'jumped' };
    const paused = { watch: 'paused' };
    assert.equal(last([at(0, 10), paused], [at(30, 10), jumping], [at(60, 60), paused]), null, 'the old place was still shown');
    assert.deepEqual(last([at(0, 10), paused], [at(30, 10), jumping], [at(60, 60), paused], [at(90, 61)]).from, at(60, 60), 'then on from where it landed');
  });
  it('is lost by a jump of ours, another run and no place, and starts again after', () => {
    assert.equal(last([at(0, 5)], [at(30, 60), { moved: 'jumped' }]), null, 'a slider click');
    assert.deepEqual(last([at(0, 5)], [at(30, 60), { moved: 'jumped' }], [at(60, 61)]).from, at(30, 60), 'from where it landed');
    assert.equal(last([at(0, 5)], [at(30, 60), { run: 'r2' }]), null, 'another run');
    assert.equal(last([at(0, 5)], [null], [at(60, 60)]), null, 'nothing to follow');
  });
});

describe('trailTransition: Run and Replay', () => {
  it('play from 0, whatever is shown until they are seen to', () => {
    const started = [at(1000, 100), { moved: 'started', run: 'r2' }];
    assert.deepEqual(last([at(0, 100)], started, [at(1030, 100), { moved: 'starting', run: 'r2' }], [at(1060, 15), { run: 'r2' }]), { from: at(1000, 0), to: at(1060, 15), speed: 1 });
    assert.equal(last([at(0, 100)], started, [at(1060, 0), { run: 'r2' }]), null, 'seen at 0');
  });
});

describe('movedOf', () => {
  const PLACE = { step: 3, of: 9, slider: 30 };
  const PAUSED = { status: 'paused', place: PLACE, exact: true };
  const PLAYING = { status: 'playing', place: PLACE };
  const landing = (action) => ({ status: 'landing', landing: { as: 'paused', step: { min: 0, max: 9 }, slider: { min: 0, max: 100 }, exact: false, action } });
  const moved = (more) => movedOf(deepFreeze({ action: null, was: 'playing', ran: false, cleared: false, watch: PLAYING, stages: 'one', ...more }));
  it('on by playing, with no action', () => {
    assert.equal(moved({}), 'on');
    assert.equal(moved({ was: 'paused', watch: PAUSED }), 'on');
  });
  it('on by Play, Pause, Previous, and Next with one stage, while they land too', () => {
    for (const type of ['toggle', 'back', 'next']) assert.equal(moved({ action: { type } }), 'on', type);
    for (const name of ['Play', 'Pause', 'Previous step', 'Next step']) assert.equal(moved({ watch: landing(name) }), 'on', name);
  });
  it('jumped by Next with two stages, the start, the end, the slider, a swap and Skip', () => {
    assert.equal(moved({ action: { type: 'next' }, stages: 'two' }), 'jumped');
    assert.equal(moved({ watch: landing('Next step'), stages: 'two' }), 'jumped');
    for (const action of [{ type: 'start' }, { type: 'end' }, { type: 'slide', to: { min: 1, max: 2 } }]) assert.equal(moved({ action }), 'jumped', action.type);
    for (const name of ['Back to the start', 'Skip to the end', 'a slider click']) assert.equal(moved({ watch: landing(name) }), 'jumped', name);
    assert.equal(moved({ cleared: true }), 'jumped');
  });
  it('started by Run, and by Play at the end, then starting until seen', () => {
    assert.equal(moved({ ran: true, watch: { status: 'playing', place: null } }), 'started');
    assert.equal(moved({ action: { type: 'toggle' }, was: 'complete' }), 'started');
    assert.equal(moved({ action: { type: 'toggle' }, was: 'paused' }), 'on');
    assert.equal(moved({ watch: landing('Replay') }), 'starting');
    assert.equal(moved({ watch: { status: 'playing', place: null } }), 'starting');
  });
});

describe('Next step with one stage pressed again while the first is under way', () => {
  const nextLanding = { status: 'landing', landing: { as: 'paused', step: { min: 5, max: 5 }, slider: { min: 30, max: 100 }, exact: true, action: 'Next step' } };
  const moved = (more) => movedOf(deepFreeze({ action: { type: 'next' }, ran: false, cleared: false, stages: 'one', ...more }));
  it('jumps over the rest of the step under way, which is not playing', () => {
    assert.equal(
      moved({ was: 'landing', watch: nextLanding }),
      'jumped',
      'Next with one stage taken while an earlier Next step was landing finishes that step at once (B53), so the place may have jumped: expected "jumped"',
    );
  });
  it('the first Next, from paused or while playing, still only plays', () => {
    assert.equal(moved({ was: 'paused', watch: nextLanding }), 'on', 'Next with one stage from paused plays to the next step: expected "on"');
    assert.equal(moved({ was: 'playing', watch: nextLanding }), 'on', 'Next with one stage while playing plays to the next step: expected "on"');
    assert.equal(moved({ action: null, was: 'landing', watch: nextLanding }), 'on', 'no action while a Next lands: it plays on, expected "on"');
  });
  it('until it has landed, as the toolbar may show the jump late', () => {
    const quickLanding = { ...nextLanding, landing: { ...nextLanding.landing, quick: true } };
    assert.equal(moved({ action: null, was: 'landing', watch: quickLanding }), 'jumped', 'no action while a quick Next lands: the toolbar may still show the place before the jump, expected "jumped"');
  });
  it('also when the first Next was playing the last step, as the second ends the run at once', () => {
    const next = { type: 'acted', action: { type: 'next' }, stages: 'one' };
    const start = { status: 'paused', place: { step: 11, of: 12, slider: 85 }, exact: true };
    const watch = [next, next].reduce((state, event) => playbackTransition(state, event), deepFreeze(start));
    assert.equal(moved({ action: null, was: 'landing', watch }), 'jumped', 'Next twice from step 11 of 12, no action since: the toolbar may still show the place before the jump to the end, expected "jumped"');
  });
  it('so the slider\'s leap across the jump is not passed as playing', () => {
    const second = moved({ was: 'landing', watch: nextLanding });
    const answers = feed(
      [at(0, 30), { watch: 'paused' }],
      [at(30, 30), { watch: 'landing' }],
      [at(60, 31), { watch: 'landing' }],
      [at(90, 40), { watch: 'landing', moved: second }],
      [at(120, 41), { watch: 'landing' }],
      [at(150, 42), { watch: 'landing' }],
    );
    const across = answers.slice(3).filter(({ passed }) => passed !== null && passed.from.slider < 40);
    assert.deepEqual(across, [], `Next again at slider 31 jumped to 40 (movedOf gave "${second}"): no place passed may start before the jump, as that leap is no evidence of the run's pace`);
    assert.deepEqual(answers[5].passed?.from, at(120, 41), `after the jump the trail goes on from a place seen after it; got ${JSON.stringify(answers[5].passed)}`);
  });
});
