// Pure geometry and segment planning for the drawing mouse spec (3a.7e),
// shared by mouseActions.ts and unit tested in mousePlan.test.mjs. Keeps all
// drag and wheel coordinates safely inside the viewport (never negative), picks
// off-centre wheel anchors at least 60px from the stage centre, drives zooms to
// their 0.3 / 3 limits, and plans natural 5× runs left to finish by themselves
// with a drawing moved on both one-stage and two-stage crumbs. Registers no
// extractor.
import type { Rect } from './cameraFit.ts';
import type { CameraWatch } from './cameraWatch.ts';
import type { Point } from './mouseEvents.ts';
import { nextPhoneSize, shouldResize, type PhoneSize, type Viewport } from './mousePhone.ts';
import type { Time } from './mouseWords.ts';
import { runLengthOf } from './naturalRuns.ts';
import type { Segment } from './playPlan.ts';

export type Times = (word: string) => number;
export type Options<T> = [number, T][];
type Weigh = <T>(options: Options<T>) => T | null;
export type { Viewport };

const OWED = 8;
const owed = (times: Times, word: string): number => (times(word) === 0 ? OWED : 0);
const MIN_STAGE = 40;
const STAGE_INSET = 12;
const WHEEL_LIMIT_DELTA = 220;
const HOLDS: Options<number> = [
  [2, 1500],
  [2, 2500],
  [1, 3500],
];

export type Act =
  /** `left` mouse actions (drag or wheel) on `drawing`, chosen as each comes up. */
  | { type: 'visit'; drawing: number; left: number }
  /** Wheel `drawing` in or out until its limit (3 or 0.3) and once more; at most `left` turns. */
  | { type: 'limit'; drawing: number; way: 'in' | 'out'; left: number }
  /** Plain click inside a following `drawing`: before the first run it must stand still; during a run, not moved until it ends, it must still follow. */
  | { type: 'clickDrawing'; drawing: number }
  /** Drag starting outside every drawing and ending inside `drawing` (must move nothing). */
  | { type: 'deadDrag'; drawing: number }
  /** Wheel outside every drawing (must move nothing). */
  | { type: 'deadWheel' }
  /** Swap two free slots by mouse (refits any moved drawing). */
  | { type: 'swap' }
  /** Choose 5× in the Speed menu before a natural run. */
  | { type: 'speed' }
  /** Click Run. */
  | { type: 'run' }
  /** Leave a playing run alone for `ms` so steps pass with a drawing moved. */
  | { type: 'hold'; ms: number }
  /** Click Skip. */
  | { type: 'skip' }
  /** Wait for a 5× run to finish by itself with a drawing moved (never Skip unless stalled). */
  | { type: 'naturalWait' }
  /** Turn or narrow a phone viewport (3a.8e: 844x390, 320x844, and back to 390x844). */
  | { type: 'resize'; size: PhoneSize }
  /** Move on to the next crumb. */
  | { type: 'next' };

export type PlanAt = {
  drawings: number;
  over: boolean;
  reply: string;
  natural: boolean;
  times: Times;
  chance: (p: number) => boolean;
  weigh: Weigh;
  phone?: boolean;
  viewport?: Viewport;
};

/** Clamps `point` into `[margin, width - margin] × [margin, height - margin]`, rounded to integers >= 0. */
export function clampPoint(point: Point, viewport: Viewport, margin = 8): Point {
  const m = Math.max(0, margin);
  const mx = Math.min(m, Math.floor(viewport.width / 2));
  const my = Math.min(m, Math.floor(viewport.height / 2));
  const x = Math.round(Math.min(viewport.width - mx, Math.max(mx, point.x)));
  const y = Math.round(Math.min(viewport.height - my, Math.max(my, point.y)));
  return { x, y };
}

const insideRect = (rect: Rect, p: Point): boolean =>
  p.x >= rect.x && p.x <= rect.x + rect.width && p.y >= rect.y && p.y <= rect.y + rect.height;

const clampInsideStage = (point: Point, stage: Rect, viewport: Viewport): Point | null => {
  const loX = Math.max(4, Math.ceil(stage.x + STAGE_INSET));
  const hiX = Math.min(viewport.width - 5, Math.floor(stage.x + stage.width - STAGE_INSET));
  const loY = Math.max(4, Math.ceil(stage.y + STAGE_INSET));
  const hiY = Math.min(viewport.height - 5, Math.floor(stage.y + stage.height - STAGE_INSET));
  if (loX > hiX || loY > hiY) return null;
  return {
    x: Math.round(Math.min(hiX, Math.max(loX, point.x))),
    y: Math.round(Math.min(hiY, Math.max(loY, point.y))),
  };
};

