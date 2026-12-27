// Whether the client kept a wheel turn on a drawing from the page, for the
// drawing mouse spec (3a.7e, mouseExtractor.ts). The page has no room to
// scroll at 1280×800, so a turn that leaks to it moves nothing; a passive
// listener on the window reads whether the client prevented it instead. It
// registers no extractor.
import { DRAWINGS } from './keyPage.ts';

/** A reader of the page's window: whether the last wheel turn on a drawing since the last read was prevented; null when there was none. */
export function createWheelNote(): (win: Window) => boolean | null {
  let kept: boolean | null = null;
  let listening = false;
  return (win) => {
    if (!listening) {
      listening = true;
      win.addEventListener('wheel', (event) => {
        if ((event.target as Element | null)?.closest?.(DRAWINGS)) kept = event.defaultPrevented;
      }, { passive: true });
    }
    const read = kept;
    kept = null;
    return read;
  };
}
