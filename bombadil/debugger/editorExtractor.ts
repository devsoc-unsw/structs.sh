// Bombadil extractors for the debugger's editor, stored files, theme and
// inspector tabs, plus what the last action did to them. Stateless: the
// stateful session model lives in debuggerExtractor.ts.
import { extract, type Action } from '@antithesishq/bombadil/browser';
import { clickLabel, customActionOf, fingerprintLabel, fingerprintOf } from '../shared/actionOf.ts';
import type { InspectorTab, PageAction, StoredFiles, ViewSettings } from './editorChecks.ts';
import type { EditorEvent } from './editorWatch.ts';
import { PROGRAM_SOURCES } from './programs.ts';

// Moved to shared/actionOf.ts; kept here for the debugger specs that import them.
export { clickLabel, customActionOf, fingerprintLabel };

/** The custom actions that change the editor or the stored files. */
export const CUSTOM_ACTIONS = {
  seed: 'seedFileSystem',
  supersede: 'supersedeCompile',
  edit: 'editProgram',
  restore: 'restoreProgram',
  undo: 'undoEdit',
  stepThenCompile: 'stepThenCompile',
  stepThenPlay: 'stepThenPlay',
  playThenCompile: 'playThenCompile',
  playThenMove: 'playThenMove',
  sendKey: 'sendKey',
  enterAndStep: 'enterAndStep',
  playThenEnter: 'playThenEnter',
  enterThenCompile: 'enterThenCompile',
  stepThenInterrupt: 'stepThenInterrupt',
  compileThenInterrupt: 'compileThenInterrupt',
  writeDrawing: 'writeDrawing',
  zoomBy: 'zoomBy',
} as const;

/** The timeline slider's input. Keys pressed while it has focus move the slider, not the editor. */
export const SLIDER_INPUT = '.MuiSlider-root input[type="range"]';

/** The debugger console: its lines, a visible mirror of its input and the 1px hidden `<input>` a click focuses. */
export const CONSOLE = '.Onboarding-codeEditor [role="button"][tabindex="0"]';
/** The console's hidden input. Keys typed while it has focus go to the console, not the editor. */
export const CONSOLE_INPUT = `${CONSOLE} input`;

export const ONBOARDING_BUTTON = '.onboardingButton';
const ONBOARDING_LABEL = 'Start Onboardings';

export type AceEditor = {
  getValue(): string;
  getReadOnly(): boolean;
  onTextInput(text: string): void;
  undo(): void;
  insert(text: string): void;
  selectAll(): void;
  navigateFileEnd(): void;
  clearSelection(): void;
  isFocused(): boolean;
  session: {
    getMarkers(front: boolean): Record<string, { clazz: string; range: { start: { row: number } } }>;
    getUndoManager(): { startNewGroup(): void };
  };
};

export const aceEditorOf = (doc: Document): AceEditor | null =>
  (doc.querySelector('.ace_editor') as (Element & { env?: { editor?: AceEditor } }) | null)?.env
    ?.editor ?? null;

/** Ace's text, or '' when there is no editor. */
export const editorTextOf = (doc: Document): string => aceEditorOf(doc)?.getValue() ?? '';

type StoredNode = { type?: string; name?: string; data?: unknown; children?: Record<string, StoredNode> };

/** Every stored file's name and content, from LocalStorageFS's `fileSystem` entry. */
export function readStoredFiles(win: Window): StoredFiles {
  const files: StoredFiles = {};
  const visit = (node: StoredNode | undefined) => {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'file' && typeof node.name === 'string') {
      files[node.name] = typeof node.data === 'string' ? node.data : '';
    }
    Object.values(node.children ?? {}).forEach(visit);
  };
  try {
    const raw = win.localStorage.getItem('fileSystem');
    visit(raw ? (JSON.parse(raw) as StoredNode) : undefined);
  } catch {
    // Unreadable storage counts as no files.
  }
  return files;
}

/** A short fingerprint of a text (length and FNV-1a), so traces stay small. */
export function textHash(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193) >>> 0;
  }
  return `${text.length}:${hash.toString(16)}`;
}

