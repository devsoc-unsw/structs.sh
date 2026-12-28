import type { DebuggerPage } from '../support/debugger-page';
import { ConfigureTab } from '../support/debugger-configure';
import { test, expect } from '../support/test';

const PROGRAM = 'linked_list.c';
/** prepend's first line: the step before it is still in main. */
const PREPEND = 9;
const TYPES = ['struct node'];
const MAIN = ['struct node * list', 'int done'];
const IN_PREPEND = ['struct node * head', 'int value', 'struct node * n'];

/** Opens linked_list.c, compiles it and steps into prepend, with both sections open. */
const stepIntoPrepend = async (debuggerPage: DebuggerPage): Promise<ConfigureTab> => {
  const configure = new ConfigureTab(debuggerPage);
  await debuggerPage.openProgram(PROGRAM);
  await debuggerPage.startSession();
  await debuggerPage.stepUntilLine(PREPEND);
  await expect(configure.listed('Types'), 'linked_list.c, stepped into prepend: Types lists').toHaveText(TYPES);
  await expect(
    configure.listed('Stack Variable'),
    'linked_list.c, stepped into prepend: Stack Variable lists',
  ).toHaveText(IN_PREPEND);
  return configure;
};

test.describe('the variables listed in Configure', () => {
  test('follow Step back and Step forward', async ({ debuggerPage }) => {
    const configure = await stepIntoPrepend(debuggerPage);
    await debuggerPage.stepBack();
    await expect(
      configure.listed('Stack Variable'),
      'linked_list.c, stepped into prepend, then back to main: Stack Variable lists',
    ).toHaveText(MAIN);
    await debuggerPage.stepForward();
    await expect(
      configure.listed('Stack Variable'),
      'linked_list.c, back to main, then forward into prepend again: Stack Variable lists',
    ).toHaveText(IN_PREPEND);
  });

  test('follow the timeline slider', async ({ debuggerPage }) => {
    const configure = await stepIntoPrepend(debuggerPage);
    await configure.slideTo('first');
    await expect(
      configure.listed('Stack Variable'),
      'linked_list.c, the slider moved from prepend to the first step, in main: Stack Variable lists',
    ).toHaveText(MAIN);
    await configure.slideTo('last');
    await expect(
      configure.listed('Stack Variable'),
      'linked_list.c, the slider moved to the last step, in prepend: Stack Variable lists',
    ).toHaveText(IN_PREPEND);
  });

  test('are none after another Compile, until a step is shown', async ({ debuggerPage }) => {
    const configure = await stepIntoPrepend(debuggerPage);
    await debuggerPage.startSession();
    await expect(
      configure.listed('Stack Variable'),
      'linked_list.c, compiled again, no step shown yet: Stack Variable lists',
    ).toHaveText([]);
    await debuggerPage.stepForward();
    await expect(
      configure.listed('Stack Variable'),
      'linked_list.c, compiled again, at the first step, in main: Stack Variable lists',
    ).toHaveText(MAIN);
  });
});

test.describe('a section of Configure', () => {
  test('stays closed when Inspect is visited, and Enter opens it', async ({ debuggerPage }) => {
    const configure = await stepIntoPrepend(debuggerPage);
    await configure.header('Stack Variable').click();
    await expect(
      configure.listed('Stack Variable'),
      'linked_list.c, Stack Variable closed: Stack Variable lists',
    ).toHaveText([]);

    await configure.openTab('Inspect');
    await configure.openTab('Configure');
    await expect(
      configure.listed('Types'),
      'linked_list.c, Stack Variable closed, Inspect visited: Types lists',
    ).toHaveText(TYPES);
    await expect(
      configure.listed('Stack Variable'),
      'linked_list.c, Stack Variable closed, Inspect visited: Stack Variable lists',
    ).toHaveText([]);

    await configure.pressOnHeader('Stack Variable', 'Enter');
    await expect(
      configure.listed('Stack Variable'),
      'linked_list.c, Enter pressed on the closed Stack Variable header: Stack Variable lists',
    ).toHaveText(IN_PREPEND);
    await expect(
      configure.listed('Types'),
      'linked_list.c, Enter pressed on the closed Stack Variable header: Types lists',
    ).toHaveText(TYPES);
  });

  for (const key of ['Enter', 'Space'] as const) {
    test(`closes and opens with ${key} on its header`, async ({ debuggerPage }) => {
      const configure = await stepIntoPrepend(debuggerPage);
      const header = configure.header('Stack Variable');
      await configure.pressOnHeader('Stack Variable', key);
      await expect(
        configure.listed('Stack Variable'),
        `linked_list.c, ${key} pressed on the open Stack Variable header: Stack Variable lists`,
      ).toHaveText([]);
      await expect(header, `${key} pressed on the header: aria-expanded`).toHaveAttribute('aria-expanded', 'false');
      await expect(header, `${key} pressed on the header: it keeps the focus`).toBeFocused();

      await configure.pressOnHeader('Stack Variable', key);
      await expect(
        configure.listed('Stack Variable'),
        `linked_list.c, ${key} pressed twice on the header: Stack Variable lists`,
      ).toHaveText(IN_PREPEND);
      await expect(header, `${key} pressed twice on the header: aria-expanded`).toHaveAttribute(
        'aria-expanded',
        'true',
      );
    });
  }

  test('stays closed after a Compile, and is open after a reload', async ({ debuggerPage }) => {
    const configure = await stepIntoPrepend(debuggerPage);
    await configure.header('Types').click();
    await configure.header('Stack Variable').click();
    await expect(configure.listed('Types'), 'linked_list.c, both sections closed: Types lists').toHaveText([]);
    await expect(
      configure.listed('Stack Variable'),
      'linked_list.c, both sections closed: Stack Variable lists',
    ).toHaveText([]);

    await debuggerPage.startSession();
    await debuggerPage.stepForward();
    await expect(
      configure.listed('Types'),
      'linked_list.c, both sections closed, compiled again, at the first step: Types lists',
    ).toHaveText([]);
    await expect(
      configure.listed('Stack Variable'),
      'linked_list.c, both sections closed, compiled again, at the first step: Stack Variable lists',
    ).toHaveText([]);

    await configure.reload(PROGRAM);
    await debuggerPage.startSession();
    await debuggerPage.stepForward();
    await expect(
      configure.listed('Types'),
      'linked_list.c, both sections closed, reloaded, at the first step: Types lists',
    ).toHaveText(TYPES);
    await expect(
      configure.listed('Stack Variable'),
      'linked_list.c, both sections closed, reloaded, at the first step: Stack Variable lists',
    ).toHaveText(MAIN);
  });
});

test.describe('a compile error', () => {
  for (const chosen of ['Configure', 'Inspect'] as const) {
    test(`leaves the ${chosen} tab selected`, async ({ debuggerPage }) => {
      const configure = new ConfigureTab(debuggerPage);
      await debuggerPage.openProgram('compile_error.c');
      await configure.openTab(chosen);
      await debuggerPage.compileButton.click();
      await expect(debuggerPage.console, 'compile_error.c compiled: the console shows the error').toContainText(
        'undeclared_variable',
      );
      await expect(
        configure.tab(chosen),
        `compile_error.c compiled with ${chosen} open: that tab is still selected`,
      ).toHaveAttribute('aria-selected', 'true');
    });
  }
});
