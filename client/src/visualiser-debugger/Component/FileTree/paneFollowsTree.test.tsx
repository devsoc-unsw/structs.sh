// @vitest-environment jsdom
// The file pane shows the tree as it is now: after a console command or any other change to it, with no further
// line or click.
import '@/test/setup';
import type { Ace } from 'ace-builds';
import { Profiler } from 'react';
import { describe, expect, test } from 'vitest';
import { act, fireEvent, screen, within } from '@testing-library/react';
import { renderWithFiles, resetDebuggerAroundEachTest } from '@/test/debuggerSession';
import CodeEditor from '@/visualiser-debugger/Component/CodeEditor/CodeEditor';
import Console from '@/visualiser-debugger/Component/Console/Console';
import { useUserFsStateStore } from '@/visualiser-debugger/Store/userFsStateStore';
import WorkspaceSelector from './FileManager';
import type { IFileDirNode, IFileFileNode } from './FS/IFileSystem';
import { endOfTask, storedTree } from './FS/testTrees';

resetDebuggerAroundEachTest();

/** How often React has redrawn anything in the pane. */
let paneDraws = 0;

const pane = () => within(screen.getByTestId('pane'));
const clickRow = (name: string) =>
  act(() => {
    fireEvent.click(pane().getByText(name));
  });
