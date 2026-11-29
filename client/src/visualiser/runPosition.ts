import { SVG } from '@svgdotjs/svg.js';
import type { CanvasTarget } from '@/visualiser-src/common/canvasTarget';
import type VisualiserController from '@/visualiser-src/controller/VisualiserController';

/** Ends every animation drawing into `target`, so what was just drawn shows at once. */
export const finishDrawing = (target: CanvasTarget): void => {
  SVG(target.canvas)
    .find('*')
    .forEach((element) => element.timeline().finish());
};

/** Where a run's playback is: paused, playing, playing one step, or ended. */
export type RunPosition =
  | { kind: 'paused'; time: number }
  | { kind: 'playing'; time: number }
  | { kind: 'stepping'; time: number }
  | { kind: 'complete' };

export const positionOf = ({ time, playback, stepping }: VisualiserController): RunPosition => {
  if (playback === 'complete') return { kind: 'complete' };
  if (playback !== 'playing') return { kind: 'paused', time };
  return stepping ? { kind: 'stepping', time } : { kind: 'playing', time };
};

/** Puts a run that was just built again back at `position`. */
export const returnTo = (controller: VisualiserController, position: RunPosition): void => {
  controller.pause();
  switch (position.kind) {
    case 'complete':
      controller.seekPercent(100);
      return;
    case 'paused':
      controller.seekTime(position.time);
      return;
    case 'playing':
      controller.seekTime(position.time);
      controller.play();
      return;
    case 'stepping':
      controller.seekTime(position.time);
      controller.stepForwards();
      return;
    default:
      position satisfies never;
  }
};
