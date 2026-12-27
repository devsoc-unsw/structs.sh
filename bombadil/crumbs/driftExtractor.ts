// Bombadil extractor for `linked-list-index-drift` (3c.1): drives the pure
// DriftWatch reducer from executed actions (independent expected queue, explicit
// ready/running/scoring/over lifecycle), checks OperationBuilder, live readouts,
// forward monotonicity, linked-list SVG geometry/fade, lower-wins ScoreCard &
// phone strip, bounded run/skip/scoring completion, and RunScroll on phone.
import { extract, type State } from '@antithesishq/bombadil/browser';
import { NO_CHECK, checkEvent, checkTransition, checkWords } from '../debugger/configProgress.ts';
import { isFadeStuck, watchFade, type FadeWatch } from '../visualiser/fadeChecks.ts';
import { answerNoteOf } from './crumbReplies.ts';
import { crumbsTargets, CRUMBS_PATH, HOME_PATH, type CrumbsTargets } from './crumbsPage.ts';
import {
  draftOpOf,
  driftDrawingDifference,
  driftEditorDifference,
  driftReadoutsDifference,
  driftScoreDifference,
  validateQueue,
  type DriftGameStatus,
} from './driftChecks.ts';
import { executedEventOf, focusedOf, isControlBlocked, triesErrorOf, type DriftFocus } from './driftEvents.ts';
import { readDriftPage, type SeenDriftPage } from './driftPage.ts';
import { DRIFT_GOAL, DRIFT_START, DRIFT_TARGET } from './driftPlan.ts';
import {
  AWAY_WATCH,
  driftWatchArrival,
  driftWatchExpectedList,
  driftWatchMove,
  driftWatchOps,
  driftWatchPhase,
  driftWatchSim,
  driftWatchSkipUnreachable,
  driftWatchStatus,
  driftWatchTransition,
  driftWatchTries,
  type DriftWatch,
} from './driftWatch.ts';
import { runnerDifference, type PageScroll } from './reach.ts';
import { gutterPoint, pageScroll } from './reachPage.ts';
import { NO_RUN, runScrollTransition, runToShow, type RunScroll } from './runScroll.ts';
import { STILL, scrollTransition, type ScrollWatch } from './scrollWatch.ts';
import { STRIP_WIDTH } from './stripChecks.ts';
import type { StageFade } from './templateDrawChecks.ts';
import { NO_LIVE_READOUTS, monotonicReadoutTransition, type LiveReadoutWatch } from './templateReadoutChecks.ts';

export type DriftModel = {
  path: string; arrival: string | null; loading: boolean; status: DriftGameStatus; triesCount: number;
  seen: SeenDriftPage | null; focused: DriftFocus; move: string | null; activity: string | null;
  progress: string | null; activeRun: string | null; skipPending: string | null; scoringRun: string | null;
  skipUnreachable: string | null;
  editorDifference: string | null; readoutDifference: string | null; readoutRegressed: string | null;
  drawingDifference: string | null; scoreDifference: string | null; triesWrong: string | null;
  thrownOff: string | null; alerts: string[]; blocked: boolean; phone: boolean; scroll: PageScroll;
  wheelFrom: { x: number; y: number }; scrollAsk: string | null; scrollStuck: boolean;
  runScroll: string | null; runnerDifference: string | null; targets: CrumbsTargets;
  waitFor: 'crumb' | 'check' | 'scroll' | null; did: string[];
};

const MAX_TRIES = 3;
const MAX_WAIT_MS = 4000;
const RUN_SCROLL_WAIT_MS = 2000;

