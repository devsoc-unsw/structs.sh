// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  type ElementSnapshot,
  SIXTY_FPS,
  context,
  describeDifferences,
  listed,
  ms,
  offeredSpeeds,
  offset,
  runUntilStopped,
  setUpSteppingEnvironment,
  snapshotDrawing,
  traversalPausedAtStart,
  useFrameClock,
} from '@/test/steppingKit';

setUpSteppingEnvironment();

const cases = [
  ...offeredSpeeds.map((speed) => ({ speed, frameMs: SIXTY_FPS, device: '60 frames a second' })),
  { speed: 5, frameMs: 100, device: 'a slow device drawing 10 frames a second' },
];

type Press = {
  stoppedAt: number;
  line: number | null;
  drawing: ElementSnapshot[];
  stillPlaying: boolean;
  movedAfter: boolean;
};

describe('VisualiserController Next step stops at the end of exactly one step', () => {
  it.each(cases)(
    'at $speed× on $device, every Next step stops at its own step end and never starts the next step',
    ({ speed, frameMs }) => {
      useFrameClock(frameMs);
      const controller = traversalPausedAtStart(speed);
      const { stepTimes } = controller;
      expect(
        stepTimes.length,
        `${context(speed, frameMs)}: controller.stepTimes should list the traversal's many steps`
      ).toBeGreaterThan(10);

      const presses: Press[] = [];
      while (presses.length < stepTimes.length && controller.playback !== 'complete') {
        controller.stepForwards();
        const { stoppedAt, stillPlaying, movedAfter } = runUntilStopped(controller, speed, frameMs);
        presses.push({
          stoppedAt,
          line: controller.currentLine,
          drawing: snapshotDrawing(),
          stillPlaying,
          movedAfter,
        });
      }

      controller.seekTime(0);
      const problems: string[] = [];
      presses.forEach((press, k) => {
        const stepEnd = stepTimes[k];
        controller.seekTime(stepEnd);
        const expectedLine = controller.currentLine;
        const drawing = describeDifferences(snapshotDrawing(), press.drawing);
        const issues = [
          Math.abs(press.stoppedAt - stepEnd) > 1
            ? `stopped at ${ms(press.stoppedAt)}, ${offset(press.stoppedAt, stepEnd)} the step end`
            : '',
          press.stillPlaying ? 'was still playing' : '',
          press.movedAfter ? 'kept moving after it stopped' : '',
          press.line !== expectedLine
            ? `highlights code line ${press.line} where the step end highlights line ${expectedLine}`
            : '',
          drawing ? `${drawing} (the following step has started drawing)` : '',
        ].filter(Boolean);
        if (issues.length === 0) return;
        problems.push(
          `Next step press ${k + 1} of ${stepTimes.length} (step ${k + 1} ends at ${ms(stepEnd)}, controller.stepTimes[${k}]): ${issues.join('; ')}`
        );
      });

      expect(
        listed(problems),
        `${context(speed, frameMs)}, then Next step pressed once per step: each press should stop with controller.time at that step's end (controller.stepTimes[k], within 1 ms), with the code line and the drawing exactly as at that step's end and nothing of the following step drawn. Presses that did not`
      ).toEqual([]);
      expect(
        presses.length,
        `${context(speed, frameMs)}: reaching the end should take one Next step press per entry in controller.stepTimes`
      ).toBe(stepTimes.length);
    }
  );
});

describe('VisualiserController Previous and Next step after a Next step', () => {
  it.each(offeredSpeeds.map((speed) => ({ speed })))(
    'at $speed×, Previous step after a Next step returns to the step before, and Next step comes back',
    ({ speed }) => {
      useFrameClock(SIXTY_FPS);
      const controller = traversalPausedAtStart(speed);
      const { stepTimes } = controller;
      const problems: string[] = [];
      for (let k = 0; k < stepTimes.length - 1; k += 1) {
        const previousEnd = k === 0 ? 0 : stepTimes[k - 1];
        const from = k === 0 ? 'the start (0 ms)' : `the end of step ${k} (${ms(previousEnd)})`;
        controller.seekTime(previousEnd);
        controller.stepForwards();
        const { stoppedAt } = runUntilStopped(controller, speed, SIXTY_FPS);
        controller.stepBackwards();
        const back = controller.time;
        controller.stepForwards();
        const { stoppedAt: again } = runUntilStopped(controller, speed, SIXTY_FPS);
        const issues = [
          Math.abs(back - previousEnd) > 1
            ? `Previous step went to ${ms(back)} instead of back to ${from}`
            : '',
          Math.abs(again - stepTimes[k]) > 1
            ? `Next step again stopped at ${ms(again)}, ${offset(again, stepTimes[k])} the end of step ${k + 1}`
            : '',
        ].filter(Boolean);
        if (issues.length > 0) {
          problems.push(
            `From ${from}, Next step stopped at ${ms(stoppedAt)} (step ${k + 1} ends at ${ms(stepTimes[k])}), then ${issues.join('; ')}`
          );
        }
      }
      expect(
        listed(problems),
        `${context(speed, SIXTY_FPS)}: after a Next step, Previous step should go back to the step boundary before it, and Next step should then stop at the same step end again (within 1 ms), as from any other step boundary. Presses where that failed`
      ).toEqual([]);
    }
  );
});
