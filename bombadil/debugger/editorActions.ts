// Guided Bombadil actions for the debugger's editor and inspector tabs:
// appending edits (programEdits.ts), restoring a program's source, trying Undo
// even after a file switch, real typing, and tab clicks. debuggerActions.ts mixes
// them into exploring and into running compiles.
import {
  actions,
  extract,
  getFingerprint,
  registerCustomAction,
  weighted,
  type ActionTemplate,
} from '@antithesishq/bombadil/browser';
import type { ActionGenerator } from '@antithesishq/bombadil';
import { clickTarget, type ClickTarget } from '../visualiser/clickTarget.ts';
import type { ExpectedOutcome } from './compileWatch.ts';
import { sessionCell } from './debuggerExtractor.ts';
import { aceEditorOf, CUSTOM_ACTIONS, editorTextCell } from './editorExtractor.ts';
import { BREAKING_EDITS, EDIT_SNIPPETS, type EditKind } from './programEdits.ts';
import { PROGRAM_SOURCES } from './programs.ts';

/** Most Ace lines offered as click targets, so the action list stays short. */
const MAX_LINE_TARGETS = 12;

type EditorTargets = { lines: ClickTarget[]; focused: boolean; tabs: ClickTarget[] };

/**
 * Points on Ace's code lines. A line is a million pixels wide, so its centre
 * is off screen: each point sits a third of the way into the visible editor.
 */
function lineTargets(doc: Document): ClickTarget[] {
  const scroller = doc.querySelector('.ace_scroller')?.getBoundingClientRect();
  if (!scroller || scroller.width <= 0) return [];
  const x = scroller.left + scroller.width / 3;
  return Array.from(doc.querySelectorAll('.ace_content .ace_line'), (line): ClickTarget | null => {
    const rect = line.getBoundingClientRect();
    const y = rect.top + rect.height / 2;
    if (rect.height <= 0 || y < scroller.top || y >= scroller.bottom) return null;
    const hit = doc.elementFromPoint(x, y);
    if (!hit?.closest('.ace_content')) return null;
    return { fingerprint: getFingerprint(line), point: { x, y } };
  })
    .filter((t): t is ClickTarget => t !== null)
    .slice(0, MAX_LINE_TARGETS);
}

const editorTargets = extract((state): EditorTargets => {
  const doc = state.document;
  const targetsOf = (selector: string) =>
    Array.from(doc.querySelectorAll(selector), (el) => clickTarget(doc, state.window, el)).filter(
      (t): t is ClickTarget => t !== null,
    );
  return {
    lines: lineTargets(doc),
    focused: doc.activeElement?.classList.contains('ace_text-input') ?? false,
    tabs: targetsOf('[role="tab"]'),
  };
});

const toClick = ({ fingerprint, point }: ClickTarget): ActionTemplate => ({
  Click: { fingerprint, point },
});

/** Append a snippet using Ace's normal undo grouping. */
const editProgram = registerCustomAction(
  CUSTOM_ACTIONS.edit,
  async (doc: Document, _win: Window, kind: string) => {
    const editor = aceEditorOf(doc);
    if (!editor || !Object.hasOwn(EDIT_SNIPPETS, kind)) return;
    editor.navigateFileEnd();
    editor.insert(EDIT_SNIPPETS[kind as EditKind]);
  },
);

/** Replaces the whole text with the file's original source, as a user pasting it. */
const restoreProgram = registerCustomAction(
  CUSTOM_ACTIONS.restore,
  async (doc: Document, _win: Window, name: string) => {
    const editor = aceEditorOf(doc);
    if (!editor || !Object.hasOwn(PROGRAM_SOURCES, name)) return;
    editor.selectAll();
    editor.insert(PROGRAM_SOURCES[name]);
  },
);

/**
 * Ace's undo, as Ctrl/Cmd+Z does. Undo selects the text it brought back (for
 * a restore, the whole file), so the selection is collapsed: otherwise the
 * next typed key would replace the whole file.
 */
const undoEdit = registerCustomAction(CUSTOM_ACTIONS.undo, async (doc: Document) => {
  const editor = aceEditorOf(doc);
  editor?.undo();
  editor?.clearSelection();
});

const KEEPING_EDITS = (Object.keys(EDIT_SNIPPETS) as EditKind[]).filter(
  (kind) => !BREAKING_EDITS.includes(kind),
);

const edits = (kinds: readonly EditKind[]) => actions(() => kinds.map((kind) => editProgram(kind)));

const ENTER: ActionTemplate = { PressKey: { code: 13 } };
const BACKSPACE: ActionTemplate = { PressKey: { code: 8 } };

/** Short C-like fragments. */
const FRAGMENT =
  '(int [a-z] = [0-9];|[a-z]\\+\\+;|// [a-z]{1,8}|return [0-9];|printf\\("[a-z]{1,5}"\\);|\\{|\\}|[a-z]{1,6})';

/** Whether a file is open and Ace has keyboard focus, so keys go into that file. */
export const isTypingInFile = (): boolean =>
  editorTargets.current.focused && sessionCell.current.editor.status === 'open';

/** Keys for the open file: a fragment, Enter or Backspace, only while Ace has focus. */
export const typeKeys = actions((): ActionTemplate[] =>
  isTypingInFile() ? [{ TypeText: { text: { Regexp: FRAGMENT } } }, ENTER, BACKSPACE] : [],
);

/** Typing while Ace has focus; otherwise clicking a line of code to focus it. */
const typing = actions(() =>
  isTypingInFile() ? typeKeys.generate() : editorTargets.current.lines.map(toClick),
);

/** Restoring the open file's source, once its text differs from it. */
const restore = actions((): ActionTemplate[] => {
  const { editor } = sessionCell.current;
  if (editor.status !== 'open' || !Object.hasOwn(PROGRAM_SOURCES, editor.name)) return [];
  return editorTextCell.current === PROGRAM_SOURCES[editor.name] ? [] : [restoreProgram(editor.name)];
});

/** Try Undo even immediately after opening or switching files (B4). */
const undo = actions(() => [undoEdit()]);

export const tabClicks = actions(() => editorTargets.current.tabs.map(toClick));

/** Broken and hand-typed code (which mostly fails to compile) is likely restored. */
const RESTORE_WEIGHT: Record<ExpectedOutcome, number> = { starts: 1, compileError: 12, either: 14 };

/**
 * Editing the open file. Broken code is mostly restored, so enough programs
 * stay valid for compiles to start sessions as well as fail.
 */
function pickEditorActions(): ActionGenerator<ActionTemplate> {
  const { editor, openProgram } = sessionCell.current;
  if (editor.status !== 'open') return tabClicks;
  const expected = openProgram?.expected ?? 'either';
  return weighted([
    [4, edits(KEEPING_EDITS)],
    [1, edits(BREAKING_EDITS)],
    [RESTORE_WEIGHT[expected], restore],
    [6, typing],
    [5, undo],
    [4, tabClicks],
  ]);
}

/**
 * Edits that would change how the compile running on the open file ends, if
 * the client compiled the text as it is now rather than as it was clicked.
 */
export const outcomeChangingEdits: Record<ExpectedOutcome, ActionGenerator<ActionTemplate>> = {
  starts: edits(BREAKING_EDITS),
  compileError: restore,
  either: restore,
};

export const editorActions: ActionGenerator<ActionTemplate> = actions(() =>
  pickEditorActions().generate(),
);
