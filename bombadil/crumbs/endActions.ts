// Guided Bombadil actions for the ending spec (3a.4). It sets a day
// (endPlan.ts, dayOptions: mostly the first one still to finish, but first
// one after a gap; now and then another, a finished one, the undated crumb,
// or forgetting the days) and asks for it by Reload or by leaving and coming back (a
// landing link, Back or Forward, the way back over seen least weighing
// more). A fresh game it plays quickly, a stand-in for the clipboard placed
// first, so a page that copies by itself is seen: before each try 0 to 2 swaps steered
// toward the outcome its plan wants (runPlan.ts, steer), Run, then Skip at
// once or after a step; the third run is skipped only after a step or two
// and 3s, so a streak that changes at Run is seen. Once over it shares at
// least once, then does 1 to 4 extras: another stand-in, Share, Share twice
// in a row, Reload, leaving and coming back, a click on a frozen slot or the
// disabled Run. After the first Copied! and the first failure of a run it does
// nothing for 5s, so what goes away by itself is seen. It clicks Share only while the model says a stand-in is in
// place (endCustom.ts), so the real clipboard is never used, and it never
// leaves a game before it is over. While a check is open or a control is
// blocked (endExtractor.ts, waitFor) it only waits; it waits up to 12s for a
// run that stops moving, so runMovesOn fails first. It never touches the
// Speed menu, the rest of the playback toolbar, About or the theme, and
// presses no keys. On a phone (3a.8b) a click off screen is reached by
// scrolling the page first (reachActions.ts).
import { actions, type ActionTemplate } from '@antithesishq/bombadil/browser';
import type { ActionGenerator } from '@antithesishq/bombadil';
import type { ClickTarget } from '../visualiser/clickTarget.ts';
import { pickOne, pickWeighted, tally } from './crumbsChoice.ts';
import { chooseReply } from './crumbsCustom.ts';
import { backToCrumbs, click, leaving } from './crumbsNav.ts';
import { CRUMBS_PATH, HOME_PATH } from './crumbsPage.ts';
import { forgetDays, placeClipboard } from './endCustom.ts';
import { endCell, type EndModel } from './endExtractor.ts';
import {
  DAYS, EXTRA_COUNTS, dayOptions, extraOptions, isDated, modeOptions, owedMode, owesRest, planTransition, wantsOptions,
  type Asking, type Extra, type Plan, type PlanEvent, type Turn,
} from './endPlan.ts';
import { onScreen } from './reach.ts';
import { reaching } from './reachActions.ts';
import { outcomeOf, steer, type Outcome } from './runPlan.ts';
import { triedOf } from './crumbScores.ts';
import type { RunWatch } from './runWatch.ts';
import type { ClipboardMode, ShareWatch } from './shareWatch.ts';
import { lockedSlots } from './swapWatch.ts';

/** The longest wait for a run's next step before skipping it; runMovesOn gives up after 10s. */
const MAX_STALL_MS = 12000;
/** The third run is skipped no sooner than this after Run, so the streak is seen not to change during it (streakMatches gives 2s). */
const LAST_RUN_MS = 3000;
/** How long a finished game is left alone after a Share (owesRest); gameGoesOn gives up after 15s. */
const REST_MS = 5000;

let plan: Plan = { status: 'asking', reply: DAYS[0], set: 'forget', how: 'reload', from: null, extras: null };
const step = (event: PlanEvent): void => {
  plan = planTransition(plan, event);
};

/** How often each word of the trace (endExtractor.ts, did) came up in this run. */
const seen = tally();

const at = (target: ClickTarget | null | undefined): ActionTemplate[] => (target ? [click(target)] : ['Wait']);
const weighted = <T>(options: [number, T][], fallback: T): T => pickWeighted(options) ?? fallback;

/** The ways back to /crumbs after leaving it. */
const WAYS_BACK = ['link', 'back', 'forward'];
/** The notes rested on in this run. */
const rested = new Set<ShareWatch['status']>();

