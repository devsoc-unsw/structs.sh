// Guided Bombadil actions for the keys spec (3a.7a). Like runActions.ts it
// chooses an array reply (unseen templates first, one-stage and two-stage
// crumbs in turn), starts over (startOver), asks for it by Reload or by
// leaving and coming back, and plays its three tries, but by keys
// (keyPlan.ts): it reaches a stop by Tab, one a state, so each stop on the
// way is checked; before each try it makes 0 to 3 turns on the slots (picks,
// unpicks and swaps by Enter and Space, arrows, Escape, now and then a pick
// by mouse) and runs by Enter or Space, now and then by mouse. While the run
// plays it opens or closes the help (Skip's next stop) now and then, Tabs a
// while, round the page, back to Skip and presses Enter or Space; or presses
// it at once; or, about once a minute (naturalRuns.ts), stays on Skip and
// lets a short run end by itself at 5×, chosen by mouse before the try. Once
// over it Tabs to Share and past it, never pressing it: the clipboard may be
// the developer's. No key but Tab is pressed unless the page has the focus
// where the watch says; else it goes on to the next crumb, so even a run kept
// going past a violation never presses Share. What is owed weighs most. While
// a check is open or a control blocked (keyExtractor.ts, waitFor) it only
// waits; it waits up to 12s for a run that stops moving before it skips, so
// runMovesOn fails first. Keys inside the playback toolbar, the slider and
// Speed are the toolbar keys spec's (toolKeyActions.ts, 3a.7b).
import { actions, type ActionTemplate } from '@antithesishq/bombadil/browser';
import type { ActionGenerator } from '@antithesishq/bombadil';
import type { ClickTarget } from '../visualiser/clickTarget.ts';
import { ARRAY_REPLIES, chooseArrayReply, pickOne, pickWeighted, tally } from './crumbsChoice.ts';
import { startOver } from './crumbsCustom.ts';
import { backToCrumbs, click, leaving } from './crumbsNav.ts';
import { CRUMBS_PATH, HOME_PATH } from './crumbsPage.ts';
import { KEYS } from './keyEvents.ts';
import { keyCell, type KeyModel } from './keyExtractor.ts';
import {
  CODES, helpActs, planTransition, runActs, sameSegment, segmentActs, segmentOf, skipActs, slotTurnOptions, tabsTo, turnActs, twoStages,
  type Act, type Plan, type PlanEvent, type Segment, type TryEnd,
} from './keyPlan.ts';
import { naturalRun, runLengthOf, wantsTelling, type NaturalTimes } from './naturalRuns.ts';
import { FASTEST } from './runGuards.ts';

/** The longest wait for a run's next step before skipping it; runMovesOn gives up after 10s. */
const MAX_STALL_MS = 12000;
/** At most this many acts are looked through in one state before it waits. */
const MOST_ACTS = 12;
const TAB: ActionTemplate = { PressKey: { code: KEYS.tab } };

/** How often each word of the trace (keyExtractor.ts, did) came up in this run, and on crumbs with one stage and two (`two|<word>`). */
const { add, times } = tally();
const stageOf = (view: KeyModel): string | null =>
  view.watch.status === 'away' || view.watch.status === 'loading' ? null : twoStages(view.watch.board.reply) ? 'two' : 'one';
/** How often a word came up on crumbs with as many stages as this one: what is owed on each weighs most. */
const timesHere = (view: KeyModel) => (word: string): number => times(`${stageOf(view) ?? 'one'}|${word}`);
let plan: Plan = { status: 'asking', reply: ARRAY_REPLIES[0], from: null, startedOver: true };
const step = (event: PlanEvent): void => {
  plan = planTransition(plan, event);
};

const startedAt = Date.now();
/** When a run of each kind was last left to end by itself (naturalRuns.ts). */
let lastNatural: Omit<NaturalTimes, 'now'> = { telling: null, quick: null };
const naturalTimes = (): NaturalTimes => ({ now: Date.now() - startedAt, ...lastNatural });

const chance = (p: number): boolean => Math.random() < p;
const at = (target: ClickTarget | null | undefined): ActionTemplate[] => (target ? [click(target)] : ['Wait']);

/** Chooses the next reply: of the stages played least, a telling one while one is wanted. */
function chooseNext(): void {
  const games = (two: boolean) => ARRAY_REPLIES.filter((reply) => twoStages(reply) === two).reduce((sum, reply) => sum + times(`reply:${reply}`), 0);
  const two = games(true) < games(false);
  const stages = ARRAY_REPLIES.filter((reply) => twoStages(reply) === two);
  const telling = stages.filter((reply) => runLengthOf(reply) === 'telling');
  const among = wantsTelling(naturalTimes()) && telling.length > 0 ? telling : stages;
  step({ type: 'chose', reply: chooseArrayReply((name) => times(`reply:${name}`), among) });
}

/** Whether this try is left to end by itself, noting when. */
function naturalNow(reply: string): boolean {
  const now = naturalTimes();
  const choice = naturalRun(reply, now);
  if (choice === 'never' || (choice === 'perhaps' && !chance(0.5))) return false;
  lastNatural = { ...lastNatural, [runLengthOf(reply) === 'telling' ? 'telling' : 'quick']: now.now };
  return true;
}

/** How the coming try ends: by itself, or by Skip after 0 to 3 Tabs, the help toggled on the way while owed and now and then. */
function endOf(reply: string): TryEnd {
  if (naturalNow(reply)) return { kind: 'natural' };
  return { kind: 'skip', tabs: pickWeighted([[2, 0], [3, 1], [3, 2], [2, 3]]) ?? 1, help: times('help') < 2 || chance(0.3) };
}

