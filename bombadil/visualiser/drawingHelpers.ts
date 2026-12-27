// Shared helpers for Bombadil extractors that read the visualiser's svg.js
// drawing. Geometry helpers live in shared/svgGeometry.ts and are re-exported
// here so crumbs extractors can reuse them without registering a visualiser cell.
import { extract } from '@antithesishq/bombadil/browser';
import { SELECTORS } from './extractors.ts';
import { isFadeStuck, readFade, watchFade, type AnimatedNode, type FadeWatch } from './fadeChecks.ts';

export { drawingBox, drawingCenter, siblingTagged, toDrawingMatrix, type DrawingBox } from '../shared/svgGeometry.ts';

let fadeWatch: FadeWatch = { status: 'still' };

/**
 * The fade svg.js is playing on the drawing's own timelines, and whether it is
 * stuck. Loading or generating data (`session.loadData`, `generate`) fades the
 * drawing in this way, outside any run, while the readout is idle; a run's
 * animations play on VisualiserController's timeline instead.
 */
export const drawingFadeCell = extract((state): { watch: FadeWatch; stuck: boolean } => {
  const svg = state.document.querySelector(SELECTORS.drawing)?.querySelector('svg');
  const nodes = Array.from(svg?.querySelectorAll('*') ?? []) as unknown as AnimatedNode[];
  const now = Date.now();
  fadeWatch = watchFade(fadeWatch, readFade(nodes, state.window.performance.timeOrigin), now);
  return { watch: fadeWatch, stuck: isFadeStuck(fadeWatch, now) };
});

/** Whether the drawing is still fading in. */
export const isDrawingFading = (): boolean => drawingFadeCell.current.watch.status === 'fading';
