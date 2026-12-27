// What a key does to the drawings on /crumbs (3a.7c), pure, for
// cameraExtractor.ts. With the focus on a drawing, `=` zooms in, `-` out, `0`
// fits, and w, a, s and d pan; any other key but Tab does nothing there. The
// same keys anywhere else do nothing (deadCamera), but for a digit on Speed,
// which chooses a speed (the toolbar keys spec's). Unit tested in Node.
import type { CameraKey } from './cameraWatch.ts';
import type { FocusWatch } from './focusWatch.ts';
import { KEYS } from './keyEvents.ts';

export const CAMERA_KEYS = { zoomIn: 187, zoomOut: 189, fit: 48, up: 87, left: 65, down: 83, right: 68 } as const satisfies Record<CameraKey, number>;

/** What a key does: on which drawing (null: none), as which camera key (null: none), and its words. */
export type CameraKeyEffect = { drawing: number | null; key: CameraKey | null; words: string[] };

const NAMES = Object.keys(CAMERA_KEYS) as CameraKey[];

/** The camera key of a code, or null when it is none. */
export const cameraKeyOf = (code: number): CameraKey | null => NAMES.find((name) => CAMERA_KEYS[name] === code) ?? null;

/** The drawing's index of a stop, or null when it is no drawing. */
export function drawingOf(stop: string): number | null {
  const match = /^drawing:(\d+)$/.exec(stop);
  return match === null ? null : Number(match[1]);
}

/**
 * Whether a camera key that wrongly moved or fitted a drawing would show: on a
 * one away from its place always, on a fitted one at rest (resting) but for `0`. On one the
 * client places while a run plays nothing would, as any place there may be right.
 */
export const wouldShow = (key: CameraKey, away: boolean, resting: boolean): boolean => away || (resting && key !== 'fit');

const DEAD_CAMERA: CameraKeyEffect = { drawing: null, key: null, words: ['deadCamera'] };

/** What pressing `code` does with the focus where the watch says; null when it is no matter of the drawings. */
export function cameraKeyEffectOf(code: number, focus: FocusWatch): CameraKeyEffect | null {
  const key = cameraKeyOf(code);
  switch (focus.status) {
    case 'away':
      return null;
    case 'nowhere':
    case 'wrapped':
      return key === null ? null : DEAD_CAMERA;
    case 'on': {
      const drawing = drawingOf(focus.stop);
      if (drawing === null) return key === null || focus.stop === 'speed' ? null : DEAD_CAMERA;
      if (key !== null) return { drawing, key, words: [`cam:${key}`] };
      return code === KEYS.tab ? null : { drawing: null, key: null, words: ['deadDrawing'] };
    }
    default:
      return focus satisfies never;
  }
}
