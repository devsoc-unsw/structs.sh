// Checkpoint 2c.1 properties for the debugger's file manager: the rows shown,
// the stored tree, the open file's text and the dialog all follow the model
// (filesWatch.ts, checked by filesChecks.ts, both unit tested in Node), the
// tree survives reloads, also with storage full, and a valid program
// compiles. The extraction lives in filesExtractor.ts; each check's first
// difference is in the trace (filesCell).
import { always, eventually, next } from '@antithesishq/bombadil';
import { treeDifference } from './filesChecks.ts';
import { filesCell, type FilesModel } from './filesExtractor.ts';

type Loaded = Extract<FilesModel, { status: 'seeded' }> & { watch: { status: 'loaded' } };

/** The model once the spec's tree is written and loaded, else null. */
function loaded(): Loaded | null {
  const model = filesCell.current;
  return model.status === 'seeded' && model.watch.status === 'loaded' ? (model as Loaded) : null;
}

/** The rows shown are the model's visible rows: same order, depth, kind and open file (rowsDifference). */
export const treeShown = always(() => loaded()?.treeShown == null);

/** The stored tree reads without a problem and is the model's, or while full exactly the last one stored. */
export const treeStored = always(() => {
  const model = filesCell.current;
  return model.status === 'unseeded' ? !model.seedLost : model.treeStored === null;
});

/** Ace shows the open file's editable text or an empty, read-only editor. */
export const openFileShown = always(() => loaded()?.openFileShown == null);

/** The save-failure warning is shown while the last save failed, and hidden once a save succeeds. */
export const saveWarningShown = always(() => loaded()?.saveWarningShown == null);

const isDialogGone = (): boolean => {
  const now = loaded();
  return now === null || now.watch.dialog.status !== 'closed' || now.dialog.status === 'none';
};

/** The dialog names the delete target or reflects the Create input. A closed dialog disappears within 2s. */
export const dialogShown = always(() => {
  const model = loaded();
  if (model === null) return true;
  if (model.watch.dialog.status !== 'closed') return model.dialogShown === null;
  return isDialogGone() || eventually(isDialogGone).within(2, 'seconds');
});

/** After a reload the page loads the tree stored before it: the model's, or while full the last one stored. */
export const filesSurviveReload = always(() => {
  const model = loaded();
  if (model === null) return true;
  const expected = model.storage.status === 'full' ? model.storage.lastStored : model.watch.tree;
  return next(() => {
    const now = filesCell.current;
    // The spec writes its tree once, so storage was wiped.
    if (now.status === 'unseeded') return false;
    return !now.fresh || (now.watch.status === 'loaded' && treeDifference(expected, now.watch.tree) === null);
  });
});

/**
 * Expect the compiled file's gcc line within 30s unless another Compile or a
 * reload came first, and never another file's, whatever is open by then.
 */
export const fileCompiles = always(() => {
  const compile = loaded()?.compile;
  if (compile?.status === 'misnamed') return false;
  if (compile?.status !== 'pending') return true;
  const { id } = compile;
  return eventually(() => {
    const now = filesCell.current;
    return now.status !== 'seeded' || now.compile.status !== 'pending' || now.compile.id !== id;
  }).within(30, 'seconds');
});
