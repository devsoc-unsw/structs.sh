import { test, expect } from '../support/visualiser-test';
import { CRUMBS_12 } from '../support/crumbs-fixtures';
import { PlaybackSlider, type Grip, type Place } from '../support/playback-slider';
import { StagePlayback, WIDE } from '../support/stage-playback';
import type { VisualiserPage } from '../support/visualiser-page';

/**
 * The `Animation progress` slider reaches its ends, and every key on it moves it (B54 and B58 in
 * docs/bombadil-findings.md).
 *
 * B54: the slider keeps the distance between the pointer and the thumb's centre from the press, and used to take it
 * off after clamping the pointer to the rail, so a thumb pressed by its right half and dragged past the right end
 * stopped up to 4% short, and the run went on. A drag past an end now puts the run exactly at that end.
 *
 * B58: the slider was given the playback's unrounded progress (18.891 at step 1 of this bubble sort) and showed it
 * rounded (18.9), and an arrow key stepped from the tenth on the other side of it, so Up from 18.891 landed on the
 * 18.9 already shown. Keys now step from the value shown, and the slider shows 0 or 100 only at that very end.
 *
 * 1440 wide, for the "Step N of M" readout. The pauses a few frames from an end use the page's clock (`page.clock`),
 * at 0.25×, on a long bubble sort (117 steps), where four frames are about 0.02% of the run.
 */

const BUBBLE = { data: [30, 10, 20], steps: 10, name: '/visualiser/sorting-algorithms [30, 10, 20], bubble' };
const LONG = { data: [90, 80, 70, 60, 50, 40, 30, 20, 10], steps: 117, name: '/visualiser/sorting-algorithms [90, 80, …, 10], bubble at 0.25×' };
const soft = expect.configure({ soft: true });

/** Where a drag starts: the bubble sort played to its end, then paused about the middle or at 99.9. */
const STARTS = {
  'about the middle': async (visualiser: VisualiserPage, slider: PlaybackSlider) => {
    await visualiser.transport.seek(0.5, `${BUBBLE.name}, played to the end, rail clicked at 50%`);
  },
  'just short of the end (99.9)': async (_visualiser: VisualiserPage, slider: PlaybackSlider) => {
    await slider.press('ArrowDown');
    await slider.expectShown(99.9, `${BUBBLE.name}, played to the end (100), then ArrowDown on the slider`);
  },
};

const ENDS: { grip: Grip; to: Place; at: 0 | 100; state: { button: 'Play' | 'Replay'; step: string } }[] = [
  { grip: 'right half', to: 'past the right end', at: 100, state: { button: 'Replay', step: `Step ${BUBBLE.steps} of ${BUBBLE.steps}` } },
  { grip: 'left half', to: 'past the left end', at: 0, state: { button: 'Play', step: `Step 0 of ${BUBBLE.steps}` } },
];

