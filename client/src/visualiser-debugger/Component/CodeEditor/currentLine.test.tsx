// @vitest-environment jsdom
import '@/test/setup';
import type { Ace } from 'ace-builds';
import { describe, expect, test } from 'vitest';
import { act } from '@testing-library/react';
import {
  clickCompile,
  endSession,
  fire,
  openFile,
  renderWithFiles,
  resetDebuggerAroundEachTest,
  startSession,
} from '@/test/debuggerSession';
import { useFrontendStateStore } from '@/visualiser-debugger/Store/frontendStateStore';
import CodeEditor from './CodeEditor';

const SIX_LINES = '// 1\n// 2\n// 3\n// 4\n// 5\n// 6';
/** The lines the session's three steps are on. */
const STEP_LINES = [2, 4, 5];

resetDebuggerAroundEachTest();

/** Shows the editor with root/a.c open; root/b.c and another a.c in root/work are stored too. */
const showEditor = () => {
  const { container } = renderWithFiles(
    { 'a.c': SIX_LINES, 'b.c': `${SIX_LINES} b`, work: { 'a.c': `${SIX_LINES} work` } },
    <CodeEditor />
  );
  openFile('root/a.c');
  const host = container.querySelector('.ace_editor') as
    | (Element & { env?: { editor?: Ace.Editor } })
    | null;
  const editor = host?.env?.editor;
  if (!editor) throw new Error('test setup: the code editor did not mount an Ace editor');
  return editor;
};

/** The highlighted lines, counted from 1. Before the first step the marker may sit above the text. */
const highlighted = (editor: Ace.Editor) =>
  Object.values(editor.session.getMarkers(false))
    .filter(({ clazz }) => clazz === 'current-line-marker')
    .map(({ range }) => (range?.start.row ?? NaN) + 1)
    .filter((line) => !(line < 1));

const sendSteps = () =>
  fire((events) =>
    STEP_LINES.forEach((lineNumber) =>
      events.state({
        location: { fileName: 'a.c', lineText: '', lineNumber, function: 'main' },
        variables: {},
        heap: {},
      })
    )
  );
const showStep = (index: number) =>
  act(() => {
    useFrontendStateStore.getState().jumpToState(index);
  });
/** A session of root/a.c at its second step, on line 4. */
const debugFileA = () => {
  const editor = showEditor();
  startSession();
  sendSteps();
  showStep(1);
  return editor;
};
const AT_STEP = 'root/a.c compiled, at a step on line 4';

const OTHER_FILES = [
  { path: 'root/b.c', what: 'root/b.c selected' },
  { path: 'root/work/a.c', what: 'root/work/a.c (same name) selected' },
  { path: '', what: 'no file open any more' },
];

describe('the highlighted current line', () => {
  test('follows the steps in the debugged file', () => {
    const editor = debugFileA();
    expect(highlighted(editor), `${AT_STEP}: highlighted lines`).toEqual([4]);
    showStep(2);
    expect(highlighted(editor), `${AT_STEP}, then at the next, on line 5: highlighted`).toEqual([
      5,
    ]);
  });

  test.each(OTHER_FILES)('is not shown with $what, and comes back', ({ path, what }) => {
    const editor = debugFileA();
    openFile(path);
    expect(highlighted(editor), `${AT_STEP}, ${what}: highlighted lines`).toEqual([]);
    showStep(0);
    expect(highlighted(editor), `${AT_STEP}, ${what}, stepped to line 2: highlighted`).toEqual([]);
    openFile('root/a.c');
    expect(
      highlighted(editor),
      `${AT_STEP}, ${what}, stepped to line 2, root/a.c selected again: highlighted lines`
    ).toEqual([2]);
  });

  test('stays with the debugged file after the session ends', () => {
    const editor = debugFileA();
    endSession();
    const where = `${AT_STEP}, session ended`;
    expect(highlighted(editor), `${where}: highlighted lines`).toEqual([4]);
    openFile('root/b.c');
    expect(highlighted(editor), `${where}, root/b.c selected: highlighted lines`).toEqual([]);
    showStep(2);
    openFile('root/a.c');
    expect(
      highlighted(editor),
      `${where}, stepped to line 5 with root/b.c open, root/a.c selected again: highlighted lines`
    ).toEqual([5]);
  });

  test('belongs to the file open when Compile was clicked, not when the session started', () => {
    const editor = showEditor();
    clickCompile();
    openFile('root/b.c');
    fire((events) => events.sessionStarted());
    sendSteps();
    showStep(1);
    const where = 'root/a.c compiled, root/b.c selected before the session started, step on line 4';
    expect(highlighted(editor), `${where}: highlighted lines`).toEqual([]);
    openFile('root/a.c');
    expect(highlighted(editor), `${where}, root/a.c selected: highlighted lines`).toEqual([4]);
  });

  test('moves to another file once that one is compiled', () => {
    const editor = debugFileA();
    openFile('root/b.c');
    startSession();
    sendSteps();
    showStep(0);
    const where = 'root/a.c debugged, then root/b.c compiled, at a step on line 2';
    expect(highlighted(editor), `${where}: highlighted lines`).toEqual([2]);
    openFile('root/a.c');
    expect(highlighted(editor), `${where}, root/a.c selected: highlighted lines`).toEqual([]);
  });
});
