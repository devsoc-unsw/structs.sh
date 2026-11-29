import type { PlayInput, TryScore } from './playMachine';
import type { HeldTry } from './useHeldTry';

type HostResult = { status: 'pending' } | { status: 'ready'; value: HeldTry };

export type FollowResult =
  | {
      status: 'waiting';
      waiter: { resolve: (result: HeldTry) => void; cancelTimer: () => void };
    }
  | { status: 'resolved'; value: HeldTry };

export type SyncState =
  | { stage: 'alone' }
  | { stage: 'hosting'; key: string; input: PlayInput; scores: TryScore[]; result: HostResult }
  | { stage: 'following'; key: string; input: PlayInput; scores: TryScore[]; outcome: FollowResult }
  | { stage: 'followed'; key: string; input: PlayInput; scores: TryScore[]; outcome: FollowResult };

export type JoinState =
  | { status: 'idle' }
  | { status: 'awaiting-answer'; until: number; localInput: 'none' | 'edited' };

export const activeKey = (sync: SyncState): string | null =>
  sync.stage === 'alone' ? null : sync.key;

export const sharedResultOf = (sync: SyncState): HeldTry | undefined => {
  if (sync.stage === 'alone') return undefined;
  if (sync.stage === 'hosting') {
    return sync.result.status === 'ready' ? sync.result.value : undefined;
  }
  return sync.outcome.status === 'resolved' ? sync.outcome.value : undefined;
};

const cleanupSync = (sync: SyncState): void => {
  if (
    (sync.stage === 'following' || sync.stage === 'followed') &&
    sync.outcome.status === 'waiting'
  ) {
    sync.outcome.waiter.cancelTimer();
  }
};

export const transitionToAlone = (sync: SyncState): SyncState => {
  cleanupSync(sync);
  return { stage: 'alone' };
};

export const startHosting = (
  prev: SyncState,
  key: string,
  input: PlayInput,
  scores: TryScore[]
): SyncState => {
  cleanupSync(prev);
  return { stage: 'hosting', key, input, scores, result: { status: 'pending' } };
};

export const startFollowing = (
  prev: SyncState,
  key: string,
  input: PlayInput,
  scores: TryScore[],
  outcome: FollowResult
): SyncState => {
  cleanupSync(prev);
  return { stage: 'following', key, input, scores, outcome };
};

export const transitionFollowFinished = (sync: SyncState): SyncState =>
  sync.stage === 'following' ? { ...sync, stage: 'followed' } : sync;

export const transitionOnHostResult = (sync: SyncState, key: string, value: HeldTry): SyncState => {
  if (sync.stage !== 'hosting' || sync.key !== key) return sync;
  return { ...sync, result: { status: 'ready', value } };
};

export const transitionOnFollowResult = (
  sync: SyncState,
  key: string,
  value: HeldTry,
  source: 'host' | 'fallback'
): SyncState => {
  if (sync.stage !== 'following' && sync.stage !== 'followed') return sync;
  if (sync.key !== key) return sync;
  if (sync.outcome.status === 'waiting') {
    sync.outcome.waiter.cancelTimer();
    sync.outcome.waiter.resolve(value);
    return { ...sync, outcome: { status: 'resolved', value } };
  }
  return source === 'host' ? { ...sync, outcome: { status: 'resolved', value } } : sync;
};

export const transitionOnFollowFailed = (sync: SyncState, key: string): SyncState => {
  if (sync.stage !== 'following' && sync.stage !== 'followed') return sync;
  if (sync.key !== key || sync.outcome.status !== 'waiting') return sync;
  return transitionToAlone(sync);
};

export const startJoin = (now: number, windowMs: number): JoinState => ({
  status: 'awaiting-answer',
  until: now + windowMs,
  localInput: 'none',
});

export const markLocalPlaybackChange = (join: JoinState): JoinState =>
  join.status === 'awaiting-answer' ? { ...join, localInput: 'edited' } : join;

export const isWithinJoinWindow = (join: JoinState, now: number): boolean =>
  join.status === 'awaiting-answer' && now <= join.until;

export const canAcceptCatchUp = (join: JoinState, now: number): boolean =>
  join.status === 'awaiting-answer' && now <= join.until && join.localInput === 'none';
