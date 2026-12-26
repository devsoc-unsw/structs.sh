import { MobileDebugger } from '../support/debugger-mobile';
import { test, expect } from '../support/test';

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

test('the debugger starts in Files through 860px and shows all panes above it', async ({ debuggerPage, page }) => {
  const mobile = new MobileDebugger(debuggerPage);
  await page.setViewportSize({ width: 860, height: 844 });
  await mobile.openWorkspace();
  await mobile.expectPane('Files');
  await expect(debuggerPage.console, 'Files should hide the console until Code opens').toBeHidden();

  await page.setViewportSize({ width: 861, height: 844 });
  await mobile.expectDesktop();
});

test('the phone tour follows the example from Files to Code, Variables and Diagram', async ({ debuggerPage }) => {
  const mobile = new MobileDebugger(debuggerPage);
  await mobile.openTourProgram('LinkedListWorkspace', 'linked_list_helper_fns.c');
  await expect(mobile.tourHeading, 'opening the example should introduce the editor').toHaveText('The Code Editor');
  await mobile.expectPane('Code');
  await mobile.advanceTour(11);
  await debuggerPage.compileButton.click();
  await mobile.expectTourStep(13);
  await mobile.expectPane('Variables');
  await mobile.advanceTour(13, 14);
  await mobile.expectTourStep(15);
  await mobile.expectPane('Diagram');
  await mobile.skipTour();
});

test('the phone tour keeps compile errors visible in Code', async ({ debuggerPage }) => {
  const mobile = new MobileDebugger(debuggerPage);
  await mobile.seedInvalidTourProgram();
  await mobile.openTourProgram('e2e', 'compile_error.c');
  await mobile.advanceTour(11);
  await debuggerPage.compileButton.click();
  await expect(debuggerPage.console, 'the tour should compile the selected invalid file').toContainText(
    'undeclared_variable',
  );
  await expect(debuggerPage.console, 'the tour should leave the compiler diagnostic visible').toBeVisible();
  await mobile.expectPane('Code');
});

test('Enter on a file opens its source in Code on a phone', async ({ debuggerPage }) => {
  const mobile = new MobileDebugger(debuggerPage);
  await debuggerPage.openPrograms('counter.c', 'hello.c');
  await mobile.select('Files');
  const file = mobile.fileButton('hello.c');
  await expect(file, 'Files should expose hello.c as a native button').toBeVisible();
  await file.press('Enter');
  await mobile.expectPane('Code');
  await mobile.expectUsableCode();
});

test('compiling an invalid file from Diagram reveals the diagnostics in Code', async ({ debuggerPage }) => {
  const mobile = new MobileDebugger(debuggerPage);
  await debuggerPage.openProgram('compile_error.c');
  await mobile.select('Diagram');
  await debuggerPage.compileButton.click();
  await expect(debuggerPage.console, 'compile_error.c should identify the invalid expression').toContainText(
    'undeclared_variable',
  );
  await expect(debuggerPage.console, 'compiling from Diagram should reveal the error to the user').toBeVisible();
  await mobile.expectPane('Code');
});

test('a phone keeps hello.c, its output and the current step across panes and desktop resize', async ({
  debuggerPage, page,
}) => {
  const mobile = new MobileDebugger(debuggerPage);
  await debuggerPage.openProgram('hello.c');
  await mobile.expectPane('Code');
  await mobile.expectUsableCode();
  await mobile.select('Files');
  await debuggerPage.selectProgram('hello.c');
  await mobile.expectPane('Code');

  await debuggerPage.startSession();
  await debuggerPage.stepUntilLine(4); // printf
  await mobile.select('Variables');
  await expect(debuggerPage.configurePanel, 'Variables should open Configure').toBeVisible();
  const inspect = mobile.inspectTab;
  await inspect.click();
  await expect(inspect, 'Variables should allow switching to Inspect').toHaveAttribute('aria-selected', 'true');

  await mobile.select('Diagram');
  await debuggerPage.stepForward();
  await mobile.select('Code');
  await expect(debuggerPage.console, 'stepping over printf in Diagram should produce output').toContainText('hello from structs');
  await mobile.select('Files');
  await mobile.select('Code');
  await mobile.expectUsableCode();
  await expect(debuggerPage.console, 'returning from Files should preserve output').toContainText('hello from structs');
  expect(await debuggerPage.currentLine(), 'returning to Code should highlight return on line 5').toBe(5);

  await page.setViewportSize({ width: 1280, height: 844 });
  await mobile.expectDesktop();
  await expect(debuggerPage.console, 'desktop resize should preserve console output').toContainText('hello from structs');
  expect(await debuggerPage.currentLine(), 'desktop resize should keep the current line').toBe(5);
  await debuggerPage.stepBack();
  expect(await debuggerPage.currentLine(), 'step back after resize should return to printf').toBe(4);
});
