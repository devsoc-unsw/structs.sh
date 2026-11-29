import { defaultSpeed } from '@/visualiser-src/common/constants';
import type { Playback } from './playback';
import type { VisualiserSession } from './session';
import {
  type DualRunState,
  type DualSnapshot,
  bothComplete,
  bothRan,
  combine,
  mergedStepTimes,
  playheadOf,
  sameSnapshot,
  snappedTime,
} from './dualSessionState';

type Link = { status: 'unlinked' } | { status: 'linked'; unlink: () => void };

type DispatchMode = 'live' | 'batched';

/**
 * Two sessions driven by one shared clock and timeline, for a page that plays two algorithms side
 * by side. Both advance from the same playhead every frame and stay aligned across pause, resume,
 * stepping, and scrubbing. The shared run is complete only once both stages are.
 */
export class DualSession implements Playback {
  readonly left: VisualiserSession;

  readonly right: VisualiserSession;

  private snapshot: DualSnapshot;

  private listeners = new Set<() => void>();

  private link: Link = { status: 'unlinked' };

  private runState: DualRunState = { status: 'idle' };

  private dispatchMode: DispatchMode = 'live';

  constructor(left: VisualiserSession, right: VisualiserSession) {
    this.left = left;
    this.right = right;
    this.snapshot = combine(left.getSnapshot(), right.getSnapshot(), this.runState);
  }

