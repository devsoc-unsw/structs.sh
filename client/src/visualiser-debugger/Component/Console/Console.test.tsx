// @vitest-environment jsdom
import '@/test/setup';
import { describe, expect, test } from 'vitest';
import { act, fireEvent, screen } from '@testing-library/react';
import {
  clickCompile,
  compiledFiles,
  endSession,
  fire,
  openFile,
  renderWithFiles,
  resetDebuggerAroundEachTest,
  startSession,
} from '@/test/debuggerSession';
import useConsolePathStore from '@/visualiser-debugger/Store/consolePathStore';
import Console from './Console';

const PROMPT = 'structs.sh/root % ';
const GCC_A = `${PROMPT}gcc -g a.c -o a`;

resetDebuggerAroundEachTest();

/** Shows the console with root/a.c, root/b.c and the folder root/work stored, and `open` open (nothing when ''). */
const showConsoleWith = (open: string) => {
  renderWithFiles({ 'a.c': 'A', 'b.c': 'B', work: {} }, <Console scrollToBottom={() => {}} />);
  openFile(open);
};
/** The gcc lines the console shows, as one string (`''` for none). */
const gccLines = () =>
  screen
    .queryAllByText(/gcc -g/)
    .map((line) => line.textContent)
    .join(' | ');
const input = () => screen.getByRole<HTMLInputElement>('textbox');
const type = (text: string) =>
  act(() => {
    fireEvent.change(input(), { target: { value: input().value + text } });
  });
const pressEnter = () =>
  act(() => {
    fireEvent.keyDown(input(), { key: 'Enter' });
  });

describe('the gcc line when a session starts', () => {
  test.each([
    { open: 'root/a.c', what: 'root/a.c open', lines: GCC_A },
    { open: '', what: 'nothing selected', lines: '' },
    { open: 'root/gone.c', what: 'the missing root/gone.c selected', lines: '' },
  ])('$what', ({ open, what, lines }) => {
    showConsoleWith(open);
    startSession();
    expect(gccLines(), `${what}, Compile, session started: gcc lines shown`).toBe(lines);
  });

  test.each([
    { then: 'root/b.c', what: 'root/b.c selected' },
    { then: '', what: 'no file selected any more' },
  ])('names the compiled file with $what before the session starts', ({ then, what }) => {
    showConsoleWith('root/a.c');
    clickCompile();
    openFile(then);
    const where = `root/a.c open, Compile, then ${what}`;
    expect(gccLines(), `${where}, session not started yet: gcc lines shown`).toBe('');
    fire((events) => events.sessionStarted());
    expect(compiledFiles(), `${where}: files the debugger compiled`).toEqual(['a.c']);
    expect(gccLines(), `${where}, session started: gcc lines shown`).toBe(GCC_A);
  });

  test('comes before the program output', () => {
    showConsoleWith('root/a.c');
    clickCompile();
    fire((events) => {
      events.sessionStarted();
      events.output('hello\n');
    });
    const shown = Array.from(
      screen.getByText('hello').parentElement?.children ?? [],
      (line) => line.textContent
    );
    expect(
      shown,
      'root/a.c open, Compile, session started and "hello" printed at once: console lines'
    ).toEqual([GCC_A, 'hello']);
  });

  test('a second session of another file names that file, once', () => {
    showConsoleWith('root/a.c');
    startSession();
    openFile('root/b.c');
    startSession();
    expect(
      gccLines(),
      'session of root/a.c, root/b.c selected, Compile, session started: gcc lines shown'
    ).toBe(`${PROMPT}gcc -g b.c -o a`);
  });

  test('deleting the open file during a session neither crashes nor prints another line', () => {
    showConsoleWith('root/a.c');
    startSession();
    act(() => {
      useConsolePathStore.getState().removeFile('a.c');
    });
    expect(gccLines(), 'root/a.c open, session started, then rm a.c: gcc lines shown').toBe(GCC_A);
  });
});

/** The stages in which a file may be selected; each starts with root/a.c open. */
const STAGES = [
  { stage: 'before any session', reach: () => {}, lines: '', prompt: PROMPT },
  { stage: 'during a session', reach: startSession, lines: GCC_A, prompt: '' },
  {
    stage: 'after a session',
    reach: () => {
      startSession();
      endSession();
    },
    lines: GCC_A,
    prompt: PROMPT,
  },
];

describe('selecting another file', () => {
  test.each(STAGES)('$stage prints no gcc line', ({ stage, reach, lines }) => {
    showConsoleWith('root/a.c');
    reach();
    openFile('root/b.c');
    expect(gccLines(), `${stage} of root/a.c, root/b.c selected: gcc lines shown`).toBe(lines);
    openFile('root/a.c');
    expect(gccLines(), `${stage} of root/a.c, root/a.c selected again: gcc lines shown`).toBe(
      lines
    );
  });

  test.each(STAGES)('$stage keeps the half-typed line', ({ stage, reach, prompt }) => {
    showConsoleWith('root/a.c');
    reach();
    type('12');
    expect(input().value, `${stage} of root/a.c, typed "12": console input`).toBe(`${prompt}12`);
    openFile('root/b.c');
    expect(
      input().value,
      `${stage} of root/a.c, typed "12", then root/b.c selected: console input`
    ).toBe(`${prompt}12`);
  });
});

describe('the console input', () => {
  test('is emptied when a session starts and shows the prompt when it ends', () => {
    showConsoleWith('root/a.c');
    type('l');
    startSession();
    expect(input().value, 'typed "l" at the prompt, then a session started: console input').toBe(
      ''
    );
    type('12');
    endSession();
    expect(input().value, 'typed "12" in the session, then it ended: console input').toBe(PROMPT);
  });

  test('shows the new folder in the prompt after cd', () => {
    showConsoleWith('root/a.c');
    type('cd work');
    pressEnter();
    expect(input().value, 'entered "cd work" at the prompt of root: console input').toBe(
      'structs.sh/root/work % '
    );
  });
});
