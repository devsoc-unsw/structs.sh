import { consoleSidewaysScroll, drawnConsole, typingLine, type TypingLine } from '../support/debugger-console';
import type { DebuggerPage } from '../support/debugger-page';
import { test, expect } from '../support/test';
import type { Page } from '@playwright/test';

// Line numbers refer to e2e/programs/sum_input.c.

/**
 * Checks the console's rows as they are drawn, with ▮ for the cursor (see drawnConsole). Goes on
 * after a mismatch, so that one run shows every step that is wrong. Returns what is drawn.
 */
const expectDrawn = async (debuggerPage: DebuggerPage, when: string, expected: string[]) => {
  const drawn = await drawnConsole(debuggerPage);
  const rows = drawn.map((row) => row.text);
  const show = (lines: string[]) => lines.map((line) => `\n    |${line}`).join('');
  expect
    .soft(
      rows,
      `${when}: where the console draws its text and the cursor (▮), one row per drawn line\n` +
        `  expected:${show(expected)}\n  drawn:${show(rows)}\n`,
    )
    .toEqual(expected);
  return drawn;
};

/** Where a key puts the caret when macOS and Linux differ: only the drawn cursor is checked, against the input's real caret. */
const UP_TO_BROWSER = null;

/**
 * Follows the console's cursor (▮) through a list of keys. After each one the input must hold the
 * expected line with its caret at ▮, and the console must draw exactly that. `expectFollowed` fails
 * with every step so far, so that one run shows all that is wrong.
 */
const followCursor = ({ debuggerPage, page }: { debuggerPage: DebuggerPage; page: Page }, context: string) => {
  const steps: { wrong: boolean; text: string }[] = [];
  const after = async (what: string, action: () => Promise<unknown>, expected: string | null) => {
    await action();
    const isRight = ({ held, drawn }: TypingLine) => drawn === held && (expected === null || held === expected);
    const line = await typingLine(debuggerPage, isRight);
    const wanted = expected === null ? 'wherever the input has its caret' : `"${expected}"`;
    const selection = line.selection && ` (${line.selection})`;
    const text = `${what}: expected ${wanted}; the input holds "${line.held}"${selection}, the console draws "${line.drawn}"`;
    steps.push({ wrong: !isRight(line), text });
  };
  return {
    after,
    type: (text: string, expected: string) => after(`typed ${text}`, () => page.keyboard.type(text), expected),
    press: (key: string, expected: string | null) => after(`pressed ${key}`, () => page.keyboard.press(key), expected),
    /** Holds the key down, or repeats it if it is held already. Release it afterwards. */
    hold: (key: string, expected: string) => after(`held ${key} down, not released`, () => page.keyboard.down(key), expected),
    release: (key: string, expected: string) => after(`released ${key}`, () => page.keyboard.up(key), expected),
    expectFollowed: () => {
      const wrong = steps.filter((step) => step.wrong);
      expect
        .soft(
          wrong.map((step) => step.text),
          `${context}: after every step the input should hold the expected line, and the console should draw the same text ` +
            `with its cursor (▮) at the input's caret (the moving end of a selection); ${wrong.length} of ${steps.length} steps are wrong (✗):\n` +
            steps.map((step) => `  ${step.wrong ? '✗' : '✓'} ${step.text}\n`).join(''),
        )
        .toEqual([]);
    },
  };
};

