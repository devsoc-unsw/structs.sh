// Before the first edit after opening a file, Undo must leave the file alone.
// After that Ace can group edits, so the number of undo steps is unknown.

export type EditorWatch = { status: 'noFile' } | { status: 'open'; name: string; history: 'fresh' | 'edited' };

export type EditorEvent =
  | { type: 'fileOpened'; name: string }
  | { type: 'fileClosed' }
  | { type: 'edited' }
  | { type: 'typed' }
  | { type: 'undone' };

export const NO_FILE: EditorWatch = { status: 'noFile' };

/** Whether a file other than the one with this name is open. */
export const isOtherFileOpen = (editor: EditorWatch, name: string): boolean =>
  editor.status === 'open' && editor.name !== name;

function assertNever(value: never): never {
  throw new Error(`Unexpected value: ${JSON.stringify(value)}`);
}

/** The watch after one event. Never mutates; returns the same object when nothing changes. */
export function transition(state: EditorWatch, event: EditorEvent): EditorWatch {
  switch (event.type) {
    case 'fileOpened':
      if (state.status === 'open' && state.name === event.name) return state;
      return { status: 'open', name: event.name, history: 'fresh' };
    case 'fileClosed':
      return state.status === 'noFile' ? state : NO_FILE;
    case 'edited':
    case 'typed':
      return state.status === 'open' && state.history === 'fresh' ? { ...state, history: 'edited' } : state;
    case 'undone':
      return state;
    default:
      return assertNever(event);
  }
}
