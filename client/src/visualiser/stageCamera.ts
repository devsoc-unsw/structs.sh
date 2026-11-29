import type { DrawingBounds } from '@/visualiser-src/common/AnimationProducer';
import { clamp, fitView, type FitOptions, type View, type ViewTransition } from './stageBounds';

const MIN_CAMERA_SCALE = 0.3;
const MAX_CAMERA_SCALE = 3;

export type CameraState =
  | { status: 'unfitted' }
  | { status: 'auto'; x: number; y: number; scale: number; transition: ViewTransition }
  | { status: 'manual'; x: number; y: number; scale: number; transition: ViewTransition }
  | {
      status: 'dragging';
      returnTo: 'auto' | 'manual';
      x: number;
      y: number;
      scale: number;
      pointer: { x: number; y: number };
    };

export type CameraEvent =
  | {
      type: 'reset-fit' | 'auto-fit' | 'manual-fit';
      box: DrawingBounds | null;
      viewport: { width: number; height: number };
      options: FitOptions;
    }
  | {
      type: 'zoom-around';
      factor: number;
      cx: number;
      cy: number;
      transition: ViewTransition;
    }
  | { type: 'pan-by'; dx: number; dy: number }
  | { type: 'drag-start'; x: number; y: number }
  | { type: 'drag-move'; x: number; y: number }
  | { type: 'drag-end' };

const viewOf = (state: CameraState): View => {
  if (state.status === 'unfitted') return { status: 'unfitted' };
  const transition: ViewTransition = state.status === 'dragging' ? 'instant' : state.transition;
  return { status: 'fitted', x: state.x, y: state.y, scale: state.scale, transition };
};

const applyFit = (
  state: CameraState,
  box: DrawingBounds | null,
  viewport: { width: number; height: number },
  options: FitOptions
): CameraState => {
  if (!box || box.width === 0 || box.height === 0 || viewport.width === 0) {
    return options.mode === 'always' ? { status: 'unfitted' } : state;
  }
  const prevView = viewOf(state);
  const next = fitView(prevView, box, viewport, options);
  if (next === prevView && state.status === 'auto') return state;
  if (next.status === 'unfitted') return { status: 'unfitted' };
  return {
    status: 'auto',
    x: next.x,
    y: next.y,
    scale: next.scale,
    transition: next.transition,
  };
};

export const stageCameraReducer = (state: CameraState, event: CameraEvent): CameraState => {
  switch (event.type) {
    case 'reset-fit':
      return applyFit(state, event.box, event.viewport, event.options);
    case 'manual-fit': {
      const fitted = applyFit(state, event.box, event.viewport, event.options);
      if (state.status === 'dragging' && fitted.status === 'auto') {
        return {
          status: 'dragging',
          returnTo: 'auto',
          x: fitted.x,
          y: fitted.y,
          scale: fitted.scale,
          pointer: state.pointer,
        };
      }
      return fitted;
    }
    case 'auto-fit':
      if (state.status === 'manual' || state.status === 'dragging') return state;
      return applyFit(state, event.box, event.viewport, event.options);
    case 'zoom-around': {
      if (state.status === 'unfitted') return state;
      const scale = clamp(
        state.scale * event.factor,
        Math.min(MIN_CAMERA_SCALE, state.scale),
        MAX_CAMERA_SCALE
      );
      const ratio = scale / state.scale;
      const x = event.cx - (event.cx - state.x) * ratio;
      const y = event.cy - (event.cy - state.y) * ratio;
      return state.status === 'dragging'
        ? { ...state, returnTo: 'manual', x, y, scale }
        : { status: 'manual', scale, x, y, transition: event.transition };
    }
    case 'pan-by': {
      if (state.status === 'unfitted') return state;
      const x = state.x + event.dx;
      const y = state.y + event.dy;
      return state.status === 'dragging'
        ? { ...state, returnTo: 'manual', x, y }
        : { status: 'manual', x, y, scale: state.scale, transition: 'smooth' };
    }
    case 'drag-start':
      if (state.status === 'unfitted') return state;
      return {
        status: 'dragging',
        returnTo: state.status === 'dragging' ? state.returnTo : state.status,
        x: state.x,
        y: state.y,
        scale: state.scale,
        pointer: { x: event.x, y: event.y },
      };
    case 'drag-move': {
      if (state.status !== 'dragging') return state;
      const dx = event.x - state.pointer.x;
      const dy = event.y - state.pointer.y;
      if (dx === 0 && dy === 0) return state;
      return {
        status: 'dragging',
        returnTo: 'manual',
        x: state.x + dx,
        y: state.y + dy,
        scale: state.scale,
        pointer: { x: event.x, y: event.y },
      };
    }
    case 'drag-end':
      if (state.status !== 'dragging') return state;
      return {
        status: state.returnTo,
        x: state.x,
        y: state.y,
        scale: state.scale,
        transition: 'instant',
      };
    default:
      event satisfies never;
      return state;
  }
};
