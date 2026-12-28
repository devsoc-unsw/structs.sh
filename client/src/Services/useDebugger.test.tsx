// @vitest-environment jsdom
import '@/test/setup';
import { screen } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import {
  clickCompile,
  compiledFiles,
  fire,
  openFile,
  renderWithFiles,
  resetDebuggerAroundEachTest,
  startSession,
} from '@/test/debuggerSession';
import { useFrontendStateStore } from '@/visualiser-debugger/Store/frontendStateStore';
import { useGlobalStore } from '@/visualiser-debugger/Store/globalStateStore';
import { useToastStateStore } from '@/visualiser-debugger/Store/toastStateStore';
import type { ProgramState } from '@/visualiser-debugger/Types/programState';

const stateOn = (lineNumber: number): ProgramState => ({
  location: { fileName: 'list.c', lineText: '', lineNumber, function: 'main' },
  variables: {},
  heap: {},
});

const page = () => {
  const { states, isActive } = useFrontendStateStore.getState();
  return {
    lines: states.map(({ programState }) => programState.location.lineNumber),
    console: useGlobalStore.getState().consoleChunks.join(''),
    canPlay:
      isActive && !(screen.getByRole('button', { name: 'Play' }) as HTMLButtonElement).disabled,
  };
};
const toast = () => useToastStateStore.getState().currentToastMessage?.content;

describe('Compile with no file open', () => {
  resetDebuggerAroundEachTest();

  test('says so, and compiles nothing', () => {
    renderWithFiles({ 'list.c': 'L' }, null);
    clickCompile();
    expect(toast(), 'no file open, clicked Compile: toast').toBe('No file being selected');
    expect(compiledFiles(), 'no file open, clicked Compile: files compiled').toEqual([]);
  });

  test('leaves the session of the file closed since as it was, as its program is still running', () => {
    renderWithFiles({ 'list.c': 'L' }, null);
    openFile('root/list.c');
    startSession();
    fire((events) => {
      events.state(stateOn(3));
      events.output('Enter a number: ');
    });
    const before = page();
    openFile('');

    clickCompile();
    const where = 'list.c in a session on line 3, then closed, and Compile clicked';
    expect(toast(), `${where}: toast`).toBe('No file being selected');
    expect(page(), `${where}: steps, console and Play, against before the click`).toEqual(before);
    expect(before.lines, 'test setup: lines of list.c shown before the click').toEqual([3]);

    fire((events) => events.state(stateOn(4)));
    expect(page().lines, `${where}, then the program's next step: lines shown`).toEqual([3, 4]);
  });
});