/**
 * Start and end points for a mouse drag starting inside `stage`:
 * - `inside`: ends inside `stage` with non-zero displacement.
 * - `outside`: ends outside `stage` in an available viewport margin.
 * - `across`: ends inside `otherStage` (for 2-stage pointer-capture checks).
 * All coordinates stay strictly inside `[0, width) × [0, height)`.
 */
export function dragEndpoints(
  stage: Rect,
  mode: 'inside' | 'outside' | 'across',
  viewport: Viewport,
  otherStage?: Rect | null,
): { from: Point; to: Point } | null {
  if (stage.width < MIN_STAGE || stage.height < MIN_STAGE) return null;
  const cx = stage.x + stage.width / 2;
  const cy = stage.y + stage.height / 2;
  const from = clampInsideStage({ x: cx - stage.width * 0.15, y: cy }, stage, viewport);
  if (from === null) return null;

  let to: Point | null = null;
  switch (mode) {
    case 'inside': {
      const dx = Math.min(70, Math.max(16, stage.width * 0.25));
      const dy = Math.min(35, Math.max(12, stage.height * 0.2));
      to = clampInsideStage({ x: from.x + dx, y: from.y - dy }, stage, viewport);
      if (to && to.x === from.x && to.y === from.y) {
        to = clampInsideStage({ x: from.x - dx, y: from.y + dy }, stage, viewport);
      }
      break;
    }
    case 'outside': {
      const candidates: Point[] = [
        { x: stage.x - 36, y: from.y + 18 },
        { x: stage.x + stage.width + 36, y: from.y - 18 },
        { x: from.x + 24, y: stage.y - 36 },
        { x: from.x - 24, y: stage.y + stage.height + 36 },
      ];
      for (const raw of candidates) {
        const clamped = clampPoint(raw, viewport, 8);
        if (!insideRect(stage, clamped)) {
          to = clamped;
          break;
        }
      }
      break;
    }
    case 'across': {
      if (!otherStage || otherStage.width < MIN_STAGE || otherStage.height < MIN_STAGE) return null;
      to = clampInsideStage(
        { x: otherStage.x + otherStage.width / 2, y: otherStage.y + otherStage.height / 2 },
        otherStage,
        viewport,
      );
      break;
    }
    default:
      return mode satisfies never;
  }
  if (to === null || (to.x === from.x && to.y === from.y)) return null;
  return { from, to };
}

/**
 * A wheel origin strictly inside `stage` and viewport. When `offCentre` is true
 * on a wide stage (`width >= 200`), sits at least 60px from the stage centre.
 */
export function wheelOrigin(stage: Rect, offCentre: boolean, viewport: Viewport): Point | null {
  if (stage.width < MIN_STAGE || stage.height < MIN_STAGE) return null;
  const cx = stage.x + stage.width / 2;
  const cy = stage.y + stage.height / 2;
  if (!offCentre) return clampInsideStage({ x: cx, y: cy }, stage, viewport);
  const candidates = [
    clampInsideStage({ x: stage.x + STAGE_INSET + 4, y: stage.y + STAGE_INSET + 4 }, stage, viewport),
    clampInsideStage({ x: stage.x + stage.width - STAGE_INSET - 4, y: stage.y + stage.height - STAGE_INSET - 4 }, stage, viewport),
  ].filter((p): p is Point => p !== null);
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => Math.hypot(b.x - cx, b.y - cy) - Math.hypot(a.x - cx, a.y - cy));
  return candidates[0];
}

/** Next wheel delta for a limit act, or null once wheeled at the limit (3 or 0.3). */
export function limitWheel(
  camera: CameraWatch,
  way: 'in' | 'out',
  wheeledAtLimit: boolean,
): { deltaY: number } | null {
  const deltaY = way === 'in' ? -WHEEL_LIMIT_DELTA : WHEEL_LIMIT_DELTA;
  if (camera.status !== 'moved') return { deltaY };
  const atLimit = way === 'in' ? camera.view.scale >= 3 : camera.view.scale <= 0.3;
  return atLimit && wheeledAtLimit ? null : { deltaY };
}

function visits(at: PlanAt, least: number, most: number, time: Time, singleOnly = false): (Act & { drawing: number })[] {
  const choices: Options<number[]> =
    at.drawings === 2 && !singleOnly
      ? [
          [2, [0]],
          [1 + owed(at.times, 'second'), [1]],
          [3 + owed(at.times, 'other'), [0, 1]],
        ]
      : at.drawings === 2
        ? [
            [2, [0]],
            [2 + owed(at.times, 'second'), [1]],
          ]
        : [[1, [0]]];
  const targets = at.weigh(choices) ?? [0];
  const limitOwed = (way: 'in' | 'out') => at.times(`limit:${way}`) === 0;
  return targets.map((drawing): Act & { drawing: number } => {
    const way = limitOwed('in') ? 'in' : limitOwed('out') ? 'out' : at.chance(0.5) ? 'in' : 'out';
    if ((limitOwed(way) && at.chance(0.45)) || at.chance(0.08)) {
      return { type: 'limit', drawing, way, left: 10 };
    }
    const owedHere =
      at.times(`drag:${time}`) === 0 ||
      at.times(`wheel:in:${time}`) === 0 ||
      at.times(`wheel:out:${time}`) === 0;
    const left = owedHere ? most : least;
    return { type: 'visit', drawing, left };
  });
}

