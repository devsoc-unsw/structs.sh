import { MobileDebugger } from '../support/debugger-mobile';
import { expect, test } from '../support/test';

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

test.describe('phone debugger sessions', () => {
  test('restarting the tour with root expanded takes one root click to show its contents', async ({ debuggerPage }) => {
    const mobile = new MobileDebugger(debuggerPage);
    await mobile.openWorkspace();
    await mobile.rootFolder.click();
    await expect(mobile.rootFolder, 'root should already be open before the tour starts').toHaveAttribute('aria-expanded', 'true');
    await mobile.startTourButton.click();
    await mobile.advanceTour(1, 2, 3, 4, 5, 6, 7);
    await expect(mobile.tourHeading, 'the tour should ask to open root').toHaveText('Opening the Root Directory');
    await mobile.rootFolder.click();
    await expect(mobile.tourHeading, 'one root click should advance the tour').toHaveText('Root Directory Content');
    await expect(mobile.rootFolder, 'the tour should show the root contents').toHaveAttribute('aria-expanded', 'true');
  });

  test('restarting the tour during compilation keeps the selected program and session', async ({ debuggerPage }) => {
    const mobile = new MobileDebugger(debuggerPage);
    await debuggerPage.openProgram('hello.c');
    await mobile.expectUsableCode();
    await mobile.startTourDuringCompile();
    await mobile.skipTour();
    await expect(debuggerPage.stepForwardButton, 'hello.c should finish compiling and allow stepping').toBeEnabled();
    await expect(mobile.editingHello, 'skipping the tour should keep hello.c selected').toBeVisible();
    await mobile.expectUsableCode();
    await expect(debuggerPage.console, 'the console should retain the hello.c compile command').toContainText(/gcc .*hello\.c/);
  });

  test('the session start notification leaves the Diagram lock tappable', async ({ debuggerPage }) => {
    const mobile = new MobileDebugger(debuggerPage);
    await debuggerPage.openProgram('hello.c');
    await mobile.select('Diagram');
    await debuggerPage.startSession();
    await mobile.unlockDuringSessionNotification();
  });

  test('the session start notification leaves the Files toolbar tappable', async ({ debuggerPage }) => {
    const mobile = new MobileDebugger(debuggerPage);
    await debuggerPage.openProgram('hello.c');
    await mobile.select('Files');
    await debuggerPage.startSession();
    await mobile.createFolderDuringSessionNotification();
  });

  test('tapping a control under the timeline value label presses that control', async ({ debuggerPage }) => {
    const mobile = new MobileDebugger(debuggerPage);
    await debuggerPage.openProgram('counter.c');
    await debuggerPage.startSession();
    for (let i = 0; i < 6; i++) await debuggerPage.stepForward();
    await expect(mobile.timeline, 'six steps of counter.c should load timeline steps 0 to 5').toHaveAttribute('max', '5');

    // Soft, so one run reports every control the label blocks.
    const back = await mobile.tapUnderTimelineLabel(debuggerPage.stepBackButton, 'Step back', 5);
    expect(back.jump, `${back.tap}: a slider jump must not land on 4, or it would look like Step back`).not.toBe(4);
    await expect.soft(mobile.timeline,
      `${back.tap}: Step back should go from step 5 to 4; step ${back.jump} is where a slider jump lands, so Step back was not pressed`,
    ).toHaveValue('4');

    await mobile.tapTimelineAt(2 / 5);
    await expect(mobile.timeline, 'tapping the timeline itself 2/5 of the way along should still jump to step 2 of 5').toHaveValue('2');

    const stepBeforePlay = 3;
    const play = await mobile.tapUnderTimelineLabel(mobile.playButton, 'Play', stepBeforePlay);
    await expect.poll(async () => Number(await mobile.timeline.getAttribute('max')), {
      message: `${play.tap}: Play should load more steps, raising the timeline max above 5; an unchanged max means Play was not pressed`,
    }).toBeGreaterThan(5);
    await expect(mobile.playButton, `${play.tap}: Play should return when buffering finishes`).toHaveAccessibleName('Play');
    await expect(mobile.timeline,
      `${play.tap}: loading more steps should keep step ${stepBeforePlay} selected`,
    ).toHaveValue(String(stepBeforePlay));
  });
});
