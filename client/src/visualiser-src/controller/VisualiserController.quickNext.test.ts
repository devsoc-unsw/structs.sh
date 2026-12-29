// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import {
  SIXTY_FPS,
  context,
  describeDifferences,
  listed,
  ms,
  offset,
  runUntilStopped,
  setUpSteppingEnvironment,
  snapshotDrawing,
  traversalPausedAtStart,
  useFrameClock,
} from '@/test/steppingKit';
import VisualiserController from './VisualiserController';

setUpSteppingEnvironment();

/** When the next press comes, in the step the press before started. */
const MOMENTS = ['before any frame', 'one frame in', 'just before its end'] as const;
type Moment = (typeof MOMENTS)[number];

const cases = [0.25, 1, 5].flatMap((speed) => [
  { speed, frameMs: SIXTY_FPS, device: '60 frames a second' },
  { speed, frameMs: 100, device: 'a slow device drawing 10 frames a second' },
]);

/** The end of step `k` (1-based) in controller.stepTimes, or 0 for the start. */
const endOf = (stepTimes: number[], k: number) => (k === 0 ? 0 : stepTimes[k - 1]);

/**
 * Lets frames run into the step under way until `moment`. "Just before its end" stops once the
 * next frame, as long as the last one, would reach `stepEnd`.
 */
const waitUntil = (
  controller: VisualiserController,
  moment: Moment,
  stepEnd: number,
  frameMs: number
) => {
  if (moment === 'before any frame') return;
  if (moment === 'one frame in') {
    vi.advanceTimersByTime(frameMs);
    return;
  }
  let delta = 0;
  for (let frames = 0; controller.stepping && frames < 10_000; frames += 1) {
    if (delta > 0 && controller.time + delta >= stepEnd - 1) return;
    const before = controller.time;
    vi.advanceTimersByTime(frameMs);
    delta = controller.time - before;
  }
};

/** Next step as the page presses it: never at the end (VisualiserSession.stepForward). */
const pressNext = (controller: VisualiserController) => {
  if (controller.playback !== 'complete') controller.stepForwards();
};

/** The time, code line and drawing at `time`, reached by seeking there while paused. */
const lookAt = (controller: VisualiserController, time: number) => {
  controller.seekTime(time);
  return { line: controller.currentLine, drawing: snapshotDrawing() };
};

describe('VisualiserController Next step pressed again while a step plays', () => {
  it.each(cases)(
    'at $speed× on $device, n quick presses from the end of step k stop at the end of step k + n and stay there',
    ({ speed, frameMs }) => {
      useFrameClock(frameMs);
      const controller = traversalPausedAtStart(speed);
      const { stepTimes, duration } = controller;
      const last = stepTimes.length;
      expect(
        last,
        `${context(speed, frameMs)}: controller.stepTimes should list the traversal's many steps`
      ).toBeGreaterThan(10);
      const starts = [0, 1, Math.floor(last / 2), last - 3, last - 2, last - 1];
      const problems: string[] = [];
      starts.forEach((k) => {
        [2, 3].forEach((presses) => {
          MOMENTS.forEach((moment) => {
            controller.seekTime(endOf(stepTimes, k));
            const pressedAt: string[] = [];
            for (let p = 1; p <= presses; p += 1) {
              if (p > 1) waitUntil(controller, moment, endOf(stepTimes, k + p - 1), frameMs);
              pressedAt.push(ms(controller.time));
              pressNext(controller);
            }
            const { stoppedAt, stillPlaying, movedAfter } = runUntilStopped(
              controller,
              speed,
              frameMs
            );
            const { playback } = controller;
            const seen = { line: controller.currentLine, drawing: snapshotDrawing() };
            const target = Math.min(k + presses, last);
            const want = lookAt(controller, endOf(stepTimes, target));
            const drawing = describeDifferences(want.drawing, seen.drawing);
            const issues = [
              Math.abs(stoppedAt - stepTimes[target - 1]) > 1
                ? `stopped at ${ms(stoppedAt)}, ${offset(stoppedAt, stepTimes[target - 1])} the end of step ${target}`
                : '',
              stillPlaying ? 'was still playing' : '',
              movedAfter ? 'kept moving after it stopped' : '',
              target === last && playback !== 'complete'
                ? `is "${playback}" at the end, not "complete"`
                : '',
              seen.line !== want.line
                ? `highlights code line ${seen.line} where the end of step ${target} highlights line ${want.line}`
                : '',
              drawing ? `${drawing} (not the drawing at the end of step ${target})` : '',
            ].filter(Boolean);
            if (issues.length === 0) return;
            problems.push(
              `From the end of step ${k} of ${last}, Next step pressed ${presses} times, each again ${moment} of the step under way (pressed at ${pressedAt.join(', ')}), should stop at the end of step ${target} (${ms(stepTimes[target - 1])}${target === last ? `, the end of the run at ${ms(duration)}` : ''}): ${issues.join('; ')}`
            );
          });
        });
      });
      expect(
        listed(problems),
        `${context(speed, frameMs)}. Next step pressed again while the step it started plays should finish that step at once and play the next, so n quick presses from step k stop at step k + n (controller.stepTimes[k + n - 1], within 1 ms), or at the end, complete, when that comes first, with that step's code line and drawing, and stay there. Presses that did not`
      ).toEqual([]);
    }
  );
});

