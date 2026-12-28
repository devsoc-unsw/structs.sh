// The last Compile clicked on a valid program in the file manager spec
// (2c.1), as a pure reducer: it waits for the console's gcc line, until
// another Compile or a reload. Opening another file or deleting the compiled
// one changes nothing: its session still starts, and its one gcc line stays
// the only one.

export type FileCompile =
  | { status: 'none' }
  | { status: 'pending'; id: number; name: string }
  | { status: 'started'; id: number; name: string }
  /** The gcc lines shown are not one line naming this file. */
  | { status: 'misnamed'; id: number; name: string; shown: readonly string[] };

export type FileCompileEvent =
  /** `name`: the open file, or null when it holds no valid program. */
  | { type: 'clicked'; id: number; name: string | null }
  /** The files the console's gcc lines name. */
  | { type: 'consoleShown'; names: readonly string[] };

export const NO_COMPILE: FileCompile = { status: 'none' };

function assertNever(value: never): never {
  throw new Error(`Unexpected value: ${JSON.stringify(value)}`);
}

/** The compile after one event. Never mutates; returns the same object when nothing changes. */
export function transition(state: FileCompile, event: FileCompileEvent): FileCompile {
  switch (event.type) {
    case 'clicked':
      if (state.status !== 'none' && event.id <= state.id) return state;
      return event.name === null ? NO_COMPILE : { status: 'pending', id: event.id, name: event.name };
    case 'consoleShown':
      if (state.status === 'none' || state.status === 'misnamed' || event.names.length === 0) return state;
      if (event.names.length > 1 || event.names[0] !== state.name) return { ...state, status: 'misnamed', shown: event.names };
      return state.status === 'started' ? state : { ...state, status: 'started' };
    default:
      return assertNever(event);
  }
}
