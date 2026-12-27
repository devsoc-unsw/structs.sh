import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  hasPlaybackSettledOrProgressed,
  isCodePanelConsistent,
  isCompletedPlaybackAtEnd,
  isSettledPlayback,
  isTransportConsistent,
} from './playbackChecks.ts';

// JSON.stringify turns NaN into null, which would hide the input under test.
const show = (value) =>
  value === undefined
    ? 'undefined'
    : JSON.stringify(value, (_key, v) => (typeof v === 'number' && Number.isNaN(v) ? 'NaN' : v));

/**
 * Runs one table row: calls `fn(...args)` and asserts the boolean verdict,
 * naming the inputs, the rule being checked, and the actual result.
 */
const expectVerdict = (name, fn, args, expected, why) => {
  const actual = fn(...args);
  assert.equal(
    actual,
    expected,
    `${name}(${args.map(show).join(', ')}) should be ${expected} because ${why}; got ${show(actual)}`,
  );
};

// ---------- Fixtures (JSON-safe snapshots matching extractors.ts) ----------

const absent = { kind: 'absent' };

const idlePlayback = {
  kind: 'present',
  status: 'idle',
  readout: { kind: 'idle' },
  allTransportButtonsDisabled: true,
  anyTransportButtonDisabled: true,
  hasSlider: true,
  sliderValue: 0,
  sliderDisabled: true,
  speed: 1,
};

const activePlayback = (status, step, total, sliderValue, speed) => ({
  kind: 'present',
  status,
  readout: { kind: 'steps', step, total },
  allTransportButtonsDisabled: false,
  anyTransportButtonDisabled: false,
  hasSlider: true,
  sliderValue,
  sliderDisabled: false,
  speed,
});

const playing = activePlayback('playing', 2, 10, 20, 0.25);
const paused = activePlayback('paused', 0, 5, 0, 5);
const complete = activePlayback('complete', 5, 5, 100, 1.5);

const idlePanel = {
  kind: 'present',
  hasCode: false,
  lineCount: 0,
  activeLines: [],
  narrationState: 'idle',
  narrationTitle: '',
  narrationHasDoneBody: false,
};

const playingPanel = {
  kind: 'present',
  hasCode: true,
  lineCount: 8,
  activeLines: [3],
  narrationState: 'playing',
  narrationTitle: 'Append 42',
  narrationHasDoneBody: false,
};
const pausedPanel = { ...playingPanel, activeLines: [], narrationState: 'paused' };
const donePanel = { ...playingPanel, activeLines: [8], narrationState: 'done', narrationHasDoneBody: true };
const zeroStepPausedPanel = {
  ...idlePanel,
  narrationState: 'paused',
  narrationTitle: 'Add values 10',
  narrationHasDoneBody: false,
};

// ---------- isTransportConsistent ----------

