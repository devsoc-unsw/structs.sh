// Reads /crumbs for playing back a run of today's crumb (3a.5): the run
// model (runReader.ts, with the toolbar's hooks) and the playback toolbar.
// Each state it tells a click or drag on the toolbar or the Speed menu by
// where it landed in the state before (playEvents.ts), only when that part
// was on there; then the toolbar's watch (playbackWatch.ts) takes the action
// and what the toolbar shows. Run loads a run, a swap or an arrival clears
// it, the game's Skip ends it. The toolbar's Skip to the end while a try runs
// ends the try (as Skip does), and so does any landing at the end by an
// action. Once landed on a step's start, the end or a slider place, and
// settled, the view of the place is remembered (placeMemory.ts); while a run
// plays, samples of the slider measure each speed (speedRates.ts); the Speed
// menu has its own watch (speedChoice.ts). The toolbar keys spec (3a.7b)
// gives it hooks (PlayKeyHooks): a key's action on the toolbar or the slider
// then stands for the click, the keys' run events go to the run reader, and
// the Speed menu is left to that spec. It registers no extractor: the cell is
// playExtractor.ts's.
import type { State } from '@antithesishq/bombadil/browser';
import { NO_CHECK, checkEvent, checkTransition, checkWords, type Check } from '../debugger/configProgress.ts';
import { CRUMBS_PATH } from './crumbsPage.ts';
import { keyRunWords, playbackActionOf, toolbarClickOf, type Before, type ToolbarClick } from './playEvents.ts';
import { pairWord, useWords, type Phase } from './playMoves.ts';
import { NO_SPOTS, readChoice, readToolbar, toolbarSpots, type ToolbarSpots } from './playPage.ts';
import { IDLE, NAMES, leftInPlace, playbackDifference, playbackTransition, type Landing, type PlaybackEvent, type PlaybackWatch, type SeenPlayback, type Stages } from './playbackWatch.ts';
import { settleTransition, NOT_SETTLING, type Settling } from './placeSettle.ts';
import { toolbarUsable } from './playReach.ts';
import { LOST, movedOf, trailTransition, type Trail } from './playTrail.ts';
import { createRunReader, type KeyHooks, type RunModel } from './runReader.ts';
import type { RunEvent } from './runWatch.ts';
import { NO_RATES, ratesDifference, ratesTransition, type Clocks, type Rates, type Sample } from './speedRates.ts';
import { CLOSED, choiceDifference, choiceTransition, type ChoiceEvent, type ChoiceWatch } from './speedChoice.ts';
import { arrayCrumbOf } from './swapWatch.ts';

export type PlayModel = Omit<RunModel, 'waitFor'> & {
  playback: PlaybackWatch;
  toolbar: SeenPlayback | null;
  /** The crumb's stages: two jump on Next step, one plays to it. Null with no game. */
  stages: Stages | null;
  toolbarDifference: string | null;
  /** Changes with every toolbar action, Run, swap, end of a try and arrival; null while away. toolbarMatches is about it. */
  toolbarMove: string | null;
  /** How long the toolbar may take to land the last action, in seconds. */
  toolbarLimit: number;
  /** Why a paused or complete toolbar or its stages moved with no action, or null. */
  pausedMoved: string | null;
  /** While playing: the run and the slider, so it changes as playback moves on; else null. */
  playingAt: string | null;
  placeDifference: string | null;
  ratesDifference: string | null;
  choice: ChoiceWatch;
  spots: ToolbarSpots;
  /** The slider places of this run kept so far, to go back to. */
  slidesKept: number[];
  /** While playing: about how many seconds are left to the end, by the slider's pace of late; null when not known. */
  secondsToEnd: number | null;
  /** Previous step seemed to do nothing: used once more it must go to an earlier step. */
  backAgain: boolean;
  waitFor: RunModel['waitFor'] | 'toolbar' | 'speed' | 'place';
};

/** How long a check may stay open before the generator moves on anyway, over its property's limit. */
const OVER_LIMIT_MS = 1000;
const SPEED_LIMIT_S = 2;
const MENU_GRACE_MS = 2000;
const MAX_WAIT_MS = 6000;

/** How many stages a reply's crumb plays on. */
export const stagesOf = (reply: string): Stages => {
  const { template } = arrayCrumbOf(reply);
  return template === 'insertion-beats-merge' || template === 'upset-bst-beats-avl' ? 'two' : 'one';
};
const phaseOf = (status: RunModel['watch']['status']): Phase => (status === 'ready' ? 'replay' : status === 'over' ? 'over' : 'try');
const speedOf = (label: string | undefined): number => parseFloat(label ?? '');
/** Seconds an action may take to land: Next with one stage plays to the next step (up to about 7s at 1×), Run may wait for the wasm. */
export const limitOf = (next: boolean, loaded: boolean, stages: Stages | null, speed: number): number =>
  next && stages === 'one' ? Math.min(11, 2 + 7 / (speed > 0 ? speed : 1)) : loaded ? 2 : 1;

