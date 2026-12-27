// Bombadil extraction for playing back a run of today's crumb (3a.5): the
// play reader (playReader.ts) driven by the mouse, in one cell.
import { extract } from '@antithesishq/bombadil/browser';
import { createPlayReader } from './playReader.ts';

export { stagesOf, type PlayModel } from './playReader.ts';

/** The run model, the playback toolbar against its watch, and what the generator may do. */
export const playCell = extract(createPlayReader());
