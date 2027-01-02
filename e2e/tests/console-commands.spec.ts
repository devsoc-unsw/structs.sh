import { typingLine } from '../support/debugger-console';
import { openFiles, paneRows } from '../support/debugger-files';
import type { DebuggerPage } from '../support/debugger-page';
import { test, expect } from '../support/test';

/** The commands a user types at the console's prompt to manage files, with no program running. */

const FILES = { 'a.c': '', work: { 'main.c': '', sub: {} } };
const ROOT = 'structs.sh/root % ';
const WORK = 'structs.sh/root/work % ';

/** How long the page may take to show what a command did. */
const timeout = 2_000;

/** The console's lines, and the one being typed as it is drawn, with ▮ for the cursor. */
const shownConsole = async (debuggerPage: DebuggerPage) => ({
  lines: await debuggerPage.consoleLines(),
  typing: (await typingLine(debuggerPage, () => true)).drawn,
});
const consoleOf = (when: string) => ({ timeout, message: `${when}: the console's lines, and the line being typed as it is drawn (▮: the cursor)` });
const paneAfter = (when: string) => ({ timeout, message: `opened root and work${when}, and nothing typed or clicked since: the file pane's rows` });

test.describe('console commands', () => {
  test('touch, mkdir and rm show in the file pane at once', async ({ debuggerPage }) => {
    await openFiles(debuggerPage, FILES, ['root', 'work']);
    await expect.poll(() => paneRows(debuggerPage), paneAfter('')).toBe('root[open] a.c work[open] main.c sub[closed]');

    const steps = [
      { line: 'touch b.c', rows: 'root[open] a.c work[open] main.c sub[closed] b.c' },
      { line: 'mkdir docs', rows: 'root[open] a.c work[open] main.c sub[closed] b.c docs[closed]' },
      { line: 'rm a.c', rows: 'root[open] work[open] main.c sub[closed] b.c docs[closed]' },
      { line: 'cd work', rows: 'root[open] work[open] main.c sub[closed] b.c docs[closed]' },
      { line: 'touch new.c', rows: 'root[open] work[open] main.c sub[closed] new.c b.c docs[closed]' },
      { line: 'rm main.c', rows: 'root[open] work[open] sub[closed] new.c b.c docs[closed]' },
    ];
    const typed: string[] = [];
    for (const { line, rows } of steps) {
      await debuggerPage.typeLine(line);
      typed.push(line);
      await expect.poll(() => paneRows(debuggerPage), paneAfter(`, typed ${typed.join(', then ')}`)).toBe(rows);
    }
  });

  test('cd work/ gives a prompt without the extra slash', async ({ debuggerPage }) => {
    await openFiles(debuggerPage, FILES, ['root']);
    await debuggerPage.typeLine('cd work/');
    await expect.poll(() => shownConsole(debuggerPage), consoleOf('typed cd work/')).toEqual({ lines: [`${ROOT}cd work/`], typing: `${WORK}▮` });
    await debuggerPage.typeLine('pwd');
    await expect.poll(() => shownConsole(debuggerPage), consoleOf('typed cd work/, then pwd')).toEqual({ lines: [`${ROOT}cd work/`, `${WORK}pwd`, '/root/work'], typing: `${WORK}▮` });
  });

  test('a mkdir error is on a line of its own, and so is the next prompt', async ({ debuggerPage }) => {
    await openFiles(debuggerPage, FILES, ['root']);
    const refused = [`${ROOT}mkdir a/b`, 'mkdir: cannot create directory a/b'];
    const taken = [`${ROOT}mkdir work`, 'mkdir: work: File exists'];
    await debuggerPage.typeLine('mkdir a/b');
    await expect.poll(() => shownConsole(debuggerPage), consoleOf('typed mkdir a/b')).toEqual({ lines: refused, typing: `${ROOT}▮` });
    await debuggerPage.typeLine('mkdir work');
    await expect.poll(() => shownConsole(debuggerPage), consoleOf('typed mkdir a/b, then mkdir work (taken)')).toEqual({ lines: [...refused, ...taken], typing: `${ROOT}▮` });
    await debuggerPage.typeLine('pwd');
    await expect.poll(() => shownConsole(debuggerPage), consoleOf('typed mkdir a/b, mkdir work, then pwd')).toEqual({ lines: [...refused, ...taken, `${ROOT}pwd`, '/root'], typing: `${ROOT}▮` });
  });

  test('unknown commands report command not found and mkdir splits operands like touch', async ({ debuggerPage }) => {
    await openFiles(debuggerPage, FILES, ['root']);
    await debuggerPage.typeLine('cat a.c');
    const unknown = [`${ROOT}cat a.c`, 'cat: command not found'];
    await expect.poll(() => shownConsole(debuggerPage), consoleOf('typed unknown command cat a.c')).toEqual({ lines: unknown, typing: `${ROOT}▮` });

    await debuggerPage.typeLine('mkdir alpha beta');
    await expect.poll(() => paneRows(debuggerPage), paneAfter(', typed mkdir alpha beta')).toBe('root[open] a.c work[closed] alpha[closed] beta[closed]');
    await expect.poll(() => shownConsole(debuggerPage), consoleOf('typed cat a.c, then mkdir alpha beta')).toEqual({
      lines: [...unknown, `${ROOT}mkdir alpha beta`],
      typing: `${ROOT}▮`,
    });
  });
});
