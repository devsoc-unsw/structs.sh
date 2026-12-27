// Guided Bombadil actions for the drawing keys spec (3a.7c): keys only, no
// Click and no MouseDrag. Like keyActions.ts it asks for the array crumbs,
// one-stage and two-stage ones in turn, unseen templates first, started over,
// and plays the three tries one segment at a time (cameraPlan.ts): before a
// Run it visits a drawing (on two stages often both) with zoom, pan and fit
// keys and keys that do nothing there, presses camera keys now and then where
// they do nothing on the way, swaps by keys after a move now and then, and
// runs by Enter or Space; while the try runs it Tabs round to a drawing,
// moves it, lets the run play a while and goes back to Skip; once over it
// visits a drawing too. A zoom is now and then pressed until its limit and
// once more. Within 300ms of a refit no camera key is pressed, and no key but
// Tab unless the page has the focus where the watch says; else it goes on to
// the next crumb. Share and the header are Tabbed across, never pressed by
// Enter or Space. What is owed weighs most. While a check is open or a
// control blocked (cameraReader.ts, waitFor) it only waits. Its steps are
// cameraSteps.ts', which the header keys spec (3a.7d) shares.
import { actions, type ActionTemplate } from '@antithesishq/bombadil/browser';
import type { ActionGenerator } from '@antithesishq/bombadil';
import { cameraCell, type CameraModel } from './cameraExtractor.ts';
import { segmentActs, type Act } from './cameraPlan.ts';
import { createCameraSteps, nextArrayReply, playActs } from './cameraSteps.ts';
import { ARRAY_REPLIES, chooseArrayReply, pickWeighted, tally } from './crumbsChoice.ts';
import { startOver } from './crumbsCustom.ts';
import { CRUMBS_PATH } from './crumbsPage.ts';
import { KEYS } from './keyEvents.ts';
import { planTransition, sameSegment, segmentOf, type Plan, type PlanEvent } from './playPlan.ts';

let plan: Plan<Act> = { status: 'asking', reply: chooseArrayReply(() => 0), from: null, startedOver: false };
const step = (event: PlanEvent<Act>): void => {
  plan = planTransition(plan, event);
};
/** How often each word of the trace (cameraExtractor.ts, did) came up in this run. */
const { add, times } = tally();
/** The crumbs whose game was played, as `reply:<name>`. */
const game = tally();

const chance = (p: number): boolean => Math.random() < p;

/** Chooses the next crumb: with the number of stages played least, unseen templates first. */
function chooseNext(): void {
  step({ type: 'chose', reply: nextArrayReply((reply) => game.times(`reply:${reply}`)) });
}

const steps = createCameraSteps({ step, since: () => (plan.status === 'game' ? plan.since : null), times, next: chooseNext });

/** Keeps the plan in step with the page: a crumb shown, and the segment of the game it shows. */
function follow(view: CameraModel): void {
  const { watch, arrival } = view;
  if (arrival === null || watch.status === 'away' || watch.status === 'loading') return;
  const asking = plan.status === 'asking';
  if (asking) step({ type: 'shown', arrival });
  if (asking && plan.status === 'game') game.add([`reply:${watch.board.reply}`]);
  if (plan.status !== 'game' || plan.arrival !== arrival) return;
  const segment = segmentOf(watch.status, watch.status === 'ready' ? watch.stages : null, watch.tries.length);
  if (sameSegment(plan.segment, segment) && plan.acts.length > 0) return;
  // A number still picked is let go first, so a swap's keys pick.
  const held: Act[] = watch.status === 'ready' && watch.board.status === 'picked' ? [{ type: 'key', stop: `slot:${watch.board.slot}`, code: KEYS.escape }] : [];
  steps.dropLimit();
  const acts = segmentActs(segment, { drawings: view.cameras.length, over: watch.status === 'over', times, chance, weigh: pickWeighted });
  step({ type: 'planned', segment, acts: [...held, ...acts] });
}

/** One action for the game's acts: Tabs to the stop of the first, then the act. */
const play = (view: CameraModel): ActionTemplate[] =>
  playActs({ first: () => (plan.status === 'game' ? plan.acts.at(0) : undefined), done: () => step({ type: 'done' }) }, (act) => steps.tabsFor(view, act), (act) => steps.doAct(view, act));

/** The drawing keys spec's action generator. */
export const cameraActions: ActionGenerator<ActionTemplate> = actions(() => {
  const view = cameraCell.current;
  add(view.did);
  follow(view);
  if (view.waitFor !== null) return ['Wait'];
  switch (plan.status) {
    case 'asking':
      if (!plan.startedOver) {
        step({ type: 'startedOver', from: view.arrival });
        return [startOver(plan.reply)];
      }
      return view.path === CRUMBS_PATH ? ['Reload'] : ['Back'];
    case 'game':
      if (view.path !== CRUMBS_PATH || view.arrival !== plan.arrival) {
        chooseNext();
        return ['Wait'];
      }
      return play(view);
    default:
      return plan satisfies never;
  }
});