/** How a try ended this state: the game's Skip, Skip to the end, a slider place at the end, Next, or playing to it. */
function endingWay(runWords: readonly string[], words: readonly string[], click: ToolbarClick | null): string {
  if (runWords.includes('skip')) return 'gameSkip';
  if (click?.kind === 'button' && click.name === 'end') return 'toolbarEnd';
  if (words.includes('landed:a slider click>complete')) return 'slider';
  if (words.includes('landed:Next step>complete')) return 'next';
  return words.includes('playedToEnd') || words.includes('landed:Play>complete') ? 'play' : 'other';
}

/** What the toolbar keys spec adds: optional toolbar key reader plus the keys' run events. */
export type PlayKeyHooks = KeyHooks & { toolbar?: () => ToolbarClick | null };

/** A reader of the play model; with `keys`, by keys instead of the mouse. */
export function createPlayReader(keys: PlayKeyHooks | null = null): (state: State) => PlayModel {
  let playback: PlaybackWatch = IDLE;
  let choice: ChoiceWatch = CLOSED;
  let rates: Rates = NO_RATES;
  let clocks: Clocks | null = null;
  let trail: Trail = LOST;
  let settling: Settling = NOT_SETTLING;
  let before: Before = { spots: NO_SPOTS, slider: null, on: null };
  let pending: RunEvent[] = [];
  let checks: { toolbar: Check; speed: Check } = { toolbar: NO_CHECK, speed: NO_CHECK };
  let counts = { toolbar: 0, speed: 0, loads: 0 };
  let arrival: string | null = null;
  let reply: string | null = null;
  let limit = 1;
  let blockedAt: number | null = null;
  let menuOpenSince: number | null = null;
  let measured = { run: '', speeds: [] as number[] };
  /** The landing the toolbar last came to rest from. */
  let lastLanding: Landing | null = null;
  /** The last toolbar action taken, and the run watch's status in the state before. */
  let lastActed: string | null = null;
  let tryStatus: RunModel['watch']['status'] = 'away';
  let watchBefore: RunModel['watch'] = { status: 'away' };
  const read = createRunReader(() => null, {
    events: () => pending,
    playback: () => playback,
    controlOf: (action) => {
      const click = toolbarClickOf(action, before);
      return click === null ? null : click.kind === 'button' ? click.name : click.kind;
    },
  }, keys);

  return (state: State): PlayModel => {
    const now = Date.now();
    const doc = state.document;
    const onCrumbs = state.window.location.pathname === CRUMBS_PATH;
    const toolbar = onCrumbs ? readToolbar(doc) : null;
    const did: string[] = [];
    const stages = reply === null ? null : stagesOf(reply);
    const step = (event: PlaybackEvent): void => {
      const was = playback;
      playback = playbackTransition(playback, event);
      if (was.status === 'landing' && playback.status !== 'landing' && playback.status !== 'idle') {
        did.push(`landed:${was.landing.action}>${playback.status}`);
        lastLanding = was.landing;
      }
      if (was.status === 'landing' && playback.status === 'complete') pending.push({ type: 'skipped' });
      if (was.status === 'playing' && playback.status === 'complete') did.push('playedToEnd');
    };

    // The click of this state on the toolbar or the Speed menu of the state before.
    pending = [];
    const click = keys?.toolbar ? keys.toolbar() : toolbarClickOf(state.lastAction, before);
    const choiceWas = choice;
    const choose = (event: ChoiceEvent): void => {
      choice = choiceTransition(choice, event);
    };
    if (click?.kind === 'menu') choose({ type: 'clickedMenu' });
    if (click?.kind === 'option') {
      choose({ type: 'chose', speed: click.label });
      did.push(`speed:${click.label}`);
      if (stages !== null && playback.status !== 'idle' && playback.status !== 'landing') did.push(...useWords('speed', playback.status, stages, phaseOf(tryStatus), true));
    }
    const action = click === null ? null : playbackActionOf(click);
    const statusWas = playback.status;
    // Next step while one before it lands: it jumps to that one's end first.
    const quick = action?.type === 'next' && playback.status === 'landing' && playback.landing.action === NAMES.next;
    if (click !== null && (click.kind === 'button' || click.kind === 'slide')) {
      const from = playback.status === 'landing' ? 'landing' : playback.status;
      did.push(action === null || stages === null ? `dead:${click.kind === 'button' ? click.name : 'slider'}` : `tb:${click.kind === 'button' ? click.name : click.how}:${from}`);
    }
    if (action !== null && stages !== null && playback.status !== 'idle') {
      if (action.type === 'end') pending.push({ type: 'skipped' });
      if (lastActed === 'next' && (action.type === 'next' || action.type === 'back')) did.push(pairWord(action.type === 'next' ? 'nextTwice' : 'backAfterNext', stages));
      if (quick && stages === 'one') did.push('one:nextQuick');
      if (tryStatus === 'ready' || tryStatus === 'over') did.push(`replay:${tryStatus}`);
      const control = click?.kind === 'button' ? click.name : click?.kind === 'slide' ? click.how : null;
      if (control !== null && playback.status !== 'landing') did.push(...useWords(control, playback.status, stages, phaseOf(tryStatus), playback.status !== 'paused' || playback.exact));
      lastActed = action.type;
      step({ type: 'acted', action, stages });
      counts = { ...counts, toolbar: counts.toolbar + 1 };
      limit = limitOf(action.type === 'next', false, stages, speedOf(toolbar?.speed));
    }
    if (toolbar !== null) step({ type: 'seen', seen: toolbar });

    const read0 = read(state);
    // A key's Run, Skip or swap brings the words a click would (3a.7b).
    const run = keys === null ? read0 : { ...read0, did: [...read0.did, ...keyRunWords(watchBefore, read0.watch, keys.events())] };
    const { watch } = run;
    watchBefore = watch;
    // A new arrival, leaving, a swap or Run: the stages hold no run, or a new one; the game's Skip ends it.
    if (run.arrival !== arrival || !onCrumbs) {
      arrival = run.arrival;
      lastActed = null;
      step({ type: 'cleared' });
      choose({ type: 'arrived' });
    }
    if (run.did.includes('swap') && playback.status !== 'idle') {
      did.push('swapAfterReplay');
      step({ type: 'cleared' });
    }
    if (run.did.includes('run')) {
      if (playback.status === 'playing') did.push('runWhilePlaying');
      step({ type: 'loaded' });
      counts = { ...counts, loads: counts.loads + 1 };
      limit = limitOf(false, true, stages, 1);
    }
    if (run.did.includes('skip') && stages !== null) {
      step({ type: 'acted', action: { type: 'end' }, stages });
      limit = 1;
    }
    if (toolbar !== null) step({ type: 'seen', seen: toolbar });
    if (run.did.some((word) => word.startsWith('endedBy'))) did.push(`endBy:${endingWay(run.did, did, click)}`);
    if (run.did.includes('run') || run.did.includes('swap')) lastActed = null;
    tryStatus = watch.status;
    reply = watch.status === 'away' || watch.status === 'loading' ? null : watch.board.reply;
    const inGame = run.seen !== null && reply !== null;
    const runKey = run.arrival && `${run.arrival}:${counts.loads}`;

    // The toolbar against its watch.
    const toolbarDifference = inGame ? playbackDifference(playback, toolbar) : null;
    const toolbarMove = run.move && `${run.move}:${counts.toolbar}`;
    const wasChecks = checks;
    checks = { ...checks, toolbar: checkTransition(checks.toolbar, checkEvent(toolbarMove, toolbarDifference !== null, now)) };

    // The place shown, once settled, against the views kept.
    const view = run.seen && { caption: run.seen.caption, drawings: run.seen.drawings, readouts: run.seen.readouts };
    const settled = settleTransition(settling, { watch: playback, landing: lastLanding, run: runKey ?? '', view, now, acted: action !== null });
    settling = settled.settling;
    did.push(...settled.words);

    // The speed of each stretch of playing.
    const ratesWas = rates;
    const speed = speedOf(toolbar?.speed);
    const looked: Clocks = { at: now, frame: Number(doc.timeline.currentTime ?? now) };
    const sample: Sample | null = toolbar?.slider == null || !Number.isFinite(speed) || runKey === null || playback.status === 'idle'
      ? null : { ...looked, speed, slider: toolbar.slider, before: clocks ?? looked };
    clocks = looked;
    const sampling = playback.status === 'playing' && state.lastAction === 'Wait';
    rates = ratesTransition(rates, sampling && sample !== null ? { type: 'playing', run: runKey ?? '', ...sample } : { type: 'broken' });
    // Where only playing moves the place on, it cannot be past the run's pace.
    const moved = movedOf({ action, was: statusWas, ran: run.did.includes('run'), cleared: run.did.includes('skip') || run.did.includes('swap'), watch: playback, stages });
    const followed = trailTransition(trail, { run: runKey ?? '', sample, watch: playback.status, moved });
    trail = followed.trail;
    if (followed.passed !== null) rates = ratesTransition(rates, { type: 'passed', run: runKey ?? '', ...followed.passed });
    if (rates.perUnit.length > ratesWas.perUnit.length && ratesWas.stretch !== null) {
      const measuredAt = ratesWas.stretch.from.speed;
      measured = { run: rates.run, speeds: [...(measured.run === rates.run ? measured.speeds : []), measuredAt] };
      did.push(`stretch:${measuredAt}`);
      if (Math.max(...measured.speeds) >= 2 * Math.min(...measured.speeds) && measured.speeds.length === 2) did.push('speedsCompared');
    }

    const { stretch } = rates;
    const stretchMs = stretch === null ? 0 : stretch.last.at - stretch.from.at;
    const pace = stretch !== null && stretchMs >= 200 ? (stretch.last.slider - stretch.from.slider) / (stretchMs / 1000) : 0;
    const secondsToEnd = sampling && pace > 0 && sample !== null ? (100 - sample.slider) / pace : null;

    // The Speed menu against its watch.
    const seenChoice = onCrumbs ? readChoice(doc, state.window) : null;
    if (seenChoice?.open) choose({ type: 'seenOpen' });
    if (choice !== choiceWas) counts = { ...counts, speed: counts.speed + 1 };
    const speedMove = run.arrival && `${run.arrival}:${counts.speed}`;
    const speedDifference = inGame && keys?.toolbar === undefined ? choiceDifference(choice, seenChoice) : null;
    checks = { ...checks, speed: checkTransition(checks.speed, checkEvent(speedMove, speedDifference !== null, now)) };
    did.push(...checkWords('toolbar', wasChecks.toolbar, checks.toolbar), ...checkWords('speed', wasChecks.speed, checks.speed));
    menuOpenSince = seenChoice?.open ? menuOpenSince ?? now : null;

    // While a run is loaded, the toolbar can be used.
    const spots = onCrumbs ? toolbarSpots(doc, state.window) : NO_SPOTS;
    const covered = menuOpenSince !== null && now - menuOpenSince < MENU_GRACE_MS;
    const loaded = inGame && playback.status !== 'idle' && toolbar !== null && toolbarDifference === null;
    const toolbarBlocked = loaded && !covered && !toolbarUsable(spots, seenChoice?.open === true);
    blockedAt = toolbarBlocked ? blockedAt ?? now : null;
    before = { spots, slider: toolbar?.slider ?? null, on: toolbar === null ? null : toolbar.on };

    const waiting = (check: Check, ms: number) => check.status === 'open' && now - check.since < ms;
    const waitFor = run.waitFor ?? (waiting(checks.toolbar, limit * 1000 + OVER_LIMIT_MS) ? 'toolbar'
      : waiting(checks.speed, SPEED_LIMIT_S * 1000 + OVER_LIMIT_MS) ? 'speed'
        : blockedAt !== null && now - blockedAt < MAX_WAIT_MS ? 'controls'
          : settling.status === 'settling' && now - settling.since < 1500 ? 'place'
            : null);
    const resting = playback.status === 'paused' || playback.status === 'complete';
    // While playing or landing, playingMovesOn and toolbarMatches look after it.
    const moving = playback.status === 'playing' || playback.status === 'landing';
    return {
      ...run,
      did: [...run.did, ...did],
      speedDifference,
      speedMove,
      blocked: run.blocked || toolbarBlocked,
      activity: moving ? null : `${run.activity ?? run.move}:${counts.toolbar}:${counts.speed}`,
      playback,
      toolbar,
      stages: inGame && reply !== null ? stagesOf(reply) : null,
      toolbarDifference,
      toolbarMove,
      toolbarLimit: limit,
      pausedMoved: resting ? toolbarDifference ?? settled.moved : null,
      playingAt: playback.status === 'playing' && runKey !== null ? `${runKey}:${playback.place?.slider ?? 'none'}` : null,
      placeDifference: settled.difference,
      ratesDifference: ratesDifference(rates),
      choice,
      spots,
      slidesKept: settling.slides.run === runKey ? Object.keys(settling.slides.views).map((key) => Number(key) / 10) : [],
      secondsToEnd,
      backAgain: playback.status === 'paused' && lastLanding !== null && leftInPlace(lastLanding, playback.place),
      waitFor,
    };
  };
}
