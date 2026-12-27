// Reads /crumbs for running and scoring today's crumb (3a.3), shared by the
// running and ending extractors (runExtractor.ts, endExtractor.ts). Each state
// it reads the page (runPage.ts), turns what happened into events for the
// reducer (runEvents.ts, runWatch.ts) and compares the page with it
// (runChecks.ts). A document arriving on /crumbs is `arrived` and any other
// path `left`; the crumb is `shown` once the page shows slots and the answer
// cookie names a reply received since the document started, with the game
// `finishedOf` gives when it comes back over (3a.4). Its state lives in the
// reader's closure, so it resets on a reload as the page's does: the run's
// counts live in the generator (runActions.ts). A spec that drives the
// playback toolbar (3a.5, playExtractor.ts) gives it hooks (ToolbarHooks): it
// then adds the toolbar's events, checks the stages against the toolbar's
// watch and leaves the Speed menu to that spec. The keys spec (3a.7a) gives
// it each key's events (KeyHooks) in the same way. What only a phone shows
// (3a.8a: the page's scroll, the runner brought into view on Run, the score
// strip) is phoneReader.ts's. It registers no extractor.
import type { Action, State } from '@antithesishq/bombadil/browser';
import { NO_CHECK, checkEvent, checkTransition, checkWords, type Check } from '../debugger/configProgress.ts';
import type { ClickTarget } from '../visualiser/clickTarget.ts';
import { answerNoteOf } from './crumbReplies.ts';
import { HISTORY_KEY } from './crumbsCustom.ts';
import { historyOf, type History } from './crumbsNav.ts';
import { crumbsTargets, CRUMBS_PATH, HOME_PATH, type CrumbsTargets } from './crumbsPage.ts';
import { editorDifference, scoreDifference, stagesDifference, stepOf, type SeenRun } from './runChecks.ts';
import { eventsOf, exitActionOf, mayLoad, NO_CONTROLS, outcomeWords, speedClickOf, type Controls } from './runEvents.ts';
import type { PlaybackWatch } from './playbackWatch.ts';
import { exitTransition, NORMAL, speedDifference, speedTransition, STAYING, thrownOffBy, type ExitWatch, type SpeedWatch } from './runGuards.ts';
import { createPhoneReader, type PhoneModel } from './phoneReader.ts';
import { alertsOf, readRun, runSpots, type RunSpots } from './runPage.ts';
import { AWAY, copyOf, MOST_TRIES, runTransition, type Finished, type RunEvent, type RunWatch, type WatchCopy } from './runWatch.ts';
import { runLengthOf } from './naturalRuns.ts';
import { lockedSlots } from './swapWatch.ts';

/** Where the generator may click: slots (disabled ones too) by index, Run and Skip (disabled too), and the Speed menu. */
export type Clicks = { slots: (ClickTarget | null)[]; run: ClickTarget | null; skip: ClickTarget | null; speed: RunSpots['speed'] };

export type RunModel = History & PhoneModel & {
  path: string;
  watch: WatchCopy;
  /** The game the page shows; null off /crumbs or with no slots. */
  seen: SeenRun | null;
  /** This arrival on /crumbs (document and count); null while away. crumbShown is about it. */
  arrival: string | null;
  /** Changes with every slot click, Run, end of a try and arrival; null while away. The match checks are about it. */
  move: string | null;
  editorDifference: string | null;
  stagesDifference: string | null;
  scoreDifference: string | null;
  /** The Speed menu against its watch (runGuards.ts); null while no game is played. */
  speedDifference: string | null;
  /** Changes with everything that happens to the Speed menu, and every arrival. speedMatches is about it. */
  speedMove: string | null;
  /** How /crumbs was left, or loaded again, though nobody asked; else null. */
  thrownOff: string | null;
  alerts: string[];
  /** Changes with whatever happens but during a run (progress has that). gameGoesOn is about it. */
  activity: string | null;
  /** The step caption as numbers, or null. */
  step: { step: number; of: number } | null;
  /** While running: the run and what its caption says, so it changes as the run moves; else null. runMovesOn is about it. */
  progress: string | null;
  /** Since when `progress` has stayed the same (Date.now()). */
  progressSince: number;
  /** While a run plays at 5×: which run; else null, and for upset, which takes about 40s or more even so. fastRunEnds is about it. */
  fastRun: string | null;
  /** Why the tries are wrong (more than three, Tries left out of range or gone up in this game), or null. */
  triesWrong: string | null;
  /** localStorage holds saved tries, so the next load would not be a fresh game. */
  saved: boolean;
  targets: CrumbsTargets;
  clicks: Clicks;
  /** A control the player needs cannot be clicked: see controlsReachable. */
  blocked: boolean;
  /** The generator only waits: for the page to stop scrolling and show the runner after Run, for the crumb, the page, the score (and strip) or the Speed menu to match, or blocked controls. */
  waitFor: 'scroll' | 'crumb' | 'page' | 'score' | 'speed' | 'controls' | null;
  did: string[];
};

