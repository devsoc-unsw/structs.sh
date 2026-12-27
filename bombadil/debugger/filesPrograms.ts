// The small tree the file manager spec (2c.1) writes once, the programs it
// writes into files, and the names of its custom actions.
import type { IFileDirNode, IFileFileNode } from '../../client/src/visualiser-debugger/Component/FileTree/FS/IFileSystem.ts';
import { textHash } from './editorExtractor.ts';
import { PROGRAM_SOURCES } from './programs.ts';

export const FILES_ACTIONS = {
  seed: 'seedFiles',
  writeProgram: 'writeProgram',
  doubleConfirm: 'doubleConfirm',
  fillStorage: 'fillStorage',
  freeStorage: 'freeStorage',
} as const;

/** Short programs that compile and start a session. */
export const PROGRAM_NAMES = ['hello.c', 'counter.c', 'functions.c', 'linked_list.c'] as const;

/** A program's source by name; '' for an unknown one. */
export const programText = (name: string): string =>
  (PROGRAM_NAMES as readonly string[]).includes(name) ? PROGRAM_SOURCES[name] : '';

/** The textHash of every program in PROGRAM_NAMES: a file holding one compiles. */
export const VALID_TEXTS: readonly string[] = PROGRAM_NAMES.map((name) => textHash(programText(name)));

const file = (folder: string, name: string, data: string): IFileFileNode => ({
  name,
  path: `${folder}/${name}`,
  type: 'file',
  parentPath: folder,
  data,
});

const folder = (name: string, files: IFileFileNode[]): IFileDirNode => ({
  name,
  path: `root/${name}`,
  type: 'dir',
  parentPath: 'root',
  children: Object.fromEntries(files.map((f) => [f.name, f])),
});

/** root > work (hello.c, counter.c), lists (linked_list.c), empty and another hello.c holding a different program, so two files share a name from the start. */
export const FILES_TREE: IFileDirNode = {
  name: 'root',
  path: 'root',
  type: 'dir',
  parentPath: undefined,
  children: {
    work: folder('work', [file('root/work', 'hello.c', programText('hello.c')), file('root/work', 'counter.c', programText('counter.c'))]),
    lists: folder('lists', [file('root/lists', 'linked_list.c', programText('linked_list.c'))]),
    empty: folder('empty', []),
    'hello.c': file('root', 'hello.c', programText('functions.c')),
  },
};
