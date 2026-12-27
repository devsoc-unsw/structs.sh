// Custom actions for the drawing spec (2c.4): writing its own small tree
// once, writing a generated program into drawing.c, and a hurry of quick
// steps inside the page. Runs of steps reuse configCustom.ts's stepTo.
import { registerCustomAction } from '@antithesishq/bombadil/browser';
import type { IFileDirNode } from '../../client/src/visualiser-debugger/Component/FileTree/FS/IFileSystem.ts';
import { drawingSource, DRAWING_SEEDS } from './drawingProgram.ts';
import { DRAWING_FILE, KNOWN_PROGRAMS } from './drawingPrograms.ts';
import { aceEditorOf, CUSTOM_ACTIONS } from './editorExtractor.ts';
import { PROGRAM_SOURCES } from './programs.ts';
import { stepButton } from './stepActions.ts';
import { STEP_ICONS } from './stepExtractor.ts';

export { stepTo } from './configCustom.ts';

const DRAWING_ACTIONS = { seed: 'seedDrawing', hurry: 'hurry' } as const;

/** Set once the spec's tree is written, so it is written once. */
export const DRAWING_SEEDED_KEY = 'bombadilDrawingSeeded';

/** root with drawing.c and the four known programs. */
const DRAWING_TREE: IFileDirNode = {
  name: 'root',
  path: 'root',
  type: 'dir',
  parentPath: undefined,
  children: Object.fromEntries(
    [DRAWING_FILE, ...KNOWN_PROGRAMS].map((name) => [name, { name, path: `root/${name}`, type: 'file', parentPath: 'root', data: PROGRAM_SOURCES[name] }]),
  ),
};

/** Writes the spec's tree and reloads, so the page reads it. The tour runs again, as on a first visit. */
export const seedDrawing = registerCustomAction(DRAWING_ACTIONS.seed, async (_doc: Document, win: Window) => {
  win.localStorage.setItem('fileSystem', JSON.stringify(DRAWING_TREE));
  win.localStorage.setItem(DRAWING_SEEDED_KEY, '1');
  win.localStorage.removeItem('Onboarding');
  win.location.reload();
});

/** Replaces the open file's text with the program of `seed`, as one new undo group, as a user pasting it. */
export const writeDrawing = registerCustomAction(CUSTOM_ACTIONS.writeDrawing, async (doc: Document, _win: Window, seed: number) => {
  const editor = aceEditorOf(doc);
  if (!editor || !Number.isInteger(seed) || seed < 0 || seed >= DRAWING_SEEDS) return;
  editor.session.getUndoManager().startNewGroup();
  editor.selectAll();
  editor.insert(drawingSource(seed));
});

/** Pauses between quick moves, in ms. */
export const HURRY_PAUSES = [0, 40, 150] as const;

/**
 * A run of quick moves: each letter a click on Step forward (`f`) or Step
 * back (`b`) if it is enabled, `pause` ms apart. Clicks on a disabled button
 * are skipped, as a user's would do nothing.
 */
export const hurry = registerCustomAction(DRAWING_ACTIONS.hurry, async (doc: Document, win: Window, moves: string, pause: number) => {
  for (const move of moves) {
    const button = stepButton(doc, move === 'f' ? STEP_ICONS.forward : STEP_ICONS.back);
    if (button && !button.disabled) button.click();
    await new Promise((resolve) => win.setTimeout(resolve, pause));
  }
});
