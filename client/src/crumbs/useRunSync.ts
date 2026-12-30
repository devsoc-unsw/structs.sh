import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { Crumb } from './crumb';
import { loadHistory, savedTriesForCrumb } from './history';
import type { PlayEvent, PlayInput, PlayState, TryScore } from './playMachine';
import { Rig, useStageSnapshot } from './rig';
import {
  activeKey,
  canAcceptCatchUp,
  type FollowResult,
  isWithinJoinWindow,
  type JoinState,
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
import {
  applyChange,
  isTabMessage,
  moveTo,
  newRunKey,
  openTabChannel,
  type PlaybackChange,
  playbackAt,
  type RunMessage,
  sharedPlayback,
  type TabMessage,
} from './tabChannel';
import { scoreRun, tryScoreOf } from './templates';
import type { HeldTry } from './useHeldTry';
import { stageRunOf, type StageRun } from './useStageRun';

/** How long a newly opened tab waits for another tab to hand it the run it plays. */
const JOIN_WINDOW_MS = 750;

/** How long a tab playing another tab's run waits for that tab's save before reading storage. */
const RESULT_WAIT_MS = 3000;

type RunSyncOptions = {
  crumb: Crumb;
  rig: Rig;
  play: PlayState;
  dispatch: (event: PlayEvent) => void;
  /** Starts a run on the stages; null when a stage refused it. */
  start: (run: ReturnType<typeof stageRunOf>) => number | null;
  /** Draws values on the stages, dropping any run. */
  draw: (values: number[]) => void;
  /** Shows a try ended on the stages, as for the last try another tab finished with. */
  showEnded: (run: StageRun) => void;
  /** Puts another tab's input in this tab's editor. */
  onRestoreInput: (input: PlayInput) => void;
  /** Shows the given try at the followed run's end, without saving it again. */
  follow: (runId: number, result: Promise<HeldTry>) => void;
};

/** What another tab's try came to, read from storage when that tab never said. */
const resultFromStorage = async (crumb: Crumb, run: RunMessage): Promise<HeldTry> => {
  const score = tryScoreOf(crumb, await scoreRun(crumb, run.input));
  const tries = savedTriesForCrumb(loadHistory(), crumb);
  return tries.length > run.scores.length
    ? { score, tries, saved: true }
    : { score, tries: [...tries, { input: run.input, score }], saved: false };
};

const sameScores = (a: TryScore[], b: TryScore[]) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Whether this tab shows the tries `run` follows: the same tries, or, for a tab joining it, those
 * and the run's own try, saved at Run. A tab whose tries differ catches up through storage instead.
 */
const showsTriesBefore = (shown: TryScore[], run: RunMessage) =>
  sameScores(shown, run.scores) ||
  (run.at !== undefined &&
    shown.length === run.scores.length + 1 &&
    sameScores(shown.slice(0, -1), run.scores));

/**
 * Plays one run in every tab open on the same day, over `BroadcastChannel`. `announce` sends
 * this tab's run at Run; other tabs play it, follow its playback changes, and show its try when
 * it ends without saving it again. A tab that opens while a run plays asks for it and joins it;
 * a tab that comes back after being hidden or frozen asks where the shared run is now.
 * `playback` is the toolbar's playback, sending each change; `draw` stops sharing the run.
 * Without `BroadcastChannel`, each tab plays alone.
 */
export const useRunSync = ({
  crumb,
  rig,
  play,
  dispatch,
  start,
  draw,
  showEnded,
  onRestoreInput,
  follow,
}: RunSyncOptions) => {
  const day = crumb.date ?? '';
  const channel = useRef<BroadcastChannel | null>(null);
  const sync = useRef<SyncState>({ stage: 'alone' });
  const join = useRef<JoinState>({ status: 'idle' });
  const attached = useStageSnapshot(rig.stages[0], (snapshot) => snapshot.topicTitle !== null);
  const busy = play.stage === 'running' || play.stage === 'scoring';

  useEffect(() => {
    if (!busy) sync.current = transitionFollowFinished(sync.current);
  }, [busy]);

  const post = (message: TabMessage) => channel.current?.postMessage(message);

  const [playback] = useState(() =>
    sharedPlayback(rig.playback, (change: PlaybackChange) => {
      join.current = markLocalPlaybackChange(join.current);
      const key = activeKey(sync.current);
      if (key) post({ type: 'playback', key, change, date: day });
    })
  );

  const createFollowOutcome = (
    run: RunMessage
  ): { outcome: FollowResult; promise: Promise<HeldTry> } => {
    if (run.result) {
      return {
        outcome: { status: 'resolved', value: run.result },
        promise: Promise.resolve(run.result),
      };
    }
    let waiter!: Extract<FollowResult, { status: 'waiting' }>['waiter'];
    const promise = new Promise<HeldTry>((resolve, reject) => {
      const timer = setTimeout(() => {
        resultFromStorage(crumb, run).then(
          (value) => {
            sync.current = transitionOnFollowResult(sync.current, run.key, value, 'fallback');
          },
          (error) => {
            const prev = sync.current;
            const next = transitionOnFollowFailed(prev, run.key);
            sync.current = next;
            if (next !== prev) reject(error);
          }
        );
      }, RESULT_WAIT_MS);
      waiter = { resolve, cancelTimer: () => clearTimeout(timer) };
    });
    return { outcome: { status: 'waiting', waiter }, promise };
  };

  const followRun = (run: RunMessage) => {
    if (busy || sync.current.stage === 'following' || activeKey(sync.current) === run.key) return;
    if (run.at && !isWithinJoinWindow(join.current, Date.now())) return;
    if (!showsTriesBefore(play.scores, run)) return;
    onRestoreInput(run.input);
    rig.playback.setSpeed(run.speed);
    const runId = start(stageRunOf(crumb, run.input));
    if (runId === null) return;
    if (run.at) moveTo(rig.playback, run.at);
    const { outcome, promise } = createFollowOutcome(run);
    sync.current = startFollowing(sync.current, run.key, run.input, run.scores, outcome);
    follow(runId, promise);
    dispatch({ type: 'follow', input: run.input, runId, scores: run.scores });
  };

  const receive = useEffectEvent((data: unknown) => {
    if (!isTabMessage(data) || data.date !== day) return;
    const { current } = sync;
    switch (data.type) {
      case 'run':
        if (data.at && activeKey(current) === data.key) {
          if (!canAcceptCatchUp(join.current, Date.now())) return;
          rig.playback.setSpeed(data.speed);
          moveTo(rig.playback, data.at);
          return;
        }
        followRun(data);
        return;
      case 'join':
        if (current.stage === 'alone' || (play.stage !== 'running' && data.key !== current.key)) {
          return;
        }
        post({
          type: 'run',
          key: current.key,
          input: current.input,
          scores: current.scores,
          speed: rig.playback.getSnapshot().speed,
          at: playbackAt(rig.playback),
          result: sharedResultOf(current),
          date: day,
        });
        return;
      case 'result':
        if (current.stage === 'hosting') {
          sync.current = transitionOnHostResult(current, data.key, data.result);
        } else {
          sync.current = transitionOnFollowResult(current, data.key, data.result, 'host');
        }
        return;
      case 'playback':
        if (activeKey(current) === data.key) applyChange(rig.playback, data.change);
        return;
      default:
        data satisfies never;
    }
  });

  useEffect(() => {
    const opened = openTabChannel();
    if (!opened) return undefined;
    channel.current = opened;
    opened.onmessage = (event: MessageEvent) => receive(event.data);
    return () => {
      opened.close();
      channel.current = null;
      sync.current = transitionToAlone(sync.current);
    };
  }, []);

  /** Asks the other tabs for the run they play, or where the run this tab shares now is. */
  const askWhere = useEffectEvent(() => {
    if (!channel.current) return;
    join.current = startJoin(Date.now(), JOIN_WINDOW_MS);
    post({ type: 'join', key: activeKey(sync.current) ?? undefined, date: day });
  });

  useEffect(() => {
    if (attached) askWhere();
  }, [attached]);

  // A hidden or frozen tab's animation stops, so a tab coming back catches up with the others.
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'visible') askWhere();
    };
    const onResume = () => askWhere();
    document.addEventListener('visibilitychange', onVisibility);
    document.addEventListener('resume', onResume);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      document.removeEventListener('resume', onResume);
    };
  }, []);

  /** Sends this tab's run to the other tabs, and later what its try came to. */
  const announce = (input: PlayInput, scores: TryScore[], held: Promise<HeldTry>) => {
    const key = newRunKey();
    sync.current = startHosting(sync.current, key, input, scores);
    const { speed } = rig.playback.getSnapshot();
    post({ type: 'run', key, input, scores, speed, date: day });
    held
      .then((result) => {
        sync.current = transitionOnHostResult(sync.current, key, result);
        post({ type: 'result', key, result, date: day });
      })
      .catch(() => {});
  };

  const drawAlone = (values: number[]) => {
    sync.current = transitionToAlone(sync.current);
    draw(values);
  };

  const showEndedAlone = (run: StageRun) => {
    sync.current = transitionToAlone(sync.current);
    showEnded(run);
  };

  return { playback, announce, draw: drawAlone, showEnded: showEndedAlone };
};
