/** @vitest-environment jsdom */
import { describe, expect, it, vi } from 'vitest';
import { mountTargets, setUpSteppingEnvironment, useFrameClock } from '@/test/steppingKit';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { DualSession } from '@/visualiser/dualSession';
import type { Playback, PlaybackSnapshot } from '@/visualiser/playback';
import { VisualiserSession } from '@/visualiser/session';
import { findTopic } from '@/visualiser/topics';
import { applyChange, sharedPlayback, type PlaybackChange } from './tabChannel';

setUpSteppingEnvironment();

const sorting = findTopic('sorting-algorithms');
if (!sorting) throw new Error('The sorting topic is missing.');
const SORTING = sorting.title;
const DATA = [5, 3, 8, 1, 7, 2, 6, 4];
const FRAME_MS = 1000 / 60;

/** When the other tab gets the changes: after each press, or all at once after the last (BroadcastChannel delivers later). */
const DELIVERIES = ['after each press', 'after the last press'] as const;
type Delivery = (typeof DELIVERIES)[number];

/** A tab's toolbar sharing its changes, and the other tab, which makes them once delivered. */
const linkTabs = (here: Playback, there: Playback) => {
  const outbox: PlaybackChange[] = [];
  const toolbar = sharedPlayback(here, (change) => outbox.push(change));
  const deliver = () => outbox.splice(0).forEach((change) => applyChange(there, change));
  return { toolbar, deliver, outbox };
};

/** Presses Next step `presses` times in quick succession, a frame apart or not. */
const pressQuickly = (
  link: ReturnType<typeof linkTabs>,
  presses: number,
  framesBetween: number,
  delivery: Delivery
) => {
  for (let p = 0; p < presses; p += 1) {
    if (p > 0) vi.advanceTimersByTime(framesBetween * FRAME_MS);
    link.toolbar.stepForward();
    if (delivery === 'after each press') link.deliver();
  }
  link.deliver();
};

/** Lets frames run until neither tab plays, then a little longer. */
const settle = (...tabs: Playback[]) => {
  for (let waited = 0; waited < 60_000; waited += FRAME_MS) {
    if (tabs.every((tab) => tab.getSnapshot().playback !== 'playing')) break;
    vi.advanceTimersByTime(FRAME_MS);
  }
  vi.advanceTimersByTime(500);
};

const where = (tab: Playback) => {
  const { step, stepCount, playback } = tab.getSnapshot();
  return `step ${step} of ${stepCount}, ${playback}`;
};

/** Both tabs on one stage, bubble sort run on DATA and paused at its start. */
const oneStageTabs = (speed: number) => {
  const [here, there] = mountTargets(['tab-a', 'tab-b']).map((target) => {
    const session = new VisualiserSession(target);
    session.attach(SORTING, canvasThemes.light, DATA, undefined, true);
    session.setSpeed(speed);
    const error = session.run('bubble', [], false);
    if (error) throw new Error(`bubble on [${DATA.join(', ')}] failed: ${error}`);
    return session;
  });
  return { here, there };
};

/** Both tabs on two stages (insertion and merge sort), run on DATA and paused at its start. */
const twoStageTabs = (speed: number) => {
  const targets = mountTargets(['a-left', 'a-right', 'b-left', 'b-right']);
  const sessions = targets.map((target) => {
    const session = new VisualiserSession(target);
    session.attach(SORTING, canvasThemes.light, DATA, undefined, true);
    return session;
  });
  const [here, there] = [0, 2].map((i) => {
    const dual = new DualSession(sessions[i], sessions[i + 1]);
    dual.setSpeed(speed);
    const error = dual.run('insertion', 'merge');
    if (error) throw new Error(`insertion and merge on [${DATA.join(', ')}] failed: ${error}`);
    dual.rewind();
    return dual;
  });
  return { here, there };
};

const PRESSES = [1, 2, 3];
const GAPS = [0, 1, 3];

