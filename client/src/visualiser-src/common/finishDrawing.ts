import { SVG } from '@svgdotjs/svg.js';
import { getCanvasTarget, type CanvasTarget } from './canvasTarget';

/**
 * Ends every animation the shapes in `target` play by themselves, so what was just drawn shows at
 * once. `target` is the canvas being drawn into unless given. New values fade in this way; a run's animations play on the controller's timeline instead.
 */
export const finishDrawing = (target: CanvasTarget = getCanvasTarget()): void => {
  SVG(target.canvas)
    .find('*')
    .forEach((element) => element.timeline().finish());
};
