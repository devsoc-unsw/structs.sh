// The line half-typed in the debugger console and the caret in it, for
// consoleWatch.ts and shellWatch.ts, and whether the console's cursor is
// drawn at its input's caret (B12). Only keys that act the same on every
// platform are followed: Home, End, ArrowUp and ArrowDown differ between
// macOS and Linux. Pure, so it is unit tested in Node.

/** `caret`: how much of the draft is before it, in UTF-16 units, as in the input's selectionStart. */
export type DraftLine = { draft: string; caret: number };

export const EMPTY_LINE: DraftLine = { draft: '', caret: 0 };

export type LineEvent =
  /** Goes in at the caret, which ends up after it. */
  | { type: 'typed'; text: string }
  /** Backspace: the character before the caret, if any. */
  | { type: 'erased' }
  /** Delete: the character after the caret, if any. */
  | { type: 'deleted' }
  /** ArrowLeft and ArrowRight. */
  | { type: 'movedLeft' }
  | { type: 'movedRight' };

/** The line keys by the code Bombadil's PressKey takes. */
export const LINE_KEYS = {
  8: { type: 'erased' },
  37: { type: 'movedLeft' },
  39: { type: 'movedRight' },
  46: { type: 'deleted' },
} as const satisfies Record<number, LineEvent>;

/** The line after one event; the same object when nothing changes. A character is a code point. */
export function editLine(line: DraftLine, event: LineEvent): DraftLine {
  const before = line.draft.slice(0, line.caret);
  const after = line.draft.slice(line.caret);
  const previous = Array.from(before).at(-1) ?? '';
  const following = Array.from(after)[0] ?? '';
  const joined = (left: string, right: string): DraftLine =>
    left === before && right === after ? line : { draft: left + right, caret: left.length };
  switch (event.type) {
    case 'typed':
      return joined(before + event.text, after);
    case 'erased':
      return joined(before.slice(0, before.length - previous.length), after);
    case 'deleted':
      return joined(before, after.slice(following.length));
    case 'movedLeft':
      return joined(before.slice(0, before.length - previous.length), previous + after);
    case 'movedRight':
      return joined(before + following, after.slice(following.length));
    default:
      return event satisfies never;
  }
}

/**
 * The console's `<input>` with its selection, and the visible mirror of it:
 * its text, and how much of that is before the cursor (null: no cursor).
 */
export type ShownInput = { value: string; start: number; end: number; mirror: string; drawn: number | null };

const show = (text: string, ...carets: number[]): string =>
  JSON.stringify([...carets].sort((a, b) => b - a).reduce((shown, at) => `${shown.slice(0, at)}▮${shown.slice(at)}`, text));

/**
 * What is wrong with the console's caret, or null: the cursor must be drawn
 * at the input's caret, and once the input holds the `expected` line its
 * caret must be where that says. null expects none.
 */
export function caretProblem(shown: ShownInput, expected: { value: string; caret: number } | null): string | null {
  const { value, start, end, mirror, drawn } = shown;
  const held = start === end ? show(value, start) : show(value, start, end);
  if (drawn === null) return `console cursor: the input holds ${held}, no cursor is drawn`;
  if (start !== end || drawn !== start) return `console cursor: the input holds ${held}, drawn as ${show(mirror, drawn)}`;
  if (expected === null || expected.value !== value || expected.caret === start) return null;
  return `console caret: expected ${show(value, expected.caret)}, the input holds ${held}`;
}