test.describe('input', () => {
  test('lines typed in the console reach the program, and Ctrl+D ends its input', { tag: '@cross-browser' }, async ({
    debuggerPage,
  }) => {
    await debuggerPage.openProgram('sum_input.c');
    await debuggerPage.startSession();
    await debuggerPage.stepUntilLine(6); // while (scanf(...) == 1)

    await debuggerPage.typeLine('2');
    await debuggerPage.typeLine('3');
    await debuggerPage.sendEndOfFile();
    await debuggerPage.runToEnd();

    await expect(debuggerPage.console).toContainText('total 5');
  });

  test('a prompt shows while the program waits, and the typed line goes on after it', async ({
    debuggerPage,
  }) => {
    const command = 'structs.sh/root % gcc -g list_length_recursive.c -o a';
    const expectConsole = async (when: string, lines: string[]) => {
      const shown = await debuggerPage.consoleLines();
      expect(
        shown,
        `list_length_recursive.c, ${when}: the console's lines, each prompt once and before its answer; ` +
          `expected ${JSON.stringify([command, ...lines])}, shown ${JSON.stringify(shown)}`,
      ).toEqual([command, ...lines]);
    };
    await debuggerPage.openExample('2521_Tut02', 'list_length_recursive.c');
    await debuggerPage.startSession();

    await debuggerPage.stepUntilWaitingForInput();
    await expectConsole('waiting for the size, nothing typed', ['Enter list size: ']);

    await debuggerPage.typeLine('2');
    await expectConsole('after typing 2', ['Enter list size: 2']);

    await debuggerPage.stepUntilWaitingForInput();
    await expectConsole('waiting for the first value', ['Enter list size: 2', 'Enter list values: ']);

    await debuggerPage.typeLine('5');
    await debuggerPage.stepUntilWaitingForInput();
    await debuggerPage.typeLine('6');
    await debuggerPage.runToEnd();
    await expectConsole('after typing 2, 5 and 6 and stepping to the end', [
      'Enter list size: 2',
      'Enter list values: 5',
      '6',
      'List: 5 -> 6 -> X',
      'Length of linked list: 2',
      'The program finished with exit code 0.',
    ]);
  });

  test('an answer is typed right after its prompt, and stays there on Enter', async ({
    debuggerPage,
    page,
  }) => {
    const command = 'structs.sh/root % gcc -g list_length_recursive.c -o a';
    const program = 'list_length_recursive.c';
    await debuggerPage.openExample('2521_Tut02', program);
    await debuggerPage.startSession();
    await debuggerPage.stepUntilWaitingForInput();
    await expectDrawn(debuggerPage, `${program} waiting after its prompt "Enter list size: " (no newline), nothing typed`, [
      command,
      'Enter list size: ▮',
    ]);

    await debuggerPage.console.click();
    await page.keyboard.type('1');
    await expectDrawn(debuggerPage, `${program}, typed 1, no Enter`, [command, 'Enter list size: 1▮']);
    await page.keyboard.type('2');
    const typed = await expectDrawn(debuggerPage, `${program}, typed 12, no Enter`, [command, 'Enter list size: 12▮']);

    await page.keyboard.press('Enter');
    const entered = await expectDrawn(debuggerPage, `${program}, typed 12 and Enter`, [
      command,
      'Enter list size: 12',
      '▮',
    ]);
    const topOf12 = (rows: typeof typed) => rows.find((row) => /12▮?$/.test(row.text))?.top ?? NaN;
    const moved = topOf12(entered) - topOf12(typed);
    expect
      .soft(
        Math.abs(moved),
        `${program}: pressing Enter should leave the typed 12 where it was, within 2px; ` +
          `its row moved by ${Math.abs(moved)}px, from y ${topOf12(typed)} to y ${topOf12(entered)}`,
      )
      .toBeLessThanOrEqual(2);

    await page.keyboard.type('5');
    await expectDrawn(
      debuggerPage,
      `${program}, typed 12, Enter and 5 without clicking the console again (it should keep the focus)`,
      [command, 'Enter list size: 12', '5▮'],
    );

    await debuggerPage.stepUntilWaitingForInput();
    await expectDrawn(
      debuggerPage,
      `${program}, stepped until the next prompt "Enter list values: " was printed, with 5 already typed but not entered`,
      [command, 'Enter list size: 12', 'Enter list values: 5▮'],
    );
  });

  test('after a finished line, or with no output, typing has a line of its own', async ({
    debuggerPage,
    page,
  }) => {
    const command = 'structs.sh/root % gcc -g sum_input.c -o a';
    await debuggerPage.openProgram('sum_input.c');
    await expectDrawn(debuggerPage, 'sum_input.c before Compile, no output yet', ['structs.sh/root % ▮']);

    await debuggerPage.startSession();
    await debuggerPage.stepUntilLine(6); // while (scanf(...) == 1)
    await expectDrawn(debuggerPage, 'sum_input.c on line 6, nothing printed or typed', [command, '▮']);

    await debuggerPage.console.click();
    await page.keyboard.type('2');
    await expectDrawn(debuggerPage, 'sum_input.c on line 6, typed 2, no Enter', [command, '2▮']);
    await page.keyboard.press('Enter');
    await expectDrawn(debuggerPage, 'sum_input.c on line 6, typed 2 and Enter', [command, '2', '▮']);

    await debuggerPage.sendEndOfFile();
    await debuggerPage.runToEnd();
    await expectDrawn(debuggerPage, 'sum_input.c stepped to its end after 2, Enter and Ctrl+D', [
      command,
      '2',
      'total 2',
      'The program finished with exit code 0.',
      'structs.sh/root % ▮',
    ]);
  });

  test('a long answer after a prompt wraps at the edge of a narrow console', async ({
    debuggerPage,
    page,
  }) => {
    const prompt = 'Enter list size: ';
    const answer = '1234567890'.repeat(7);
    const width = 320;
    await debuggerPage.openExample('2521_Tut02', 'list_length_recursive.c');
    await debuggerPage.startSession();
    await debuggerPage.stepUntilWaitingForInput();
    await page.setViewportSize({ width, height: 720 });
    await debuggerPage.console.click();
    const context = `list_length_recursive.c in a ${width}px wide window, waiting after "${prompt}"`;

    // One character at a time, because the cursor sticks out furthest when the text just fills a row.
    const scrolls: { typed: number; px: number }[] = [];
    for (let length = 1; length <= answer.length; length++) {
      await page.keyboard.type(answer[length - 1]);
      scrolls.push({ typed: length, px: await consoleSidewaysScroll(debuggerPage) });
    }
    const sideways = scrolls.filter(({ px }) => px > 0).map(({ typed, px }) => `${px}px with ${typed} typed`);
    expect
      .soft(
        sideways,
        `${context}: the console should never scroll sideways while ${answer.length} digits are typed one by one, ` +
          `the cursor at the end of a full row included; it could be scrolled by: ${sideways.join(', ') || 'nothing'}`,
      )
      .toEqual([]);

    /** The rows from the prompt on, without the cursor. */
    const answerRows = async () => {
      const rows = (await drawnConsole(debuggerPage)).map((row) => row.text);
      return rows.slice(rows.findIndex((row) => row.startsWith(prompt))).map((row) => row.replace('▮', ''));
    };
    const typed = await answerRows();
    expect
      .soft(
        typed[0].length,
        `${context}, typed ${answer.length} digits, no Enter: the digits should start on the prompt's row, right after it, ` +
          `and go on below; expected the first row to be longer than "${prompt}", drawn rows: ${JSON.stringify(typed)}`,
      )
      .toBeGreaterThan(prompt.length);
    expect
      .soft(
        typed.join(''),
        `${context}, typed ${answer.length} digits, no Enter: the rows from the prompt on, joined, should be the prompt and the digits, ` +
          `each row starting at the console's left edge ("[Npx gap]" marks text that doesn't); drawn rows: ${JSON.stringify(typed)}`,
      )
      .toBe(prompt + answer);

    await page.keyboard.press('Enter');
    const entered = (await answerRows()).filter((row) => row !== '');
    expect
      .soft(
        entered,
        `${context}, typed ${answer.length} digits and Enter: every digit should stay on the row it was typed on; ` +
          `rows before Enter ${JSON.stringify(typed)}, after ${JSON.stringify(entered)}`,
      )
      .toEqual(typed);
  });

  test('the cursor starts over after Enter, and follows Home, End and the arrows', async ({ debuggerPage, page }) => {
    await debuggerPage.openProgram('sum_input.c');
    await debuggerPage.startSession();
    await debuggerPage.stepUntilLine(6); // while (scanf(...) == 1)
    await debuggerPage.console.click();

    const cursor = followCursor({ debuggerPage, page }, 'sum_input.c waiting on line 6');
    await cursor.type('1234', '1234▮');
    await cursor.hold('ArrowLeft', '123▮4');
    await cursor.hold('ArrowLeft', '12▮34');
    await cursor.release('ArrowLeft', '12▮34');
    await cursor.press('ArrowRight', '123▮4');
    await cursor.press('Enter', '▮');
    await cursor.type('5', '5▮');
    await cursor.type('6', '56▮');
    await cursor.type('7', '567▮');
    // The same text selected backward, then forward: only the moving end changes.
    await cursor.press('Shift+ArrowLeft', '56▮7');
    await cursor.press('Shift+ArrowLeft', '5▮67');
    await cursor.press('Shift+ArrowLeft', '▮567');
    await cursor.press('ControlOrMeta+a', '567▮');
    for (const key of ['Home', 'ArrowRight', 'End', 'ArrowLeft', 'ArrowUp', 'ArrowDown']) {
      await cursor.press(key, UP_TO_BROWSER);
    }
    await cursor.press('Enter', '▮');
    await cursor.type('8', '8▮');
    cursor.expectFollowed();
  });

  test('a line edited in the middle is drawn as edited, and reaches the program', async ({ debuggerPage, page }) => {
    await debuggerPage.openProgram('sum_input.c');
    await debuggerPage.startSession();
    await debuggerPage.stepUntilLine(6); // while (scanf(...) == 1)
    await debuggerPage.console.click();

    const cursor = followCursor({ debuggerPage, page }, 'sum_input.c waiting on line 6');
    await cursor.type('13', '13▮');
    await cursor.press('ArrowLeft', '1▮3');
    await cursor.type('2', '12▮3');
    await cursor.press('Delete', '12▮');
    await cursor.press('Delete', '12▮'); // nothing after the caret
    await cursor.press('ArrowLeft', '1▮2');
    await cursor.press('Backspace', '▮2');
    await cursor.type('34', '34▮2');
    await cursor.press('ArrowRight', '342▮');
    await cursor.press('ArrowLeft', '34▮2');
    await cursor.press('Enter', '▮');
    cursor.expectFollowed();

    await debuggerPage.sendEndOfFile();
    await debuggerPage.runToEnd();
    const shown = await debuggerPage.consoleLines();
    expect(
      shown,
      `sum_input.c, given the one line 342 (typed 13 and edited to 342) and Ctrl+D: the console should show that line ` +
        `and the program's "total 342"; shown ${JSON.stringify(shown)}`,
    ).toEqual(['structs.sh/root % gcc -g sum_input.c -o a', '342', 'total 342', 'The program finished with exit code 0.']);
  });

  test('the cursor starts over with each session, and is right at the shell prompt', async ({ debuggerPage, page }) => {
    const prompt = 'structs.sh/root % ';
    await debuggerPage.openProgram('sum_input.c');
    await debuggerPage.console.click();

    const cursor = followCursor({ debuggerPage, page }, 'sum_input.c, from the prompt before Compile to the prompt after its end');
    await cursor.type('89', `${prompt}89▮`);
    await cursor.press('ArrowLeft', `${prompt}8▮9`);
    await cursor.after('clicked Compile, session started', () => debuggerPage.startSession(), '▮');
    await debuggerPage.sendEndOfFile();
    await cursor.type('5', '5▮');
    await cursor.type('67', '567▮');
    await cursor.press('ArrowLeft', '56▮7');
    await cursor.after('stepped to the end with 567 not entered', () => debuggerPage.runToEnd(), `${prompt}▮`);

    await debuggerPage.console.click();
    await cursor.type('pd', `${prompt}pd▮`);
    await cursor.press('ArrowLeft', `${prompt}p▮d`);
    await cursor.type('w', `${prompt}pw▮d`);
    await cursor.press('Enter', `${prompt}▮`);
    await cursor.press('ArrowLeft', 'structs.sh/root %▮ ');
    await cursor.press('Enter', `${prompt}▮`);
    // The page refuses an edit that would change the prompt, and the browser then moves the caret to the end.
    await cursor.press('ArrowLeft', 'structs.sh/root %▮ ');
    await cursor.after('inserted x with no key event, refused', () => page.keyboard.insertText('x'), `${prompt}▮`);
    await cursor.press('ArrowLeft', 'structs.sh/root %▮ ');
    await cursor.press('Backspace', `${prompt}▮`);
    cursor.expectFollowed();

    const shown = await debuggerPage.consoleLines();
    expect(
      shown,
      `after sum_input.c ended: "pd" edited to "pwd" in the middle and entered at the prompt should run pwd, which prints /root; ` +
        `shown ${JSON.stringify(shown)}`,
    ).toEqual(expect.arrayContaining([`${prompt}pwd`, '/root']));
  });
});
