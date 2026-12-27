// Guided Bombadil actions for the swapping spec (3a.2): choose one of the
// array replies (chooseReply in crumbsCustom.ts, never a slow one), favouring
// templates and replies not seen yet in the run, play its crumb for 6 to 14
// swaps, then ask for the next one by Reload or by leaving (Go back, the home
// link, browser Back) and coming back. While playing it mostly picks a free
// slot and then another, near or far, either way; now and then it unpicks,
// clicks a locked slot (picked or not), or reloads or leaves with a slot
// picked. After about three swaps in four it waits for the values to slide
// into place; after the rest it clicks on at once. Before it reloads or
// leaves it waits for them, up to 3s: on a slow machine the next state would
// else come too late for valuesSettle. While a check is open
// (swapExtractor.ts, waitFor) it only waits. It never clicks Run, Skip, the
// playback toolbar, About or the theme, and presses no keys.
import { actions, type ActionTemplate } from '@antithesishq/bombadil/browser';
import type { ActionGenerator } from '@antithesishq/bombadil';
import type { ClickTarget } from '../visualiser/clickTarget.ts';
import { chooseArrayReply, pickOne, pickWeighted, tally } from './crumbsChoice.ts';
import { chooseReply } from './crumbsCustom.ts';
import { backToCrumbs, click, leaving } from './crumbsNav.ts';
import { CRUMBS_PATH } from './crumbsPage.ts';
import { swapCell, type SwapModel } from './swapExtractor.ts';
import { lockedSlots } from './swapWatch.ts';

const FEWEST_SWAPS = 6;
const MOST_SWAPS = 14;
/** The share of swaps after which the generator clicks on without waiting for the slide. */
const NO_WAIT_CHANCE = 0.25;
/** The longest wait for the values to slide into place; valuesSettle gives up after 1s. */
const MAX_SLIDE_WAIT_MS = 3000;

/**
 * What the generator is doing. `chosen`: a reply was chosen in the arrival
 * `after` (null at the start), so ask for a crumb and play the next one shown.
 * `playing`: the crumb of `arrival`, with swaps still to make and whether to
 * wait for the last swap's slide.
 */
type Plan =
  | { status: 'chosen'; after: string | null }
  | { status: 'playing'; arrival: string; swapsLeft: number; waitSlide: boolean };
type PlanEvent =
  | { type: 'shown'; arrival: string; swaps: number }
  | { type: 'swapped'; waitSlide: boolean }
  | { type: 'chose'; arrival: string };

function planTransition(plan: Plan, event: PlanEvent): Plan {
  switch (event.type) {
    case 'shown':
      if (plan.status === 'playing') return plan.arrival === event.arrival ? plan : { ...plan, arrival: event.arrival };
      return plan.after === event.arrival ? plan : { status: 'playing', arrival: event.arrival, swapsLeft: event.swaps, waitSlide: false };
    case 'swapped':
      return plan.status === 'playing' ? { ...plan, swapsLeft: plan.swapsLeft - 1, waitSlide: event.waitSlide } : plan;
    case 'chose':
      return { status: 'chosen', after: event.arrival };
    default:
      return event satisfies never;
  }
}

let plan: Plan = { status: 'chosen', after: null };

/** How often each word of the trace (swapExtractor.ts, did) came up in this run. */
const seen = tally();
const timesSeen = (name: string): number => seen.times(`reply:${name}`);

/** Chooses the reply for the next request. */
function chooseNext(arrival: string): ActionTemplate[] {
  const name = chooseArrayReply(timesSeen);
  plan = planTransition(plan, { type: 'chose', arrival });
  return [chooseReply(name)];
}

/** Asks for a crumb from /crumbs: Reload, or leaving to come back. */
function ask(view: SwapModel): ActionTemplate[] {
  const out = leaving(view);
  return [pickWeighted<ActionTemplate>([[2, 'Reload'], [out.length > 0 ? 3 : 0, pickOne(out) ?? 'Reload']]) ?? 'Reload'];
}

type Slot = { index: number; target: ClickTarget };

/** The slot to swap the picked one with: half the time its nearest free neighbour either way, else any other free slot. */
function swapPartner(picked: number, others: Slot[]): Slot | null {
  if (Math.random() < 0.5) {
    const sides = [others.filter((s) => s.index < picked).at(-1), others.find((s) => s.index > picked)];
    const near = pickOne(sides.filter((s): s is Slot => s !== undefined));
    if (near !== null) return near;
  }
  return pickOne(others);
}

/** One move in the crumb being played. */
function play(view: SwapModel): ActionTemplate[] {
  const { watch } = view;
  if (watch.status !== 'free' && watch.status !== 'picked') return ['Wait'];
  const locked = lockedSlots(watch.reply);
  const slots = view.slots.flatMap((target, index): Slot[] => (target === null ? [] : [{ index, target }]));
  const free = slots.filter((s) => !locked.includes(s.index));
  const lockedClick = pickOne(slots.filter((s) => locked.includes(s.index)));
  const clickOn = (slot: Slot | null | undefined): ActionTemplate | null => (slot ? click(slot.target) : null);
  const options: [number, ActionTemplate | null][] = watch.status === 'free'
    ? [[10, clickOn(pickOne(free))], [1, clickOn(lockedClick)]]
    : [
      [12, clickOn(swapPartner(watch.slot, free.filter((s) => s.index !== watch.slot)))],
      [2, clickOn(free.find((s) => s.index === watch.slot))],
      [1, clickOn(lockedClick)],
      [view.settled ? 1 : 0, 'Reload'],
      [view.settled ? 1 : 0, pickOne(leaving(view))],
    ];
  const move = pickWeighted(options.flatMap(([weight, action]): [number, ActionTemplate][] => (action === null ? [] : [[weight, action]])));
  return [move ?? 'Wait'];
}

/** The swapping spec's action generator. */
export const swapActions: ActionGenerator<ActionTemplate> = actions(() => {
  const view = swapCell.current;
  seen.add(view.did);
  const playing = view.watch.status === 'free' || view.watch.status === 'picked';
  if (playing && view.arrival !== null) {
    const swaps = FEWEST_SWAPS + Math.floor(Math.random() * (MOST_SWAPS - FEWEST_SWAPS + 1));
    plan = planTransition(plan, { type: 'shown', arrival: view.arrival, swaps });
  }
  if (view.did.includes('swap')) plan = planTransition(plan, { type: 'swapped', waitSlide: Math.random() >= NO_WAIT_CHANCE });
  if (view.waitFor !== null) return ['Wait'];
  const sliding = view.unsettledSince !== null && Date.now() - view.unsettledSince < MAX_SLIDE_WAIT_MS;
  // Out of swaps, or with the next reply chosen, the next move leaves this game.
  if (sliding && (plan.status === 'chosen' || plan.swapsLeft <= 0 || plan.waitSlide)) return ['Wait'];
  if (view.path !== CRUMBS_PATH) return backToCrumbs(view);
  // The crumb never came, even after waiting (crumbShown has failed by then): ask again.
  if (!playing || view.arrival === null) return ['Reload'];
  if (plan.status === 'chosen') return ask(view);
  if (plan.swapsLeft <= 0 && view.watch.status === 'free') return chooseNext(view.arrival);
  return play(view);
});