/** Whether Share lies below the window while the page is at its top (two drawings on a phone) and was not scrolled to yet. */
const owesShare = ({ shareAt, scroll }: EndModel): boolean =>
  shareAt !== null && !onScreen(shareAt.point.y + scroll.y, scroll) && seen.times('reached:share') === 0;

/**
 * The extras to do once a game is over. Coming back weighs as if never done
 * after a missed last try, until such a game came back: its reason must come
 * back too. So does Reload while Share is to be scrolled to: a game just
 * ended is still scrolled to it, one reloaded is at the top.
 */
function extrasPlan(view: EndModel, { board: { reply }, tries }: Extract<RunWatch, { status: 'over' }>): Extra[] {
  const count = weighted(EXTRA_COUNTS, 1);
  const owesMissed = tries.at(-1)?.kind === 'missed' && seen.times('backMissed') === 0;
  const cameBack = (way: 'reload' | 'leave') => !owesMissed && !(way === 'reload' && owesShare(view)) && (way === 'reload' ? ['reload'] : WAYS_BACK).some((kind) => seen.times(`backOver:${kind}`) > 0);
  return Array.from({ length: count }, () => weighted<Extra[]>(extraOptions(isDated(reply), cameBack), ['share'])).flat();
}

/** Chooses the next day and how to ask for it. */
function chooseNext(view: EndModel): void {
  const choice = weighted(dayOptions(view.finished, (reply) => seen.times(`reply:${reply}`), seen.times('gap') > 0), { reply: DAYS[0], forget: true });
  step({ type: 'chose', reply: choice.reply, forget: choice.forget, how: weighted<Asking>([[2, 'reload'], [3, 'leave']], 'reload') });
}

const kindOf = (way: ActionTemplate): string => (way === 'Back' ? 'back' : way === 'Forward' ? 'forward' : way === 'Reload' ? 'reload' : 'link');
/** The trace's words for coming back: over (a finished dated day) or to a fresh game. */
const backWord = (over: boolean) => (over ? 'backOver:' : 'arrive:');
const leastBack = (over: boolean): number => Math.min(...WAYS_BACK.map((kind) => seen.times(`${backWord(over)}${kind}`)));

/** A way back to /crumbs from /, the way seen least of coming back over (or to a fresh game) weighing more. */
function wayBack(view: EndModel, over: boolean): ActionTemplate[] {
  const least = leastBack(over);
  const way = pickWeighted(backToCrumbs(view).map((w): [number, ActionTemplate] => [seen.times(`${backWord(over)}${kindOf(w)}`) === least ? 4 : 1, w]));
  return way === null ? ['Wait'] : [way];
}

/** A way out of /crumbs; Back weighs more, the more so while coming back by Forward is seen least, as only Back leads to it. */
function wayOut(view: EndModel, over: boolean): ActionTemplate[] {
  const back = seen.times(`${backWord(over)}forward`) === leastBack(over) ? 6 : 2;
  const way = pickWeighted(leaving(view).map((w): [number, ActionTemplate] => [w === 'Back' ? back : 1, w]));
  return way === null ? ['Reload'] : [way];
}

/** Stand-ins placed since the last Share: a few more than one means the stand-in never shows, and the generator then only waits. */
let placedSinceShare = 0;
const MOST_PLACED = 3;

/** A new stand-in: of `mode`, else away from the note now and toward the mode shared least. */
function place(view: EndModel, mode: ClipboardMode | null = null): ActionTemplate[] {
  if (placedSinceShare >= MOST_PLACED) return ['Wait'];
  placedSinceShare += 1;
  return [placeClipboard(mode ?? weighted(modeOptions(view.share.status, (any) => seen.times(`share:${any}`)), 'copies'))];
}

/** Share, only with a stand-in in place: else a stand-in first. */
const share = (view: EndModel): ActionTemplate[] => (view.clipboard === null ? place(view) : at(view.shareAt));

/** The free slots, by index, with where to click them (disabled ones too). */
const freeSlots = (view: EndModel, reply: string): { index: number; target: ClickTarget }[] =>
  view.clicks.slots.flatMap((target, index) => (target !== null && !lockedSlots(reply).includes(index) ? [{ index, target }] : []));

