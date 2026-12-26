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
});
