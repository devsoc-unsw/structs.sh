// What the drawing keys spec's generator (cameraActions.ts) does, as acts for
// playPlan.ts's reducer, and the pure policies it chooses keys by (3a.7c). A
// game is played one segment at a time (playPlan.ts, segmentOf): before a try
// (camera keys where they do nothing on the way, a visit to a drawing, on two
// stages often to both, now and then a swap after it and another visit, then
// Run), the try (a visit, the run left to play a while with the drawing
// moved, camera keys on the way to Skip, now and then `0`, Skip) and after it (a visit, then a swap or Run; once over, a visit
// and the next crumb). Until a Run found the second drawing moved, a key moves it
// right before Run. A visit is 2 to 6 keys on a drawing (1 to 5 while a
// run plays), or now and then a zoom pressed until its limit and once more.
// Each act names the stop it is done on, and the generator Tabs there first;
// the keys are chosen as they come up, those whose words (cameraWords.ts) are
// still owed weighing most. Pure but for the random choices it is given; it
// registers no extractor.
import { CAMERA_KEYS, wouldShow } from './cameraKeys.ts';
import type { CameraKey, CameraWatch } from './cameraWatch.ts';
import { CAMERA_NAMES, DEAD_DRAWING_KEYS, DEAD_NAMES, type DeadPlace, type Time } from './cameraWords.ts';
import type { Stop } from './focusWatch.ts';
import type { Segment } from './playPlan.ts';

export type Times = (word: string) => number;
export type Options<T> = [number, T][];
type Weigh = <T>(options: Options<T>) => T | null;

/** What each word still owed adds to a weight. */
const OWED = 8;
const owed = (times: Times, word: string): number => (times(word) === 0 ? OWED : 0);

export type Act =
  /** A key on a stop: Enter or Space on Run or Skip, a swap's keys. */
  | { type: 'key'; stop: Stop; code: number }
  /** `left` keys on a drawing, each chosen when it comes up. */
  | { type: 'visit'; drawing: number; left: number }
  /** A zoom pressed on a drawing until its limit and once more; at most `left` presses. */
  | { type: 'limit'; drawing: number; way: 'in' | 'out'; left: number }
  /** A camera key where it does nothing. */
  | { type: 'dead'; place: DeadPlace }
  /** Leave the run alone for `ms`. */
  | { type: 'hold'; ms: number }
  /** Chosen when they come up: a swap by keys, Run, Skip, the next crumb. */
  | { type: 'swap' }
  | { type: 'run' }
  | { type: 'skip' }
  | { type: 'next' };

/** The stop an act is done on: a drawing, a place's stop (null when there is none now), or none needed. */
export function stopOf(act: Act, placeStop: (place: DeadPlace) => Stop | null): Stop | null {
  switch (act.type) {
    case 'key':
      return act.stop;
    case 'visit':
    case 'limit':
      return `drawing:${act.drawing}`;
    case 'dead':
      return placeStop(act.place);
    case 'hold':
    case 'swap':
    case 'run':
    case 'skip':
    case 'next':
      return null;
    default:
      return act satisfies never;
  }
}

/** Where a key on a drawing is pressed: one stage or two, and when. */
export type KeyAt = { stage: 'one' | 'two'; time: Time; away: boolean };

/** The keys of a visit with their weights: the camera keys, those owed here most; `0` and, while owed, dead keys only on a drawing away from its place, as on another they would tell nothing. */
export function visitOptions(times: Times, at: KeyAt): Options<number> {
  const camera = CAMERA_NAMES.map((key): [number, number] => {
    if (key === 'fit' && !at.away) return [0, CAMERA_KEYS[key]];
    const refit = key === 'fit' ? owed(times, 'refit:key') + 1 : 0;
    return [2 + refit + owed(times, `cam:${key}:${at.stage}`) + owed(times, `cam:${key}:${at.time}`), CAMERA_KEYS[key]];
  });
  const dead = DEAD_NAMES.map((name): [number, number] => [at.away && times(`deadDrawing:${name}`) === 0 ? 4 : 0, DEAD_DRAWING_KEYS[name]]);
  return [...camera, ...dead].filter(([weight]) => weight > 0);
}

/** The camera key a dead act presses: one owed most, of those that would show if they did something; null when none would. */
export const deadKeyOf = (times: Times, weigh: Weigh, away: boolean, resting: boolean): number | null =>
  weigh(CAMERA_NAMES.filter((key) => wouldShow(key, away, resting)).map((key): [number, number] => [(key === 'fit' ? 4 : 1) * (1 + owed(times, `deadCamera:${key}`)), CAMERA_KEYS[key]]));

/** The zoom a limit act presses next, or null when it is done: once the scale is at its limit and the key was pressed there. */
export function limitKey(camera: CameraWatch, way: 'in' | 'out', pressedAtLimit: boolean): CameraKey | null {
  const key: CameraKey = way === 'in' ? 'zoomIn' : 'zoomOut';
  if (camera.status !== 'moved') return key;
  const atLimit = way === 'in' ? camera.view.scale >= 3 : camera.view.scale <= 0.3;
  return atLimit && pressedAtLimit ? null : key;
}