describe('isTransportConsistent', () => {
  const check = (playback, expected, why) => () =>
    expectVerdict('isTransportConsistent', isTransportConsistent, [playback], expected, why);

  const accepted = [
    [
      'wasm loading screen with no transport',
      absent,
      'without a transport there is nothing to check yet',
    ],
    ['idle page before any run', idlePlayback, 'idle readout with everything disabled at slider 0 is the resting state'],
    ['playing step 2 of 10', playing, 'an active run has enabled controls, in-range slider and speed'],
    ['paused step 0 of 5 at max speed', paused, 'step 0 and speed 5 are both inside their valid ranges'],
    ['complete step 5 of 5', complete, 'a finished run sits at its last step with the slider at 100'],
  ];
  for (const [label, playback, why] of accepted) it(`accepts ${label}`, check(playback, true, why));

  const rejected = [
    [{ ...playing, readout: { kind: 'invalid', raw: 'bad' } }, 'an unparseable step readout is never consistent'],
    [{ ...playing, status: 'unknown' }, 'the play button state must be recognisable'],
    [{ ...playing, hasSlider: false }, 'a mounted transport must include the progress slider'],
    [{ ...playing, sliderValue: null }, 'the slider value must be readable'],
    [{ ...playing, sliderValue: -1 }, 'the slider value must be within [0, 100]'],
    [{ ...playing, sliderValue: 101 }, 'the slider value must be within [0, 100]'],
    [{ ...playing, sliderValue: Number.NaN }, 'the slider value must be a real number'],
    [{ ...playing, speed: null }, 'the speed must be readable'],
    [{ ...playing, speed: 0.1 }, 'the speed must be within [0.25, 5]'],
    [{ ...playing, speed: 6 }, 'the speed must be within [0.25, 5]'],
    [{ ...idlePlayback, status: 'paused' }, 'an idle readout means the play button must be idle'],
    [{ ...idlePlayback, allTransportButtonsDisabled: false }, 'an idle readout means every transport button is disabled'],
    [{ ...idlePlayback, sliderDisabled: false }, 'an idle readout means the slider is disabled'],
    [{ ...idlePlayback, sliderValue: 25 }, 'an idle readout means the slider rests at 0'],
    [{ ...playing, status: 'idle' }, 'a steps readout means the play button is not idle'],
    [{ ...playing, anyTransportButtonDisabled: true }, 'a steps readout means no transport button is disabled'],
    [{ ...playing, sliderDisabled: true }, 'a steps readout means the slider is enabled'],
    [{ ...paused, readout: { kind: 'steps', step: 0, total: 0 } }, 'a steps readout needs at least one step in total'],
    [{ ...paused, readout: { kind: 'steps', step: -1, total: 5 } }, 'the current step cannot be negative'],
    [{ ...complete, readout: { kind: 'steps', step: 6, total: 5 } }, 'the current step cannot exceed the total'],
  ];
  for (const [playback, why] of rejected) it(`rejects when ${why}`, check(playback, false, why));
});

// ---------- isCodePanelConsistent ----------

describe('isCodePanelConsistent', () => {
  const check = (panel, playback, expected, why) => () =>
    expectVerdict('isCodePanelConsistent', isCodePanelConsistent, [panel, playback], expected, why);

  const garbagePanel = { ...idlePanel, hasCode: false, lineCount: 3, narrationState: 'unknown' };

  const accepted = [
    [absent, playing, 'a page without a code panel has nothing to check'],
    [garbagePanel, absent, 'without a transport the panel is not checked yet'],
    [idlePanel, idlePlayback, 'the idle page before any run shows no code and idle narration'],
    [zeroStepPausedPanel, idlePlayback, 'a 0-step operation shows paused narration with a title, no code and no done body'],
    [playingPanel, playing, 'a playing run highlights exactly one in-range line with a playing narration'],
    [pausedPanel, paused, 'after Back to start, step 0 may highlight no line'],
    [{ ...pausedPanel, activeLines: [1] }, paused, 'right after Run, step 0 may highlight the first line'],
    [donePanel, complete, 'a finished run shows done narration with its body and last line highlighted'],
  ];
  for (const [panel, playback, why] of accepted) it(`accepts: ${why}`, check(panel, playback, true, why));

  const rejected = [
    [{ ...idlePanel, narrationState: 'unknown' }, idlePlayback, 'the narration state must be recognisable'],
    [{ ...idlePanel, lineCount: 3 }, idlePlayback, 'no code means no code lines'],
    [{ ...idlePanel, activeLines: [1] }, idlePlayback, 'no code means no highlighted line'],
    [{ ...pausedPanel, lineCount: 0 }, paused, 'shown code must have at least one line'],
    [{ ...playingPanel, activeLines: [1, 2] }, playing, 'at most one line may be highlighted'],
    [{ ...playingPanel, activeLines: [0] }, playing, 'highlighted lines are 1-based'],
    [{ ...playingPanel, activeLines: [9] }, playing, 'the highlighted line must not exceed lineCount 8'],
    [{ ...pausedPanel, narrationState: 'idle' }, paused, 'shown code means the narration is not idle'],
    [{ ...pausedPanel, narrationTitle: '' }, paused, 'shown code means the narration has a title'],
    [{ ...donePanel, narrationHasDoneBody: false }, complete, 'done narration must include its done body'],
    [{ ...donePanel, narrationTitle: '' }, complete, 'done narration must have a title'],
    [{ ...playingPanel, narrationHasDoneBody: true }, playing, 'playing narration must not show the done body'],
    [{ ...playingPanel, narrationTitle: '' }, playing, 'playing narration must have a title'],
    [donePanel, playing, 'playing playback cannot show done narration'],
    [pausedPanel, playing, 'playing playback cannot show paused narration'],
    [playingPanel, paused, 'paused playback cannot show playing narration'],
    [playingPanel, complete, 'complete playback cannot show playing narration'],
  ];
  for (const [panel, playback, why] of rejected) it(`rejects when ${why}`, check(panel, playback, false, why));
});

