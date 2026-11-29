import type { PlaybackStage } from '@/visualiser-src/controller/VisualiserController';
import type { PlaybackSnapshot } from './playback';
import type { VisualiserSnapshot } from './sessionSnapshot';

/** Both stages' snapshots, and the one timeline the shared toolbar shows for them. */
export interface DualSnapshot extends PlaybackSnapshot {
  stages: [VisualiserSnapshot, VisualiserSnapshot];
}

export type DualRunState =
  | { status: 'idle' }
  | { status: 'paused'; playheadMs: number }
  | { status: 'playing'; playheadMs: number; frame: number; lastFrameTime: number }
  | { status: 'complete'; playheadMs: number };

const isStageComplete = (stage: VisualiserSnapshot): boolean =>
  stage.playback === 'complete' || (stage.duration === 0 && stage.lastRun !== null);

export const bothRan = (left: VisualiserSnapshot, right: VisualiserSnapshot): boolean =>
  left.lastRun !== null && right.lastRun !== null;

export const bothComplete = (left: VisualiserSnapshot, right: VisualiserSnapshot): boolean =>
  bothRan(left, right) && isStageComplete(left) && isStageComplete(right);

export const mergedStepTimes = (left: VisualiserSnapshot, right: VisualiserSnapshot): number[] =>
  [...left.stepTimes, ...right.stepTimes]
    .sort((a, b) => a - b)
    .filter((t, i, sorted) => i === 0 || t - sorted[i - 1] > 2);

export const playheadOf = (runState: DualRunState): number =>
  runState.status === 'idle' ? 0 : runState.playheadMs;

export const snappedTime = (time: number, total: number): number => {
  const clamped = Math.max(0, Math.min(time, total));
  return total > 0 && clamped >= total - 1 ? total : clamped;
};

export const combine = (
  left: VisualiserSnapshot,
  right: VisualiserSnapshot,
  runState: DualRunState
): DualSnapshot => {
  const effective = bothRan(left, right) ? runState : { status: 'idle' as const };
  const duration = Math.max(left.duration, right.duration);
  const complete = bothComplete(left, right);
  const playback: PlaybackStage =
    effective.status === 'playing' || left.playback === 'playing' || right.playback === 'playing'
      ? 'playing'
      : effective.status === 'complete' || complete
        ? 'complete'
        : 'paused';
  const playhead = Math.max(0, Math.min(duration, playheadOf(effective)));
  const stepTimes = mergedStepTimes(left, right);
  const progress =
    playback === 'complete' ? 100 : duration > 0 ? Math.min(100, (playhead / duration) * 100) : 0;
  return {
    stages: [left, right],
    playback,
    progress,
    step: stepTimes.filter((t) => t <= playhead + 1).length,
    stepCount: stepTimes.length,
    duration,
    speed: left.speed,
  };
};

export const sameSnapshot = (prev: DualSnapshot, next: DualSnapshot): boolean =>
  prev.stages[0] === next.stages[0] &&
  prev.stages[1] === next.stages[1] &&
  prev.playback === next.playback &&
  prev.progress === next.progress &&
  prev.step === next.step &&
  prev.stepCount === next.stepCount &&
  prev.duration === next.duration &&
  prev.speed === next.speed;
