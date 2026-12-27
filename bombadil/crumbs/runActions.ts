// Guided Bombadil actions for the running spec (3a.3). It chooses one of the
// array replies, unseen templates first, starts over (startOver: the reply
// cookie, and no saved tries) and asks for it by Reload or by leaving and
// coming back; then plays its three tries. Before each try it makes 0 to 4
// swaps, steered toward the outcome seen least so far (solved at the goal,
// solved below it, missed: runPlan.ts, steer); now and then it clicks a locked
// slot or the disabled Skip, or runs with a slot picked. During a run it
// mostly waits 0 to 3 step captions and skips, sometimes skips at once; now
// and then it first clicks a frozen slot or the disabled Run, but only far
// from the run's end at 1×, as a click just after the end would be a real
// one. About once a minute it lets a telling run end by itself at 5×, asking
// for a crumb that has one if it must, and after it a quick one (naturalRuns.ts).
// Once over it clicks a frozen slot and Run, then asks for the next crumb; now
// and then it leaves in the middle of a run (once it moved a step), or after
// one or two tries. While a check is open or a control blocked
// (runReader.ts, waitFor) it only waits; it waits up to 12s for a run that
// stops moving, so runMovesOn fails first. When it finds nothing to do it
// waits too, and gameGoesOn fails. It never touches the rest of the
// playback toolbar, About or the theme, and presses no keys: keyActions.ts
// (3a.7a) plays the same game by keys. On a phone (3a.8a) a click off screen
// is reached by scrolling the page first (reachActions.ts); words owed there
// are aimed for: once a run it opens and closes the Speed menu while it lies
// off screen (upset, at the top), leaves by Go back or the home link while
// it lies off screen, clicks a frozen slot during a run of two drawings, and
// on quicksort waits a few steps more for the strip to show a comparison. The phone is told by its strip words.
import { actions, type ActionTemplate } from '@antithesishq/bombadil/browser';
import type { ActionGenerator } from '@antithesishq/bombadil';
import type { ClickTarget } from '../visualiser/clickTarget.ts';
import { ARRAY_REPLIES, chooseArrayReply, pickOne, pickWeighted, tally } from './crumbsChoice.ts';
import { startOver } from './crumbsCustom.ts';
import { backToCrumbs, click, clicks as clicksOf, leaving } from './crumbsNav.ts';
import { CRUMBS_PATH, HOME_PATH } from './crumbsPage.ts';
import { naturalRun, runLengthOf, wantsTelling, type NaturalTimes } from './naturalRuns.ts';
import { runCell, type RunModel } from './runExtractor.ts';
import { FASTEST } from './runGuards.ts';
import { reaching } from './reachActions.ts';
import { outcomesOf, planTransition, steer, type Asking, type Ending, type Exit, type Plan, type PlanEvent, type Turn } from './runPlan.ts';
import { arrayCrumbOf, lockedSlots } from './swapWatch.ts';

/** The longest wait for a run's next step before skipping it; runMovesOn gives up after 10s. */
const MAX_STALL_MS = 12000;
/** How many steps before the end a frozen click may still be made at 1×. */
const FAR_FROM_END = 10;
/** How many steps a quicksort run is let go when the strip's comparison is owed: the first shows at about the third. */
const COMPARISON_STEPS = 6;

let plan: Plan = { status: 'asking', reply: ARRAY_REPLIES[0], from: null, startedOver: true, how: 'either' };
const step = (event: PlanEvent): void => {
  plan = planTransition(plan, event);
};

/** How often each word of the trace (runExtractor.ts, did) came up in this run. */
const seen = tally();
const startedAt = Date.now();
/** When a run of each kind was last left to end by itself (naturalRuns.ts). */
let lastNatural: Omit<NaturalTimes, 'now'> = { telling: null, quick: null };
const naturalTimes = (): NaturalTimes => ({ now: Date.now() - startedAt, ...lastNatural });

