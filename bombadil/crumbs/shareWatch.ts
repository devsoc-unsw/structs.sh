// Share and the clipboard's stand-in, for the ending spec (3a.4), as a pure
// reducer. The spec never uses the real clipboard, which might be the
// developer's own: the custom action placeClipboard (endCustom.ts) puts a
// stand-in at navigator.clipboard that copies (records the text and
// fulfils), refuses (records it and rejects) or is missing (no
// navigator.clipboard at all). The watch says what the share note must say
// (quiet: nothing, copied, or failed) and how many texts the stand-in placed
// last must hold. Unit tested in Node.

export type ClipboardMode = 'copies' | 'refuses' | 'missing';
export const CLIPBOARD_MODES: readonly ClipboardMode[] = ['copies', 'refuses', 'missing'];

/** asked: how many texts the stand-in placed last must hold. */
export type ShareWatch = { status: 'quiet'; asked: number } | { status: 'copied'; asked: number } | { status: 'failed'; asked: number };

export type ShareEvent =
  /** A new arrival on the page, or the page was left: quiet, 0. */
  | { type: 'arrived' }
  /** A new stand-in: asked 0, the note stays. */
  | { type: 'placed' }
  /** Share was clicked with this stand-in in place. */
  | { type: 'shared'; mode: ClipboardMode };

export const QUIET: ShareWatch = { status: 'quiet', asked: 0 };

/** The watch with this note and count; the same object when nothing changes. */
const toward = (state: ShareWatch, status: ShareWatch['status'], asked: number): ShareWatch =>
  state.status === status && state.asked === asked ? state : { status, asked };

export function shareTransition(state: ShareWatch, event: ShareEvent): ShareWatch {
  switch (event.type) {
    case 'arrived':
      return toward(state, 'quiet', 0);
    case 'placed':
      return toward(state, state.status, 0);
    case 'shared':
      switch (event.mode) {
        case 'copies':
          return toward(state, 'copied', state.asked + 1);
        case 'refuses':
          return toward(state, 'failed', state.asked + 1);
        case 'missing':
          return toward(state, 'failed', state.asked);
        default:
          return event.mode satisfies never;
      }
    default:
      return event satisfies never;
  }
}

/** Whether one more Share would show on the page: not once it failed with no stand-in to give a text to, nor with none placed. */
export const shareShows = (state: ShareWatch, mode: ClipboardMode | null): boolean => mode !== null && shareTransition(state, { type: 'shared', mode }) !== state;