/** Shows the pane, editor and console on root/a.c, root/work/main.c and the empty root/work/sub, and clicks the rows. */
const showPane = (...clicked: string[]) => {
  paneDraws = 0;
  const { container } = renderWithFiles(
    { 'a.c': 'A', work: { 'main.c': 'M', sub: {} } },
    <>
      <div data-testid="pane">
        <Profiler
          id="pane"
          onRender={() => {
            paneDraws += 1;
          }}
        >
          <WorkspaceSelector />
        </Profiler>
      </div>
      <CodeEditor />
      <Console scrollToBottom={() => {}} />
    </>
  );
  clicked.forEach(clickRow);
  return container;
};
/** The pane's rows from top to bottom, such as `root[open] a.c work[closed]`. */
const rows = () => {
  const buttons = pane().getAllByRole('button');
  const first = buttons.indexOf(pane().getByRole('button', { name: 'root' }));
  return buttons
    .slice(first)
    .map((row) => {
      const expanded = row.getAttribute('aria-expanded');
      if (expanded === null) return row.textContent;
      return `${row.getAttribute('aria-label')}[${expanded === 'true' ? 'open' : 'closed'}]`;
    })
    .join(' ');
};
const enter = (line: string) => {
  const input = screen.getByDisplayValue<HTMLInputElement>(/^structs\.sh\//);
  act(() => {
    fireEvent.change(input, { target: { value: input.value + line } });
  });
  act(() => {
    fireEvent.keyDown(input, { key: 'Enter' });
  });
};

const ROOT_OPEN = 'root[open] a.c work[closed]';
const WORK_OPEN = 'root[open] a.c work[open] main.c sub[closed]';

describe('a console command shows in the pane at once', () => {
  test.each([
    { line: 'touch b.c', after: `${ROOT_OPEN} b.c` },
    { line: 'touch b.c c.c', after: `${ROOT_OPEN} b.c c.c` },
    { line: 'mkdir d', after: `${ROOT_OPEN} d[closed]` },
    { line: 'rm a.c', after: 'root[open] work[closed]' },
  ])('in root: $line', ({ line, after }) => {
    showPane('root');
    expect(rows(), 'root expanded, nothing entered: rows shown').toBe(ROOT_OPEN);
    enter(line);
    expect(rows(), `root expanded, entered "${line}", nothing after it: rows shown`).toBe(after);
  });

  test.each([
    { line: 'touch b.c', after: `${WORK_OPEN} b.c` },
    { line: 'mkdir d', after: `${WORK_OPEN} d[closed]` },
    { line: 'rm main.c', after: 'root[open] a.c work[open] sub[closed]' },
  ])('in the expanded folder work: $line', ({ line, after }) => {
    showPane('root', 'work');
    enter('cd work');
    expect(rows(), 'root and work expanded, entered "cd work": rows shown').toBe(WORK_OPEN);
    enter(line);
    expect(
      rows(),
      `root and work expanded, entered "cd work" and "${line}", nothing after it: rows shown`
    ).toBe(after);
  });

  test('rm work/main.c from root goes from the expanded folder', () => {
    showPane('root', 'work');
    enter('rm work/main.c');
    expect(rows(), 'root and work expanded, entered "rm work/main.c": rows shown').toBe(
      'root[open] a.c work[open] sub[closed]'
    );
  });

  test('each of several commands in a row', () => {
    showPane('root');
    const seen = ['touch b.c', 'mkdir d', 'rm b.c', 'rm a.c'].map((line) => {
      enter(line);
      return `${line}: ${rows()}`;
    });
    expect(seen, 'root expanded: rows shown after each line entered').toEqual([
      `touch b.c: ${ROOT_OPEN} b.c`,
      `mkdir d: ${ROOT_OPEN} b.c d[closed]`,
      `rm b.c: ${ROOT_OPEN} d[closed]`,
      'rm a.c: root[open] work[closed] d[closed]',
    ]);
  });
});

const newFile = (name: string, parentPath: string): IFileFileNode => ({
  name,
  path: `${parentPath}/${name}`,
  type: 'file',
  data: '',
  parentPath,
});
const newDir = (name: string, parentPath: string): IFileDirNode => ({
  name,
  path: `${parentPath}/${name}`,
  type: 'dir',
  children: {},
  parentPath,
});
const files = () => useUserFsStateStore.getState().fileSystem;

describe('a change made through the file system itself shows in the pane at once', () => {
  test.each([
    {
      what: 'addFile root/b.c',
      change: () => files().addFile(newFile('b.c', 'root')),
      after: 'root[open] a.c work[open] main.c sub[closed] b.c',
    },
    {
      what: 'addFile root/work/b.c',
      change: () => files().addFile(newFile('b.c', 'root/work')),
      after: `${WORK_OPEN} b.c`,
    },
    {
      what: 'addDir root/work/d',
      change: () => files().addDir(newDir('d', 'root/work')),
      after: `${WORK_OPEN} d[closed]`,
    },
    {
      what: 'deleteFile of the file root/work/main.c',
      change: () => files().deleteFile(files().getFileFromPath('root/work/main.c')!),
      after: 'root[open] a.c work[open] sub[closed]',
    },
    {
      what: 'deleteFile of the folder root/work',
      change: () => files().deleteFile(files().getDirFromPath('root/work')!),
      after: 'root[open] a.c',
    },
  ])('$what', ({ what, change, after }) => {
    showPane('root', 'work');
    act(() => {
      change();
    });
    expect(rows(), `root and work expanded, then ${what}: rows shown`).toBe(after);
  });
});

test("editing a file's text does not redraw the pane", async () => {
  const container = showPane('root');
  const before = paneDraws;
  clickRow('a.c');
  expect(paneDraws, 'opened root/a.c: the pane is redrawn, so redraws are counted').toBeGreaterThan(
    before
  );
  const host: (Element & { env?: { editor?: Ace.Editor } }) | null =
    container.querySelector('.ace_editor');
  const editor = host?.env?.editor;
  if (!editor) throw new Error('test setup: the code editor did not mount an Ace editor');
  const opened = paneDraws;
  act(() => {
    editor.execCommand('insertstring', 'int x;');
  });
  await act(endOfTask);
  expect(
    storedTree().children['a.c'],
    'opened root/a.c, typed "int x;": stored root/a.c'
  ).toMatchObject({ data: expect.stringContaining('int x;') });
  expect(
    paneDraws - opened,
    'opened root/a.c, typed "int x;" and it was saved: times the pane was redrawn since'
  ).toBe(0);
});