/** What a segment's acts are chosen from: how many drawings, the words so far and the random choices. */
export type PlanAt = { drawings: number; over: boolean; times: Times; chance: (p: number) => boolean; weigh: Weigh };

/** Dead keys at these places, each while owed and now and then. */
const deadAt = (at: PlanAt, places: readonly DeadPlace[], p: number): Act[] =>
  places.filter((place) => at.times(`deadAt:${place}`) === 0 || at.chance(p)).map((place): Act => ({ type: 'dead', place }));

/** A visit to the drawings: on two stages one, the other or both in Tab order, `least` to `most` keys each; now and then a zoom to its limit. */
function visits(at: PlanAt, least: number, most: number, time: Time): Act[] {
  const both = at.drawings === 2 ? at.weigh<number[]>([[2, [0]], [1 + owed(at.times, 'second'), [1]], [3 + owed(at.times, 'other'), [0, 1]]]) ?? [0] : [0];
  const limitOwed = (way: 'in' | 'out') => at.times(`limit:${way}`) === 0;
  return both.map((drawing): Act => {
    const way = limitOwed('in') ? 'in' : limitOwed('out') ? 'out' : at.chance(0.5) ? 'in' : 'out';
    if ((limitOwed(way) && at.chance(0.4)) || at.chance(0.08)) return { type: 'limit', drawing, way, left: 12 };
    const owedHere = CAMERA_NAMES.some((key) => at.times(`cam:${key}:${time}`) === 0);
    const left = owedHere ? most : at.weigh(Array.from({ length: most - least + 1 }, (_, i): [number, number] => [most - least + 1 - i, least + i])) ?? least;
    return { type: 'visit', drawing, left };
  });
}

/** How long a run is left alone with a drawing moved, in ms. */
const HOLDS: Options<number> = [[2, 1500], [2, 2500], [1, 3500]];

/** The acts of a segment the page now shows. */
export function segmentActs(segment: Segment, at: PlanAt): Act[] {
  // Until `0` was pressed elsewhere with a drawing moved, always; then now and then.
  const afterVisit = owed(at.times, 'deadCamera:fit') > 0 ? 1 : 0.2;
  // Until a Run found the second drawing moved, it is moved right before Run.
  const second = at.drawings === 2 && owed(at.times, 'refit:second') > 0;
  const run: Act[] = [...(second ? [{ type: 'key', stop: 'drawing:1', code: CAMERA_KEYS.up } as const] : []), { type: 'run' }];
  switch (segment.kind) {
    case 'before': {
      const swaps = owed(at.times, 'refit:swap') > 0 || at.chance(0.25) ? (at.chance(0.3) ? 2 : 1) : 0;
      return [
        ...deadAt(at, ['header', 'slot'], 0.2),
        ...visits(at, 2, 6, 'idle'),
        ...Array.from({ length: swaps }, (): Act[] => [{ type: 'swap' }, ...(at.chance(0.5) ? visits(at, 2, 4, 'idle') : [])]).flat(),
        ...deadAt(at, ['toolbar', 'run'], afterVisit),
        ...run,
      ];
    }
    case 'try': {
      const visit = visits(at, 1, 5, 'run');
      const last = visit.at(-1);
      const drawing = last?.type === 'visit' || last?.type === 'limit' ? last.drawing : null;
      // Now and then the drawing is fitted again while the run plays on.
      const fit: Act[] = drawing !== null && at.chance(0.3) ? [{ type: 'key', stop: `drawing:${drawing}`, code: CAMERA_KEYS.fit }] : [];
      return [
        ...visit,
        { type: 'hold', ms: at.weigh(HOLDS) ?? 1500 },
        // With the drawing moved, as only then a wrong move would show here.
        ...deadAt(at, ['toolbar'], afterVisit),
        ...deadAt(at, ['skip', 'help'], 0.2),
        ...fit,
        { type: 'skip' },
      ];
    }
    case 'replay': {
      if (at.over) return [...deadAt(at, ['header'], 0.1), ...visits(at, 2, 6, 'over'), ...deadAt(at, ['toolbar', 'help'], 0.2), { type: 'next' }];
      const visit = CAMERA_NAMES.some((key) => at.times(`cam:${key}:idle`) === 0) || at.chance(0.5) ? visits(at, 2, 4, 'idle') : [];
      // A tree is blank after a swap, with nothing to move: run again as it is while the second drawing's Run is owed.
      const swap = !second && (owed(at.times, 'refit:swap') > 0 || at.chance(0.4));
      return [...visit, ...(swap ? [{ type: 'swap' } as const] : run)];
    }
    default:
      return segment.kind satisfies never;
  }
}
