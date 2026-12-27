// Checkpoint 2a.2 properties for the debugger's editor, stored files, theme
// and inspector tabs. The predicates live in editorChecks.ts. Consecutive
// states are compared with `next`, whose closures survive a reload while the
// page's own state does not, so a reload really is checked.
import { always, next } from '@antithesishq/bombadil';
import {
  areFilesKept,
  areViewSettingsKept,
  isEditorSaved,
  isOwnCode,
  isTabSelected,
  type ViewSettings,
} from './editorChecks.ts';
import { debuggerCell, sessionCell } from './debuggerExtractor.ts';
import { editorTextCell, storedFilesCell, textHash, viewSettingsCell } from './editorExtractor.ts';
import { PROGRAM_SOURCES } from './programs.ts';

/** The theme and tab, or null while the page has not rendered (debuggerLoads covers that). */
const currentView = (): ViewSettings | null =>
  debuggerCell.current.kind === 'present' ? viewSettingsCell.current : null;

/** The open file's stored content is exactly what Ace shows. */
export const editorTextSaved = always(() =>
  isEditorSaved(sessionCell.current.editor, textHash(editorTextCell.current), storedFilesCell.current),
);

/**
 * Stored files change only by seeding, or by an edit, typing or undo in the
 * file open before it; reloads and everything else keep them.
 */
export const filesKept = always(() => {
  const before = storedFilesCell.current;
  const editor = sessionCell.current.editor;
  return next(() =>
    areFilesKept(before, storedFilesCell.current, sessionCell.current.action, editor),
  );
});

/** The open file never shows another file's code, nor turns empty (B4). */
export const editorShowsOwnCode = always(() =>
  isOwnCode(sessionCell.current.editor, editorTextCell.current, PROGRAM_SOURCES),
);

/** Some inspector tab is selected. Gated on a rejected compile until B5 is fixed. */
export const inspectorTabSelected = always(() => {
  const view = currentView();
  return view === null || isTabSelected(view, sessionCell.current.tabBlankedByError);
});

/** The theme changes only by its button and survives reloads; the tab changes only by a click, a reload or B5. */
export const viewSettingsKept = always(() => {
  const before = currentView();
  if (before === null) return true;
  return next(() => {
    const after = currentView();
    const { action, tabBlankedByError } = sessionCell.current;
    return after === null || areViewSettingsKept(before, after, action, tabBlankedByError);
  });
});