const followResizeOwed = (at: PlanAt): boolean =>
  at.times('resize:landscape') === 0 ||
  at.times('resize:narrow') === 0 ||
  at.times('resize:portrait') === 0 ||
  (at.drawings === 2 && at.times('resize:two') === 0);

function phoneResizeAct(at: PlanAt, owedExtra = false): Act[] {
  if (at.phone !== true || at.viewport === undefined) return [];
  const owedAny = owedExtra || followResizeOwed(at);
  if (!shouldResize({ phone: true, viewport: at.viewport }, owedAny, at.chance(0.35) ? 0.1 : 0.9)) return [];
  return [{ type: 'resize', size: nextPhoneSize(at.viewport, at.times, at.chance(0.5) ? 0.2 : 0.8) }];
}

/** Plans the acts of the current game segment. */
export function segmentActs(segment: Segment, at: PlanAt): Act[] {
  const naturalWord = at.drawings === 2 ? 'held:natural:two' : 'held:natural:one';
  const wantsNaturalSpeed =
    at.natural || (runLengthOf(at.reply) !== 'long' && owed(at.times, naturalWord) > 0);
  const secondRefit = at.drawings === 2 && owed(at.times, 'refit:second') > 0;
  const runTail: Act[] = [
    ...(secondRefit ? [{ type: 'visit', drawing: 1, left: 1 } as const] : []),
    ...(wantsNaturalSpeed ? [{ type: 'speed' } as const] : []),
    { type: 'run' },
  ];

  switch (segment.kind) {
    case 'before': {
      const dead: Act[] = [
        ...(owed(at.times, 'deadDrag') > 0 || at.chance(0.18) ? [{ type: 'deadDrag', drawing: 0 } as const] : []),
        ...(owed(at.times, 'deadWheel') > 0 || at.chance(0.18) ? [{ type: 'deadWheel' } as const] : []),
      ];
      const swap: Act[] = owed(at.times, 'refit:swap') > 0 || at.chance(0.25) ? [{ type: 'swap' }] : [];
      // First of all, while the drawing still follows.
      const click: Act[] = owed(at.times, 'click:standsStill') > 0 || at.chance(0.2) ? [{ type: 'clickDrawing', drawing: 0 }] : [];
      const resizeBefore = phoneResizeAct(at);
      const resizeAfter = resizeBefore.length === 0 ? phoneResizeAct(at, at.times('resize:moved') === 0) : [];
      return [...click, ...resizeBefore, ...visits(at, 2, 4, 'idle'), ...resizeAfter, ...dead, ...swap, ...runTail];
    }
    case 'try': {
      // On a natural 2-stage run, move only one drawing so the other stays following and fits on completion.
      // A clicked drawing is left alone until the run ends, so it shows whether it still follows.
      const clicks = owed(at.times, 'click:stillFollows') > 0 || at.chance(0.2);
      const visit = clicks && at.drawings === 1 && !at.natural ? [] : visits(at, 1, 3, 'run', at.drawings === 2 && (at.natural || clicks));
      const alone = Array.from({ length: at.drawings }, (_, i) => i).find((i) => visit.every((act) => act.drawing !== i));
      const click: Act[] = clicks && alone !== undefined ? [{ type: 'clickDrawing', drawing: alone }] : [];
      if (at.natural) return [...visit, ...click, { type: 'naturalWait' }];
      return [...visit, ...click, { type: 'hold', ms: at.weigh(HOLDS) ?? 1500 }, { type: 'skip' }];
    }
    case 'replay': {
      const resize = phoneResizeAct(at, at.times('resize:moved') === 0);
      if (at.over) return [...resize, ...visits(at, 2, 4, 'over'), { type: 'next' }];
      const visit = visits(at, 1, 3, 'idle');
      const swap =
        !secondRefit &&
        (owed(at.times, 'refit:swap') > 0 || (resize.length > 0 && followResizeOwed(at)) || at.chance(0.35));
      return [...visit, ...(swap ? [{ type: 'swap' } as const] : []), ...resize, ...runTail];
    }
    default:
      return segment.kind satisfies never;
  }
}
