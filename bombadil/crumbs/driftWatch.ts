// Pure discriminated-union state machine for `linked-list-index-drift` (3c.1):
// maintains an independent expected operation queue from executed Add, Enter,
// Remove, and Clear actions (never reconstructed from the DOM under test), and
// explicitly separates `ready`, `running`, `scoring`, and `over` transitions
// keyed by arrival and run ID. No Bombadil imports; unit tested in Node.
import type { Tried } from './crumbScores.ts';
import type { DriftGameStatus, DriftSim, ListOp } from './driftChecks.ts';
import type { DrawPhase } from './templateDrawChecks.ts';

const MAX_TRIES = 3;

export type DriftWatch =
  | { status: 'away' }
  | { status: 'loading'; arrival: string }
  | {
      status: 'ready';
      arrival: string;
      ops: readonly ListOp[];
      tries: readonly Tried[];
      lastSim: DriftSim | null;
      /** True right after a try settles until an editor edit calls redraw(start). */
      drawingFinal: boolean;
      skipUnreachable: string | null;
      moves: number;
      runs: number;
    }
  | {
      status: 'running';
      arrival: string;
      runId: string;
      ops: readonly ListOp[];
      tries: readonly Tried[];
      sim: DriftSim;
      skipped: boolean;
      runningSamples: number;
      sawSkipReachable: boolean;
      skipUnreachable: string | null;
      moves: number;
      runs: number;
    }
  | {
      status: 'scoring';
      arrival: string;
      runId: string;
      ops: readonly ListOp[];
      tries: readonly Tried[];
      sim: DriftSim;
      skipUnreachable: string | null;
      moves: number;
      runs: number;
    }
  | {
      status: 'over';
      arrival: string;
      ops: readonly ListOp[];
      tries: readonly Tried[];
      lastSim: DriftSim;
      skipUnreachable: string | null;
      moves: number;
      runs: number;
    };

export type DriftWatchEvent =
  | { type: 'left' }
  | { type: 'arrived'; arrival: string }
  | { type: 'shown' }
  | { type: 'add'; op: ListOp }
  | { type: 'remove'; index: number }
  | { type: 'clear' }
  | { type: 'run'; sim: DriftSim }
  | { type: 'observeRunning'; skipReachable: boolean }
  | { type: 'skip' }
  | { type: 'animationDone' }
  | { type: 'scored' };

export const AWAY_WATCH: DriftWatch = { status: 'away' };

