// The trace's words of the drawing keys spec (3a.7c), pure, for
// cameraExtractor.ts and the generator's plan (cameraPlan.ts), which owes
// them by these exact names. A key on a drawing is `cam:<key>` with the
// stages (`one`, `two`) and the time (`idle` while ready, `run`, `over`);
// a key that does nothing on a moved drawing is `deadDrawing:<name>`; a camera
// key elsewhere is `deadCamera:<key>` with its place (`deadAt:<place>`), only
// when a wrong move would show (cameraKeys.ts, wouldShow). It
// registers no extractor.
import { CAMERA_KEYS, drawingOf } from './cameraKeys.ts';
import type { CameraKey } from './cameraWatch.ts';
import type { Stop } from './focusWatch.ts';

export const CAMERA_NAMES = Object.keys(CAMERA_KEYS) as CameraKey[];

/** Keys that do nothing on a drawing, by the name of their word. */
export const DEAD_DRAWING_KEYS = { enter: 13, space: 32, escape: 27, left: 37, right: 39, up: 38, down: 40 } as const;
export type DeadName = keyof typeof DEAD_DRAWING_KEYS;
export const DEAD_NAMES = Object.keys(DEAD_DRAWING_KEYS) as DeadName[];

/** Where a camera key does nothing, by the name of its word. */
export type DeadPlace = 'slot' | 'header' | 'toolbar' | 'run' | 'skip' | 'help';
export const DEAD_PLACES: readonly DeadPlace[] = ['slot', 'header', 'toolbar', 'run', 'skip', 'help'];

export type Time = 'idle' | 'run' | 'over';
export const TIMES: readonly Time[] = ['idle', 'run', 'over'];

/** The name of a key that does nothing on a drawing, or null when it has none. */
export const deadNameOf = (code: number): DeadName | null => DEAD_NAMES.find((name) => DEAD_DRAWING_KEYS[name] === code) ?? null;

/** The place of a stop for `deadAt`, or null when it has no word. */
export function placeOf(stop: Stop): DeadPlace | null {
  if (stop.startsWith('slot:')) return 'slot';
  if (stop === 'goBack' || stop === 'home' || stop === 'about' || stop === 'theme') return 'header';
  return stop === 'toolbar' || stop === 'run' || stop === 'skip' || stop === 'help' ? stop : null;
}

/** A stop of that place, for the generator to reach; null when none is a stop now. */
export function stopAt(place: DeadPlace, stops: readonly Stop[]): Stop | null {
  return stops.find((stop) => placeOf(stop) === place) ?? null;
}

/** The time of a game for the words. */
export function timeOf(status: string): Time | null {
  return status === 'ready' ? 'idle' : status === 'running' ? 'run' : status === 'over' ? 'over' : null;
}

/** Whether a stop is a drawing. */
export const isDrawing = (stop: Stop): boolean => drawingOf(stop) !== null;

/** Every word the spec writes, by its exact name: what the generator owes. */
export const ALL_WORDS: readonly string[] = [
  ...CAMERA_NAMES.flatMap((key) => [`cam:${key}:one`, `cam:${key}:two`, ...TIMES.map((time) => `cam:${key}:${time}`)]),
  'second', 'limit:in', 'limit:out', 'refit:run', 'refit:swap', 'refit:second', 'refit:key', 'held:step', 'held:end', 'other',
  ...DEAD_NAMES.map((name) => `deadDrawing:${name}`),
  ...CAMERA_NAMES.map((key) => `deadCamera:${key}`),
  ...DEAD_PLACES.map((place) => `deadAt:${place}`),
];