  private get sessions(): VisualiserSession[] {
    return [this.left, this.right];
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    if (this.link.status === 'unlinked') {
      const unlinks = this.sessions.map((session) => session.subscribe(this.onStageChange));
      this.link = { status: 'linked', unlink: () => unlinks.forEach((unlink) => unlink()) };
    }
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size > 0 || this.link.status === 'unlinked') return;
      this.pauseClock();
      this.link.unlink();
      this.link = { status: 'unlinked' };
    };
  };

  getSnapshot = (): DualSnapshot => {
    this.refresh();
    return this.snapshot;
  };

  /** Builds both stages' timelines paused at 0, each running its command with `args`, and starts them together on the shared clock. */
  run = (leftCommand: string, rightCommand: string, args: string[] = []): string => {
    this.cancelClockFrame();
    this.runState = { status: 'idle' };
    let error = '';
    this.batch(() => {
      error = this.left.run(leftCommand, args, false);
      if (error) return;
      error = this.right.run(rightCommand, args, false);
    });
    if (error) {
      this.emit();
      return error;
    }
    if (this.duration() > 0) this.startClockFrom(0);
    else if (bothComplete(this.left.getSnapshot(), this.right.getSnapshot())) {
      this.runState = { status: 'complete', playheadMs: 0 };
    } else {
      this.runState = { status: 'paused', playheadMs: 0 };
    }
    this.emit();
    return '';
  };

  play = (): void => {
    if (this.runState.status === 'playing') return;
    const snapshot = this.getSnapshot();
    if (snapshot.duration === 0) return;
    const startMs = snapshot.playback === 'complete' ? 0 : playheadOf(this.runState);
    if (snapshot.playback === 'complete') this.syncStages(0);
    this.startClockFrom(startMs);
    this.emit();
  };

  pause = (): void => {
    this.pauseClock();
    this.emit();
  };

  togglePlay = (): void => {
    if (this.getSnapshot().playback === 'playing') this.pause();
    else this.play();
  };

  stepForward = (): void => {
    this.cancelClockFrame();
    const snapshot = this.getSnapshot();
    if (snapshot.playback === 'complete' || snapshot.duration === 0) return;
    const steps = mergedStepTimes(snapshot.stages[0], snapshot.stages[1]);
    const next = steps.find((t) => t > playheadOf(this.runState) + 1) ?? snapshot.duration;
    this.moveStoppedPlayhead(next);
    this.emit();
  };

  stepBackward = (): void => {
    this.cancelClockFrame();
    const snapshot = this.getSnapshot();
    if (snapshot.duration === 0) return;
    const steps = mergedStepTimes(snapshot.stages[0], snapshot.stages[1]);
    const prev = [...steps].reverse().find((t) => t + 25 < playheadOf(this.runState)) ?? 0;
    this.moveStoppedPlayhead(prev);
    this.emit();
  };

  rewind = (): void => {
    this.cancelClockFrame();
    this.moveStoppedPlayhead(0);
    this.emit();
  };

  finish = (): void => {
    this.cancelClockFrame();
    this.moveStoppedPlayhead(this.duration());
    this.emit();
  };

  /** Seeks both stages to the same time: `percent` of the longer run. */
  seekToPercent = (percent: number): void => {
    this.cancelClockFrame();
    this.moveStoppedPlayhead((percent / 100) * this.duration());
    this.emit();
  };

  setSpeed = (speed: number): void => {
    this.batch(() => this.sessions.forEach((session) => session.setSpeed(speed)));
    this.emit();
  };

  dispose = (): void => {
    this.pauseClock();
    if (this.link.status === 'linked') {
      this.link.unlink();
      this.link = { status: 'unlinked' };
    }
  };

  private duration(): number {
    return Math.max(this.left.getSnapshot().duration, this.right.getSnapshot().duration);
  }

  private cancelClockFrame(): void {
    if (this.runState.status === 'playing') cancelAnimationFrame(this.runState.frame);
  }

  private startClockFrom(playheadMs: number): void {
    this.runState = {
      status: 'playing',
      playheadMs,
      frame: requestAnimationFrame(this.tick),
      lastFrameTime: performance.now(),
    };
  }

  private pauseClock(): void {
    if (this.runState.status !== 'playing') return;
    cancelAnimationFrame(this.runState.frame);
    this.runState = { status: 'paused', playheadMs: this.runState.playheadMs };
  }

  private tick = (now: number): void => {
    if (this.runState.status !== 'playing') return;
    if (!bothRan(this.left.getSnapshot(), this.right.getSnapshot())) {
      this.runState = { status: 'idle' };
      this.emit();
      return;
    }
    const dt = Math.max(0, now - this.runState.lastFrameTime);
    const rate = this.left.getSnapshot().speed * defaultSpeed;
    const total = this.duration();
    const next = snappedTime(this.runState.playheadMs + dt * rate, total);
    if (next >= total) {
      this.syncStages(total);
      this.runState = { status: 'complete', playheadMs: total };
      this.emit();
      return;
    }
    this.runState = {
      status: 'playing',
      playheadMs: next,
      frame: requestAnimationFrame(this.tick),
      lastFrameTime: now,
    };
    this.syncStages(next);
    this.emit();
  };

  private syncStages(playheadMs: number): void {
    this.batch(() => {
      this.sessions.forEach((session) => {
        if (session.getSnapshot().duration > 0) session.seekToTime(playheadMs);
        else session.pause();
      });
    });
  }

  private moveStoppedPlayhead(time: number): void {
    const left = this.left.getSnapshot();
    const right = this.right.getSnapshot();
    if (!bothRan(left, right)) {
      this.runState = { status: 'idle' };
      return;
    }
    const total = this.duration();
    const playheadMs = snappedTime(time, total);
    this.syncStages(playheadMs);
    this.runState = bothComplete(this.left.getSnapshot(), this.right.getSnapshot())
      ? { status: 'complete', playheadMs }
      : { status: 'paused', playheadMs };
  }

  private batch(work: () => void): void {
    if (this.dispatchMode === 'batched') {
      work();
      return;
    }
    this.dispatchMode = 'batched';
    try {
      work();
    } finally {
      this.dispatchMode = 'live';
    }
  }

  private refresh(): boolean {
    const next = combine(this.left.getSnapshot(), this.right.getSnapshot(), this.runState);
    if (sameSnapshot(this.snapshot, next)) return false;
    this.snapshot = next;
    return true;
  }

  private emit(): void {
    if (this.refresh()) this.listeners.forEach((listener) => listener());
  }

  private onStageChange = (): void => {
    if (this.dispatchMode === 'batched') return;
    if (!bothRan(this.left.getSnapshot(), this.right.getSnapshot())) {
      this.cancelClockFrame();
      this.runState = { status: 'idle' };
    }
    this.emit();
  };
}