describe('VisualiserController other actions while Next step plays', () => {
  it.each(cases)(
    'at $speed× on $device, Pause, a seek, Previous step, Play and Skip to the end act as at any other time',
    ({ speed, frameMs }) => {
      useFrameClock(frameMs);
      const controller = traversalPausedAtStart(speed);
      const { stepTimes, duration } = controller;
      const k = 3;
      /** Back at the end of step k, Next step pressed twice, then one frame on. */
      const twoPressesIn = () => {
        controller.seekTime(endOf(stepTimes, k));
        controller.stepForwards();
        controller.stepForwards();
        vi.advanceTimersByTime(frameMs);
        return controller.time;
      };
      const problems: string[] = [];
      const expectStill = (action: string, want: number, wantPlayback: string) => {
        const at = controller.time;
        const { playback, stepping } = controller;
        vi.advanceTimersByTime(1_000);
        const issues = [
          Math.abs(at - want) > 1 ? `went to ${ms(at)}, ${offset(at, want)} ${ms(want)}` : '',
          playback !== wantPlayback ? `is "${playback}", not "${wantPlayback}"` : '',
          stepping ? 'is still stepping' : '',
          controller.time !== at ? `moved on to ${ms(controller.time)} by itself` : '',
        ].filter(Boolean);
        if (issues.length > 0) problems.push(`${action}: ${issues.join('; ')}`);
      };

      const paused = twoPressesIn();
      controller.pause();
      expectStill(`Pause at ${ms(paused)}`, paused, 'paused');

      twoPressesIn();
      const seekTo = endOf(stepTimes, 1) / 2;
      controller.seekTime(seekTo);
      expectStill(`A seek to ${ms(seekTo)}`, seekTo, 'paused');

      const backFrom = twoPressesIn();
      // As VisualiserSession.stepBackward: pause, then step back.
      controller.pause();
      controller.stepBackwards();
      const boundaries = [0, ...stepTimes.filter((t) => t + 25 < backFrom)];
      expectStill(`Previous step at ${ms(backFrom)}`, Math.max(...boundaries), 'paused');

      twoPressesIn();
      controller.play();
      const played = runUntilStopped(controller, speed, frameMs);
      if (Math.abs(played.stoppedAt - duration) > 1 || controller.playback !== 'complete') {
        problems.push(
          `Play: should play on to the end (${ms(duration)}) and be complete, stopped at ${ms(played.stoppedAt)}, "${controller.playback}"`
        );
      }

      twoPressesIn();
      controller.finish();
      expectStill('Skip to the end', duration, 'complete');

      expect(
        problems,
        `${context(speed, frameMs)}, back at the end of step ${k} (${ms(endOf(stepTimes, k))}), Next step pressed twice, then one frame on, then the action: each should act as when no Next step plays (Pause stays where it is, a seek goes there paused, Previous step goes back to the latest step end more than 25 ms back, Play plays to the end, Skip ends it). Actions that did not`
      ).toEqual([]);
    }
  );
});
