import type { Coord } from '../../../Types/geometryType';

export type ViewState = { status: 'locked' } | { status: 'unlocked'; center: Coord; scale: number };

type ViewEvent =
  | { type: 'toggle'; center: Coord }
  | { type: 'pan'; delta: Coord }
  | { type: 'zoom'; direction: 'in' | 'out' };

const ZOOM_FACTOR = 1.045;

export function transition(state: ViewState, event: ViewEvent): ViewState {
  switch (event.type) {
    case 'toggle':
      return state.status === 'locked'
        ? { status: 'unlocked', center: { ...event.center }, scale: 100 }
        : { status: 'locked' };
    case 'pan': {
      if (state.status === 'locked') return state;
      const units = 175 / state.scale;
      return {
        ...state,
        center: {
          x: state.center.x - event.delta.x * units,
          y: state.center.y - event.delta.y * units,
        },
      };
    }
    case 'zoom': {
      if (state.status === 'locked') return state;
      const scale =
        event.direction === 'in'
          ? Math.min(400, state.scale * ZOOM_FACTOR)
          : Math.max(25, state.scale / ZOOM_FACTOR);
      return scale === state.scale ? state : { ...state, scale };
    }
    default:
      return event satisfies never;
  }
}
