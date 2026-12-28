// Checkpoint 2c.2 properties for the console's shell commands: the console
// at the prompt shows exactly the model's lines, input and mirror
// (shellWatch.ts, checked by shellChecks.ts), a session prints its own gcc
// line, the cursor is drawn at the input's caret (draftLine.ts), and Ctrl+C
// brings the prompt back. The tree, its storage and the pane are
// filesProperties.ts's: commands change the same model, and treeShown accepts
// the pane one command behind until it redraws (B25), so it also covers the
// pane catching up. The extraction is filesExtractor.ts and
// shellExtractor.ts.
import { always, eventually, next } from '@antithesishq/bombadil';
import { filesCell, type FilesModel } from './filesExtractor.ts';

type Seeded = Extract<FilesModel, { status: 'seeded' }>;

const seeded = (): Seeded | null => {
  const model = filesCell.current;
  return model.status === 'seeded' && model.watch.status === 'loaded' ? model : null;
};

/** At the prompt and while compiling, the console's input and its mirror are the prompt and the draft, and its lines the model's. */
export const consoleShown = always(() => seeded()?.shell.consoleShown == null);

const isCaretRight = (): boolean => seeded()?.shell.caretShown == null;

/** The cursor is drawn at the caret of the console's input, which at the prompt is where the keys typed put it (B12). A slow page is allowed to draw it one state late. */
export const consoleCaretShown = always(() => isCaretRight() || next(isCaretRight));

/** A session shows its one prompt-led gcc line at once: it names the file compiled, after the prompt of the working folder. */
export const sessionLineShown = always(() => seeded()?.shell.sessionLine == null);

const isStopping = (): boolean => seeded()?.shell.watch.status === 'stopping';

/** After Ctrl+C in a session the prompt is back within 2s (consoleShown then checks its folder and that no draft is left). */
export const promptReturns = always(() => !isStopping() || eventually(() => !isStopping()).within(2, 'seconds'));
