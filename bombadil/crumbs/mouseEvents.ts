// Turns Bombadil's last pointer action into a drawing-camera mouse action on
// /crumbs (3a.7e), pure, for mouseExtractor.ts. A drag starting inside a
// drawing pans it (even if released outside or over the other drawing), a
// zero-delta drag or plain click on a drawing leaves it following, a wheel
// event over a drawing zooms around the pointer's stage-local coordinates, and
// a drag or wheel starting outside every drawing is dead. Anything starting
// over a covered rect (such as the open Speed list) belongs to that control,
// not the drawing beneath it. Unit tested in Node; registers no extractor.
import type { Action } from '@antithesishq/bombadil/browser';
import type { Rect } from './cameraFit.ts';

export type Point = { x: number; y: number };

export type MouseAction =
  /** A non-zero drag starting inside `drawing`: `outsideEnd` left its stage, `ontoOther` ended in another drawing. */
  | { kind: 'drag'; drawing: number; dx: number; dy: number; outsideEnd: boolean; ontoOther: boolean }
  /** A wheel turn over `drawing`: `deltaY < 0` zooms in, `point` is px relative to that stage's top-left. */
  | { kind: 'wheel'; drawing: number; deltaY: number; point: Point }
  /** A plain click or zero-delta drag inside `drawing`: must leave a following drawing following. */
  | { kind: 'clickDrawing'; drawing: number }
  /** A drag starting outside every stage and ending inside `drawing`: must not move it. */
  | { kind: 'deadDrag'; drawing: number }
  /** A wheel turn outside every stage: must not move any drawing. */
  | { kind: 'deadWheel'; deltaY: number };

const inside = (rect: Rect, p: Point): boolean =>
  p.x >= rect.x && p.x <= rect.x + rect.width && p.y >= rect.y && p.y <= rect.y + rect.height;

const isCovered = (p: Point, covered: readonly Rect[]): boolean => covered.some((rect) => inside(rect, p));

const stageAt = (p: Point, stages: readonly Rect[], covered: readonly Rect[]): number =>
  isCovered(p, covered) ? -1 : stages.findIndex((rect) => inside(rect, p));

/** Interprets `action` against the stages and covered regions of the state before; null when unrelated. */
export function mouseActionOf(
  action: Action | null,
  stages: readonly Rect[],
  covered: readonly Rect[],
): MouseAction | null {
  if (stages.length === 0 || action === null || typeof action !== 'object') return null;

  if ('MouseDrag' in action) {
    const { from, to } = action.MouseDrag;
    if (isCovered(from, covered)) return null;
    const drawing = stageAt(from, stages, covered);
    if (drawing >= 0) {
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      if (dx === 0 && dy === 0) return { kind: 'clickDrawing', drawing };
      return {
        kind: 'drag',
        drawing,
        dx,
        dy,
        outsideEnd: !inside(stages[drawing], to),
        ontoOther: stages.some((rect, i) => i !== drawing && inside(rect, to)),
      };
    }
    const target = stageAt(to, stages, covered);
    return target >= 0 ? { kind: 'deadDrag', drawing: target } : null;
  }

  if ('ScrollUp' in action || 'ScrollDown' in action) {
    const origin = 'ScrollUp' in action ? action.ScrollUp.origin : action.ScrollDown.origin;
    const deltaY = 'ScrollUp' in action ? -action.ScrollUp.distance : action.ScrollDown.distance;
    if (isCovered(origin, covered)) return null;
    const drawing = stageAt(origin, stages, covered);
    if (drawing < 0) return { kind: 'deadWheel', deltaY };
    const stage = stages[drawing];
    return {
      kind: 'wheel',
      drawing,
      deltaY,
      point: { x: origin.x - stage.x, y: origin.y - stage.y },
    };
  }

  if ('Click' in action) {
    const drawing = stageAt(action.Click.point, stages, covered);
    return drawing >= 0 ? { kind: 'clickDrawing', drawing } : null;
  }

  return null;
}
