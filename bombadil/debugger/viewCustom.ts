// Wheel gestures beyond Bombadil's single vertical ScrollUp and ScrollDown.
import { registerCustomAction } from '@antithesishq/bombadil/browser';
import { CUSTOM_ACTIONS } from './editorExtractor.ts';
import { viewSvg } from './viewPage.ts';

/** A wheel event's deltaY for one notch: up zooms in. */
const NOTCH_DELTA = 100;

/** Let React and Motion apply each wheel event before the next observation. */
async function wheel(svg: SVGSVGElement, win: Window, delta: WheelEventInit): Promise<void> {
  svg.dispatchEvent(new WheelEvent('wheel', { ...delta, bubbles: true, cancelable: true }));
  const frame = () => new Promise((resolve) => win.requestAnimationFrame(resolve));
  await frame();
  await frame();
  await new Promise((resolve) => win.setTimeout(resolve, 0));
}

/** Positive notches zoom in, negative notches zoom out. */
export const zoomBy = registerCustomAction(CUSTOM_ACTIONS.zoomBy, async (doc: Document, win: Window, notches: number) => {
  const svg = viewSvg(doc);
  if (!svg || !Number.isInteger(notches)) return;
  for (let i = 0; i < Math.abs(notches); i += 1) {
    await wheel(svg, win, { deltaY: notches > 0 ? -NOTCH_DELTA : NOTCH_DELTA });
  }
});

/** A horizontal swipe must leave both the view box and zoom unchanged. */
export const scrollSideways = registerCustomAction(CUSTOM_ACTIONS.scrollSideways, async (doc: Document, win: Window, deltaX: number) => {
  const svg = viewSvg(doc);
  if (svg) await wheel(svg, win, { deltaX });
});