export function driftWatchTransition(watch: DriftWatch, event: DriftWatchEvent): DriftWatch {
  switch (event.type) {
    case 'left':
      return AWAY_WATCH;
    case 'arrived':
      if ('arrival' in watch && watch.arrival === event.arrival) return watch;
      return { status: 'loading', arrival: event.arrival };
    case 'shown':
      if (watch.status !== 'loading') return watch;
      return {
        status: 'ready',
        arrival: watch.arrival,
        ops: [],
        tries: [],
        lastSim: null,
        drawingFinal: false,
        skipUnreachable: null,
        moves: 0,
        runs: 0,
      };
    case 'add':
      if (watch.status !== 'ready') return watch;
      return {
        ...watch,
        ops: [...watch.ops, event.op],
        drawingFinal: false,
        moves: watch.moves + 1,
      };
    case 'remove':
      if (watch.status !== 'ready' || event.index < 0 || event.index >= watch.ops.length) return watch;
      return {
        ...watch,
        ops: watch.ops.filter((_, i) => i !== event.index),
        drawingFinal: false,
        moves: watch.moves + 1,
      };
    case 'clear':
      if (watch.status !== 'ready' || watch.ops.length === 0) return watch;
      return {
        ...watch,
        ops: [],
        drawingFinal: false,
        moves: watch.moves + 1,
      };
    case 'run': {
      if (watch.status !== 'ready' || watch.ops.length === 0) return watch;
      const runs = watch.runs + 1;
      return {
        status: 'running',
        arrival: watch.arrival,
        runId: `${watch.arrival}:${runs}`,
        ops: watch.ops,
        tries: watch.tries,
        sim: event.sim,
        skipped: false,
        runningSamples: 0,
        sawSkipReachable: false,
        skipUnreachable: watch.skipUnreachable,
        moves: watch.moves + 1,
        runs,
      };
    }
    case 'observeRunning':
      if (watch.status !== 'running') return watch;
      return {
        ...watch,
        runningSamples: watch.runningSamples + 1,
        sawSkipReachable: watch.sawSkipReachable || event.skipReachable,
      };
    case 'skip':
      if (watch.status !== 'running' || watch.skipped) return watch;
      return { ...watch, skipped: true, moves: watch.moves + 1 };
    case 'animationDone': {
      if (watch.status !== 'running') return watch;
      const skipUnreachable =
        watch.skipUnreachable ??
        (watch.runningSamples >= 2 && !watch.sawSkipReachable
          ? `Skip button was never reachable during run ${watch.runId}`
          : null);
      return {
        status: 'scoring',
        arrival: watch.arrival,
        runId: watch.runId,
        ops: watch.ops,
        tries: watch.tries,
        sim: watch.sim,
        skipUnreachable,
        moves: watch.moves + 1,
        runs: watch.runs,
      };
    }
    case 'scored': {
      if (watch.status !== 'scoring' && watch.status !== 'running') return watch;
      const skipUnreachable =
        watch.skipUnreachable ??
        (watch.status === 'running' && watch.runningSamples >= 2 && !watch.sawSkipReachable
          ? `Skip button was never reachable during run ${watch.runId}`
          : null);
      const tries = [...watch.tries, watch.sim.tried];
      if (tries.length >= MAX_TRIES) {
        return {
          status: 'over',
          arrival: watch.arrival,
          ops: watch.ops,
          tries,
          lastSim: watch.sim,
          skipUnreachable,
          moves: watch.moves + 1,
          runs: watch.runs,
        };
      }
      return {
        status: 'ready',
        arrival: watch.arrival,
        ops: watch.ops,
        tries,
        lastSim: watch.sim,
        drawingFinal: true,
        skipUnreachable,
        moves: watch.moves + 1,
        runs: watch.runs,
      };
    }
    default:
      return event satisfies never;
  }
}

export const driftWatchArrival = (w: DriftWatch): string | null => ('arrival' in w ? w.arrival : null);
export const driftWatchMove = (w: DriftWatch): string | null => ('moves' in w ? `${w.arrival}:${w.moves}` : null);
export const driftWatchOps = (w: DriftWatch): readonly ListOp[] => ('ops' in w ? w.ops : []);
export const driftWatchTries = (w: DriftWatch): readonly Tried[] => ('tries' in w ? w.tries : []);
export const driftWatchSkipUnreachable = (w: DriftWatch): string | null => ('skipUnreachable' in w ? w.skipUnreachable : null);

export function driftWatchStatus(w: DriftWatch): DriftGameStatus {
  switch (w.status) {
    case 'running':
    case 'scoring':
    case 'over':
      return w.status;
    case 'away':
    case 'loading':
    case 'ready':
      return 'ready';
    default:
      return w satisfies never;
  }
}

export function driftWatchPhase(w: DriftWatch): DrawPhase {
  switch (w.status) {
    case 'running':
      return 'running';
    case 'scoring':
    case 'over':
      return 'complete';
    case 'ready':
      return w.drawingFinal && w.lastSim !== null ? 'complete' : 'before';
    case 'away':
    case 'loading':
      return 'before';
    default:
      return w satisfies never;
  }
}

export function driftWatchSim(w: DriftWatch): DriftSim | null {
  switch (w.status) {
    case 'running':
    case 'scoring':
      return w.sim;
    case 'over':
      return w.lastSim;
    case 'ready':
      return w.drawingFinal ? w.lastSim : null;
    case 'away':
    case 'loading':
      return null;
    default:
      return w satisfies never;
  }
}

export function driftWatchExpectedList(w: DriftWatch, start: readonly number[]): readonly number[] {
  const sim = driftWatchSim(w);
  return driftWatchPhase(w) === 'complete' && sim !== null ? sim.finalList : start;
}
