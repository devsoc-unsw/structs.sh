// Reads the debugger's file manager from the page (2c.1): the tree pane's
// rows with their paths and rectangles, the toolbar buttons, the dialog open,
// the stored file system, and what a click at a point hit. Stateless;
// filesExtractor.ts keeps the model.
import type { ShownDialog, ShownRow } from './filesChecks.ts';
import type { FilesEvent, Path } from './filesWatch.ts';

// File buttons have an icon followed by the name. Folder labels are paragraphs.
export const FILE_LABEL = 'button > [data-testid="InsertDriveFileIcon"] + span';

export const FILES_SELECTORS = {
  tree: '.Onboarding-rootContent',
  createFile: '.Onboarding-fileButton',
  createFolder: '.Onboarding-folderButton',
  delete: '.Onboarding-deleteButton',
  dialog: '[role="dialog"]',
  nameField: '#name',
  saveWarning: '.Onboarding-sidebar [role="alert"]',
} as const;

/** localStorage keys the spec writes: its tree was written once, and the filler that fills storage. */
export const SEEDED_KEY = 'bombadilFilesSeeded';
export const FILLER_KEY = 'bombadilFiller';

export const DIALOG_TITLES = {
  file: 'Create New File',
  folder: 'Create New Folder',
} as const;

export type Rect = { left: number; top: number; right: number; bottom: number };

export const rectOf = (el: Element): Rect => {
  const { left, top, right, bottom } = el.getBoundingClientRect();
  return { left, top, right, bottom };
};

export const isInside = (point: { x: number; y: number }, rect: Rect): boolean =>
  point.x >= rect.left && point.x < rect.right && point.y >= rect.top && point.y < rect.bottom;

/** A row as shown, with the path its place in the tree gives, its rectangle and whether its label can be clicked now. */
export type TreeRow = ShownRow & { path: Path; rect: Rect; clickable: boolean };

const isTransparent = (color: string): boolean => color === 'transparent' || /^rgba\(.*,\s*0\)$/.test(color);

/** The background the row's own emotion class gives it, without `:hover`. */
function baseBackground(doc: Document, row: Element): string {
  const selectors = new Set(Array.from(row.classList, (c) => `.${c}`));
  for (const sheet of Array.from(doc.styleSheets)) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue;
    }
    for (const rule of Array.from(rules)) {
      if (rule instanceof CSSStyleRule && selectors.has(rule.selectorText) && rule.style.backgroundColor) {
        return rule.style.backgroundColor;
      }
    }
  }
  return 'transparent';
}

/**
 * Whether the row is highlighted as the open file. Hovering colours a row the
 * same way and Bombadil's mouse stays where it clicked, so a hovered row is
 * judged by its class's own background.
 */
function isHighlighted(doc: Document, win: Window, row: Element): boolean {
  const color = row.matches(':hover') ? baseBackground(doc, row) : win.getComputedStyle(row).backgroundColor;
  return !isTransparent(color);
}

/** The row's path: the names of the folders around it. A folder's row sits in a box with its children's box. */
function pathOf(pane: Element, row: Element, kind: ShownRow['kind']): Path {
  const names = [row.querySelector(kind === 'file' ? FILE_LABEL : 'p')?.textContent ?? ''];
  let self: Element | null = kind === 'folder' ? row.parentElement : row;
  while (self && self.parentElement !== pane) {
    const folder: Element | null | undefined = self.parentElement?.parentElement;
    if (!folder) break;
    names.unshift(folder.firstElementChild?.querySelector('p')?.textContent ?? '');
    self = folder;
  }
  return names.join('/');
}

/** Whether the label's centre is on screen and not covered (rows scrolled out of the pane are not). */
function isClickable(doc: Document, label: Element): boolean {
  const { left, top, width, height } = label.getBoundingClientRect();
  if (width <= 0 || height <= 0) return false;
  const hit = doc.elementFromPoint(left + width / 2, top + height / 2);
  return hit !== null && (hit === label || label.contains(hit));
}

/** Each row's label, top to bottom: rows of collapsed folders' children are not rendered. */
export const rowLabels = (pane: Element): Element[] => Array.from(pane.querySelectorAll(`p, ${FILE_LABEL}`));

/** The rows shown, top to bottom, or null while the tree pane is not on the page. */
export function readRows(doc: Document, win: Window): TreeRow[] | null {
  const pane = doc.querySelector(FILES_SELECTORS.tree);
  if (!pane) return null;
  return rowLabels(pane).map((label): TreeRow | null => {
    const row = label.parentElement;
    if (!row) return null;
    const kind = row.querySelector('[data-testid="InsertDriveFileIcon"]') ? 'file' : 'folder';
    const margin = parseFloat(win.getComputedStyle(row).marginLeft) || 0;
    const depth = Math.round(kind === 'folder' ? margin / 12 : (margin - 10) / 12);
    return {
      name: label.textContent ?? '',
      kind,
      depth,
      open: isHighlighted(doc, win, row),
      path: pathOf(pane, row, kind),
      rect: rectOf(row),
      clickable: isClickable(doc, label),
    };
  }).filter((row): row is TreeRow => row !== null);
}