const chance = (p: number): boolean => Math.random() < p;
const pick = <T>(list: readonly T[]): T | null => pickOne(list);

const TELLING_REPLIES = ARRAY_REPLIES.filter((reply) => runLengthOf(reply) === 'telling');

/** Whether the page shows the phone's score strip: it wrote a word of it. */
const onPhone = (): boolean => ['strip:none', 'strip:goal', 'strip:missed'].some((word) => seen.times(word) > 0);
/** Whether a quicksort run should wait for the strip's comparison. */
const owesComparison = (reply: string): boolean => onPhone() && arrayCrumbOf(reply).template === 'quicksort-most-comparisons' && seen.times('strip:comparison') < 2;
/** Whether a run of the reply should be scrolled while it plays: with two drawings the slots lie off screen then. */
const owesRunScroll = (reply: string): boolean => onPhone() && ['insertion-beats-merge', 'upset-bst-beats-avl'].includes(arrayCrumbOf(reply).template) && seen.times('scroll:running') === 0;
/** While reaching a way out is owed on a phone: Go back or the home link when it lies off screen; else null. */
const offScreenLeave = (view: RunModel): ActionTemplate | null => {
  if (seen.times('reached:leave') > 0) return null;
  const off = [view.targets.goBack, view.targets.home].filter((t) => t !== null && (t.point.y < 0 || t.point.y >= view.scroll.height));
  return pick(clicksOf(off));
};
/** Whether to click the Speed menu that lies off screen, to reach it by scrolling. */
const owesSpeedReach = (view: RunModel): boolean => {
  const point = view.clicks.speed?.target?.point;
  return point !== undefined && seen.times('reached:speed') === 0 && (point.y < 0 || point.y >= view.scroll.height);
};

/** Chooses the next reply, and asks for it by `how`. */
function chooseNext(how: Asking): ActionTemplate[] {
  const among = wantsTelling(naturalTimes()) ? TELLING_REPLIES : ARRAY_REPLIES;
  step({ type: 'chose', reply: chooseArrayReply((name) => seen.times(`reply:${name}`), among), how });
  return ['Wait'];
}

/** How the game of a new arrival is left: never early while a telling run is wanted. */
const exitOf = (): Exit =>
  wantsTelling(naturalTimes()) ? { kind: 'over' } : pickWeighted<Exit>([[12, { kind: 'over' }], [1, { kind: 'after', tries: 1 }], [1, { kind: 'after', tries: 2 }], [3, { kind: 'midRun', during: Math.floor(Math.random() * 3) }]]) ?? { kind: 'over' };

/** Whether this try is left to end by itself, noting when. */
function naturalNow(reply: string): boolean {
  const times = naturalTimes();
  const choice = naturalRun(reply, times);
  if (choice === 'never' || (choice === 'perhaps' && !chance(0.3))) return false;
  lastNatural = { ...lastNatural, [runLengthOf(reply) === 'telling' ? 'telling' : 'quick']: times.now };
  return true;
}

/** The next try's plan, steered toward the outcome seen least in the run. */
function planTurn(view: RunModel, exit: Exit): Extract<Turn, { status: 'swapping' }> {
  const { watch } = view;
  const reply = watch.status === 'ready' ? watch.board.reply : ARRAY_REPLIES[0];
  const tries = watch.status === 'ready' ? watch.tries.length : 0;
  const counts = outcomesOf(reply).map((o): [Outcome, number] => [o, seen.times(`tried:${o}`)]);
  const fewest = Math.min(...counts.map(([, n]) => n));
  const want = pickWeighted(counts.map(([o, n]): [number, Outcome] => [n === fewest ? 6 : 1, o]));
  const natural = exit.kind !== 'midRun' && naturalNow(reply);
  const ending: Ending = exit.kind === 'midRun' && exit.during === tries ? { kind: 'leave', steps: 1 }
    : natural ? { kind: 'natural' }
      : owesComparison(reply) ? { kind: 'skipAfter', steps: COMPARISON_STEPS }
        : chance(0.2) && !owesRunScroll(reply) ? { kind: 'skipAtOnce' } : { kind: 'skipAfter', steps: Math.floor(Math.random() * 4) };
  return {
    status: 'swapping',
    swapsLeft: pickWeighted([[1, 0], [3, 1], [3, 2], [2, 3], [2, 4]]) ?? 1,
    want,
    partner: null,
    lockedClick: lockedSlots(reply).length > 0 && chance(0.15),
    deadSkip: chance(0.15),
    runPicked: chance(0.15),
    frozen: ending.kind !== 'skipAfter' ? null : owesRunScroll(reply) ? 'slot' : chance(0.3) ? (chance(0.5) ? 'slot' : 'run') : null,
    ending,
  };
}
type Outcome = ReturnType<typeof outcomesOf>[number];

