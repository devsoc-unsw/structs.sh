// @vitest-environment jsdom
import '@/test/setup';
import type { Ace } from 'ace-builds';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import CodeEditor from '@/visualiser-debugger/Component/CodeEditor/CodeEditor';
import useConsolePathStore from '@/visualiser-debugger/Store/consolePathStore';
import { useGlobalStore } from '@/visualiser-debugger/Store/globalStateStore';
import { onboardingStore } from '@/visualiser-debugger/Store/onboardingStore';
import { useSaveStatusStore } from '@/visualiser-debugger/Store/saveStatusStore';
import { useUserFsStateStore } from '@/visualiser-debugger/Store/userFsStateStore';
import WorkspaceSelector from './FileManager';
import type { IFileDirNode, IFileFileNode } from './FS/IFileSystem';
import { LocalStorageFS } from './FS/LocalStorageFS';
import {
  buildTree,
  endOfTask,
  seedStorage,
  seedStoredRoot,
  storedItems,
  storedTree,
  type TreeSpec,
} from './FS/testTrees';

const fsAtLoad = useUserFsStateStore.getState();
const onboardingAtLoad = onboardingStore.getState();
const consoleAtLoad = useConsolePathStore.getState();
const globalAtLoad = useGlobalStore.getState();
const saveStatusAtLoad = useSaveStatusStore.getState();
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
  useUserFsStateStore.setState(fsAtLoad, true);
  onboardingStore.setState(onboardingAtLoad, true);
  useConsolePathStore.setState(consoleAtLoad, true);
  useGlobalStore.setState(globalAtLoad, true);
  useSaveStatusStore.setState(saveStatusAtLoad, true);
});