/** Stored files, each content replaced by its textHash. */
export const storedFilesCell = extract((state): StoredFiles =>
  Object.fromEntries(
    Object.entries(readStoredFiles(state.window)).map(([name, data]) => [name, textHash(data)]),
  ),
);

/** Ace's text. */
export const editorTextCell = extract((state): string => editorTextOf(state.document));

function readViewSettings(doc: Document): ViewSettings {
  const label = doc.querySelector('button.darkmodeButton')?.getAttribute('aria-label') ?? '';
  const selected = Array.from(doc.querySelectorAll('[role="tab"][aria-selected="true"]'), (tab) =>
    tab.textContent?.trim(),
  );
  const tab: InspectorTab | 'none' =
    selected.length === 1 && (selected[0] === 'Configure' || selected[0] === 'Inspect')
      ? selected[0]
      : 'none';
  return { theme: /turn off dark mode/i.test(label) ? 'dark' : 'light', tab };
}

/** The theme and the selected inspector tab. */
export const viewSettingsCell = extract((state): ViewSettings => readViewSettings(state.document));

const isTabClick = (action: Action | null): boolean => {
  const label = clickLabel(action);
  return fingerprintOf(action)?.role === 'tab' && (label === 'Configure' || label === 'Inspect');
};

const isThemeClick = (action: Action | null): boolean =>
  /^turn (?:on|off) dark mode$/i.test(clickLabel(action) ?? '');

/** Whether the last action restarted the onboarding tour. */
export const isOnboardingRestart = (action: Action | null): boolean =>
  clickLabel(action) === ONBOARDING_LABEL;

/** Whether a toast lies over the theme button. It slides in after a compile, possibly between a click being chosen and sent. */
function isThemeCoveredByToast(doc: Document): boolean {
  const rect = doc.querySelector('button.darkmodeButton')?.getBoundingClientRect();
  if (!rect) return false;
  const hit = doc.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
  return Boolean(hit?.closest('.MuiAlert-root'));
}

/** What the last action did, as far as files and view settings go. */
export function pageActionOf(action: Action | null, doc: Document): PageAction {
  if (action === null) return 'none';
  if (action === 'Reload') return 'reload';
  if (typeof action !== 'object') return 'other';
  if ('PressKey' in action && doc.activeElement?.matches(SLIDER_INPUT)) return 'other';
  if (('TypeText' in action || 'PressKey' in action) && doc.activeElement?.matches(CONSOLE_INPUT)) return 'other';
  if ('TypeText' in action || 'PressKey' in action) return 'type';
  const custom = customActionOf(action);
  if (custom?.name === CUSTOM_ACTIONS.seed) return 'seed';
  const edits: readonly string[] = [CUSTOM_ACTIONS.edit, CUSTOM_ACTIONS.restore, CUSTOM_ACTIONS.writeDrawing];
  if (custom !== null && edits.includes(custom.name)) return 'edit';
  if (custom?.name === CUSTOM_ACTIONS.undo) return 'undo';
  if (isTabClick(action)) return 'tab';
  if (isThemeClick(action)) return isThemeCoveredByToast(doc) ? 'themeOrToast' : 'theme';
  return 'other';
}

/** Restarting the tour keeps the current editor and file selection. */
function fileEventOf(action: Action | null): EditorEvent | null {
  const label = clickLabel(action);
  return label !== null && Object.hasOwn(PROGRAM_SOURCES, label) ? { type: 'fileOpened', name: label } : null;
}

/** How the last action changed which file is open or what it holds, or null. */
export function editorEventOf(action: Action | null, doc: Document): EditorEvent | null {
  const custom = customActionOf(action);
  if (custom?.name === CUSTOM_ACTIONS.supersede) return { type: 'fileOpened', name: String(custom.args[1]) };
  const kind = pageActionOf(action, doc);
  switch (kind) {
    case 'edit':
      return { type: 'edited' };
    case 'undo':
      return { type: 'undone' };
    case 'type':
      return { type: 'typed' };
    case 'other':
      return fileEventOf(action);
    case 'none':
    case 'seed':
    case 'theme':
    case 'themeOrToast':
    case 'tab':
    case 'reload':
      return null;
    default:
      return kind satisfies never;
  }
}