/** The next try's turn: swaps toward the outcome wanted (0 only when it is already there), then how the run is skipped. */
function planTurn(view: EndModel, wants: readonly Outcome[]): Extract<Turn, { status: 'swapping' }> | null {
  const { watch } = view;
  if (watch.status !== 'ready') return null;
  const { reply, values } = watch.board;
  const want = wants[0] ?? 'below';
  const there = outcomeOf(triedOf(reply, values)) === want;
  const swaps = weighted<number>([[there ? 2 : 0, 0], [2, 1], [2, 2]], 2);
  const last = watch.tries.length === 2;
  return { status: 'swapping', swapsLeft: swaps, want, partner: null, steps: last ? weighted([[1, 1], [1, 2]], 1) : weighted([[3, 0], [1, 1]], 0), last };
}

/** One move before Run. */
function beforeRun(view: EndModel, turn: Extract<Turn, { status: 'swapping' }>): ActionTemplate[] {
  const { watch, clicks } = view;
  if (watch.status !== 'ready') return ['Wait'];
  const { board } = watch;
  if (turn.swapsLeft === 0) return board.status === 'picked' ? at(clicks.slots[board.slot]) : at(clicks.run);
  if (board.status === 'free') {
    const pair = steer(board.reply, board.values, turn.want, turn.swapsLeft, pickOne);
    if (pair === null) return at(clicks.run);
    step({ type: 'aimed', partner: pair[1] });
    return at(clicks.slots[pair[0]]);
  }
  const partner = turn.partner ?? pickOne(freeSlots(view, board.reply).filter((s) => s.index !== board.slot))?.index;
  return at(partner === undefined ? null : clicks.slots[partner]);
}

/** One move while running: Skip at once, or once its steps were seen (and, for the third, 3s passed); else wait. */
function whileRunning(view: EndModel, turn: Extract<Turn, { status: 'running' }>): ActionTemplate[] {
  const { watch, clicks } = view;
  if (watch.status !== 'running') return ['Wait'];
  const now = Date.now();
  if (now - view.progressSince >= MAX_STALL_MS) return at(clicks.skip);
  if (turn.steps === 0 && !turn.last) return at(clicks.skip);
  const stepsDone = watch.begun && turn.progress !== null && turn.steps === 0;
  return stepsDone && (!turn.last || now - turn.ranAt >= LAST_RUN_MS) ? at(clicks.skip) : ['Wait'];
}

/** Keeps the plan in step with the model: a crumb shown, a swap, a run begun or moved on, a try ended, a game over, a Share. */
function follow(view: EndModel): void {
  const { watch, arrival } = view;
  if (arrival === null || watch.status === 'away' || watch.status === 'loading') return;
  if (plan.status === 'asking') {
    const wants = watch.status === 'ready' ? weighted<Outcome[]>(wantsOptions(watch.board.reply, (word) => seen.times(word) > 0), ['below', 'below', 'below']) : [];
    step({ type: 'shown', arrival, over: watch.status === 'over', wants, extras: watch.status === 'over' ? extrasPlan(view, watch) : [] });
  }
  if (plan.status === 'playing' && plan.arrival === arrival) {
    const { turn } = plan;
    if (view.did.includes('swap')) step({ type: 'swapped' });
    if (watch.status === 'over') step({ type: 'over', extras: extrasPlan(view, watch) });
    else if (watch.status === 'running' && turn?.status === 'swapping') step({ type: 'ran', at: Date.now() });
    else if (watch.status === 'running' && watch.begun && view.progress !== null) step({ type: 'moved', progress: view.progress });
    else if (watch.status === 'ready' && turn?.status === 'running') step({ type: 'ended' });
  }
  if (plan.status === 'over' && plan.arrival === arrival && view.did.some((word) => word.startsWith('share:'))) {
    placedSinceShare = 0;
    step(plan.shared ? { type: 'extraDone' } : { type: 'shared' });
  }
}