function createDriftReader(): (state: State) => DriftModel {
  let watch: DriftWatch = AWAY_WATCH;
  let arrivals = 0;
  let arrivedAt = 0;
  let triesLeftBefore: number | null = null;
  let fadeWatch: FadeWatch = { status: 'still' };
  let liveWatch: LiveReadoutWatch = NO_LIVE_READOUTS;
  let scrollWatch: ScrollWatch = STILL;
  let scrollAsk: string | null = null;
  let scrollAskSince = 0;
  let scrollCount = 0;
  let runScrollState: RunScroll = NO_RUN;
  let runScrollSince: number | null = null;
  let checks = { editor: NO_CHECK, readout: NO_CHECK, draw: NO_CHECK, score: NO_CHECK };
  let prevSeen: SeenDriftPage | null = null;
  let prevFocused: DriftFocus = 'other';
  let prevScroll: PageScroll = { y: 0, max: 0, height: 800 };

  return (state: State): DriftModel => {
    const now = Date.now();
    const { document: doc, window: win } = state;
    const path = win.location.pathname;
    const scroll = pageScroll(win);
    const phone = win.innerWidth <= STRIP_WIDTH;
    const targets = crumbsTargets(doc, win);
    const did: string[] = [];

    const note = answerNoteOf(doc.cookie);
    const seen = readDriftPage(doc, win);
    const freshReply = note !== null && note.receivedAt >= win.performance.timeOrigin;
    const onDrift = path === CRUMBS_PATH && seen !== null && freshReply && note.name === 'index-drift';
    const docKey = path === CRUMBS_PATH ? String(Math.round(win.performance.timeOrigin)) : null;
    const curArrival = driftWatchArrival(watch);

    if (docKey === null) {
      watch = driftWatchTransition(watch, { type: 'left' });
      fadeWatch = { status: 'still' };
      liveWatch = monotonicReadoutTransition(liveWatch, { type: 'reset' }).state;
      runScrollState = NO_RUN;
      runScrollSince = null;
      triesLeftBefore = null;
    } else if (curArrival === null || !curArrival.startsWith(`${docKey}:`)) {
      arrivals += 1;
      watch = driftWatchTransition(watch, { type: 'arrived', arrival: `${docKey}:${arrivals}` });
      arrivedAt = now;
      triesLeftBefore = null;
      fadeWatch = { status: 'still' };
      liveWatch = monotonicReadoutTransition(liveWatch, { type: 'reset' }).state;
      scrollWatch = scrollTransition(STILL, { type: 'arrived', y: scroll.y });
      runScrollState = NO_RUN;
      runScrollSince = null;
    }
    const arrival = driftWatchArrival(watch);
    if (onDrift && watch.status === 'loading') watch = driftWatchTransition(watch, { type: 'shown' });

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

    let editorDifference: string | null = null;
    let readoutDifference: string | null = null;
    let readoutRegressed: string | null = null;
    let drawingDifference: string | null = null;
    let scoreDifference: string | null = null;
    let triesWrong: string | null = null;
    let runnerDiff: string | null = null;
    let drawSettling = false;

    if (onDrift && seen !== null) {
      const actEvent = executedEventOf(watch, lastAct, prevSeen, prevFocused);
      if (actEvent !== null) {
        watch = driftWatchTransition(watch, actEvent);
        if (actEvent.type === 'clear') did.push('drift:cleared');
        else if (actEvent.type === 'remove') did.push('drift:removed');
        else if (actEvent.type === 'run') did.push('drift:run');
        else if (actEvent.type === 'skip') did.push('drift:skipped');
      }

      if (watch.status === 'running' && actEvent?.type !== 'run') {
        watch = driftWatchTransition(watch, { type: 'observeRunning', skipReachable: seen.spots.skip !== null });
      }
      if (watch.status === 'running' || watch.status === 'scoring') {
        if (seen.triesLeft === String(MAX_TRIES - (watch.tries.length + 1))) {
          const sim = watch.sim;
          watch = driftWatchTransition(watch, { type: 'scored' });
          did.push(sim.tried.kind === 'missed' ? 'drift:missed' : sim.tried.goal ? 'drift:solvedGoal' : 'drift:solvedCostly');
          if (watch.status === 'over') did.push('drift:over');
        } else if (watch.status === 'running' && actEvent?.type !== 'run' && seen.toolbar?.label === 'Replay') {
          watch = driftWatchTransition(watch, { type: 'animationDone' });
        }
      }

      const ops = driftWatchOps(watch);
      if (validateQueue(DRIFT_START.length, ops).status === 'invalid') {
        did.push('drift:invalidQueue');
        if (draftOpOf(seen.editor.kind, seen.editor.valueInput, seen.editor.indexInput, 0).ok) {
          did.push('drift:invalidQueueValidDraft');
        }
      }
      if (seen.editor.hint.includes('Delete takes an index')) did.push('drift:invalidDraft');
      if (seen.editor.hint.includes('empty, so there is nothing to delete')) did.push('drift:emptyDelete');

      const status = driftWatchStatus(watch);
      const phase = driftWatchPhase(watch);
      const sim = driftWatchSim(watch);
      fadeWatch = watchFade(fadeWatch, seen.fade, now);
      const fade: StageFade = isFadeStuck(fadeWatch, now) ? 'stuck' : fadeWatch.status === 'fading' ? 'fading' : 'still';
      drawSettling = phase !== 'running' && fade === 'fading';

      editorDifference = driftEditorDifference(DRIFT_START, DRIFT_TARGET, ops, seen.editor, status);
      readoutDifference = driftReadoutsDifference(seen.readouts, phase, sim);
      const liveNums = seen.readouts.filter((r) => /^\d+$/.test(r.value)).map((r) => Number(r.value));
      const runKey = watch.status === 'running' || watch.status === 'scoring' ? watch.runId : `${arrival ?? 'away'}:idle`;
      const mono = monotonicReadoutTransition(liveWatch, {
        type: 'sample',
        runKey,
        playingForward: watch.status === 'running' && seen.toolbar?.label === 'Pause' && lastAct === 'Wait',
        values: liveNums,
      });
      liveWatch = mono.state;
      readoutRegressed = mono.regressed;

      drawingDifference = driftDrawingDifference(seen.list, fade, phase, driftWatchExpectedList(watch, DRIFT_START));
      scoreDifference = driftScoreDifference(DRIFT_GOAL, {
        status,
        tries: driftWatchTries(watch),
        liveCost: seen.readouts[0]?.value ?? '',
        chips: seen.chips,
        triesLeft: seen.triesLeft,
        scoreLabel: seen.scoreLabel,
        badge: seen.badge,
        miss: seen.miss,
        messages: seen.messages,
        sharePresent: seen.sharePresent,
        strip: seen.strip,
        viewportWidth: win.innerWidth,
      });

      const tErr = triesErrorOf(seen.chips, seen.triesLeft, triesLeftBefore);
      triesWrong = tErr.error;
      triesLeftBefore = tErr.nextLeft;

      if (phone) {
        const prevRunState = runScrollState;
        runScrollState = runScrollTransition(runScrollState, {
          type: 'running',
          run: watch.status === 'running' ? watch.runId : null,
          from: prevScroll.y,
        });
        if (prevRunState.status !== 'begun' && runScrollState.status === 'begun') runScrollSince = now;
        if (runToShow(runScrollState) !== null) {
          runnerDiff = runnerDifference(seen.runner, scroll);
          const resting = !wheeled && scrollWatch.status === 'still' && Math.abs(scroll.y - prevScroll.y) <= 0.5;
          runScrollState = runScrollTransition(runScrollState, { type: 'seen', y: scroll.y, shown: runnerDiff === null && resting });
          if (runScrollState.status !== 'begun') runScrollSince = null;
        } else {
          runScrollSince = null;
        }
      }
    }

    const move = driftWatchMove(watch);
    const was = checks;
    checks = {
      editor: checkTransition(checks.editor, checkEvent(move, editorDifference !== null, now)),
      readout: checkTransition(checks.readout, checkEvent(move, readoutDifference !== null, now)),
      draw: checkTransition(checks.draw, checkEvent(move, drawingDifference !== null, now)),
      score: checkTransition(checks.score, checkEvent(move, scoreDifference !== null, now)),
    };
    did.push(...checkWords('editor', was.editor, checks.editor), ...checkWords('readout', was.readout, checks.readout), ...checkWords('draw', was.draw, checks.draw), ...checkWords('score', was.score, checks.score));
    const focused = focusedOf(doc);
    prevSeen = seen;
    prevFocused = focused;
    prevScroll = scroll;

    const loading = path === CRUMBS_PATH && (!freshReply || (note.name === 'index-drift' && seen === null));
    const openAny = Object.values(checks).some((c) => c.status === 'open' && now - c.since < MAX_WAIT_MS);
    const scrolling = (scrollWatch.status !== 'still' && now - scrollAskSince < RUN_SCROLL_WAIT_MS)
      || (runScrollState.status === 'begun' && runScrollSince !== null && now - runScrollSince < RUN_SCROLL_WAIT_MS);
    const waitFor = loading && now - arrivedAt < MAX_WAIT_MS ? 'crumb' : scrolling ? 'scroll' : drawSettling || openAny ? 'check' : null;

    return {
      path,
      arrival,
      loading,
      status: driftWatchStatus(watch),
      triesCount: driftWatchTries(watch).length,
      seen,
      focused,
      move,
      activity: watch.status === 'running' || watch.status === 'scoring'
        ? null
        : `${path}:${move ?? 'away'}:${seen?.editor.valueInput ?? ''}:${seen?.editor.indexInput ?? ''}:${seen?.editor.kind ?? ''}`,
      progress: watch.status === 'running' && seen !== null ? `${watch.runId}:${seen.toolbar?.caption ?? ''}` : null,
      activeRun: watch.status === 'running' || watch.status === 'scoring' ? watch.runId : null,
      skipPending: watch.status === 'running' && watch.skipped ? watch.runId : null,
      scoringRun: watch.status === 'scoring' ? watch.runId : null,
      skipUnreachable: driftWatchSkipUnreachable(watch),
      editorDifference,
      readoutDifference,
      readoutRegressed,
      drawingDifference,
      scoreDifference,
      triesWrong,
      thrownOff: path !== CRUMBS_PATH && path !== HOME_PATH ? `left /crumbs to ${path}` : null,
      alerts: path === CRUMBS_PATH && seen ? seen.alerts : [],
      blocked: onDrift && seen !== null && ((targets.goBack === null && targets.home === null) || isControlBlocked(watch, seen)),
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

export const driftCell = extract(createDriftReader());
