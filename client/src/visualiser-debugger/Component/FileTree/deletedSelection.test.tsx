// @vitest-environment jsdom
import '@/test/setup';
import type { Ace } from 'ace-builds';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import CodeEditor from '@/visualiser-debugger/Component/CodeEditor/CodeEditor';
import { onboardingStore } from '@/visualiser-debugger/Store/onboardingStore';
import { useUserFsStateStore } from '@/visualiser-debugger/Store/userFsStateStore';
import WorkspaceSelector from './FileManager';
import type { IFileDirNode, IFileFileNode } from './FS/IFileSystem';
import { LocalStorageFS } from './FS/LocalStorageFS';
import { endOfTask, seedStorage, storedItems, storedTree, type TreeSpec } from './FS/testTrees';

/** Stored items as one line, so a failure shows the whole list. */
const stored = () => storedItems().join(', ');
const list = (items: string[]) => items.join(', ');

const fsStoreAtLoad = useUserFsStateStore.getState();
const onboardingAtLoad = onboardingStore.getState();
let alerts: string[];

beforeEach(() => {
  localStorage.clear();
  alerts = [];
  vi.spyOn(window, 'alert').mockImplementation((message?: unknown) => {
    alerts.push(String(message));
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  useUserFsStateStore.setState(fsStoreAtLoad, true);
  onboardingStore.setState(onboardingAtLoad, true);
});

/** Stores `spec`, loads it as at page load (nothing selected), and shows the file pane and editor. */
const showPaneAndEditor = (spec: TreeSpec) => {
  seedStorage(spec);
  useUserFsStateStore.setState({ ...fsStoreAtLoad, fileSystem: new LocalStorageFS() }, true);
  const { container } = render(
    <>
      <WorkspaceSelector />
      <CodeEditor />
    </>
  );
  const host = container.querySelector('.ace_editor') as
    | (Element & { env?: { editor?: Ace.Editor } })
    | null;
  const editor = host?.env?.editor;
  if (!editor) throw new Error('test setup: the code editor did not mount an Ace editor');
  return editor;
};

const click = (element: Element) =>
  act(() => {
    fireEvent.click(element);
  });
/** Clicks rows in the pane by name, e.g. `clickRows('root', 'work', 'a.c')` to open root/work/a.c. */
const clickRows = (...names: string[]) => names.forEach((name) => click(screen.getByText(name)));
const button = (name: string) => screen.getByRole('button', { name, hidden: true });
const nameField = () => screen.getByLabelText('Name') as HTMLInputElement;

const create = (kind: 'File' | 'Folder', name: string) => {
  click(button(kind === 'File' ? 'Create new file' : 'Create new folder'));
  act(() => {
    fireEvent.change(nameField(), { target: { value: name } });
  });
  click(button('Create'));
};
const deleteAndConfirm = () => {
  click(button('Delete this file'));
  click(button('Delete'));
};
const typeInto = (editor: Ace.Editor, text: string) =>
  act(() => {
    editor.execCommand('insertstring', text);
  });
const selection = (state: { currFocusFilePath: string; currFocusDirPath: string }) =>
  `file ${JSON.stringify(state.currFocusFilePath)}, folder ${JSON.stringify(state.currFocusDirPath)}`;
const NOTHING_SELECTED = 'file "", folder "root"';
/** The stored item at `keys` below root, e.g. `storedItem('work', 'c.c')`. */
const storedItem = (...keys: string[]) =>
  keys.reduce<IFileDirNode | IFileFileNode | undefined>(
    (item, key) => (item?.type === 'dir' ? item.children[key] : undefined),
    storedTree()
  );
/** The stored path fields of `name` in root, as one line. */
const storedFields = (name: string) => {
  const item = storedTree().children[name];
  return item
    ? `path ${JSON.stringify(item.path)}, parentPath ${JSON.stringify(item.parentPath)}`
    : 'not stored';
};

describe('with nothing selected', () => {
  test('at load the store selects no file and the folder root', async () => {
    vi.resetModules();
    const { useUserFsStateStore: storeAtLoad } =
      await import('@/visualiser-debugger/Store/userFsStateStore');
    expect(selection(storeAtLoad.getState()), 'fresh store at page load: selection').toBe(
      NOTHING_SELECTED
    );
  });

  test('after resetRootPaths() the store selects no file and the folder root', () => {
    const store = useUserFsStateStore.getState();
    store.setFocusDirPath('root/work');
    store.setFocusFilePath('root/work/a.c');
    useUserFsStateStore.getState().resetRootPaths();
    expect(
      selection(useUserFsStateStore.getState()),
      'root/work/a.c selected, then resetRootPaths(): selection'
    ).toBe(NOTHING_SELECTED);
  });

  test.each(['File', 'Folder'] as const)('Create %s puts it in root', (kind) => {
    showPaneAndEditor({ 'a.c': 'A', work: {} });
    create(kind, 'new');
    expect(
      storedFields('new'),
      `nothing selected, Create ${kind} "new": stored root/new's path and parentPath (alerts: ${alerts})`
    ).toBe('path "root/new", parentPath "root"');
  });
});

describe('the file pane after a Delete', () => {
  const tree = { 'keep.c': 'K', work: { 'a.c': 'A', 'b.c': 'B' } };
  const all = ['root/keep.c', 'root/work/', 'root/work/a.c', 'root/work/b.c'];
  const withoutA = all.filter((item) => item !== 'root/work/a.c');

  test('a second Delete + confirm removes nothing', () => {
    showPaneAndEditor(tree);
    clickRows('root', 'work', 'a.c');
    deleteAndConfirm();
    expect(stored(), 'opened root/work/a.c, Delete + confirm: stored items').toBe(list(withoutA));
    deleteAndConfirm();
    expect(
      stored(),
      'deleted root/work/a.c, then Delete + confirm again: stored items (expected no change)'
    ).toBe(list(withoutA));
  });

  test('Create goes into root', () => {
    showPaneAndEditor(tree);
    clickRows('root', 'work', 'a.c');
    deleteAndConfirm();
    create('File', 'new.c');
    expect(stored(), 'deleted root/work/a.c, then Create File "new.c": stored items').toBe(
      list([...withoutA, 'root/new.c'])
    );
    expect(storedFields('new.c'), 'then: root/new.c').toBe('path "root/new.c", parentPath "root"');
  });

  test("a double-click on the dialog's Delete button deletes once", () => {
    showPaneAndEditor(tree);
    clickRows('root', 'work', 'a.c');
    click(button('Delete this file'));
    const confirm = button('Delete');
    click(confirm);
    click(confirm);
    act(() => {
      fireEvent.doubleClick(confirm);
    });
    expect(
      stored(),
      "opened root/work/a.c, Delete, double-clicked the dialog's Delete: stored items (expected only a.c gone)"
    ).toBe(list(withoutA));
  });

  test('unchanged: create in the selected folder, open, edit and delete a file', async () => {
    const editor = showPaneAndEditor(tree);
    clickRows('root', 'work');
    create('File', 'c.c');
    expect(
      storedItem('work', 'c.c'),
      'root/work selected, Create File "c.c": stored root/work/c.c'
    ).toMatchObject({ path: 'root/work/c.c', parentPath: 'root/work', data: '' });
    clickRows('c.c');
    expect(editor.getValue(), 'opened the new root/work/c.c: editor text').toBe('');
    typeInto(editor, 'int c;');
    await act(endOfTask);
    expect(
      storedItem('work', 'c.c'),
      'typed "int c;" into root/work/c.c: stored file'
    ).toMatchObject({ data: 'int c;' });
    deleteAndConfirm();
    expect(stored(), 'then Delete + confirm: stored items').toBe(list(all));
  });

  test('expanding a folder after opening a file selects that folder for Delete', () => {
    showPaneAndEditor(tree);
    clickRows('root', 'work', 'a.c', 'work', 'work');
    deleteAndConfirm();
    expect(
      stored(),
      'opened root/work/a.c, then collapsed and expanded work, Delete + confirm: stored items'
    ).toBe('root/keep.c');
  });
});

describe('Create refuses a name containing /', () => {
  test.each(['File', 'Folder'] as const)('Create %s "x/y"', (kind) => {
    showPaneAndEditor({ 'a.c': 'A' });
    clickRows('root');
    create(kind, 'x/y');
    const where = `root selected, Create ${kind} "x/y"`;
    expect(alerts, `${where}: alerts`).toEqual(['Names cannot contain "/".']);
    expect(nameField().value, `${where}: the dialog stays open with the name`).toBe('x/y');
    expect(stored(), `${where}: stored items (expected no change)`).toBe('root/a.c');
  });
});

describe('the editor when its file is gone', () => {
  const tree = { 'a.c': 'A', work: { 'b.c': 'B' } };

  test('after the open file is deleted it no longer shows its text', () => {
    const editor = showPaneAndEditor(tree);
    clickRows('root', 'a.c');
    expect(editor.getValue(), 'opened root/a.c: editor text').toBe('A');
    deleteAndConfirm();
    expect(editor.getValue(), 'opened root/a.c, then deleted it: editor text').toBe('');
  });

  test('recreating the same name and opening it gives an empty file whose edits are saved', async () => {
    const editor = showPaneAndEditor(tree);
    clickRows('root', 'a.c');
    deleteAndConfirm();
    create('File', 'a.c');
    clickRows('a.c');
    const where = 'deleted root/a.c, created a.c again in root, opened it';
    expect(editor.getValue(), `${where}: editor text`).toBe('');
    typeInto(editor, 'new');
    await act(endOfTask);
    expect(storedTree().children['a.c'], `${where}, typed "new": stored root/a.c`).toMatchObject({
      data: 'new',
    });
  });

  test.each(['root/gone.c', 'root/nope/a.c', 'root/a.c/x'])(
    'a selected path that does not exist (%s): empty, read-only, nothing edited',
    async (stale) => {
      const editor = showPaneAndEditor(tree);
      clickRows('root', 'a.c');
      act(() => {
        useUserFsStateStore.getState().setFocusFilePath(stale);
      });
      const where = `opened root/a.c, then selected the missing ${stale}`;
      expect(editor.getValue(), `${where}: editor text`).toBe('');
      expect(editor.getReadOnly(), `${where}: editor read-only?`).toBe(true);
      const before = storedTree();
      typeInto(editor, 'x');
      await act(endOfTask);
      expect(storedTree(), `${where}, typed "x": stored tree (expected no change)`).toEqual(before);
      expect(
        useUserFsStateStore.getState().fileSystem.getFileFromPath('root/a.c')?.data,
        `${where}, typed "x": root/a.c's data in memory`
      ).toBe('A');
    }
  );

  test('with no file open, the editor is read-only and typing leaves the root folder without data', async () => {
    const editor = showPaneAndEditor(tree);
    expect(editor.getReadOnly(), 'nothing selected at load: editor readOnly').toBe(true);
    typeInto(editor, 'x');
    await act(endOfTask);
    expect(editor.getValue(), 'nothing selected at load, typed "x": editor text').toBe('');
    expect(
      'data' in storedTree(),
      'nothing selected at load, typed "x": stored root folder has a "data" property'
    ).toBe(false);
  });
});