describe('two tabs showing one run stop at the same step after quick Next steps', () => {
  it.each([{ speed: 1 }, { speed: 5 }])('with one stage at $speed×', ({ speed }) => {
    useFrameClock(FRAME_MS);
    const { here, there } = oneStageTabs(speed);
    const last = here.getSnapshot().stepCount;
    const problems: string[] = [];
    [0, 4, last - 3, last - 2, last - 1].forEach((k) => {
      PRESSES.forEach((presses) => {
        GAPS.forEach((gap) => {
          DELIVERIES.forEach((delivery) => {
            here.seekToStep(k);
            there.seekToStep(k);
            const link = linkTabs(here, there);
            pressQuickly(link, presses, gap, delivery);
            settle(here, there);
            const want = Math.min(k + presses, last);
            const ok = [here, there].every((tab) => {
              const { step, playback } = tab.getSnapshot();
              return step === want && playback === (want === last ? 'complete' : 'paused');
            });
            if (!ok) {
              problems.push(
                `from step ${k} of ${last}, ${presses} press(es) ${gap} frame(s) apart, delivered ${delivery}: this tab is at ${where(here)}, the other at ${where(there)}, both should be at step ${want}`
              );
            }
          });
        });
      });
    });
    expect(
      problems,
      `Two tabs on one stage (bubble sort on [${DATA.join(', ')}] at ${speed}×) joined through sharedPlayback and applyChange, Next step pressed n times in quick succession in one tab from step k: both tabs should stop at step k + n (complete at the last step), paused. Cases that did not`
    ).toEqual([]);
  });

  it.each([{ speed: 1 }, { speed: 5 }])('with two stages (DualSession) at $speed×', ({ speed }) => {
    useFrameClock(FRAME_MS);
    const { here, there } = twoStageTabs(speed);
    const last = here.getSnapshot().stepCount;
    const problems: string[] = [];
    [0, 4, last - 2, last - 1].forEach((k) => {
      PRESSES.forEach((presses) => {
        DELIVERIES.forEach((delivery) => {
          [here, there].forEach((tab) => {
            tab.rewind();
            for (let i = 0; i < k; i += 1) tab.stepForward();
          });
          pressQuickly(linkTabs(here, there), presses, 0, delivery);
          settle(here, there);
          const want = Math.min(k + presses, last);
          if (here.getSnapshot().step !== want || there.getSnapshot().step !== want) {
            problems.push(
              `from step ${k} of ${last}, ${presses} press(es), delivered ${delivery}: this tab is at ${where(here)}, the other at ${where(there)}, both should be at step ${want}`
            );
          }
        });
      });
    });
    expect(
      problems,
      `Two tabs on two stages (insertion and merge sort on [${DATA.join(', ')}] at ${speed}×), Next step pressed n times at once in one tab from step k: both should stop at step k + n, as each press jumps to the next step. Cases that did not`
    ).toEqual([]);
  });
});

/**
 * A tab whose Next step works as B53's fix has it: pressed while a step plays, the step is finished
 * at once and the next one plays. Its place is set by hand, on the other tab's step times.
 */
const fixedTab = (stepTimes: number[], duration: number) => {
  const at = (time: number, playback: PlaybackSnapshot['playback']): PlaybackSnapshot => ({
    playback,
    progress: (time / duration) * 100,
    step: stepTimes.filter((t) => t <= time + 1).length,
    stepCount: stepTimes.length,
    duration,
    speed: 1,
  });
  let snapshot = at(0, 'paused');
  let next = at(0, 'paused');
  const tab: Playback = {
    subscribe: () => () => {},
    getSnapshot: () => snapshot,
    togglePlay: () => {},
    stepForward: () => {
      snapshot = next;
    },
    stepBackward: () => {},
    rewind: () => {},
    finish: () => {},
    seekToPercent: () => {},
    setSpeed: () => {},
  };
  return {
    tab,
    /** Where the tab is now, and where Next step takes it. */
    place: (now: PlaybackSnapshot, afterNext: PlaybackSnapshot) => {
      snapshot = now;
      next = afterNext;
    },
    at,
  };
};

describe('the other tab follows a Next step pressed while a step plays', () => {
  it('from where the step now under way was played from', () => {
    useFrameClock(FRAME_MS);
    const { there } = oneStageTabs(1);
    const { stepTimes, duration } = there.getSnapshot();
    const last = stepTimes.length;
    const problems: string[] = [];
    [1, 4, last - 2].forEach((k) => {
      const fixed = fixedTab(stepTimes, duration);
      const midStep = (stepTimes[k - 1] + stepTimes[k]) / 2;
      // Step k + 1 plays from Next step; pressed again, step k + 1 is finished and step k + 2 plays.
      fixed.place(fixed.at(midStep, 'playing'), fixed.at(stepTimes[k], 'playing'));
      there.seekToStep(k);
      const link = linkTabs(fixed.tab, there);
      link.toolbar.stepForward();
      const shared = JSON.stringify(link.outbox);
      link.deliver();
      settle(there);
      const { step } = there.getSnapshot();
      if (step !== k + 2) {
        problems.push(
          `step ${k + 1} of ${last} playing from Next step, pressed again: this tab plays step ${k + 2} from the end of step ${k + 1}, the other tab, sent ${shared}, stopped at ${where(there)}, not step ${k + 2}`
        );
      }
    });
    expect(
      problems,
      `One tab (bubble sort on [${DATA.join(', ')}] at 1×) whose Next step pressed while a step plays finishes that step at once and plays the next, joined to a real one through sharedPlayback and applyChange: the change shared should send the other tab from where the step now playing was played from, so it stops at the same step. Cases that did not`
    ).toEqual([]);
  });

  it('to the end at once, when the last step was the one under way', () => {
    useFrameClock(FRAME_MS);
    const { here, there } = oneStageTabs(1);
    const last = here.getSnapshot().stepCount;
    here.seekToStep(last - 1);
    there.seekToStep(last - 1);
    const link = linkTabs(here, there);
    // The last step is short (25ms), so the second press comes before a frame can end it.
    pressQuickly(link, 2, 0, 'after each press');
    const want = `step ${last} of ${last}, complete`;
    expect(
      [here, there].map(where),
      `Next step pressed twice at once from step ${last - 1} of ${last} (bubble sort on [${DATA.join(', ')}] at 1×): the second press ends the last step at once, so [this tab, the other tab] should both be complete right after it, not play the step out`
    ).toEqual([want, want]);
  });
});
