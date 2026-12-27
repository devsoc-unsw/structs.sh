// The property every visualiser's settled drawing is checked with. The rules
// live in fadeChecks.ts, which is unit tested in Node.
import { always } from '@antithesishq/bombadil';
import { drawingFadeCell, isDrawingFading } from './drawingHelpers.ts';

/**
 * `isValid` holds whenever the drawing is not fading in, and no fade is stuck.
 * A reload or new data starts a new fade with its own time limit. We compare
 * sightings instead of using `eventually(...).within(...)`, whose clock also
 * runs while a page loads and so fails on fades the load has already ended.
 */
export const alwaysOnceFadedIn = (isValid: () => boolean) =>
  always(() => (isDrawingFading() ? !drawingFadeCell.current.stuck : isValid()));
