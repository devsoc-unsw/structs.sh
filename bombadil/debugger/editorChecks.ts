// Pure checks for the debugger's editor, stored files, theme and inspector
// tabs, asserted by editorProperties.ts and unit tested in Node.
import type { EditorWatch } from './editorWatch.ts';

/** File name -> content. */
export type StoredFiles = Record<string, string>;

/**
 * What the last action did, as far as files and view settings go.
 * `themeOrToast` is a theme click that a toast sliding in may have caught.
 */
export type PageAction =
  | 'none'
  | 'seed'
  | 'edit'
  | 'type'
  | 'undo'
  | 'theme'
  | 'themeOrToast'
  | 'tab'
  | 'reload'
  | 'other';

/** Names added, removed or changed, sorted. */
export function changedFiles(before: StoredFiles, after: StoredFiles): string[] {
  const names = new Set([...Object.keys(before), ...Object.keys(after)]);
  return Array.from(names)
    .filter((name) => !Object.hasOwn(before, name) || !Object.hasOwn(after, name) || before[name] !== after[name])
    .sort();
}

const EDITING_ACTIONS: readonly PageAction[] = ['edit', 'type', 'undo'];

/**
 * Files change only by seeding, or by an edit/type/undo to the file open
 * before the action, which may change that file but never remove it or add one.
 */
export function areFilesKept(
  before: StoredFiles,
  after: StoredFiles,
  action: PageAction,
  editor: EditorWatch,
): boolean {
  const changed = changedFiles(before, after);
  if (changed.length === 0 || action === 'seed') return true;
  if (!EDITING_ACTIONS.includes(action) || editor.status === 'noFile') return false;
  if (action === 'undo' && editor.history === 'fresh') return false;
  const openFile = editor.name;
  return (
    changed.length === 1 &&
    changed[0] === openFile &&
    Object.hasOwn(before, openFile) &&
    Object.hasOwn(after, openFile)
  );
}

/** The open file's stored content is exactly the editor's text. True when no file is open. */
export function isEditorSaved(watch: EditorWatch, editorText: string, stored: StoredFiles): boolean {
  if (watch.status === 'noFile') return true;
  return Object.hasOwn(stored, watch.name) && stored[watch.name] === editorText;
}

/**
 * The open file never shows another file's code, nor becomes empty (B4).
 * Showing another's code means the text starts with that file's source,
 * unless the open file's own source also starts it. True when no file is open.
 */
export function isOwnCode(watch: EditorWatch, editorText: string, sources: StoredFiles): boolean {
  if (watch.status === 'noFile') return true;
  if (editorText === '') return false;
  const own = Object.hasOwn(sources, watch.name) ? sources[watch.name] : '';
  if (own !== '' && editorText.startsWith(own)) return true;
  return !Object.entries(sources).some(
    ([name, source]) => name !== watch.name && source !== '' && editorText.startsWith(source),
  );
}

export type InspectorTab = 'Configure' | 'Inspect';
export type ViewSettings = { theme: 'light' | 'dark'; tab: InspectorTab | 'none' };

/** Some inspector tab is selected, unless a rejected compile blanked it (B5 gate). */
export function isTabSelected(view: ViewSettings, tabBlankedByError: boolean): boolean {
  return view.tab !== 'none' || tabBlankedByError;
}

function isTabKept(before: ViewSettings, after: ViewSettings, action: PageAction, blanked: boolean): boolean {
  switch (action) {
    case 'reload':
      return after.tab === 'Configure';
    case 'tab':
      return isTabSelected(after, blanked);
    case 'none':
    case 'seed':
    case 'edit':
    case 'type':
    case 'undo':
    case 'theme':
    case 'themeOrToast':
    case 'other':
      return after.tab === before.tab || (after.tab === 'none' && blanked);
    default:
      return action satisfies never;
  }
}

/**
 * Theme changes exactly when the theme button was clicked, unless a toast may
 * have caught the click. The tab changes
 * only by a tab click, by a reload (to Configure), or to 'none' when a
 * rejected compile blanked it (`tabBlankedByError`, as seen after the action).
 */
export function areViewSettingsKept(
  before: ViewSettings,
  after: ViewSettings,
  action: PageAction,
  tabBlankedByError: boolean,
): boolean {
  const changed = after.theme !== before.theme;
  const themeKept = action === 'themeOrToast' || changed === (action === 'theme');
  return themeKept && isTabKept(before, after, action, tabBlankedByError);
}
