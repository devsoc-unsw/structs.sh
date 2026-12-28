import { consoleSidewaysScroll, drawnConsole } from '../support/debugger-console';
import type { DebuggerPage } from '../support/debugger-page';
import { test, expect } from '../support/test';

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

test.describe('input', () => {
  test('lines typed in the console reach the program, and Ctrl+D ends its input', async ({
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
});
