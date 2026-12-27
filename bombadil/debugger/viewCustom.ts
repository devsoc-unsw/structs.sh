// The view spec's custom action (2c.5): a number of wheel notches over the
// drawing in one action, each handled alone. Bombadil's ScrollUp and
// ScrollDown give one wheel event each, whatever the distance.
import { registerCustomAction } from '@antithesishq/bombadil/browser';
import { CUSTOM_ACTIONS } from './editorExtractor.ts';
import { viewSvg } from './viewPage.ts';

/** A wheel event's deltaY for one notch: up zooms in. */
const NOTCH_DELTA = 100;

/**
 * |notches| wheel events on the drawing's svg (in for notches > 0, out for
 * < 0). After each it waits two animation frames and a 0ms timeout, so React
 * has drawn the last one before the next comes.
 */
export const zoomBy = registerCustomAction(CUSTOM_ACTIONS.zoomBy, async (doc: Document, win: Window, notches: number) => {
  const svg = viewSvg(doc);
  if (!svg || !Number.isInteger(notches)) return;
  const frame = () => new Promise((resolve) => win.requestAnimationFrame(resolve));
  for (let i = 0; i < Math.abs(notches); i += 1) {
    svg.dispatchEvent(new WheelEvent('wheel', { deltaY: notches > 0 ? -NOTCH_DELTA : NOTCH_DELTA, bubbles: true, cancelable: true }));
    await frame();
    await frame();
    await new Promise((resolve) => win.setTimeout(resolve, 0));
  }
});
