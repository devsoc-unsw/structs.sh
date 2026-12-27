// Drag-panning for the visualiser's drawing: small pans from the centre of
// the drawing surface, only when that point is on screen and uncovered.
import { actions, extract, type ActionTemplate } from '@antithesishq/bombadil/browser';
import { stagePanDestinations } from '../shared/geometry.ts';
import { SELECTORS } from './extractors.ts';

/** Where to drag the drawing from: its centre, if it is on screen, big enough and uncovered. */
type StageDragOrigin =
  | { kind: 'none' }
  | { kind: 'ready'; x: number; y: number; viewportWidth: number; viewportHeight: number };

const stageDragOrigin = extract((state): StageDragOrigin => {
  const surface = state.document.querySelector(SELECTORS.drawing);
  if (!surface) return { kind: 'none' };
  const rect = surface.getBoundingClientRect();
  if (rect.width < 160 || rect.height < 120) return { kind: 'none' };
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  const viewportWidth = state.window.innerWidth;
  const viewportHeight = state.window.innerHeight;
  if (x < 0 || y < 0 || x >= viewportWidth || y >= viewportHeight) {
    return { kind: 'none' };
  }
  // The data actions and zoom controls are siblings of the surface, so this
  // also rules out starting a drag on one of their buttons.
  const hit = state.document.elementFromPoint(x, y);
  return hit && surface.contains(hit)
    ? { kind: 'ready', x, y, viewportWidth, viewportHeight }
    : { kind: 'none' };
});

const PAN_VECTORS = [[60, 0], [-60, 0], [0, 45], [0, -45]] as const;

/** Small pans of the drawing from its centre, keeping drag endpoints inside the viewport. */
export const stageDrags = actions(() => {
  const origin = stageDragOrigin.current;
  if (origin.kind === 'none') return [];
  const destinations = stagePanDestinations(
    { x: origin.x, y: origin.y },
    { width: origin.viewportWidth, height: origin.viewportHeight },
    PAN_VECTORS,
  );
  return destinations.map((to): ActionTemplate => ({
    MouseDrag: {
      from: { x: origin.x, y: origin.y },
      to,
      steps: 3,
      delayMillis: 10,
    },
  }));
});
