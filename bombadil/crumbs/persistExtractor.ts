// Bombadil extractor for Checkpoint 3c.2 (localStorage persistence, mid-game &
// mid-run reload restoration, StorageEvent & BroadcastChannel cross-tab sync,
// corrupt/full storage recovery, and 404/503 API recovery).
import { extract, type Action, type State } from '@antithesishq/bombadil/browser';
import { NO_CHECK, checkEvent, checkTransition, checkWords } from '../debugger/configProgress.ts';
import { answerNoteOf } from './crumbReplies.ts';
import { triedOf } from './crumbScores.ts';
import { clickedBox } from './crumbsClicks.ts';
import { crumbsTargets, CRUMBS_PATH, type CrumbsTargets } from './crumbsPage.ts';
import { controlsBlocked, persistStateDifference, QUICKSORT_DATE, QUICKSORT_GOAL, savedHistoryDifference, type SeenPersistPage } from './persistChecks.ts';
import { readFollowerWrites, readLedger, readSignal, updateLedger } from './persistCustom.ts';
import { persistTriesError, pickedIndexOf, readPersistPage, type PersistBoxes, type PersistSpots } from './persistPage.ts';
import {
  AWAY_PERSIST,
  expectedPersistView,
  persistWatchArrival,
  persistWatchMove,
  persistWatchSaved,
  persistWatchTransition,
  type PersistWatch,
} from './persistWatch.ts';
import { runnerDifference, type PageScroll } from './reach.ts';
import { gutterPoint, pageScroll } from './reachPage.ts';
import { NO_RUN, runScrollTransition, runToShow, type RunScroll } from './runScroll.ts';
import { STILL, scrollTransition, type ScrollWatch } from './scrollWatch.ts';
import { STRIP_WIDTH } from './stripChecks.ts';
import type { Box } from './swapChecks.ts';

export type PersistModel = {
  path: string; arrival: string | null; loading: boolean; status: PersistWatch['status'];
  triesCount: number; values: number[]; pickedSlot: number | null;
  page: SeenPersistPage | null; spots: PersistSpots;
  move: string | null; activity: string | null; progress: string | null;
  activeRun: string | null; skipPending: string | null; pendingChannelResult: string | null;
  storageMove: string | null; storageDifference: string | null; followerWriteCount: number;
  stateDifference: string | null; triesWrong: string | null;
  thrownOff: string | null; blocked: boolean; phone: boolean;
  scroll: PageScroll; wheelFrom: { x: number; y: number };
  scrollAsk: string | null; scrollStuck: boolean;
  runScroll: string | null; runnerDifference: string | null;
  targets: CrumbsTargets; waitFor: 'crumb' | 'check' | 'scroll' | 'controls' | null; did: string[];
};

const MAX_TRIES = 3;
const MAX_WAIT_MS = 4000;
// Over controlsReachable's 4s, so a blocked control fails.
const BLOCKED_WAIT_MS = 5000;
const RUN_SCROLL_WAIT_MS = 2000;
const hit = (action: Action | null, box: Box | null | undefined): boolean => box != null && clickedBox(action, [box]) !== null;

