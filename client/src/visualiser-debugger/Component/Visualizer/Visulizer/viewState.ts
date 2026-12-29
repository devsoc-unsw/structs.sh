import type { Coord } from '../../../Types/geometryType';

export type View = { center: Coord; scale: number };

export type ViewState = { status: 'locked' } | ({ status: 'unlocked' } & View);

export type Size = { width: number; height: number };

/** The zoom limits, in percent. */
export const MIN_SCALE = 25;
export const MAX_SCALE = 400;

type ViewEvent =
  // `home` is what the locked view shows; unlocking keeps it.
  | { type: 'toggle'; home: View }
  | { type: 'pan'; delta: Coord; pane: Size }
  | { type: 'zoom'; direction: 'in' | 'out' };

const ZOOM_FACTOR = 1.045;

export function viewSize(pane: Size, scale: number): Size {
  return {
    width: (2 * Math.max(pane.width, 500) * 100) / scale,
    height: (2 * Math.max(pane.height, 500) * 100) / scale,
  };
}

export function transition(state: ViewState, event: ViewEvent): ViewState {
  switch (event.type) {
    case 'toggle':
      return state.status === 'locked'
        ? { status: 'unlocked', center: { ...event.home.center }, scale: event.home.scale }
        : { status: 'locked' };
    case 'pan': {
      if (state.status === 'locked') return state;
      const { pane, delta } = event;
      if (pane.width === 0 || pane.height === 0) return state;
      if (delta.x === 0 && delta.y === 0) return state;
      const view = viewSize(pane, state.scale);
      // xMidYMid meet: the axis with more units per px sets the scale for both.
      const units = Math.max(view.width / pane.width, view.height / pane.height);
      return {
        ...state,
        center: {
          x: state.center.x - delta.x * units,
          y: state.center.y - delta.y * units,
        },
      };
    }
    case 'zoom': {
      if (state.status === 'locked') return state;
      const scale =
        event.direction === 'in'
          ? Math.min(MAX_SCALE, state.scale * ZOOM_FACTOR)
          : Math.max(MIN_SCALE, state.scale / ZOOM_FACTOR);
      return scale === state.scale ? state : { ...state, scale };
    }
    default:
      return event satisfies never;
  }
}
