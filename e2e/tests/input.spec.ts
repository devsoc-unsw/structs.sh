import { test, expect } from '../support/test';

// Line numbers refer to e2e/programs/sum_input.c.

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
});