function createPersistReader(): (state: State) => PersistModel {
  let watch: PersistWatch = AWAY_PERSIST;
  let arrivals = 0;
  let arrivedAt = 0;
  let lastSignalSeq = 0;
  let lastReplySeq = -1;
  let triesLeftBefore: number | null = null;
  let scrollWatch: ScrollWatch = STILL;
  let scrollAsk: string | null = null;
  let scrollAskSince = 0;
  let scrollCount = 0;
  let runScrollState: RunScroll = NO_RUN;
  let runScrollSince: number | null = null;
  let stateCheck = NO_CHECK;
  let blockedAt: number | null = null;
  let prevBoxes: PersistBoxes | null = null;
  let prevPicked: number | null = null;
  let prevReplySeq = -1;
  let prevScroll: PageScroll = { y: 0, max: 0, height: 800 };

  return (state: State): PersistModel => {
    const now = Date.now();
    const { document: doc, window: win } = state;
    const path = win.location.pathname;
    const scroll = pageScroll(win);
    const phone = win.innerWidth <= STRIP_WIDTH;
    const targets = crumbsTargets(doc, win);
    const did: string[] = [];

    const note = answerNoteOf(doc.cookie);
    const snap = readPersistPage(doc, win);
    const freshReply = note !== null && note.receivedAt >= win.performance.timeOrigin;
    const docKey = path === CRUMBS_PATH ? String(Math.round(win.performance.timeOrigin)) : null;
    const curArrival = persistWatchArrival(watch);

    if (docKey === null) {
      watch = persistWatchTransition(watch, { type: 'left' });
      runScrollState = NO_RUN;
      runScrollSince = null;
      triesLeftBefore = null;
    } else if (curArrival === null || !curArrival.startsWith(`${docKey}:`)) {
      arrivals += 1;
      watch = persistWatchTransition(watch, { type: 'arrived', arrival: `${docKey}:${arrivals}` });
      arrivedAt = now;
      lastSignalSeq = readSignal(win)?.seq ?? 0;
      lastReplySeq = -1;
      triesLeftBefore = null;
      scrollWatch = scrollTransition(STILL, { type: 'arrived', y: scroll.y });
      runScrollState = NO_RUN;
      runScrollSince = null;
    }
    const arrival = persistWatchArrival(watch);

    const lastAct = state.lastAction;
    let wheeled = false;
    if (lastAct !== null && typeof lastAct === 'object' && ('ScrollDown' in lastAct || 'ScrollUp' in lastAct)) {
      const way = 'ScrollDown' in lastAct ? 'down' : 'up';
      const room = way === 'down' ? prevScroll.max - prevScroll.y > 0.5 : prevScroll.y > 0.5;
      scrollCount += 1;
      scrollAsk = arrival && `${arrival}:${scrollCount}`;
      scrollAskSince = now;
      scrollWatch = scrollTransition(scrollWatch, { type: 'wheeled', way, room });
      if (room) {
        wheeled = true;
        runScrollState = runScrollTransition(runScrollState, { type: 'wheeled' });
        runScrollSince = null;
      }
    }
    scrollWatch = scrollTransition(scrollWatch, { type: 'seen', y: scroll.y, now });

    // Apply custom-action signals written by persistCustom.ts.
    const sig = readSignal(win);
    if (sig !== null && sig.seq > lastSignalSeq) {
      lastSignalSeq = sig.seq;
      if (sig.type === 'externalSync') {
        watch = persistWatchTransition(watch, { type: 'externalSync', tries: sig.tries, savedTries: sig.savedTries, values: sig.values });
        did.push(sig.tries.length >= MAX_TRIES ? 'persist:storageSyncOver' : 'persist:storageSyncMid');
      } else if (sig.type === 'followed') {
        watch = persistWatchTransition(watch, { type: 'followed', values: sig.values, score: sig.score, goal: sig.goal });
        did.push('persist:channelFollow');
      } else if (sig.type === 'channelResultSent') {
        watch = persistWatchTransition(watch, { type: 'channelResultSent' });
      } else if (sig.type === 'setStorageFailing') {
        watch = persistWatchTransition(watch, { type: 'setStorageFailing', failing: sig.failing });
      }
    }

    // Apply UI click transitions from the previous frame's boxes.
    let ranThisFrame = false;
    if (prevBoxes !== null && lastAct !== null) {
      if (watch.status === 'notice' && hit(lastAct, prevBoxes.tryAgain)) {
        const wasNotice = watch.notice;
        watch = persistWatchTransition(watch, { type: 'retrying' });
        lastReplySeq = prevReplySeq;
        did.push(wasNotice === 'unavailable' ? 'persist:retry404' : 'persist:retry503');
      } else if (watch.status === 'ready') {
        const slotIdx = clickedBox(lastAct, prevBoxes.slots);
        if (slotIdx !== null && prevPicked !== null && prevPicked !== slotIdx) {
          watch = persistWatchTransition(watch, { type: 'swap', a: prevPicked, b: slotIdx });
        } else if (hit(lastAct, prevBoxes.run)) {
          const outcome = triedOf('quicksort', watch.values);
          const score = outcome.kind === 'solved' ? outcome.score : 0;
          const expectSaved = !watch.storageFailing;
          watch = persistWatchTransition(watch, { type: 'run', score, goal: score >= QUICKSORT_GOAL, expectSaved });
          ranThisFrame = true;
          if (expectSaved && watch.status === 'running') {
            const nextTries = [...watch.tries, watch.pendingTry];
            updateLedger(win, {
              streakDays: nextTries.length >= MAX_TRIES ? watch.streakDays + 1 : watch.streakDays,
              tries: nextTries,
              savedTries: [...watch.savedTries],
              values: [...watch.values],
            });
          }
        }
      } else if (watch.status === 'running' && hit(lastAct, prevBoxes.skip)) {
        watch = persistWatchTransition(watch, { type: 'skip' });
      }
    }

    const newerReply = freshReply && (lastReplySeq < 0 || note.seq > lastReplySeq);
    if (watch.status === 'loading' && newerReply && snap.page !== null) {
      if (note.name === 'status-404') {
        watch = persistWatchTransition(watch, { type: 'shownNotice', notice: 'unavailable' });
        did.push('persist:notice404');
      } else if (note.name === 'status-503') {
        watch = persistWatchTransition(watch, { type: 'shownNotice', notice: 'unreachable' });
        did.push('persist:notice503');
      } else if (note.name === 'quicksort' && snap.page.kind === 'crumb') {
        const ledger = readLedger(win);
        watch = persistWatchTransition(watch, {
          type: 'shownCrumb',
          restoredTries: ledger.tries,
          restoredSaved: ledger.savedTries,
          streakDays: ledger.streakDays,
          values: ledger.values,
        });
        if (ledger.tries.length === 1) did.push('persist:restored1');
        if (ledger.tries.length === 2) did.push('persist:restored2');
      }
    }

    if ((watch.status === 'running' || watch.status === 'scoring') && snap.page?.kind === 'crumb') {
      if (snap.page.triesLeft === String(MAX_TRIES - (watch.tries.length + 1))) {
        const wasFailing = watch.storageFailing;
        const wasChannel = watch.channelResultSent;
        watch = persistWatchTransition(watch, { type: 'scored' });
        if (wasFailing) did.push('persist:quotaAlert');
        if (wasChannel) did.push('persist:channelResult');
        if (watch.status === 'over' && watch.streakDays >= 2) did.push('persist:streak2');
      } else if (watch.status === 'running' && !ranThisFrame && snap.toolbar?.label === 'Replay') {
        watch = persistWatchTransition(watch, { type: 'animationDone' });
      }
    }

    const expected = expectedPersistView(watch);
    const stateDifference = expected !== null ? persistStateDifference(expected, snap.page, win.innerWidth) : null;
    const inCrumb = watch.status === 'ready' || watch.status === 'running' || watch.status === 'scoring' || watch.status === 'over';
    const storageDifference = inCrumb ? savedHistoryDifference(snap.rawHistory, QUICKSORT_DATE, persistWatchSaved(watch)) : null;

    const tErr = persistTriesError(snap.page, triesLeftBefore);
    const triesWrong = tErr.error;
    triesLeftBefore = tErr.nextLeft;

    let runnerDiff: string | null = null;
    if (phone && snap.page?.kind === 'crumb') {
      const prevRunState = runScrollState;
      // Only local Run clicks invoke scrollIntoView (Play.tsx); followed runs never auto-scroll.
      const localRunId = watch.status === 'running' && watch.localRun ? watch.runId : null;
      runScrollState = runScrollTransition(runScrollState, { type: 'running', run: localRunId, from: prevScroll.y });
      if (prevRunState.status !== 'begun' && runScrollState.status === 'begun') runScrollSince = now;
      if (runToShow(runScrollState) !== null) {
        runnerDiff = runnerDifference(snap.runner, scroll);
        const resting = !wheeled && scrollWatch.status === 'still' && Math.abs(scroll.y - prevScroll.y) <= 0.5;
        runScrollState = runScrollTransition(runScrollState, { type: 'seen', y: scroll.y, shown: runnerDiff === null && resting });
        // Avoid waiting 2s for scroll movement when the runner is already visible and resting.
        if (runScrollState.status !== 'begun' || (runnerDiff === null && resting)) runScrollSince = null;
      } else {
        runScrollSince = null;
      }
    }

    const move = persistWatchMove(watch);
    const wasCheck = stateCheck;
    stateCheck = checkTransition(stateCheck, checkEvent(move, stateDifference !== null, now));
    did.push(...checkWords('state', wasCheck, stateCheck));

    const pickedSlot = snap.page?.kind === 'crumb' ? pickedIndexOf(doc) : null;
    prevBoxes = snap.boxes;
    prevPicked = pickedSlot;
    prevReplySeq = note?.seq ?? prevReplySeq;
    prevScroll = scroll;

    const loading = path === CRUMBS_PATH && watch.status === 'loading';
    const checkOpen = stateCheck.status === 'open' && now - stateCheck.since < MAX_WAIT_MS;
    const scrolling = (scrollWatch.status !== 'still' && now - scrollAskSince < RUN_SCROLL_WAIT_MS)
      || (runScrollState.status === 'begun' && runScrollSince !== null && now - runScrollSince < RUN_SCROLL_WAIT_MS);
    const { tryAgain, run, skip } = snap.spots;
    const leave = targets.goBack !== null || targets.home !== null;
    const blocked = controlsBlocked(watch.status, { leave, tryAgain: tryAgain !== null, run: run !== null, skip: skip !== null });
    blockedAt = blocked ? blockedAt ?? now : null;
    const waitFor = loading && now - arrivedAt < MAX_WAIT_MS ? 'crumb' : scrolling ? 'scroll' : checkOpen ? 'check'
      : blockedAt !== null && now - blockedAt < BLOCKED_WAIT_MS ? 'controls' : null;

    return {
      path,
      arrival,
      loading,
      status: watch.status,
      triesCount: 'tries' in watch ? watch.tries.length : 0,
      values: 'values' in watch ? [...watch.values] : [],
      pickedSlot,
      page: snap.page,
      spots: snap.spots,
      move,
      activity: watch.status === 'running' || watch.status === 'scoring'
        ? null
        : `${path}:${move ?? 'away'}:${pickedSlot ?? 'none'}`,
      progress: watch.status === 'running' ? `${watch.runId}:${snap.toolbar?.caption ?? ''}` : null,
      activeRun: watch.status === 'running' || watch.status === 'scoring' ? watch.runId : null,
      skipPending: watch.status === 'running' && watch.skipped ? watch.runId : null,
      pendingChannelResult: (watch.status === 'running' || watch.status === 'scoring') && watch.channelResultSent ? watch.runId : null,
      storageMove: inCrumb ? move : null,
      storageDifference,
      followerWriteCount: readFollowerWrites(win),
      stateDifference,
      triesWrong,
      // No scenario leaves the page, not even for the landing page.
      thrownOff: path === CRUMBS_PATH ? null : `left /crumbs to ${path}`,
      blocked,
      phone,
      scroll,
      wheelFrom: gutterPoint(doc, win),
      scrollAsk,
      scrollStuck: scrollWatch.status === 'asked',
      runScroll: phone ? runToShow(runScrollState) : null,
      runnerDifference: runnerDiff,
      targets,
      waitFor,
      did,
    };
  };
}

export const persistCell = extract(createPersistReader());
