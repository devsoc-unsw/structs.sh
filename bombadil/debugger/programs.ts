// The C programs the debugger spec opens: every e2e/programs/*.c (only
// compile_error.c fails to compile) but all_headers.c, shared_next.c and
// freed_next.c (which draws a leftover value too long for its circle, B41),
// and the examples the debugger is bundled with. The seeded file system holds
// both, as LocalStorageFS stores it. annotate.c is known too, but only the
// Configure spec (2c.3) writes it, and drawing.c, which the drawing spec
// (2c.4) writes and fills with generated programs.
import {
  INITIAL_LOCAL_STORAGE_FS,
  type IFileDirNode,
  type IFileFileNode,
} from '../../client/src/visualiser-debugger/Component/FileTree/FS/IFileSystem.ts';
import append from '../../e2e/programs/append.c' with { type: 'text' };
import bst from '../../e2e/programs/bst.c' with { type: 'text' };
import compileError from '../../e2e/programs/compile_error.c' with { type: 'text' };
import counter from '../../e2e/programs/counter.c' with { type: 'text' };
import deleteProgram from '../../e2e/programs/delete.c' with { type: 'text' };
import exprCalls from '../../e2e/programs/expr_calls.c' with { type: 'text' };
import functions from '../../e2e/programs/functions.c' with { type: 'text' };
import hello from '../../e2e/programs/hello.c' with { type: 'text' };
import linkedList from '../../e2e/programs/linked_list.c' with { type: 'text' };
import loopPrepend from '../../e2e/programs/loop_prepend.c' with { type: 'text' };
import sumInput from '../../e2e/programs/sum_input.c' with { type: 'text' };
import annotate from './annotate.c' with { type: 'text' };
import type { ExpectedOutcome, Program } from './compileWatch.ts';
import { drawingSource, isDrawingSource } from './drawingProgram.ts';
import { programOfText } from './programEdits.ts';

/** The folder under root that holds the e2e programs. */
export const E2E_FOLDER = 'e2e';

const E2E_SOURCES: Record<string, string> = {
  'append.c': append,
  'bst.c': bst,
  'compile_error.c': compileError,
  'counter.c': counter,
  'delete.c': deleteProgram,
  'expr_calls.c': exprCalls,
  'functions.c': functions,
  'hello.c': hello,
  'linked_list.c': linkedList,
  'loop_prepend.c': loopPrepend,
  'sum_input.c': sumInput,
};

/** Every file in a folder, depth first. */
function filesIn(dir: IFileDirNode): IFileFileNode[] {
  return Object.values(dir.children).flatMap((child) =>
    child.type === 'file' ? [child] : filesIn(child),
  );
}

const e2eFiles: Record<string, IFileFileNode> = Object.fromEntries(
  Object.entries(E2E_SOURCES).map(([name, data]) => [
    name,
    { name, path: `root/${E2E_FOLDER}/${name}`, type: 'file', parentPath: `root/${E2E_FOLDER}`, data },
  ]),
);

/** The bundled examples plus an e2e folder with every e2e program. */
export const SEEDED_FILE_SYSTEM: IFileDirNode = {
  ...INITIAL_LOCAL_STORAGE_FS,
  children: {
    ...INITIAL_LOCAL_STORAGE_FS.children,
    [E2E_FOLDER]: {
      name: E2E_FOLDER,
      path: `root/${E2E_FOLDER}`,
      type: 'dir',
      parentPath: 'root',
      children: e2eFiles,
    },
  },
};

/** File names the e2e folder must hold for the file system to count as seeded. */
export const E2E_PROGRAM_NAMES: readonly string[] = Object.keys(E2E_SOURCES);

/** A seeded file as first written: its name, source and how compiling it should end. */
export type OriginalProgram = { name: string; source: string; expected: ExpectedOutcome };

/** Programs a spec writes itself, outside the seeded file system. */
const OWN_SOURCES: Record<string, string> = { 'annotate.c': annotate, 'drawing.c': drawingSource(0) };

const ORIGINALS = new Map<string, OriginalProgram>([
  ...filesIn(SEEDED_FILE_SYSTEM).map(({ name, data }): [string, OriginalProgram] => [
    name,
    { name, source: data, expected: name === 'compile_error.c' ? 'compileError' : 'starts' },
  ]),
  ...Object.entries(OWN_SOURCES).map(([name, source]): [string, OriginalProgram] => [
    name,
    { name, source, expected: 'starts' },
  ]),
]);

/** Every seeded file name, annotate.c and drawing.c -> its original source. */
export const PROGRAM_SOURCES: Record<string, string> = Object.fromEntries(
  Array.from(ORIGINALS.values(), ({ name, source }) => [name, source]),
);

/** The seeded file with this name, or null for an unknown name. */
export function originalNamed(name: string): OriginalProgram | null {
  return ORIGINALS.get(name) ?? null;
}

/** What compiling `text` in the file `name` should do, or null for an unknown file. */
export function programOfFile(name: string, text: string): Program | null {
  // drawing.c holds any generated program, and every one of them runs.
  if (name === 'drawing.c' && isDrawingSource(text)) return { name, expected: 'starts' };
  const original = originalNamed(name);
  return original ? programOfText(original, text) : null;
}
