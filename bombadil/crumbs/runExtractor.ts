// Bombadil extraction for running and scoring today's crumb (3a.3): the run
// reader (runReader.ts) as a cell, with no finished games, as the running
// spec starts every game over.
import { extract } from '@antithesishq/bombadil/browser';
import { createRunReader } from './runReader.ts';

export type { Clicks, RunModel } from './runReader.ts';

/** The run watch, what /crumbs shows against it, and what the generator may do. */
export const runCell = extract(createRunReader());