/** The last dialog in the page (a closing one fades for about 205ms), or null. */
export const dialogOf = (doc: Document): Element | null => Array.from(doc.querySelectorAll(FILES_SELECTORS.dialog)).at(-1) ?? null;

/** The dialog's button with this label, or null. */
export const dialogButton = (dialog: Element, label: string): HTMLButtonElement | null =>
  Array.from(dialog.querySelectorAll('button')).find((b) => b.textContent?.trim() === label) ?? null;

/** The dialog shown, as filesChecks.ts compares it. */
export function readDialog(doc: Document): ShownDialog {
  const dialog = dialogOf(doc);
  if (!dialog) return { status: 'none' };
  const title = dialog.querySelector('h2')?.textContent?.trim() ?? '';
  if (dialogButton(dialog, 'Delete')) return { status: 'delete', title };
  if (title !== DIALOG_TITLES.file && title !== DIALOG_TITLES.folder) return { status: 'unknown', title };
  const name = dialog.querySelector<HTMLInputElement>(FILES_SELECTORS.nameField)?.value ?? '';
  const confirmDisabled = dialogButton(dialog, 'Create')?.disabled ?? true;
  return { status: 'create', what: title === DIALOG_TITLES.file ? 'file' : 'folder', name, confirmDisabled };
}

export const isNameFocused = (doc: Document): boolean => doc.activeElement?.matches(FILES_SELECTORS.nameField) ?? false;

/** Whether typing appends to the name, as the model expects: the field has the focus and the caret is after its text. */
export function isNameReady(doc: Document): boolean {
  const field = doc.activeElement as HTMLInputElement | null;
  return field !== null && isNameFocused(doc) && field.selectionStart === field.value.length;
}

/** Where to click the name field so that the caret goes after its text: a click in the middle can land inside a long name. */
export function nameFieldEnd(field: Element): { x: number; y: number } {
  const { right, top, bottom } = field.getBoundingClientRect();
  return { x: right - 6, y: (top + bottom) / 2 };
}

const SAVE_WARNING_TEXT = 'Couldn’t save your files';

/** Whether the file pane is showing the storage-full warning alert. */
export const readSaveWarning = (doc: Document): boolean =>
  Array.from(doc.querySelectorAll(FILES_SELECTORS.saveWarning)).some(
    (el) =>
      (el.classList.contains('MuiAlert-standardWarning') || el.classList.contains('MuiAlert-colorWarning')) &&
      (el.textContent?.includes(SAVE_WARNING_TEXT) ?? false),
  );

/** The stored `fileSystem` value parsed, `undefined` when missing, or a problem when it is not JSON. */
export function readStored(win: Window): { value: unknown } | { problem: string } {
  try {
    const raw = win.localStorage.getItem('fileSystem');
    return { value: raw === null ? undefined : JSON.parse(raw) };
  } catch (error) {
    return { problem: `fileSystem: expected JSON, got an error: ${String(error)}` };
  }
}

/** Where the rows, toolbar buttons and dialog were, so the next state can tell what a click hit. */
export type Areas = {
  rows: TreeRow[];
  buttons: { label: 'createFile' | 'createFolder' | 'delete'; rect: Rect }[];
  dialog: { paper: Rect; buttons: { label: string; rect: Rect }[] } | null;
};

const TOOLBAR = ['createFile', 'createFolder', 'delete'] as const;

export function readAreas(doc: Document, rows: TreeRow[]): Areas {
  const dialog = dialogOf(doc);
  return {
    rows,
    buttons: TOOLBAR.flatMap((label) => {
      const button = doc.querySelector(FILES_SELECTORS[label]);
      return button ? [{ label, rect: rectOf(button) }] : [];
    }),
    dialog: dialog && {
      paper: rectOf(dialog),
      buttons: ['Cancel', 'Create', 'Delete'].flatMap((label) => {
        const button = dialogButton(dialog, label);
        return button ? [{ label, rect: rectOf(button) }] : [];
      }),
    },
  };
}

const TOOLBAR_EVENTS: Record<Areas['buttons'][number]['label'], FilesEvent> = {
  createFile: { type: 'createClicked', what: 'file' },
  createFolder: { type: 'createClicked', what: 'folder' },
  delete: { type: 'deleteClicked' },
};

/** What a click at this point did, by the rectangles of the state before. A dialog takes every click. */
export function clickEvents(point: { x: number; y: number }, before: Areas): FilesEvent[] {
  if (before.dialog) {
    if (!isInside(point, before.dialog.paper)) return [{ type: 'cancelled' }];
    const label = before.dialog.buttons.find((b) => isInside(point, b.rect))?.label;
    if (label === undefined) return [];
    return [{ type: label === 'Cancel' ? 'cancelled' : 'confirmed' }];
  }
  const button = before.buttons.find((b) => isInside(point, b.rect));
  if (button) return [TOOLBAR_EVENTS[button.label]];
  const row = before.rows.find((r) => r.clickable && isInside(point, r.rect));
  if (!row) return [];
  return [{ type: row.kind === 'file' ? 'fileClicked' : 'folderClicked', path: row.path }];
}