/** What a spec that drives the playback toolbar adds to the reader; without them it reads as 3a.3 and 3a.4 do. */
export type ToolbarHooks = {
  /** Events for the run watch this state, before the page's own: the toolbar ending a try. */
  events: () => RunEvent[];
  /** The toolbar's watch: the stages are checked against it once a try ended. */
  playback: () => PlaybackWatch;
  /** The toolbar control or Speed menu part the last action clicked in the state before, by name, or null: a click in the game, never a way out. */
  controlOf: (action: Action | null) => string | null;
};

/** What the keys specs add: the run watch's events of the key pressed this state, before the page's own; and whether that key asked to leave /crumbs (3a.7d). */
export type KeyHooks = { events: () => RunEvent[]; leaves?: () => boolean };

/** The generator waits for a check at most this long; the properties give up sooner. */
const MAX_WAIT_MS = 6000;
/** How long an open Speed list may cover the game before it counts as blocking it. */
const MENU_GRACE_MS = 2000;

/**
 * A reader of the run watch, what /crumbs shows against it, and what the
 * generator may do. `finishedOf` gives the game a reply's crumb comes back
 * with when it was finished, else null; none by default.
 */
export function createRunReader(finishedOf: (reply: string) => Finished | null = () => null, toolbar: ToolbarHooks | null = null,
  keys: KeyHooks | null = null): (state: State) => RunModel {
  let watch: RunWatch = AWAY;
  let arrivals = 0;
  let moves = 0;
  let runs = 0;
  let pageCheck: Check = NO_CHECK;
  let scoreCheck: Check = NO_CHECK;
  let speedCheck: Check = NO_CHECK;
  let speed: SpeedWatch = NORMAL;
  let speedMoves = 0;
  let exit: ExitWatch = STAYING;
  /** Whether this document gave a state yet. */
  let started = false;
  let arrivedAt: number | null = null;
  let blockedAt: number | null = null;
  let menuOpenSince: number | null = null;
  let progress: { subject: string | null; since: number } = { subject: null, since: 0 };
  let triesLeftBefore: { arrival: string; left: number } | null = null;
  let before: Controls = NO_CONTROLS;
  const readPhone = createPhoneReader();

  function savedTries(win: Window): boolean {
    try {
      return win.localStorage.getItem(HISTORY_KEY) !== null;
    } catch {
      return false;
    }
  }

  /** Why the tries are wrong, or null; remembers Tries left for the next state of this arrival. */
  function triesWrong(seen: SeenRun | null, arrival: string | null): string | null {
    if (seen === null || arrival === null) return null;
    const held = seen.chips.filter((chip) => chip !== '–').length;
    if (held > MOST_TRIES) return `${held} chips hold a try`;
    if (!/^[0-3]$/.test(seen.triesLeft)) return `Tries left is ${JSON.stringify(seen.triesLeft)}`;
    const left = Number(seen.triesLeft);
    const was = triesLeftBefore?.arrival === arrival ? triesLeftBefore.left : null;
    triesLeftBefore = { arrival, left };
    return was !== null && left > was ? `Tries left went up from ${was} to ${left}` : null;
  }

  /** Whether a control the player needs cannot be clicked: on /, a landing link; in a game, Go back or the home link, and the game's own. */
  function isBlocked(path: string, targets: CrumbsTargets, spots: RunSpots): boolean {
    if (path === HOME_PATH) return targets.links.length === 0;
    if (path !== CRUMBS_PATH || (watch.status !== 'ready' && watch.status !== 'running' && watch.status !== 'over')) return false;
    if (targets.goBack === null && targets.home === null) return true;
    switch (watch.status) {
      case 'ready': {
        const locked = lockedSlots(watch.board.reply);
        return watch.board.values.some((_, i) => !locked.includes(i) && spots.slots.at(i)?.clickable !== true) || spots.run?.clickable !== true
          || (spots.speed?.target ?? null) === null;
      }
      case 'running':
        return spots.skip?.clickable !== true;
      case 'over':
        return false;
      default:
        return watch satisfies never;
    }
  }

  function nextModel(state: State): RunModel {
    const now = Date.now();
    const doc = state.document;
    const win = state.window;
    const startedAt = win.performance.timeOrigin;
    const path = win.location.pathname;
    const did: string[] = [];
    const seen = readRun(doc, win);
    const note = answerNoteOf(doc.cookie);
    const shownReply = seen !== null && note !== null && note.receivedAt >= startedAt ? note.name : null;

    const control = toolbar?.controlOf(state.lastAction) ?? null;
    const asked = keys?.leaves?.() === true ? { type: 'wayOut' as const } : exitActionOf(state.lastAction, before);
    const leaving = control !== null ? { type: 'game' as const, control } : asked;
    exit = exitTransition(exit, leaving);
    let thrownOff = started || mayLoad(state.lastAction) ? null : 'the page loaded again though nobody asked';
    started = true;
    const speedWas = speed;
    // With the toolbar's hooks the Speed menu is the toolbar spec's.
    const speedClick = toolbar === null ? speedClickOf(state.lastAction, before) : null;
    if (speedClick !== null) speed = speedTransition(speed, speedClick);

    // A click the toolbar took (a Speed option over a slot, say) is no click on the game.
    const gameAction = control === null ? state.lastAction : null;
    const sight = { onCrumbs: path === CRUMBS_PATH, action: gameAction, shownReply, caption: seen?.caption ?? null };
    for (const seenEvent of [...(toolbar?.events() ?? []), ...(keys?.events() ?? []), ...eventsOf(watch, sight, before, did)]) {
      const event = seenEvent.type === 'shown' ? { ...seenEvent, finished: finishedOf(seenEvent.reply) } : seenEvent;
      const was = watch;
      watch = runTransition(watch, event);
      did.push(...outcomeWords(was, watch, event));
      if (event.type === 'left') thrownOff = thrownOffBy(exit, leaving);
      if (event.type === 'arrived') {
        exit = STAYING;
        speed = speedTransition(speed, event);
        arrivals += 1;
        arrivedAt = now;
      }
      if (event.type === 'ran' && watch !== was) {
        runs += 1;
      }
      // Every change is a move but leaving (no subject then) and a run seen to begin.
      const begins = event.type === 'stepped' && watch.status === 'running';
      if (watch !== was && event.type !== 'left' && !begins) moves += 1;
    }
    if (shownReply !== null && did.some((word) => word.startsWith('reply:')) && savedTries(win)) did.push('shownWithSaved');

    const here = watch.status === 'away' ? null : `${Math.round(startedAt)}:${arrivals}`;
    const move = here && `${here}:${moves}`;
    const differences = {
      editorDifference: editorDifference(watch, seen),
      stagesDifference: stagesDifference(watch, seen, toolbar?.playback()),
      scoreDifference: scoreDifference(watch, seen),
    };
    const [openPage, openScore] = [pageCheck, scoreCheck];
    pageCheck = checkTransition(pageCheck, checkEvent(move, differences.editorDifference !== null || differences.stagesDifference !== null, now));
    scoreCheck = checkTransition(scoreCheck, checkEvent(move, differences.scoreDifference !== null, now));
    did.push(...checkWords('page', openPage, pageCheck), ...checkWords('score', openScore, scoreCheck));

    const subject = watch.status === 'running' && here !== null ? `${here}:${runs}:${seen?.caption ?? ''}` : null;
    if (subject !== progress.subject) progress = { subject, since: now };

    const run = watch.status === 'running' && here !== null ? `${here}:${runs}` : null;
    const phone = readPhone(state, { watch, seen, move, run, before, toolbar: control }, did);
    const spots = runSpots(doc, win);
    if (spots.speed?.open && toolbar === null) speed = speedTransition(speed, { type: 'seenOpen' });
    if (speed !== speedWas) speedMoves += 1;
    const speedMove = here && `${here}:${speedMoves}`;
    const inGame = watch.status !== 'away' && watch.status !== 'loading';
    const seenSpeed = spots.speed && { label: spots.speed.label, open: spots.speed.open, fastest: spots.speed.fastest?.target != null };
    const speedWrong = inGame && toolbar === null ? speedDifference(speed, seenSpeed) : null;
    const openSpeed = speedCheck;
    speedCheck = checkTransition(speedCheck, checkEvent(speedMove, speedWrong !== null, now));
    before = {
      slots: spots.slots.map((spot) => ({ box: spot.box, enabled: spot.enabled })),
      run: spots.run && { box: spots.run.box, enabled: spots.run.enabled },
      skip: spots.skip && { box: spots.skip.box, enabled: spots.skip.enabled },
      share: spots.share?.box ?? null,
      speed: spots.speed?.box ?? null,
      fastest: spots.speed?.fastest?.box ?? null,
    };
    if (speed !== speedWas) did.push(`speed:${speed.status}`);
    did.push(...checkWords('speed', openSpeed, speedCheck));
    menuOpenSince = spots.speed?.open ? menuOpenSince ?? now : null;

    const targets = crumbsTargets(doc, win);
    const covered = menuOpenSince !== null && now - menuOpenSince < MENU_GRACE_MS;
    const blocked = !covered && isBlocked(path, targets, spots);
    blockedAt = blocked ? blockedAt ?? now : null;

    const waiting = (since: number | null) => since !== null && now - since < MAX_WAIT_MS;
    const waitFor = waiting(phone.scrollSince) ? 'scroll'
      : watch.status === 'loading' && waiting(arrivedAt) ? 'crumb'
        : pageCheck.status === 'open' && waiting(pageCheck.since) ? 'page'
          : (scoreCheck.status === 'open' && waiting(scoreCheck.since)) || waiting(phone.stripSince) ? 'score'
            : speedCheck.status === 'open' && waiting(speedCheck.since) ? 'speed'
              : waiting(blockedAt) ? 'controls'
                : null;
    return {
      path,
      watch: copyOf(watch),
      seen,
      arrival: here,
      move,
      ...differences,
      speedDifference: speedWrong,
      speedMove,
      thrownOff,
      alerts: path === CRUMBS_PATH ? alertsOf(doc, win) : [],
      activity: watch.status === 'running' ? null : `${path}:${move ?? 'away'}:${speedMoves}`,
      step: seen === null ? null : stepOf(seen.caption),
      progress: progress.subject,
      progressSince: progress.since,
      fastRun: run !== null && watch.status === 'running' && speed.status === 'fast' && runLengthOf(watch.board.reply) !== 'long' ? run : null,
      triesWrong: triesWrong(seen, here),
      saved: savedTries(win),
      targets,
      clicks: { slots: spots.slots.map((spot) => spot.target), run: spots.run?.target ?? null, skip: spots.skip?.target ?? null, speed: spots.speed },
      blocked,
      ...historyOf(state),
      ...phone.model,
      waitFor,
      did,
    };
  }

  return nextModel;
}