/** One move while asking: set the day, then ask by Reload or by leaving and coming back. */
function ask(view: EndModel, asking: Extract<Plan, { status: 'asking' }>): ActionTemplate[] {
  if (asking.set !== 'done') {
    step({ type: 'set', from: view.arrival });
    return [asking.set === 'forget' ? forgetDays(asking.reply) : chooseReply(asking.reply)];
  }
  const over = view.finished.includes(asking.reply);
  if (view.path !== CRUMBS_PATH) return wayBack(view, over);
  if (view.watch.status === 'away' || view.watch.status === 'loading') return ['Reload'];
  return asking.how === 'reload' ? ['Reload'] : wayOut(view, over);
}

/** One move once over: share once, rest if owed, turn the note if owed, then the next extra, then the next day. */
function closing(view: EndModel, over: Extract<Plan, { status: 'over' }>): ActionTemplate[] {
  const { watch } = view;
  if (watch.status !== 'over' || view.arrival !== over.arrival) return next(view);
  if (!over.shared) return share(view);
  if (owesRest(view.share.status, rested)) {
    step({ type: 'rest', at: Date.now() });
    return ['Wait'];
  }
  const note = view.share.status;
  const owed = owedMode(note, (mode) => seen.times(`turn:${note}>${mode}`) > 0);
  if (owed !== null && view.clipboard?.mode !== owed) {
    step({ type: 'owed' });
    return place(view, owed);
  }
  const extra = over.extras.at(0);
  switch (extra) {
    case undefined:
      return next(view);
    case 'place':
      step({ type: 'extraDone' });
      return place(view);
    case 'share':
      return share(view);
    case 'reload':
      step({ type: 'leaving', reply: watch.board.reply, how: 'reload' });
      return ['Reload'];
    case 'leave':
      step({ type: 'leaving', reply: watch.board.reply, how: 'leave' });
      return wayOut(view, view.finished.includes(watch.board.reply));
    case 'frozenSlot':
      step({ type: 'extraDone' });
      return at(pickOne(freeSlots(view, watch.board.reply))?.target);
    case 'frozenRun':
      step({ type: 'extraDone' });
      return at(view.clicks.run);
    default:
      return extra satisfies never;
  }
}

/** Leaves a finished game alone until REST_MS passed with nothing wrong. */
function rest(view: EndModel, resting: Extract<Plan, { status: 'resting' }>): ActionTemplate[] {
  if (view.watch.status !== 'over' || view.arrival !== resting.arrival) return next(view);
  if (Date.now() - resting.since < REST_MS) return ['Wait'];
  rested.add(view.share.status);
  step({ type: 'rested' });
  return move(view);
}

/** Chooses the next day and takes the first move toward it. */
function next(view: EndModel): ActionTemplate[] {
  chooseNext(view);
  return plan.status === 'asking' ? ask(view, plan) : ['Wait'];
}

/** One move for the plan, once nothing is to be waited for. */
function move(view: EndModel): ActionTemplate[] {
  switch (plan.status) {
    case 'asking':
      return ask(view, plan);
    case 'over':
      return closing(view, plan);
    case 'resting':
      return rest(view, plan);
    case 'playing': {
      if (view.path !== CRUMBS_PATH || view.arrival !== plan.arrival) return next(view);
      if (plan.turn === null) {
        if (view.watch.status === 'ready' && view.clipboard === null) return place(view);
        const turn = planTurn(view, plan.wants);
        if (turn === null) return ['Wait'];
        step({ type: 'planned', turn });
      }
      const turn = plan.status === 'playing' ? plan.turn : null;
      if (turn === null) return ['Wait'];
      return turn.status === 'swapping' ? beforeRun(view, turn) : whileRunning(view, turn);
    }
    default:
      return plan satisfies never;
  }
}

/** The ending spec's action generator. */
export const endActions: ActionGenerator<ActionTemplate> = actions(() => {
  const view = endCell.current;
  seen.add(view.did);
  follow(view);
  if (view.waitFor !== null) return ['Wait'];
  if (view.path !== CRUMBS_PATH && view.path !== HOME_PATH) return backToCrumbs(view);
  return reaching(view, () => move(view));
});