const at = (target: ClickTarget | null | undefined): ActionTemplate[] => (target ? [click(target)] : ['Wait']);
/** The slots (targets by index) that are free or locked in the reply's crumb. */
const slotsOf = (view: RunModel, reply: string, locked: boolean): { index: number; target: ClickTarget }[] => {
  const lockedList = lockedSlots(reply);
  return view.clicks.slots.flatMap((target, index) => (target !== null && lockedList.includes(index) === locked ? [{ index, target }] : []));
};

/** One move before Run. */
function beforeRun(view: RunModel, turn: Extract<Turn, { status: 'swapping' }>): ActionTemplate[] {
  const { watch, clicks } = view;
  if (watch.status !== 'ready') return ['Wait'];
  const { board } = watch;
  if (clicks.speed?.open) return at(turn.ending.kind === 'natural' ? clicks.speed.fastest?.target : clicks.speed.target);
  if (owesSpeedReach(view)) return at(clicks.speed?.target);
  if (turn.lockedClick) {
    step({ type: 'clickedOdd', what: 'locked' });
    return at(pick(slotsOf(view, board.reply, true))?.target);
  }
  if (turn.swapsLeft > 0) {
    if (board.status === 'free') {
      const pair = steer(board.reply, board.values, turn.want, turn.swapsLeft, pick);
      if (pair === null) return ['Wait'];
      step({ type: 'aimed', partner: pair[1] });
      return at(clicks.slots[pair[0]]);
    }
    const partner = turn.partner ?? pick(slotsOf(view, board.reply, false).filter((s) => s.index !== board.slot))?.index;
    return at(partner === undefined ? null : clicks.slots[partner]);
  }
  if (turn.deadSkip) {
    step({ type: 'clickedOdd', what: 'deadSkip' });
    return at(clicks.skip);
  }
  if (turn.ending.kind === 'natural' && clicks.speed !== null && clicks.speed.label !== FASTEST) return at(clicks.speed.target);
  if (turn.runPicked && board.status === 'free') return at(pick(slotsOf(view, board.reply, false))?.target);
  return at(clicks.run);
}

/** One move while running. */
function whileRunning(view: RunModel, turn: Extract<Turn, { status: 'running' }>): ActionTemplate[] {
  const { watch, clicks } = view;
  if (watch.status !== 'running') return ['Wait'];
  const stalled = Date.now() - view.progressSince >= MAX_STALL_MS;
  const { ending } = turn;
  const stepsDone = watch.begun && turn.progress !== null && 'steps' in ending && ending.steps === 0;
  const far = view.step !== null && view.step.of - view.step.step > FAR_FROM_END && clicks.speed?.label === '1×';
  if (turn.frozen !== null && watch.begun && far) {
    const what = turn.frozen;
    step({ type: 'clickedOdd', what: 'frozen' });
    return at(what === 'run' ? clicks.run : pick(slotsOf(view, watch.board.reply, false))?.target);
  }
  switch (ending.kind) {
    case 'skipAtOnce':
      return at(clicks.skip);
    case 'skipAfter':
      return stepsDone || stalled ? at(clicks.skip) : ['Wait'];
    case 'leave':
      return stepsDone ? chooseNext('leave') : stalled ? at(clicks.skip) : ['Wait'];
    case 'natural':
      return stalled ? at(clicks.skip) : ['Wait'];
    default:
      return ending satisfies never;
  }
}

