// The trace's words for the drawing mouse spec (3a.7e), pure, shared by
// mouseExtractor.ts and mousePlan.ts / mouseActions.ts, which owe every word
// in ALL_WORDS. It registers no extractor.
import type { Rect } from './cameraFit.ts';
import type { CameraWatch } from './cameraWatch.ts';
import type { MouseAction } from './mouseEvents.ts';

export type Time = 'idle' | 'run' | 'over';
export const TIMES: readonly Time[] = ['idle', 'run', 'over'];

const OFF_CENTRE_MIN_PX = 60;

/** The time of a game for the words. */
export function timeOf(status: string): Time | null {
  return status === 'ready' ? 'idle' : status === 'running' ? 'run' : status === 'over' ? 'over' : null;
}

/** Words recorded when a drag or wheel move takes effect on a drawing. */
export function moveWords(
  action: Extract<MouseAction, { kind: 'drag' | 'wheel' }>,
  cameras: readonly CameraWatch[],
  stages: readonly Rect[],
  sameStatus: boolean,
  status: string,
  atRest: boolean,
): string[] {
  const words: string[] = [];
  const stageTag = cameras.length === 2 ? 'two' : 'one';
  const time = sameStatus ? timeOf(status) : null;
  if (action.drawing === 1) words.push('second');
  if (action.kind === 'drag') {
    words.push(`drag:${stageTag}`, ...(time ? [`drag:${time}`] : []));
    if (action.outsideEnd) words.push('drag:outside');
    if (action.ontoOther) words.push('drag:across');
  } else {
    const dir = action.deltaY < 0 ? 'in' : 'out';
    words.push(`wheel:${dir}:${stageTag}`, ...(time ? [`wheel:${dir}:${time}`] : []));
    const stage = stages.at(action.drawing);
    if (stage && Math.hypot(action.point.x - stage.width / 2, action.point.y - stage.height / 2) >= OFF_CENTRE_MIN_PX) {
      words.push('wheel:offCentre');
    }
  }
  if (atRest && cameras.map((c) => c.status).sort().join() === 'following,moved') words.push('other');
  return words;
}

/** Every word the spec writes, by its exact name: what the generator owes. */
export const ALL_WORDS: readonly string[] = [
  'drag:one',
  'drag:two',
  'drag:idle',
  'drag:run',
  'drag:over',
  'drag:outside',
  'drag:across',
  'wheel:in:one',
  'wheel:in:two',
  'wheel:in:idle',
  'wheel:in:run',
  'wheel:in:over',
  'wheel:out:one',
  'wheel:out:two',
  'wheel:out:idle',
  'wheel:out:run',
  'wheel:out:over',
  'wheel:offCentre',
  'second',
  'other',
  'limit:in',
  'limit:out',
  'refit:run',
  'refit:swap',
  'refit:second',
  'held:step',
  'held:skip',
  'held:natural:one',
  'held:natural:two',
  'click:stillFollows',
  'click:standsStill',
  'deadDrag',
  'deadWheel',
  'wheel:kept',
];
