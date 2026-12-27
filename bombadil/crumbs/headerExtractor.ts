// Bombadil extraction for the header of /crumbs and / (3a.6): the theme and
// About (headerReader.ts), in a cell of their own (a cell may not read
// another's). The trace's words: `theme:<moment>:<stages>`, `about:<moment>`,
// `hover:<moment>` and the rest of headerReader.ts'.
import { extract } from '@antithesishq/bombadil/browser';
import { createHeaderReader } from './headerReader.ts';

export type { HeaderModel } from './headerReader.ts';

/** The theme and About against their watches, and what the generator may do. */
export const headerCell = extract(createHeaderReader());
