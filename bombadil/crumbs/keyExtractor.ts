// Bombadil extraction for the keys spec (3a.7a): the run reader
// (runReader.ts) with the keys' events, in one cell with the focus watch and
// the help (keyReader.ts, whose reader the drawing keys spec, 3a.7c, shares).
// Each state the key pressed acts on the run watch, the focus and the stops
// of the state before (keyEvents.ts); then the focus and the help are
// compared with the page. The trace's words: those of 3a.3, and the focus
// reader's.
import { extract } from '@antithesishq/bombadil/browser';
import { createKeyReader } from './keyReader.ts';

export type { KeyModel } from './keyReader.ts';

/** The run watch, the focus and the help against the page, and what the generator may do. */
export const keyCell = extract(createKeyReader());
