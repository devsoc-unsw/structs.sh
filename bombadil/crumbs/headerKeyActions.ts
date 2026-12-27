// Guided Bombadil actions for the header keys spec (3a.7d): keys only on
// /crumbs, no Click and no MouseDrag there. Like cameraActions.ts it asks for
// the array crumbs, one-stage and two-stage ones in turn, unseen templates
// first, started over, and plays their tries one segment at a time
// (headerKeyPlan.ts), turning to the header and Share by keys, and moving a
// drawing before a theme switch. It asks for a crumb by a way out by key
// (Go back or the home link), startOver on /, and back by Back, Forward or a
// landing link (crumbsNav.ts, backToCrumbs), so the page stays one document
// and Go back is pressed with history index 0 and above. The real clipboard
// is never reached: the first action of each arrival places a stand-in
// (placeClipboard), and Share is pressed only while one is in place and the
// page has the focus on Share. A way out before the first Run, or once over,
// comes back to the same game as it is; one during a try starts over first,
// as the tries it left are kept (3c). A theme key where the stages may rest
// is held until they have (header.restful, at most 1.5s), so the switch is
// compared. No key but Tab is pressed unless the page has the focus where
// the watch says; else it goes on to the next crumb. What is owed weighs
// most. While any check is open (headerKeyReader.ts, waitFor) it only waits.
// Its camera steps are cameraSteps.ts', shared with the drawing keys spec.
import { actions, type ActionTemplate } from '@antithesishq/bombadil/browser';
import type { ActionGenerator } from '@antithesishq/bombadil';
import { blank, createCameraSteps, nextArrayReply, playActs, settling, TAB } from './cameraSteps.ts';
import { chooseArrayReply, pickOne, pickWeighted, tally } from './crumbsChoice.ts';
import { startOver } from './crumbsCustom.ts';
import { backToCrumbs } from './crumbsNav.ts';
import { CRUMBS_PATH, HOME_PATH } from './crumbsPage.ts';
import { placeClipboard } from './endCustom.ts';
import { isDated, modeOptions } from './endPlan.ts';
import { headerKeyCell, type HeaderKeyModel } from './headerKeyReader.ts';
import { headerSegmentActs, isOwn, NUDGE_KEYS, owedStandIn, ownStopOf, wayFor, type HeaderAct, type OwnAct } from './headerKeyPlan.ts';
import { leaveMomentOf } from './headerKeyWords.ts';
import { HOLD_MS, holdsForRest } from './headerPlan.ts';
import { KEYS } from './keyEvents.ts';
import { tabsTo, twoStages } from './keyPlan.ts';
import type { Way } from './leaveWatch.ts';
import { planTransition, sameSegment, segmentOf, type Plan, type PlanEvent } from './playPlan.ts';
import { shareShows, type ClipboardMode, type ShareWatch } from './shareWatch.ts';

/** A few stand-ins placed for one Share, or a dead key on it, that never shows one: it is dropped. */
const MOST_PLACED = 3;

let plan: Plan<HeaderAct> = { status: 'asking', reply: chooseArrayReply(() => 0), from: null, startedOver: false };
const step = (event: PlanEvent<HeaderAct>): void => {
  plan = planTransition(plan, event);
};
/** How often each word of the trace (headerKeyReader.ts, did) came up in this run. */
const { add, times } = tally();
/** The crumbs whose game was played, as `reply:<name>`. */
const game = tally();
/** The arrival a stand-in was first placed for. */
let placedFor: string | null = null;
let placedSinceShare = 0;
/** The next game shown: a new one, or the one a way out left (played on, or left for the next crumb at once: an undated one comes back fresh). */
let coming: 'new' | 'same' | 'sameThenNext' = 'new';
/** How often the game shown came back by a way out. */
let backs = 0;
/** The way out that asks for the next crumb, once chosen (by what is owed at the moment it is taken). */
let askingBy: Way | null = null;

const chance = (p: number): boolean => Math.random() < p;

/** Chooses the next crumb: with the number of stages played least, unseen templates first. */
function chooseNext(): void {
  step({ type: 'chose', reply: nextArrayReply((reply) => game.times(`reply:${reply}`)) });
  coming = 'new';
  askingBy = null;
}

const steps = createCameraSteps({ step, since: () => (plan.status === 'game' ? plan.since : null), times, next: chooseNext });

/** The mode of a new stand-in: the one whose turn is owed after this note, else away from the note and toward the mode shared least. */
const modeFor = (note: ShareWatch['status']): ClipboardMode =>
  owedStandIn(note, times) ?? pickWeighted(modeOptions(note, (mode) => times(`share:${mode}`))) ?? 'copies';

/** Keeps the plan in step with the page: a crumb shown, and the segment of the game it shows. */
function follow(view: HeaderKeyModel): void {
  const { watch, arrival } = view;
  if (view.did.some((word) => word.startsWith('share:'))) placedSinceShare = 0;
  if (arrival === null || watch.status === 'away' || watch.status === 'loading') return;
  const asking = plan.status === 'asking';
  if (asking) step({ type: 'shown', arrival });
  if (asking && plan.status === 'game') {
    if (coming === 'new') game.add([`reply:${watch.board.reply}`]);
    backs = coming === 'new' ? 0 : backs + 1;
    if (coming === 'sameThenNext') chooseNext();
    coming = 'new';
  }
  if (plan.status !== 'game' || plan.arrival !== arrival) return;
  const segment = segmentOf(watch.status, watch.status === 'ready' ? watch.stages : null, watch.tries.length);
  if (sameSegment(plan.segment, segment) && plan.acts.length > 0) return;
  steps.dropLimit();
  const { reply } = watch.board;
  const at = { drawings: view.cameras.length, stages: twoStages(reply) ? 'two' as const : 'one' as const, dated: isDated(reply), backs, first: view.back === null, times, chance, weigh: pickWeighted };
  step({ type: 'planned', segment, acts: headerSegmentActs(segment, watch.status === 'over', at) });
}