test.describe('Animation progress slider', () => {
  test.use({ viewport: WIDE });

  test.describe('B54: a drag past an end goes exactly to that end', () => {
    for (const [start, pauseThere] of Object.entries(STARTS)) {
      for (const end of ENDS) {
        test(`from ${start}, the thumb pressed by its ${end.grip} and dragged ${end.to}`, async ({ page, visualiser }) => {
          const slider = new PlaybackSlider(page);
          const playback = new StagePlayback(page);
          await visualiser.open('sorting-algorithms', BUBBLE.data);
          await visualiser.runToEnd('bubble');
          await pauseThere(visualiser, slider);
          const from = await slider.describe();
          const drag = await slider.grab(end.grip, BUBBLE.name);
          await drag.moveTo(end.to);
          const ctx = `${BUBBLE.name}, paused ${start} at ${from}, ${drag.describe(end.to)}`;
          await slider.expectShown(end.at, `${ctx}, still pressed: the slider should be at exactly ${end.at}`, 2_000);
          await playback.expectProgressStays(`${ctx}, held there`, 500);
          await drag.release();
          await slider.expectShown(end.at, `${ctx}, then released: the slider should stay at exactly ${end.at}`, 2_000);
          await playback.expectState(end.state, `${ctx}, then released: the run should be at its ${end.at === 100 ? 'end, over' : 'start, paused'}`, 2_000);
        });
      }
    }

    test('coming back inside after going past the end, the thumb follows the pointer again', async ({ page, visualiser }) => {
      const slider = new PlaybackSlider(page);
      const playback = new StagePlayback(page);
      await visualiser.open('sorting-algorithms', BUBBLE.data);
      await visualiser.runToEnd('bubble');
      await STARTS['about the middle'](visualiser, slider);
      const drag = await slider.grab('right half', BUBBLE.name);
      await drag.moveTo('past the right end');
      const out = `${BUBBLE.name}, paused about the middle, ${drag.describe('past the right end')}`;
      await soft.poll(() => slider.shown(), { message: `${out}: the slider should be at exactly 100`, timeout: 2_000 }).toBe(100);
      const back = { fraction: 0.3 };
      await drag.moveTo(back);
      const wanted = 30 - drag.offset;
      const ctx = `${out}, then back to 30% along the rail, still pressed`;
      await expect
        .poll(async () => Math.abs((await slider.shown()) - wanted), {
          message: `${ctx}: the slider should be within 0.15 of ${wanted.toFixed(2)} (the pointer at 30% less the ${drag.offset.toFixed(2)}% the press was right of the thumb's centre); received how far off`,
          timeout: 2_000,
        })
        .toBeLessThanOrEqual(0.15);
      await drag.release();
      const at = await slider.describe();
      expect((await playback.state(`${ctx}, released`)).button, `${ctx}, released at ${at}: the run should be paused there (Play offered)`).toBe('Play');
    });

    test('pressing the thumb with no move, or dragging a slider with no run, changes nothing', async ({ page, visualiser }) => {
      const slider = new PlaybackSlider(page);
      const playback = new StagePlayback(page);
      await visualiser.open('sorting-algorithms', BUBBLE.data);
      const idle = `${BUBBLE.name}, before any run`;
      const drag = await slider.grab('right half', idle);
      await drag.moveTo('past the right end');
      await drag.release();
      const noRun = await playback.state(idle);
      expect({ shown: await slider.shown(), ...noRun }, `${idle}, ${drag.describe('past the right end')} and released: nothing should move`).toEqual({
        shown: 0,
        button: 'Play',
        step: 'No steps yet',
      });

      await visualiser.runToEnd('bubble');
      await visualiser.transport.rewind();
      await playback.stepOnce(`${BUBBLE.name}, Back to the start`);
      for (const grip of ['right half', 'left half'] as const) {
        const before = { slider: await slider.describe(), ...(await playback.state(BUBBLE.name)) };
        const ctx = `${BUBBLE.name}, Back to the start, Next step (${before.slider}, ${before.step}), then the thumb pressed by its ${grip} and released without moving`;
        const press = await slider.grab(grip, ctx);
        await press.release();
        await playback.expectProgressStays(ctx, 500);
        expect({ slider: await slider.describe(), ...(await playback.state(ctx)) }, `${ctx}: the slider and playback should not change`).toEqual(before);
      }
    });

    test('near an end, the part of the thumb beyond the rail moves it only as far as the pointer moves', async ({ page, visualiser }) => {
      const slider = new PlaybackSlider(page);
      const playback = new StagePlayback(page);
      await visualiser.open('sorting-algorithms', BUBBLE.data);
      await visualiser.runToEnd('bubble');
      for (const { grip, end, key, shown } of [
        { grip: 'right half', end: 'End', key: 'ArrowDown', shown: 99.9 },
        { grip: 'left half', end: 'Home', key: 'ArrowUp', shown: 0.1 },
      ] as const) {
        await slider.press(end);
        await slider.press(key);
        await slider.expectShown(shown, `${BUBBLE.name}, ${end} then ${key} on the slider`);
        const before = await playback.state(BUBBLE.name);
        const drag = await slider.grab(grip, BUBBLE.name);
        const ctx = `${BUBBLE.name}, paused at ${shown}, thumb pressed by its ${grip}, ${drag.overhang.toFixed(1)}px beyond the rail`;
        expect(drag.overhang, `${ctx}: the press should be beyond the rail, or this checks nothing`).toBeGreaterThan(3);
        await drag.nudge(0, 1);
        await playback.expectProgressStays(`${ctx}, moved 1px down`, 300);
        await drag.release();
        expect({ shown: await slider.shown(), ...(await playback.state(ctx)) }, `${ctx}, moved 1px down and released: nothing should move`).toEqual({ shown, ...before });
      }
    });

    test('a drag that loses the pointer still goes to the end it is dragged past', async ({ page, visualiser }) => {
      const slider = new PlaybackSlider(page);
      await visualiser.open('sorting-algorithms', BUBBLE.data);
      await visualiser.runToEnd('bubble');
      await STARTS['about the middle'](visualiser, slider);
      const drag = await slider.grab('right half', BUBBLE.name);
      await drag.moveTo({ fraction: 0.7 });
      await drag.loseCapture();
      await drag.moveTo({ fraction: 1 });
      await drag.moveTo('past the right end');
      await drag.release();
      await slider.expectShown(100, `${BUBBLE.name}, paused about the middle, ${drag.describe('past the right end')}, the slider losing the pointer at 70%, with a stop at the rail's end: it should be at the end`, 2_000);
    });

    test('a second finger on the slider does not disturb a drag, also one that lost the pointer', async ({ page, visualiser }) => {
      const slider = new PlaybackSlider(page);
      await visualiser.open('sorting-algorithms', BUBBLE.data);
      await visualiser.runToEnd('bubble');
      await STARTS['about the middle'](visualiser, slider);
      const from = await slider.shown();
      const drag = await slider.grab('right half', BUBBLE.name);
      await drag.loseCapture();
      await drag.touchWithSecondFinger();
      await drag.moveTo({ fraction: 0.8 });
      await drag.release();
      const wanted = drag.carriedTo(from, 0.8);
      await expect
        .poll(async () => Math.abs((await slider.shown()) - wanted), {
          message: `${BUBBLE.name}, paused at ${from}, ${drag.describe({ fraction: 0.8 })}, a second finger touching the slider first: how far the slider is from ${wanted.toFixed(2)}`,
          timeout: 2_000,
        })
        .toBeLessThanOrEqual(0.15);
    });

    test('going past the end and back before the page draws leaves the thumb with the pointer', async ({ page, visualiser }) => {
      const slider = new PlaybackSlider(page);
      const playback = new StagePlayback(page);
      await visualiser.open('sorting-algorithms', BUBBLE.data);
      await visualiser.runToEnd('bubble');
      await STARTS['about the middle'](visualiser, slider);
      const from = await slider.shown();
      const drag = await slider.grab('right half', BUBBLE.name);
      await drag.moveTo({ fraction: 0.9 });
      const wanted = drag.carriedTo(from, 0.9);
      await drag.flickPastRightEndAndBack(0.9);
      const ctx = `${BUBBLE.name}, paused at ${from}, thumb dragged to 90%, then past the right end, back to 90% and released in one go`;
      await playback.expectProgressStays(ctx, 300);
      expect(Math.abs((await slider.shown()) - wanted), `${ctx}: how far the slider is from ${wanted.toFixed(2)}`).toBeLessThanOrEqual(0.15);
    });

    test('on /crumbs, a paused try grabbed near the end beyond the rail and dragged back does not end', async ({ page, crumbsPage }) => {
      const slider = new PlaybackSlider(page);
      await crumbsPage.serve(CRUMBS_12.crumb);
      await crumbsPage.open();
      await crumbsPage.run();
      await crumbsPage.transport.pause();
      await crumbsPage.transport.seek(0.985, `${CRUMBS_12.name}, try 1 run and paused`);
      const from = await slider.shown();
      const drag = await slider.grab('right half', CRUMBS_12.name);
      const wanted = drag.carriedTo(from, 0.5);
      const ctx = `${CRUMBS_12.name}, try 1 run, paused at ${from}, thumb pressed by its right half, ${drag.overhang.toFixed(1)}px beyond the rail`;
      expect(drag.overhang, `${ctx}: the press should be over 2px beyond the rail, or this checks nothing`).toBeGreaterThan(2);
      await drag.nudge(-2, 0);
      await drag.moveTo({ fraction: 0.5 });
      await drag.release();
      await soft
        .poll(async () => Math.abs((await slider.shown()) - wanted), { message: `${ctx}, moved 2px left, then to 50% and released: how far the slider is from ${wanted.toFixed(2)}, as far left as the pointer moved`, timeout: 2_000 })
        .toBeLessThanOrEqual(0.15);
      expect(await crumbsPage.canSkip(), `${ctx}, moved 2px left, then to 50% and released: the try should go on (Skip enabled)`).toBe(true);
    });

    test('on /crumbs, a paused try dragged past the right end by its thumb ends the try', async ({ page, crumbsPage }) => {
      const slider = new PlaybackSlider(page);
      const playback = new StagePlayback(page);
      await crumbsPage.serve(CRUMBS_12.crumb);
      await crumbsPage.open();
      await crumbsPage.run();
      await crumbsPage.transport.pause();
      await crumbsPage.transport.seek(0.5, `${CRUMBS_12.name}, try 1 run and paused`);
      await expect.poll(async () => (await playback.state(CRUMBS_12.name)).button, { message: `${CRUMBS_12.name}, rail clicked at 50%: paused` }).toBe('Play');
      const from = await slider.describe();
      const drag = await slider.grab('right half', CRUMBS_12.name);
      await drag.moveTo('past the right end');
      await drag.release();
      const ctx = `${CRUMBS_12.name}, try 1 run, paused at ${from}, ${drag.describe('past the right end')} and released`;
      await soft.poll(() => slider.shown(), { message: `${ctx}: the slider should be at exactly 100`, timeout: 2_000 }).toBe(100);
      await soft.poll(async () => (await playback.state(ctx)).button, { message: `${ctx}: the run should be over (Replay offered)`, timeout: 2_000 }).toBe('Replay');
      await expect.poll(() => crumbsPage.canSkip(), { message: `${ctx}: the try should have ended (Skip disabled)`, timeout: 2_000 }).toBe(false);
    });
  });

  test.describe('B58: a key on the slider moves it from the value shown', () => {
    test('after Back to the start and Next step, an arrow moves exactly a tenth from the value shown', async ({ page, visualiser }) => {
      const slider = new PlaybackSlider(page);
      const playback = new StagePlayback(page);
      await visualiser.open('sorting-algorithms', BUBBLE.data);
      await visualiser.runToEnd('bubble');
      for (const step of [1, 2]) {
        for (const [key, by] of [['ArrowUp', 1], ['ArrowRight', 1], ['ArrowDown', -1], ['ArrowLeft', -1]] as const) {
          await visualiser.transport.rewind();
          await playback.stepTo(step, `${BUBBLE.name}, Back to the start`);
          const shown = await slider.shown();
          const ctx = `${BUBBLE.name}, Back to the start, Next step ×${step} (slider at ${await slider.describe()}), then ${key} on the slider`;
          const wanted = Math.round((shown + by / 10) * 10) / 10;
          await slider.press(key);
          await soft.poll(() => slider.shown(), { message: `${ctx}: the slider should show ${wanted}, a tenth from ${shown}`, timeout: 1_500, intervals: [50] }).toBe(wanted);
        }
      }
    });

    test('a run paused a few frames from an end shows neither end, and a key towards it goes there', async ({ page, visualiser }) => {
      const slider = new PlaybackSlider(page);
      const playback = new StagePlayback(page);
      await page.clock.install();
      await visualiser.open('sorting-algorithms', LONG.data);
      await visualiser.runToEnd('bubble');
      await visualiser.transport.setSpeed(0.25);
      const start = { button: 'Play', step: `Step 0 of ${LONG.steps}` } as const;
      const end = { button: 'Replay', step: `Step ${LONG.steps} of ${LONG.steps}` } as const;

      for (const key of ['Home', 'ArrowDown', 'ArrowLeft', 'PageDown']) {
        await visualiser.transport.rewind();
        await slider.playFrames(2);
        const ctx = `${LONG.name}, Back to the start, Play for two frames, Pause (slider at ${await slider.describe()})`;
        await playback.expectState(start, `${ctx}: paused in the first step`);
        soft(await slider.shown(), `${ctx}: the run has left the start, so the slider should show 0.1, not 0`).toBe(0.1);
        await slider.press(key);
        await slider.expectShown(0, `${ctx}, then ${key} on the slider: the slider should go to 0`);
        await playback.expectState(start, `${ctx}, then ${key} on the slider: the run should be at its start, paused`);
      }

      await visualiser.transport.skipToEnd(LONG.name);
      await visualiser.transport.stepBack();
      const last = await playback.position(`${LONG.name}, at the end, then Previous step`);
      const toEnd = await slider.framesToEnd(`${LONG.name}, Previous step from the end (${last?.step}), then Play`);
      // The same way takes a frame more or less from time to time, so two short of it may be the end.
      const frames = toEnd - 4;
      for (const key of ['End', 'ArrowUp', 'ArrowRight', 'PageUp']) {
        await visualiser.transport.stepBack();
        await playback.expectState({ button: 'Play', step: `Step ${last?.step} of ${LONG.steps}` }, `${LONG.name}, at the end, then Previous step`);
        await slider.playFrames(frames);
        const ctx = `${LONG.name}, Previous step from the end, then Play for ${frames} frames (the run ends in about ${toEnd}), Pause (slider at ${await slider.describe()})`;
        expect((await playback.state(ctx)).button, `${ctx}: the run should be paused just short of its end`).toBe('Play');
        soft(await slider.shown(), `${ctx}: the run has not reached the end, so the slider should show 99.9, not 100`).toBe(99.9);
        await slider.press(key);
        await slider.expectShown(100, `${ctx}, then ${key} on the slider: the slider should go to 100`);
        await playback.expectState(end, `${ctx}, then ${key} on the slider: the run should be over`);
      }
    });
  });
});