/** Keeps the plan in step with the watch: a new game, a run begun or moved on, a try ended, a game over. */
function follow(view: RunModel): void {
  const { watch, arrival } = view;
  if (arrival === null || watch.status === 'away' || watch.status === 'loading') return;
  if (plan.status === 'asking') step({ type: 'shown', arrival, exit: exitOf() });
  if (plan.status !== 'playing' || plan.arrival !== arrival) return;
  if (view.did.includes('swap')) step({ type: 'swapped' });
  const { turn } = plan;
  if (watch.status === 'over') step({ type: 'over' });
  else if (watch.status === 'running' && turn?.status === 'swapping') step({ type: 'ran' });
  else if (watch.status === 'running' && watch.begun && view.progress !== null) step({ type: 'moved', progress: view.progress });
  else if (watch.status === 'ready' && turn?.status === 'running') {
    step({ type: 'ended' });
    if (plan.status === 'playing' && plan.exit.kind === 'after' && plan.exit.tries === watch.tries.length) chooseNext('leave');
  }
}

/** One move for the plan, once nothing is to be waited for. */
function move(view: RunModel): ActionTemplate[] {
  switch (plan.status) {
    case 'asking': {
      // Tries saved after leaving (a run's try is saved as it starts) are forgotten again before coming back.
      const fresh = plan.startedOver && !(view.path !== CRUMBS_PATH && view.saved);
      if (view.path !== CRUMBS_PATH && fresh) return backToCrumbs(view);
      if (view.path === CRUMBS_PATH && (view.watch.status === 'away' || view.watch.status === 'loading')) return ['Reload'];
      if (!fresh) {
        step({ type: 'startedOver' });
        return [startOver(plan.reply)];
      }
      const offLeave = plan.how === 'reload' ? null : offScreenLeave(view);
      if (offLeave !== null) return [offLeave];
      const out = pickOne(leaving(view));
      if (plan.how === 'reload' || out === null) return ['Reload'];
      return plan.how === 'leave' ? [out] : [pickWeighted<ActionTemplate>([[2, 'Reload'], [3, out]]) ?? 'Reload'];
    }
    case 'closing':
      if (view.watch.status !== 'over' || view.arrival !== plan.arrival) return chooseNext('either');
      if (!plan.slotClicked) {
        step({ type: 'clickedOdd', what: 'overSlot' });
        return at(pick(slotsOf(view, view.watch.board.reply, false))?.target);
      }
      if (!plan.runClicked) {
        step({ type: 'clickedOdd', what: 'overRun' });
        return at(view.clicks.run);
      }
      return chooseNext('either');
    case 'playing': {
      if (view.path !== CRUMBS_PATH || view.arrival !== plan.arrival) return chooseNext('either');
      if (plan.turn === null) step({ type: 'planned', turn: planTurn(view, plan.exit) });
      const turn = plan.status === 'playing' ? plan.turn : null;
      if (turn === null) return ['Wait'];
      return turn.status === 'swapping' ? beforeRun(view, turn) : whileRunning(view, turn);
    }
    default:
      return plan satisfies never;
  }
}

/** The running spec's action generator. */
export const runActions: ActionGenerator<ActionTemplate> = actions(() => {
  const view = runCell.current;
  seen.add(view.did);
  follow(view);
  if (view.waitFor !== null) return ['Wait'];
  if (view.path !== CRUMBS_PATH && view.path !== HOME_PATH) return backToCrumbs(view);
  return reaching(view, () => move(view));
});