// ---------- isCompletedPlaybackAtEnd ----------

describe('isCompletedPlaybackAtEnd', () => {
  const check = (playback, expected, why) => () =>
    expectVerdict('isCompletedPlaybackAtEnd', isCompletedPlaybackAtEnd, [playback], expected, why);
  const completeAt = (step, total, sliderValue) => ({
    ...complete,
    readout: { kind: 'steps', step, total },
    sliderValue,
  });

  const cases = [
    [absent, true, 'without a transport there is nothing to check'],
    [{ ...complete, readout: { kind: 'idle' }, sliderValue: 0 }, true, 'only a steps readout is checked'],
    [playing, true, 'only complete playback is checked'],
    [paused, true, 'only complete playback is checked'],
    [completeAt(5, 5, 100), true, 'complete playback is on its last step with the slider at 100'],
    [completeAt(5, 5, 99.5), true, 'a slider near 100 counts as the end (1ms completion slack)'],
    [completeAt(5, 5, 99.2), true, 'a 5-step run reaches complete at >= 99.2% (1ms of >= 125ms)'],
    [completeAt(5, 5, 98.5), false, 'a 5-step run cannot be within 1ms of the end at 98.5%'],
    [completeAt(1, 1, 96), true, 'a 25ms 1-step timeline reaches complete at 24ms (96%)'],
    [completeAt(1, 1, 95.9), false, 'below 96% cannot be within 1ms of even the shortest 25ms timeline'],
    [completeAt(4, 5, 100), false, 'complete playback must be on its last step'],
    [completeAt(5, 5, 80), false, 'complete playback must have the slider at the end'],
    [completeAt(5, 5, null), false, 'complete playback must have a readable slider value'],
  ];
  for (const [playback, expected, why] of cases) it(`${expected ? 'accepts' : 'rejects'}: ${why}`, check(playback, expected, why));
});

// ---------- hasPlaybackSettledOrProgressed ----------

describe('hasPlaybackSettledOrProgressed', () => {
  const check = (startSlider, next, expected, why) => () =>
    expectVerdict(
      'hasPlaybackSettledOrProgressed',
      hasPlaybackSettledOrProgressed,
      [startSlider, next],
      expected,
      why,
    );

  const cases = [
    [20, absent, true, 'the transport went away, so there is nothing left to progress'],
    [20, { ...playing, status: 'paused' }, true, 'playback settled into paused'],
    [20, { ...playing, status: 'complete' }, true, 'playback settled into complete'],
    [20, { ...idlePlayback, sliderValue: 20 }, true, 'playback settled into idle'],
    [20, { ...playing, sliderValue: 30 }, true, 'the slider moved forward while playing'],
    [20, { ...playing, sliderValue: 10 }, true, 'the slider value changed while playing'],
    [null, playing, true, 'the slider became readable while playing'],
    [20, { ...playing, sliderValue: null }, true, 'the slider value changed (to unreadable) while playing'],
    [20, playing, false, 'still playing with the slider stuck at its start value'],
    [null, { ...playing, sliderValue: null }, false, 'still playing with the slider stuck at null'],
  ];
  for (const [start, next, expected, why] of cases) it(`${expected ? 'true' : 'false'} when ${why}`, check(start, next, expected, why));
});

// ---------- isSettledPlayback ----------

describe('isSettledPlayback', () => {
  const check = (playback, expected, why) => () =>
    expectVerdict('isSettledPlayback', isSettledPlayback, [playback], expected, why);

  const cases = [
    [idlePlayback, true, 'an idle transport has nothing animating'],
    [complete, true, 'a complete transport has finished animating'],
    [absent, false, 'a missing transport is still loading'],
    [playing, false, 'a playing transport is mid-animation'],
    [paused, false, 'a paused transport is frozen mid-animation'],
    [{ ...paused, status: 'unknown' }, false, 'an unrecognised status cannot be trusted as settled'],
  ];
  for (const [playback, expected, why] of cases) it(`${expected} when ${why}`, check(playback, expected, why));
});
