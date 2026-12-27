// Custom actions for the file manager spec (2c.1): writing its own small
// tree once, writing a program into the open file, clicking a dialog's
// Create twice as a double-click, and filling and freeing localStorage.
import { registerCustomAction } from '@antithesishq/bombadil/browser';
import { aceEditorOf } from './editorExtractor.ts';
import { dialogButton, dialogOf, FILLER_KEY, SEEDED_KEY } from './filesPage.ts';
import { FILES_ACTIONS, FILES_TREE, programText } from './filesPrograms.ts';

/** Writes the spec's tree and reloads, so the page reads it. */
export const seedFiles = registerCustomAction(FILES_ACTIONS.seed, async (_doc: Document, win: Window) => {
  win.localStorage.setItem('fileSystem', JSON.stringify(FILES_TREE));
  win.localStorage.setItem(SEEDED_KEY, '1');
  win.location.reload();
});

/** Use Ace's input path when no file is open. Direct insert bypasses read-only mode. */
export const typeWithoutFile = registerCustomAction('typeWithoutFile', async (doc: Document) => {
  aceEditorOf(doc)?.onTextInput('int x;');
});

/** Replaces the open file's whole text with a program, as a user pasting it over a selection. */
export const writeProgram = registerCustomAction(FILES_ACTIONS.writeProgram, async (doc: Document, _win: Window, name: string) => {
  const editor = aceEditorOf(doc);
  const text = programText(name);
  if (!editor || text === '') return;
  editor.selectAll();
  editor.insert(text);
});

/** Between the two clicks of a double-click: React renders in between, as with a person's. */
const DOUBLE_CLICK_GAP_MS = 40;

/**
 * The dialog's Create (or Delete) button clicked twice, as a person's
 * double-click. Bombadil's DoubleClick and two clicks in one tick are too
 * quick for the page to render in between, which B14 needs to show.
 */
export const doubleConfirm = registerCustomAction(FILES_ACTIONS.doubleConfirm, async (doc: Document, win: Window) => {
  const dialog = dialogOf(doc);
  const button = dialog && (dialogButton(dialog, 'Create') ?? dialogButton(dialog, 'Delete'));
  button?.click();
  await new Promise((resolve) => win.setTimeout(resolve, DOUBLE_CLICK_GAP_MS));
  button?.click();
});

/** Fills localStorage to the last character with a filler, halving the chunk from 1 MiB down to 1. */
export const fillStorage = registerCustomAction(FILES_ACTIONS.fillStorage, async (_doc: Document, win: Window) => {
  let filler = win.localStorage.getItem(FILLER_KEY) ?? '';
  let chunk = 1 << 20;
  while (chunk >= 1) {
    const more = filler + 'x'.repeat(chunk);
    try {
      win.localStorage.setItem(FILLER_KEY, more);
      filler = more;
    } catch {
      chunk >>= 1;
    }
  }
});

export const freeStorage = registerCustomAction(FILES_ACTIONS.freeStorage, async (_doc: Document, win: Window) => {
  win.localStorage.removeItem(FILLER_KEY);
});
