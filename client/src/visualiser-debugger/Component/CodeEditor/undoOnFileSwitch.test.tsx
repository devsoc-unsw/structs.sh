// @vitest-environment jsdom
import '@/test/setup';
import type { Ace } from 'ace-builds';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import CodeEditor from '@/visualiser-debugger/Component/CodeEditor/CodeEditor';
import WorkspaceSelector from '@/visualiser-debugger/Component/FileTree/FileManager';
import type { IFileFileNode } from '@/visualiser-debugger/Component/FileTree/FS/IFileSystem';
import { LocalStorageFS } from '@/visualiser-debugger/Component/FileTree/FS/LocalStorageFS';
import {
  endOfTask,
  seedStorage,
  storedTree,
  type TreeSpec,
} from '@/visualiser-debugger/Component/FileTree/FS/testTrees';
import { onboardingStore } from '@/visualiser-debugger/Store/onboardingStore';
import { useSaveStatusStore } from '@/visualiser-debugger/Store/saveStatusStore';
import { useUserFsStateStore } from '@/visualiser-debugger/Store/userFsStateStore';

const fsStoreAtLoad = useUserFsStateStore.getState();
const onboardingAtLoad = onboardingStore.getState();
const saveStatusAtLoad = useSaveStatusStore.getState();

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(window, 'alert').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  useUserFsStateStore.setState(fsStoreAtLoad, true);
  onboardingStore.setState(onboardingAtLoad, true);
  useSaveStatusStore.setState(saveStatusAtLoad, true);
});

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
const clickRows = (...names: string[]) => names.forEach((name) => click(screen.getByText(name)));
const button = (name: string) => screen.getByRole('button', { name, hidden: true });
const createFile = (name: string) => {
  click(button('Create new file'));
  act(() => {
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: name } });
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
const typeAtEnd = (editor: Ace.Editor, text: string) =>
  act(() => {
    editor.navigateFileEnd();
    editor.execCommand('insertstring', text);
  });
const undo = (editor: Ace.Editor) =>
  act(() => {
    editor.undo();
  });
const redo = (editor: Ace.Editor) =>
  act(() => {
    editor.redo();
  });
const settle = () => act(endOfTask);

const storedData = (name: string): string | undefined => {
  const node = storedTree().children[name];
  return node?.type === 'file' ? (node as IFileFileNode).data : undefined;
};