/** One action for an act of this spec's own; null when it is done without one. */
function doOwn(view: HeaderKeyModel, act: OwnAct): ActionTemplate[] | null {
  const replace = (...acts: HeaderAct[]): null => {
    step({ type: 'replaced', acts });
    return null;
  };
  switch (act.type) {
    case 'theme': {
      const { moment, restful } = view.header;
      if (moment !== null && holdsForRest(moment) && !restful) {
        if (plan.status === 'game' && plan.since === null) step({ type: 'began', at: Date.now() });
        const since = plan.status === 'game' ? plan.since : null;
        if (since !== null && Date.now() - since < HOLD_MS) return ['Wait'];
      }
      step({ type: 'done' });
      return steps.press(view, act.code);
    }
    case 'nudge': {
      if (settling(view)) return ['Wait'];
      if (act.left <= 0 || view.cameras.at(act.drawing) === undefined || blank(view, act.drawing)) return replace();
      step({ type: 'replaced', acts: [{ ...act, left: act.left - 1 }] });
      return steps.press(view, pickOne(NUDGE_KEYS) ?? NUDGE_KEYS[0]);
    }
    case 'share': {
      if (view.watch.status !== 'over') return replace();
      const owed = act.standIn === 'done' ? null : owedStandIn(view.share.status, times);
      const fresh = act.standIn === 'new' || view.clipboard === null || (owed !== null && view.clipboard.mode !== owed);
      if (fresh) {
        if (placedSinceShare >= MOST_PLACED) return replace();
        placedSinceShare += 1;
        step({ type: 'replaced', acts: [{ ...act, standIn: 'done' }] });
        return [placeClipboard(owed ?? modeFor(view.share.status))];
      }
      step({ type: 'done' });
      return steps.press(view, act.code);
    }
    case 'deadShare': {
      if (view.watch.status !== 'over') return replace();
      if (!shareShows(view.share, view.clipboard?.mode ?? null)) {
        if (placedSinceShare >= MOST_PLACED) return replace();
        placedSinceShare += 1;
        return [placeClipboard('copies')];
      }
      step({ type: 'done' });
      return steps.press(view, act.code);
    }
    case 'leave': {
      const action = steps.press(view, act.code);
      if (!view.focusSeen || view.watch.status === 'away' || view.watch.status === 'loading') return action;
      const { watch } = view;
      if (act.back) {
        // Back to the same game as it is: asked for again with no starting over.
        step({ type: 'chose', reply: watch.board.reply });
        step({ type: 'startedOver', from: null });
        coming = watch.status === 'over' && !isDated(watch.board.reply) ? 'sameThenNext' : 'same';
      } else chooseNext();
      return action;
    }
    default:
      return act satisfies never;
  }
}

/** One action for the game's acts: Tabs to the stop of the first, then the act. */
function play(view: HeaderKeyModel): ActionTemplate[] {
  return playActs(
    { first: () => (plan.status === 'game' ? plan.acts.at(0) : undefined), done: () => step({ type: 'done' }) },
    (act) => (isOwn(act) ? tabsTo(view.focus, ownStopOf(act), view.stops) : steps.tabsFor(view, act)),
    (act) => (isOwn(act) ? doOwn(view, act) : steps.doAct(view, act)),
  );
}

/** One move while asking for a crumb: out by a way out by key, startOver on /, then back. */
function ask(view: HeaderKeyModel, asking: Extract<Plan<HeaderAct>, { status: 'asking' }>): ActionTemplate[] {
  if (view.path === CRUMBS_PATH) {
    askingBy ??= wayFor(times, pickWeighted, leaveMomentOf(view.watch.status), view.back === null);
    const tabs = tabsTo(view.focus, askingBy, view.stops);
    if (tabs === null) return ['Wait'];
    if (tabs > 0 || !view.focusSeen) return [TAB];
    return [{ PressKey: { code: KEYS.enter } }];
  }
  if (!asking.startedOver) {
    step({ type: 'startedOver', from: view.arrival });
    return [startOver(asking.reply)];
  }
  return [pickOne(backToCrumbs(view)) ?? 'Back'];
}

/** The header keys spec's action generator. */
export const headerKeyActions: ActionGenerator<ActionTemplate> = actions(() => {
  const view = headerKeyCell.current;
  add(view.did);
  follow(view);
  // The first action of each arrival: a stand-in for the clipboard.
  if (view.path === CRUMBS_PATH && view.arrival !== null && view.arrival !== placedFor) {
    placedFor = view.arrival;
    placedSinceShare = 0;
    return [placeClipboard(modeFor('quiet'))];
  }
  if (view.waitFor !== null) return ['Wait'];
  if (view.path !== CRUMBS_PATH && view.path !== HOME_PATH) return backToCrumbs(view);
  switch (plan.status) {
    case 'asking':
      return ask(view, plan);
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