/** The acts of a segment the page now shows. */
function planOf(view: KeyModel, segment: Segment, end: TryEnd | null): { acts: Act[]; end: TryEnd | null } {
  const reply = view.watch.status === 'away' || view.watch.status === 'loading' ? ARRAY_REPLIES[0] : view.watch.board.reply;
  switch (segment.kind) {
    case 'before': {
      const coming = endOf(reply);
      return { acts: segmentActs(segment, { turns: pickWeighted([[1, 0], [3, 1], [3, 2], [3, 3]]) ?? 1, end: coming, pastShare: 0 }), end: coming };
    }
    case 'try': {
      // A run meant to end by itself that is not at 5× would take too long: it is skipped.
      const fast = view.clicks.speed?.label === FASTEST;
      const now: TryEnd = end === null || (end.kind === 'natural' && !fast) ? { kind: 'skip', tabs: 1, help: false } : end;
      return { acts: segmentActs(segment, { turns: 0, end: now, pastShare: 0 }), end: now };
    }
    case 'over':
      return { acts: segmentActs(segment, { turns: 0, end: { kind: 'skip', tabs: 0, help: false }, pastShare: pickWeighted([[1, 1], [1, 2]]) ?? 1 }), end: null };
    default:
      return segment.kind satisfies never;
  }
}

/** Keeps the plan in step with the page: a new game, and each segment it moves to. */
function follow(view: KeyModel): void {
  const { watch, arrival } = view;
  if (arrival === null || watch.status === 'away' || watch.status === 'loading') return;
  if (plan.status === 'asking') step({ type: 'shown', arrival });
  if (plan.status !== 'game') return;
  if (plan.arrival !== arrival) {
    chooseNext();
    return;
  }
  const segment = segmentOf(watch.status, watch.tries.length);
  if (!sameSegment(plan.segment, segment)) step({ type: 'planned', segment, ...planOf(view, segment, plan.end) });
  const stalled = watch.status === 'running' && Date.now() - view.progressSince >= MAX_STALL_MS;
  const first = plan.status === 'game' ? plan.acts[0]?.type : undefined;
  if (stalled && plan.status === 'game' && first !== 'skip' && first !== 'tabTo' && first !== 'key') step({ type: 'planned', segment, acts: [{ type: 'skip' }], end: plan.end });
}

/** The acts a chosen act stands for, now that it comes up. */
function chosen(view: KeyModel, act: Extract<Act, { type: 'turn' | 'run' | 'skip' | 'help' }>): Act[] {
  switch (act.type) {
    case 'turn': {
      const { watch } = view;
      if (watch.status !== 'ready') return [];
      const here = timesHere(view);
      const turn = pickWeighted(slotTurnOptions(here)) ?? 'arrows';
      const picked = watch.board.status === 'picked' ? watch.board.slot : null;
      return turnActs(turn, { reply: watch.board.reply, values: watch.board.values, picked, focus: view.focus, stops: view.stops, times: here, pick: pickOne, weigh: pickWeighted });
    }
    case 'run':
      return runActs(timesHere(view), pickWeighted);
    case 'skip':
      return skipActs(timesHere(view), pickWeighted);
    case 'help':
      return helpActs(pickOne);
    default:
      return act satisfies never;
  }
}

/** One action for the game's acts: the first that needs one, done acts dropped on the way. */
function play(view: KeyModel): ActionTemplate[] {
  for (let i = 0; i < MOST_ACTS && plan.status === 'game'; i++) {
    const act = plan.acts[0];
    if (act === undefined) return ['Wait'];
    switch (act.type) {
      case 'tabTo': {
        const tabs = tabsTo(view.focus, act.stop, view.stops);
        if (tabs !== null && tabs > 0) return [TAB];
        step({ type: 'done' });
        break;
      }
      case 'tabs':
        step(act.count > 1 ? { type: 'replaced', acts: [{ type: 'tabs', count: act.count - 1 }] } : { type: 'done' });
        return [TAB];
      case 'key':
        if (!view.focusSeen) {
          chooseNext();
          return ['Wait'];
        }
        step({ type: 'done' });
        return [{ PressKey: { code: CODES[act.key] } }];
      case 'clickSlot':
        step({ type: 'done' });
        return at(view.clicks.slots.at(act.slot));
      case 'clickRun':
        step({ type: 'done' });
        return at(view.clicks.run);
      case 'fast': {
        const speed = view.clicks.speed;
        if (speed !== null && speed.label !== FASTEST) return at(speed.open ? speed.fastest?.target : speed.target);
        step({ type: 'done' });
        break;
      }
      case 'awaitEnd':
        return ['Wait'];
      case 'turn':
      case 'run':
      case 'skip':
      case 'help':
        step({ type: 'replaced', acts: chosen(view, act) });
        break;
      case 'next':
        chooseNext();
        return ['Wait'];
      default:
        return act satisfies never;
    }
  }
  return ['Wait'];
}

/** One move for the plan, once nothing is to be waited for. */
function move(view: KeyModel): ActionTemplate[] {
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
      const out = pickOne(leaving(view));
      return out === null ? ['Reload'] : [pickWeighted<ActionTemplate>([[2, 'Reload'], [1, out]]) ?? 'Reload'];
    }
    case 'game':
      if (view.path !== CRUMBS_PATH) return backToCrumbs(view);
      return play(view);
    default:
      return plan satisfies never;
  }
}

/** The keys spec's action generator. */
export const keyActions: ActionGenerator<ActionTemplate> = actions(() => {
  const view = keyCell.current;
  const stage = stageOf(view);
  add(stage === null ? view.did : [...view.did, ...view.did.map((word) => `${stage}|${word}`)]);
  follow(view);
  if (view.waitFor !== null) return ['Wait'];
  if (view.path !== CRUMBS_PATH && view.path !== HOME_PATH) return backToCrumbs(view);
  return move(view);
});