const mountPaneAndEditor = () => {
  useUserFsStateStore.setState({ ...fsAtLoad, fileSystem: new LocalStorageFS() }, true);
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

const showPaneAndEditor = (spec: TreeSpec) => {
  seedStorage(spec);
  return mountPaneAndEditor();
};

const startConsoleIn = (spec: TreeSpec, cwd = 'root') => {
  seedStorage(spec);
  useUserFsStateStore.setState({ ...fsAtLoad, fileSystem: new LocalStorageFS() }, true);
  useGlobalStore.getState().resetConsoleChunks();
  useConsolePathStore.getState().updatePrefixPath(cwd);
};

const shell = () => useConsolePathStore.getState();
const resetOutput = () => useGlobalStore.getState().resetConsoleChunks();
const printed = () => useGlobalStore.getState().consoleChunks.join('');
const stored = () => storedItems().join(', ');
const click = (el: Element) =>
  act(() => {
    fireEvent.click(el);
  });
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

const openDeleteFor = (target: string, context: string) => {
  click(button('Delete this file'));
  const dialogText = screen.getByRole('dialog').textContent ?? '';
  expect(dialogText, `${context}: Delete dialog names "${target}"`).toContain(target);
  expect(dialogText, `${context}: Delete dialog does not say "this file"`).not.toContain(
    'this file'
  );
};

const attemptDelete = () => {
  click(button('Delete this file'));
  const confirm = screen.queryByRole('button', { name: 'Delete', hidden: true });
  if (confirm) click(confirm);
};

const typeInto = (editor: Ace.Editor, text: string) =>
  act(() => {
    editor.execCommand('insertstring', text);
  });

const makeFile = (name: string, parentPath = 'root'): IFileFileNode => ({
  name,
  path: `${parentPath}/${name}`,
  type: 'file',
  data: '',
  parentPath,
});

const makeDir = (name: string, parentPath = 'root'): IFileDirNode => ({
  name,
  path: `${parentPath}/${name}`,
  type: 'dir',
  children: {},
  parentPath,
});

describe('B18: no file open keeps editor read-only and never writes to folder data', () => {
  const tree: TreeSpec = { 'a.c': 'A', work: { 'b.c': 'B' } };

  test.each(['', 'root', 'root/work'])(
    'getFileFromPath(%j) returns undefined for directory paths',
    (dirPath) => {
      seedStorage(tree);
      const fs = new LocalStorageFS();
      expect(
        fs.getFileFromPath(dirPath),
        `getFileFromPath(${JSON.stringify(dirPath)}) on a directory: expected undefined`
      ).toBeUndefined();
    }
  );

  test('getDirFromPath returns undefined for file paths while root and "" return root', () => {
    seedStorage(tree);
    const fs = new LocalStorageFS();
    expect(
      fs.getDirFromPath('root/a.c'),
      'getDirFromPath("root/a.c") on a file: expected undefined'
    ).toBeUndefined();
    expect(fs.getDirFromPath('root'), 'getDirFromPath("root"): expected root').toBe(
      fs.getRootDirectory()
    );
    expect(fs.getDirFromPath(''), 'getDirFromPath(""): expected root').toBe(fs.getRootDirectory());
  });

  test('at page load with no file open, editor is empty and read-only and typing never adds root.data', async () => {
    const editor = showPaneAndEditor(tree);
    expect(useUserFsStateStore.getState().currFocusFilePath, 'at load: currFocusFilePath').toBe('');
    expect(editor.getValue(), 'at load with no file open: editor text').toBe('');
    expect(editor.getReadOnly(), 'at load with no file open: editor readOnly').toBe(true);

    typeInto(editor, 'oops');
    await act(endOfTask);

    expect(editor.getValue(), 'typed "oops" with no file open: editor text').toBe('');
    expect(
      'data' in useUserFsStateStore.getState().fileSystem.getRootDirectory(),
      'typed "oops" with no file open: root in memory has "data"'
    ).toBe(false);
    expect(
      'data' in storedTree(),
      'typed "oops" with no file open: stored root in localStorage has "data"'
    ).toBe(false);
  });

  test('loading a stored tree with stray data on folders strips folder data and opens read-only', () => {
    const legacyRoot = buildTree(tree) as IFileDirNode & { data?: string };
    legacyRoot.data = 'stray root text';
    (legacyRoot.children.work as IFileDirNode & { data?: string }).data = 'stray work text';
    seedStoredRoot(legacyRoot);

    const editor = mountPaneAndEditor();
    const fs = useUserFsStateStore.getState().fileSystem;

    expect('data' in fs.getRootDirectory(), 'loaded legacy tree: root still has "data"').toBe(
      false
    );
    const workDir = fs.getDirFromPath('root/work');
    expect(workDir, 'loaded legacy tree: root/work exists').toBeDefined();
    expect('data' in (workDir ?? {}), 'loaded legacy tree: root/work still has "data"').toBe(false);
    expect(fs.getFileFromPath('root/a.c')?.data, 'loaded legacy tree: a.c data preserved').toBe(
      'A'
    );
    expect(editor.getValue(), 'loaded legacy tree with no file open: editor text').toBe('');
    expect(editor.getReadOnly(), 'loaded legacy tree with no file open: editor readOnly').toBe(
      true
    );
  });

  test('consolePathStore still distinguishes directories, missing files, and files', () => {
    startConsoleIn(tree, 'root');
    shell().removeFile('work');
    expect(printed(), 'in root, rm work (directory): output').toBe('rm: work: is not a file\n');

    resetOutput();
    shell().removeFile('missing.c');
    expect(printed(), 'in root, rm missing.c: output').toBe('rm: missing.c: No such file exists\n');

    resetOutput();
    shell().changeDir('a.c');
    expect(printed(), 'in root, cd a.c (file): output').toBe('cd: a.c: Not a directory\n');
  });
});

describe('B17: prototype names, __proto__, and root inside root', () => {
  test.each(['constructor', 'toString', 'hasOwnProperty'] as const)(
    'LocalStorageFS handles prototype name %j for files and folders',
    (name) => {
      seedStorage({ 'a.c': 'A' });
      const fs = new LocalStorageFS();

      expect(fs.addFile(makeFile(name)), `addFile(${JSON.stringify(name)}): return`).toBe(true);
      const file = fs.getFileFromPath(`root/${name}`);
      expect(file?.name, `getFileFromPath("root/${name}"): name`).toBe(name);
      if (file) fs.deleteFile(file);
      expect(
        Object.hasOwn(fs.getRootDirectory().children, name),
        `after deleteFile(${JSON.stringify(name)}): own key on root.children`
      ).toBe(false);

      expect(fs.addDir(makeDir(name)), `addDir(${JSON.stringify(name)}): return`).toBe(true);
      const dir = fs.getDirFromPath(`root/${name}`);
      expect(dir?.name, `getDirFromPath("root/${name}"): name`).toBe(name);
      expect(fs.doesDirExists(`root/${name}`), `doesDirExists("root/${name}") after addDir`).toBe(
        true
      );
      if (dir) fs.deleteFile(dir);
      expect(
        fs.doesDirExists(`root/${name}`),
        `doesDirExists("root/${name}") after deleteFile`
      ).toBe(false);
    }
  );

  test('file pane creates, edits, saves, and deletes prototype-named file and folder', async () => {
    const editor = showPaneAndEditor({ 'a.c': 'A' });
    clickRows('root');

    create('File', 'constructor');
    create('Folder', 'toString');
    expect(alerts, 'Create File "constructor" and Folder "toString": alerts').toEqual([]);

    clickRows('constructor');
    typeInto(editor, 'int x;');
    await act(endOfTask);
    expect(
      storedTree().children.constructor,
      'edited root/constructor: stored in localStorage'
    ).toMatchObject({ type: 'file', data: 'int x;' });

    click(button('Delete this file'));
    click(button('Delete'));
    expect(
      Object.hasOwn(storedTree().children, 'constructor'),
      'deleted root/constructor: still in storedTree().children'
    ).toBe(false);
    expect(
      Object.hasOwn(storedTree().children, 'toString'),
      'after deleting constructor: root/toString remains'
    ).toBe(true);
  });

  test('console handles touch constructor, mkdir toString, ls, cd toString, rm constructor', () => {
    startConsoleIn({ 'a.c': 'A' }, 'root');
    shell().createNewFile('constructor');
    shell().createNewDir('toString');
    expect(printed(), 'touch constructor && mkdir toString: error output').toBe('');

    shell().listFiles();
    expect(printed(), 'ls after touch constructor and mkdir toString').toContain('constructor');
    expect(printed(), 'ls after touch constructor and mkdir toString').toContain('toString');

    resetOutput();
    shell().changeDir('toString');
    expect(printed(), 'cd toString: error output').toBe('');
    expect(shell().prefix, 'cd toString: prompt').toBe('structs.sh/root/toString % ');

    shell().changeDir('..');
    shell().removeFile('constructor');
    expect(printed(), 'rm constructor: error output').toBe('');
    expect(stored(), 'after rm constructor: stored items').toBe('root/a.c, root/toString/');
  });

  test('LocalStorageFS rejects __proto__ for addFile and addDir without mutating prototype', () => {
    seedStorage({ 'a.c': 'A' });
    const fs = new LocalStorageFS();

    expect(fs.addFile(makeFile('__proto__')), 'addFile("__proto__"): return').toBe(false);
    expect(fs.addDir(makeDir('__proto__')), 'addDir("__proto__"): return').toBe(false);
    expect(
      Object.getPrototypeOf(fs.getRootDirectory().children),
      'after __proto__ attempts: root.children prototype'
    ).toBe(Object.prototype);
    expect(stored(), 'after __proto__ attempts: stored items').toBe('root/a.c');
  });

  test.each(
    (['File', 'Folder'] as const).flatMap((kind) =>
      ['__proto__', '.', '..'].map((name) => ({ kind, name }))
    )
  )(
    'file pane rejects Create $kind "$name" with an alert and keeps the dialog editable',
    ({ kind, name }) => {
      showPaneAndEditor({ 'a.c': 'A' });
      clickRows('root');
      create(kind, name);
      const where = `root selected, Create ${kind} "${name}"`;
      expect(alerts, `${where}: alerts`).toEqual([`The name "${name}" is not allowed.`]);
      expect(nameField().value, `${where}: Create dialog stays open with "${name}"`).toBe(name);
      expect(stored(), `${where}: stored items`).toBe('root/a.c');

      act(() => {
        fireEvent.change(nameField(), { target: { value: `${name}c` } });
      });
      click(button('Create'));
      const made = `root/${name}c${kind === 'Folder' ? '/' : ''}`;
      expect(stored(), `${where}, then corrected to "${name}c": stored items`).toBe(
        `root/a.c, ${made}`
      );
    }
  );

  test.each([
    { command: 'mkdir __proto__', run: () => shell().createNewDir('__proto__') },
    { command: 'touch __proto__', run: () => shell().createNewFile('__proto__') },
  ])('console rejects $command with an error line and creates nothing', ({ command, run }) => {
    startConsoleIn({ 'a.c': 'A' }, 'root');
    run();
    expect(printed().trim(), `in root, ${command}: printed an error`).not.toBe('');
    expect(printed(), `in root, ${command}: should not report directory exists`).not.toContain(
      'directory exists'
    );
    expect(stored(), `in root, ${command}: stored items`).toBe('root/a.c');
  });

  test('file pane supports creating, editing, and deleting a file named "root" inside root', async () => {
    const editor = showPaneAndEditor({ 'a.c': 'A' });
    clickRows('root');
    create('File', 'root');
    create('File', 'other.c');
    expect(alerts, 'Create File "root" then "other.c": alerts').toEqual([]);
    expect(stored(), 'created root/root and root/other.c: stored items').toBe(
      'root/a.c, root/root, root/other.c'
    );

    const rootFileBtn = screen
      .getAllByRole('button', { name: 'root', hidden: true })
      .find((el) => !el.hasAttribute('aria-expanded'));
    if (!rootFileBtn) throw new Error('test setup: expected a file button named "root"');
    click(rootFileBtn);

    typeInto(editor, 'int r;');
    await act(endOfTask);
    expect(storedTree().children.root, 'edited root/root: stored file node').toMatchObject({
      type: 'file',
      data: 'int r;',
    });

    click(button('Delete this file'));
    click(button('Delete'));
    expect(stored(), 'deleted root/root: remaining stored items').toBe('root/a.c, root/other.c');
  });

  test('console supports touch root, ls, touch next.c, and rm root', () => {
    startConsoleIn({ 'a.c': 'A' }, 'root');
    shell().createNewFile('root');
    shell().listFiles();
    expect(printed(), 'touch root then ls: output lists root').toContain('root');

    resetOutput();
    shell().createNewFile('next.c');
    shell().removeFile('root');
    expect(printed(), 'touch next.c then rm root: error output').toBe('');
    expect(stored(), 'after rm root: root/next.c remains intact').toBe('root/a.c, root/next.c');
  });

  test('folder named "root" inside root is stored at root/root/ while root operations target top-level root', () => {
    startConsoleIn({ 'a.c': 'A' }, 'root');
    shell().createNewDir('root');
    const fs = useUserFsStateStore.getState().fileSystem;
    expect(fs.doesDirExists('root/root'), 'after mkdir root: doesDirExists("root/root")').toBe(
      true
    );

    shell().listFiles();
    expect(printed(), 'after mkdir root, ls in root: lists root and a.c').toMatch(
      /a\.c.*root|root.*a\.c/
    );

    resetOutput();
    shell().createNewFile('after.c');
    expect(printed(), 'touch after.c in root: error output').toBe('');
    expect(stored(), 'after mkdir root and touch after.c: stored items').toBe(
      'root/a.c, root/root/, root/after.c'
    );
  });
});

describe('B15: deleting folders while a file is open and naming the delete target', () => {
  const tree: TreeSpec = { 'keep.c': 'K', work: { 'a.c': 'A', 'b.c': 'B' } };

  test('opening keep.c then expanding work deletes work, keeps keep.c open, and resets selection', () => {
    const editor = showPaneAndEditor(tree);
    clickRows('root', 'keep.c', 'work');

    openDeleteFor('work', 'opened keep.c then expanded work');
    click(button('Delete'));
    expect(stored(), 'confirmed Delete on work: stored items').toBe('root/keep.c');
    expect(editor.getValue(), 'after deleting work: keep.c stays open').toBe('K');
    expect(editor.getReadOnly(), 'after deleting work: keep.c stays editable').toBe(false);

    attemptDelete();
    expect(stored(), 'second Delete + confirm after deleting work: keep.c untouched').toBe(
      'root/keep.c'
    );
    expect(editor.getValue(), 'after second Delete + confirm: keep.c still open').toBe('K');
  });

  test('deleting the parent folder of the open file clears the editor and resets focus paths', () => {
    const editor = showPaneAndEditor(tree);
    clickRows('root', 'work', 'a.c', 'work', 'work');

    openDeleteFor('work', 'opened work/a.c then re-expanded work');
    click(button('Delete'));
    expect(stored(), 'deleted parent folder work: stored items').toBe('root/keep.c');
    expect(editor.getValue(), 'after deleting parent folder work: editor value').toBe('');
    expect(editor.getReadOnly(), 'after deleting parent folder work: editor readOnly').toBe(true);
    const { currFocusFilePath, currFocusDirPath } = useUserFsStateStore.getState();
    expect(currFocusFilePath, 'after deleting parent folder work: currFocusFilePath').toBe('');
    expect(currFocusDirPath, 'after deleting parent folder work: currFocusDirPath').toBe('root');
  });

  test('clicking a file after selecting a folder switches the delete target back to that file', () => {
    showPaneAndEditor(tree);
    clickRows('root', 'work', 'a.c');

    openDeleteFor('a.c', 'selected work then clicked a.c');
    click(button('Delete'));
    expect(stored(), 'confirmed Delete on a.c: only a.c removed, work/ intact').toBe(
      'root/keep.c, root/work/, root/work/b.c'
    );
  });

  test('collapsing an expanded folder selects it as the delete target without closing the open file', () => {
    const editor = showPaneAndEditor({ 'keep.c': 'K', work: { 'a.c': 'A' } });
    clickRows('root', 'work', 'keep.c');
    expect(editor.getValue(), 'opened keep.c after expanding work: editor value').toBe('K');
    expect(screen.queryByText('a.c'), 'after expanding work: a.c is visible').not.toBeNull();

    clickRows('work');
    expect(screen.queryByText('a.c'), 'after collapsing work: a.c is hidden').toBeNull();

    openDeleteFor('work', 'collapsed work while keep.c was open');
    expect(
      screen.getByRole('dialog').textContent ?? '',
      'collapsed work while keep.c was open: Delete dialog does not name "keep.c"'
    ).not.toContain('keep.c');

    click(button('Delete'));
    expect(
      stored(),
      'confirmed Delete on collapsed work: root/work/ and root/work/a.c removed, root/keep.c remains'
    ).toBe('root/keep.c');
    expect(editor.getValue(), 'after deleting collapsed work: keep.c stays open').toBe('K');
  });

  test('attempting Delete when root is selected removes nothing', () => {
    showPaneAndEditor(tree);
    const initial = stored();

    attemptDelete();
    expect(stored(), 'Delete at page load (root selected): stored items unchanged').toBe(initial);

    clickRows('root', 'keep.c', 'root', 'root');
    attemptDelete();
    expect(stored(), 'opened keep.c, re-expanded root, then Delete: stored items unchanged').toBe(
      initial
    );
    expect(
      useUserFsStateStore.getState().fileSystem.getRootDirectory().name,
      'after Delete on root: root directory still exists'
    ).toBe('root');
  });
});
