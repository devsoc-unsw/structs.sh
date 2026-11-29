import { describe, expect, it, vi } from 'vitest';
import {
  activeKey,
  canAcceptCatchUp,
  isWithinJoinWindow,
  markLocalPlaybackChange,
  sharedResultOf,
  startFollowing,
  startHosting,
  startJoin,
  type SyncState,
  transitionFollowFinished,
  transitionOnFollowFailed,
  transitionOnFollowResult,
  transitionOnHostResult,
  transitionToAlone,
} from './runSyncMachine';
import type { HeldTry } from './useHeldTry';

const input = { kind: 'arrangement' as const, arrangement: [1, 2, 3] };

const heldTry: HeldTry = {
  score: 12,
  tries: [{ input, score: 12 }],
  outcome: {
    status: 'saved',
    history: { version: 1, results: {} },
    tries: [{ input, score: 12 }],
  },
};

describe('SyncState transitions', () => {
  it('moves hosting runs from pending result to ready and rejects mismatched keys', () => {
    const hosting = startHosting({ stage: 'alone' }, 'run-1', input, []);
    expect(activeKey(hosting), 'hosting run should expose its key').toBe('run-1');
    expect(sharedResultOf(hosting), 'pending host run has no shared result yet').toBeUndefined();

    const wrongKey = transitionOnHostResult(hosting, 'other-run', heldTry);
    expect(wrongKey, 'host result for a different key must be ignored').toBe(hosting);

    const ready = transitionOnHostResult(hosting, 'run-1', heldTry);
    expect(sharedResultOf(ready), 'host result for matching key becomes ready').toBe(heldTry);
  });

  it('keeps waiting outcome across following -> followed and cancels timer on late result resolution', () => {
    const resolve = vi.fn();
    const cancelTimer = vi.fn();
    const following = startFollowing({ stage: 'alone' }, 'run-2', input, [5], {
      status: 'waiting',
      waiter: { resolve, cancelTimer },
    });

    const followed = transitionFollowFinished(following);
    expect(followed.stage, 'finishFollowing should move following -> followed').toBe('followed');
    expect(transitionFollowFinished(followed), 'finishFollowing on followed is a no-op').toBe(
      followed
    );

    const resolvedByFallback = transitionOnFollowResult(followed, 'run-2', heldTry, 'fallback');
    expect(
      cancelTimer,
      'resolving follow result must cancel the fallback timer'
    ).toHaveBeenCalledTimes(1);
    expect(
      resolve,
      'resolving follow result must resolve the waiting promise'
    ).toHaveBeenCalledWith(heldTry);
    expect(
      sharedResultOf(resolvedByFallback),
      'resolved followed run exposes its HeldTry result'
    ).toBe(heldTry);

    const authoritativeHostResult: HeldTry = {
      ...heldTry,
      outcome: {
        status: 'saved',
        history: { version: 1, results: {} },
        tries: [{ input, score: 12 }],
      },
    };
    const refreshedByHost = transitionOnFollowResult(
      resolvedByFallback,
      'run-2',
      authoritativeHostResult,
      'host'
    );
    expect(
      sharedResultOf(refreshedByHost),
      'matching host broadcast must refresh an already-resolved fallback outcome'
    ).toBe(authoritativeHostResult);
    expect(
      cancelTimer,
      'refreshing resolved outcome must not re-cancel timer'
    ).toHaveBeenCalledTimes(1);
    expect(
      resolve,
      'refreshing resolved outcome must not re-resolve promise'
    ).toHaveBeenCalledTimes(1);
    expect(
      transitionOnFollowResult(refreshedByHost, 'run-2', heldTry, 'fallback'),
      'late fallback delivery after host resolution must be a no-op'
    ).toBe(refreshedByHost);
  });

  it('cancels active follow timers when transitioning to alone or starting another run', () => {
    const cancel1 = vi.fn();
    const first = startFollowing({ stage: 'alone' }, 'run-a', input, [], {
      status: 'waiting',
      waiter: { resolve: vi.fn(), cancelTimer: cancel1 },
    });
    const alone = transitionToAlone(first);
    expect(cancel1, 'transitionToAlone must cancel pending follow timer').toHaveBeenCalledTimes(1);
    expect(alone, 'transitionToAlone returns alone').toEqual({ stage: 'alone' });

    const cancel2 = vi.fn();
    const second: SyncState = startFollowing(alone, 'run-b', input, [], {
      status: 'waiting',
      waiter: { resolve: vi.fn(), cancelTimer: cancel2 },
    });
    startHosting(second, 'run-c', input, []);
    expect(cancel2, 'starting a host run must cancel any prior follow timer').toHaveBeenCalledTimes(
      1
    );
  });

  it('transitions waiting follow to alone on fallback failure but ignores already-resolved or mismatched follows', () => {
    const cancelWaiting = vi.fn();
    const waiting = startFollowing({ stage: 'alone' }, 'run-wait', input, [], {
      status: 'waiting',
      waiter: { resolve: vi.fn(), cancelTimer: cancelWaiting },
    });
    expect(
      transitionOnFollowFailed(waiting, 'other-run'),
      'fallback failure for a different key must be ignored'
    ).toBe(waiting);

    const failed = transitionOnFollowFailed(waiting, 'run-wait');
    expect(failed, 'fallback failure while waiting transitions matching follow to alone').toEqual({
      stage: 'alone',
    });
    expect(cancelWaiting, 'fallback failure must clean up timer').toHaveBeenCalledTimes(1);

    const cancelLate = vi.fn();
    const resolved = transitionOnFollowResult(
      startFollowing({ stage: 'alone' }, 'run-done', input, [], {
        status: 'waiting',
        waiter: { resolve: vi.fn(), cancelTimer: cancelLate },
      }),
      'run-done',
      heldTry,
      'host'
    );
    expect(
      transitionOnFollowFailed(resolved, 'run-done'),
      'fallback rejection after broadcast resolved must keep shared state intact'
    ).toBe(resolved);

    const hosting = startHosting({ stage: 'alone' }, 'run-host', input, []);
    expect(
      transitionOnFollowFailed(hosting, 'run-host'),
      'fallback failure ignores hosting state'
    ).toBe(hosting);
  });
});

describe('JoinState transitions', () => {
  it('accepts catch-up only within the join window and before local playback edits', () => {
    const join = startJoin(1000, 750);
    expect(isWithinJoinWindow(join, 1750), 'window includes exact deadline').toBe(true);
    expect(canAcceptCatchUp(join, 1750), 'catch-up allowed with no local edit').toBe(true);
    expect(isWithinJoinWindow(join, 1751), 'window expires after deadline').toBe(false);
    expect(canAcceptCatchUp(join, 1751), 'catch-up rejected after deadline').toBe(false);

    const edited = markLocalPlaybackChange(join);
    expect(
      isWithinJoinWindow(edited, 1200),
      'still within join time window after local playback edit'
    ).toBe(true);
    expect(
      canAcceptCatchUp(edited, 1200),
      'catch-up rejected once local player edited playback'
    ).toBe(false);
  });
});