describe('editor undo/redo history across file switches', () => {
  test('undo right after opening the first file leaves its text intact', async () => {
    const editor = showPaneAndEditor({ 'a.c': 'int a = 1;' });
    clickRows('root', 'a.c');
    expect(editor.getValue(), 'opened root/a.c ("int a = 1;"): editor text before undo').toBe(
      'int a = 1;'
    );

    undo(editor);
    await settle();
    const where = 'opened first file root/a.c ("int a = 1;") from nothing selected, then undo()';
    expect(editor.getValue(), `${where}: Ace editor text`).toBe('int a = 1;');
    expect(storedData('a.c'), `${where}: stored root/a.c`).toBe('int a = 1;');
  });

  test('undo after switching from A to B leaves B and A intact', async () => {
    const editor = showPaneAndEditor({ 'a.c': 'int a = 1;', 'b.c': 'int b = 2;' });
    clickRows('root', 'a.c');
    editor.session.markUndoGroup();
    clickRows('b.c');
    expect(editor.getValue(), 'switched from root/a.c to root/b.c: editor text before undo').toBe(
      'int b = 2;'
    );

    undo(editor);
    await settle();
    const where =
      'opened root/a.c ("int a = 1;"), switched to root/b.c ("int b = 2;"), then undo()';
    expect(editor.getValue(), `${where}: Ace editor text`).toBe('int b = 2;');
    expect(storedData('b.c'), `${where}: stored root/b.c`).toBe('int b = 2;');
    expect(storedData('a.c'), `${where}: stored root/a.c`).toBe('int a = 1;');
  });

  test('undo after editing A then switching to B leaves B unchanged and keeps A saved edit', async () => {
    const editor = showPaneAndEditor({ 'a.c': 'int a = 1;', 'b.c': 'int b = 2;' });
    clickRows('root', 'a.c');
    editor.session.markUndoGroup();
    typeInto(editor, '// edited\n');
    await settle();
    expect(editor.getValue(), 'inserted "// edited\\n" in root/a.c: Ace editor text').toBe(
      '// edited\nint a = 1;'
    );

    editor.session.markUndoGroup();
    clickRows('b.c');
    undo(editor);
    await settle();
    const where =
      'edited root/a.c to "// edited\\nint a = 1;", switched to root/b.c ("int b = 2;"), then undo()';
    expect(editor.getValue(), `${where}: Ace editor text`).toBe('int b = 2;');
    expect(storedData('b.c'), `${where}: stored root/b.c`).toBe('int b = 2;');
    expect(storedData('a.c'), `${where}: stored root/a.c`).toBe('// edited\nint a = 1;');
  });

  test('undo after editing A to match B text then switching to B leaves B intact', async () => {
    const editor = showPaneAndEditor({ 'a.c': 'int same = ', 'b.c': 'int same = 1;' });
    clickRows('root', 'a.c');
    editor.session.markUndoGroup();
    typeAtEnd(editor, '1;');
    await settle();
    expect(
      editor.getValue(),
      'appended "1;" to root/a.c ("int same = ") so it matches root/b.c: Ace editor text'
    ).toBe('int same = 1;');

    editor.session.markUndoGroup();
    clickRows('b.c');
    undo(editor);
    await settle();
    const where =
      'edited root/a.c to match root/b.c ("int same = 1;"), switched to root/b.c, then undo()';
    expect(editor.getValue(), `${where}: Ace editor text`).toBe('int same = 1;');
    expect(storedData('b.c'), `${where}: stored root/b.c`).toBe('int same = 1;');
    expect(storedData('a.c'), `${where}: stored root/a.c`).toBe('int same = 1;');
  });

  test('redo after undoing in A then switching to B (different text) leaves B unchanged', async () => {
    const editor = showPaneAndEditor({ 'a.c': 'int a = 1;', 'b.c': 'int b = 2;' });
    clickRows('root', 'a.c');
    editor.session.markUndoGroup();
    typeInto(editor, '// draft\n');
    await settle();
    undo(editor);
    await settle();
    expect(editor.getValue(), 'undid "// draft\\n" in root/a.c: Ace editor text').toBe(
      'int a = 1;'
    );

    clickRows('b.c');
    redo(editor);
    await settle();
    const where = 'edited and undid in root/a.c, switched to root/b.c ("int b = 2;"), then redo()';
    expect(editor.getValue(), `${where}: Ace editor text`).toBe('int b = 2;');
    expect(storedData('b.c'), `${where}: stored root/b.c`).toBe('int b = 2;');
  });

  test('redo after undoing in A then switching to B (identical text) leaves B unchanged', async () => {
    const editor = showPaneAndEditor({ 'a.c': 'int same = 1;', 'b.c': 'int same = 1;' });
    clickRows('root', 'a.c');
    editor.session.markUndoGroup();
    typeInto(editor, '// draft\n');
    await settle();
    undo(editor);
    await settle();
    expect(editor.getValue(), 'undid "// draft\\n" in root/a.c: Ace editor text').toBe(
      'int same = 1;'
    );

    clickRows('b.c');
    redo(editor);
    await settle();
    const where =
      'edited and undid in root/a.c back to "int same = 1;", switched to identical root/b.c, then redo()';
    expect(editor.getValue(), `${where}: Ace editor text`).toBe('int same = 1;');
    expect(storedData('b.c'), `${where}: stored root/b.c`).toBe('int same = 1;');
  });

  test('immediate edit after switching to B does not merge with the file load', async () => {
    const editor = showPaneAndEditor({ 'a.c': 'int a = 1;', 'b.c': 'int b = 2;' });
    clickRows('root', 'a.c');
    editor.session.markUndoGroup();
    clickRows('b.c');
    typeInto(editor, '// edit\n');
    expect(
      editor.getValue(),
      'switched from root/a.c to root/b.c and immediately inserted "// edit\\n": Ace editor text'
    ).toBe('// edit\nint b = 2;');

    undo(editor);
    await settle();
    const afterFirstUndo =
      'switched to root/b.c ("int b = 2;"), immediately inserted "// edit\\n", then undo() once';
    expect(editor.getValue(), `${afterFirstUndo}: Ace editor text`).toBe('int b = 2;');
    expect(storedData('b.c'), `${afterFirstUndo}: stored root/b.c`).toBe('int b = 2;');

    undo(editor);
    await settle();
    const afterSecondUndo = `${afterFirstUndo}, then undo() a second time`;
    expect(editor.getValue(), `${afterSecondUndo}: Ace editor text`).toBe('int b = 2;');
    expect(storedData('b.c'), `${afterSecondUndo}: stored root/b.c`).toBe('int b = 2;');
  });

  test('within-file undo and redo still work normally', async () => {
    const editor = showPaneAndEditor({ 'a.c': 'int a = 1;' });
    clickRows('root', 'a.c');
    editor.session.markUndoGroup();
    typeInto(editor, '// note\n');
    await settle();
    expect(editor.getValue(), 'inserted "// note\\n" into root/a.c: Ace editor text').toBe(
      '// note\nint a = 1;'
    );
    expect(storedData('a.c'), 'inserted "// note\\n" into root/a.c: stored root/a.c').toBe(
      '// note\nint a = 1;'
    );

    undo(editor);
    await settle();
    const afterUndo = 'opened root/a.c ("int a = 1;"), inserted "// note\\n", then undo()';
    expect(editor.getValue(), `${afterUndo}: Ace editor text`).toBe('int a = 1;');
    expect(storedData('a.c'), `${afterUndo}: stored root/a.c`).toBe('int a = 1;');

    redo(editor);
    await settle();
    const afterRedo = `${afterUndo}, then redo()`;
    expect(editor.getValue(), `${afterRedo}: Ace editor text`).toBe('// note\nint a = 1;');
    expect(storedData('a.c'), `${afterRedo}: stored root/a.c`).toBe('// note\nint a = 1;');
  });

  test('deleting and recreating a file resets undo so the deleted text is not resurrected', async () => {
    const editor = showPaneAndEditor({ 'a.c': 'int a = 1;' });
    clickRows('root', 'a.c');
    editor.session.markUndoGroup();
    typeInto(editor, '// edited\n');
    await settle();
    editor.session.markUndoGroup();
    deleteAndConfirm();
    createFile('a.c');
    clickRows('a.c');
    expect(
      editor.getValue(),
      'edited root/a.c, deleted it, recreated root/a.c, opened it: Ace editor text before undo'
    ).toBe('');

    undo(editor);
    await settle();
    const where = 'edited root/a.c, deleted it, recreated empty root/a.c, opened it, then undo()';
    expect(editor.getValue(), `${where}: Ace editor text`).toBe('');
    expect(storedData('a.c'), `${where}: stored root/a.c`).toBe('');
  });
});
