// Guided Bombadil actions for the playback spec (3a.5). It asks for the array
// crumbs, unseen templates first, one-stage and two-stage ones (insertion,
// upset) in turn, started over (startOver), and plays its game one segment at
// a time (playPlan.ts): before each try 0 or 1 swap and Run; while the try
// runs it first plays a while, then makes 3 to 8 moves on the toolbar (Pause,
// Next, Next twice, Previous, Next then Previous, Back to the start, a click
// on the rail, a drag by the thumb, a click back at a slider place seen
// before, playing 0.8s to 1.5s, a new speed then playing), those the run still
// owes weighing most (playMoves.ts), and ends the try the way seen least (the
// game's Skip, Skip to the end, a drag past the slider's end, or 97% then Next
// or Play until the end). In the replay after it, 3 to 6 moves, then a swap,
// Run at once or Run while it plays, or once over the next crumb. The run's
// first Pause is held 1.2s, and after its first try it rests 2s, so what moves
// by itself is seen; where Previous seemed to do nothing it is pressed again.
// While a check is open, a control blocked or a place settling
// (playExtractor.ts, waitFor) it only waits; it never touches About or the
// theme and presses no keys. On a phone (3a.8c) it scrolls to what it uses
// first (playReach.ts, reachActions.ts), and with the toolbar below the window
// at the top of the page it now and then goes there before a move. The header
// spec (3a.6, headerActions.ts) plays the same game through playStep, turning
// aside to the header.
import { actions, type ActionTemplate } from '@antithesishq/bombadil/browser';
import type { ActionGenerator } from '@antithesishq/bombadil';
import type { ClickTarget } from '../visualiser/clickTarget.ts';
import { ARRAY_REPLIES, chooseArrayReply, pickOne, pickWeighted, tally } from './crumbsChoice.ts';
import { startOver } from './crumbsCustom.ts';
import { backToCrumbs, click } from './crumbsNav.ts';
import { CRUMBS_PATH, HOME_PATH } from './crumbsPage.ts';
import { playCell, stagesOf, type PlayModel } from './playExtractor.ts';
import { REPLAY_MOVES, TRY_MOVES, belowFirst, goesAway, leastStages, moveOptions, speedOptions, type From } from './playMoves.ts';
import {
  actsOf, endingActs, endingOf, nextDue, pendingChoice, planTransition, sameSegment, segmentActs, segmentOf, thenActs, thenOptions,
  type Act, type Plan, type PlanEvent,
} from './playPlan.ts';
import { scrollFirst, toolbarBelow } from './playReach.ts';
import { reaching, wheelTo } from './reachActions.ts';
import { arrayCrumbOf, lockedSlots } from './swapWatch.ts';

/** How long Play may take to reach the end from 97% before Skip to the end is used; playingMovesOn fails long before a stop. */
const MOST_UNTIL_END_MS = 25000;
/** No toolbar action is taken while playback is this close to the end, in seconds. */
const NEAR_END_S = 1.5;
/** Rail clicks keep this far from the thumb, where a press would hold it, and a drag lets go this far from where it was. */
const AWAY_FROM_THUMB_PX = 20;
/** While playing a rail click keeps this far ahead of the thumb, which moves on until the click comes. */
const AHEAD_OF_THUMB_PX = 45;

let plan: Plan = { status: 'asking', reply: chooseArrayReply(() => 0), from: null, startedOver: false };
const step = (event: PlanEvent): void => {
  plan = planTransition(plan, event);
};

/** How often each word of the trace (playExtractor.ts, did) came up in this run. */
const { add, times } = tally();
let pauseHeld = false;
let rested = false;

const at = (target: ClickTarget | null | undefined): ActionTemplate[] => (target ? [click(target)] : ['Wait']);
const random = (low: number, high: number): number => low + Math.random() * (high - low);

/** Chooses the next crumb: with the number of stages played least, unseen templates first; on a phone the first of two stages is upset. */
function chooseNext({ phone }: PlayModel): void {
  step({ type: 'chose', reply: chooseArrayReply((reply) => times(`reply:${reply}`), belowFirst(leastStages(ARRAY_REPLIES, stagesOf, times), phone, times)) });
}

/** A click on the rail at a slider value, or null when there is no rail or the value is under the thumb. */
function railAt(view: PlayModel, value: number): ActionTemplate | null {
  const rail = view.spots.rail;
  if (rail === null) return null;
  const x = rail.box.left + ((rail.box.right - rail.box.left) * value) / 100;
  const ahead = view.playback.status === 'playing' ? AHEAD_OF_THUMB_PX : AWAY_FROM_THUMB_PX;
  if (x > rail.thumbX - AWAY_FROM_THUMB_PX && x < rail.thumbX + ahead) return null;
  return { Click: { fingerprint: rail.fingerprint, point: { x: Math.round(x * 10) / 10, y: rail.y } } };
}

/** A click on the rail anywhere away from the thumb. */
function railAnywhere(view: PlayModel): ActionTemplate[] {
  for (let tries = 0; tries < 10; tries += 1) {
    const action = railAt(view, random(2, 98));
    if (action !== null) return [action];
  }
  return ['Wait'];
}

/**
 * A drag by the thumb released on the rail, or one from the rail released
 * 30px past its right end: the thumb keeps its distance to the pointer, so
 * from it a drag past the end may stop a little short of it.
 */
function drag(view: PlayModel, pastEnd: boolean): ActionTemplate[] {
  const rail = view.spots.rail;
  if (rail === null) return ['Wait'];
  const width = rail.box.right - rail.box.left;
  const from = pastEnd ? [0.3, 0.5, 0.7].map((f) => rail.box.left + width * f).find((x) => Math.abs(x - rail.thumbX) >= AWAY_FROM_THUMB_PX) ?? rail.box.left + 5 : rail.thumbX;
  let to = pastEnd ? rail.box.right + 30 : rail.box.left + width * random(0.05, 0.95);
  if (!pastEnd && Math.abs(to - rail.thumbX) < AWAY_FROM_THUMB_PX) to = rail.thumbX + (rail.thumbX > rail.box.left + width / 2 ? -1 : 1) * width * 0.2;
  return [{ MouseDrag: { from: { x: Math.round(from), y: rail.y }, to: { x: Math.round(to), y: rail.y }, steps: 3, delayMillis: 10 } }];
}

/**
 * Whether Previous step from the end skips the last step's start (B52): bubble's
 * last step takes 25ms, so the end counts as less than 25ms into it. Temporary:
 * press Previous at the end of every crumb when fixing B52.
 */
const skipsLastStep = (watch: PlayModel['watch']): boolean =>
  watch.status !== 'away' && watch.status !== 'loading' && arrayCrumbOf(watch.board.reply).template === 'bubble-exact-passes';

/** Whether playback is playing and about to reach the end. */
const nearEnd = (view: PlayModel): boolean =>
  view.playback.status === 'playing' && (view.secondsToEnd === null ? (view.toolbar?.slider ?? 0) > 90 : view.secondsToEnd < NEAR_END_S);

/** The free slots of the board, with where to click them. */
const freeSlots = (view: PlayModel, reply: string): { index: number; target: ClickTarget }[] =>
  view.clicks.slots.flatMap((target, index) => (target !== null && !lockedSlots(reply).includes(index) ? [{ index, target }] : []));

/** The acts a placeholder stands for now: a move, the try's ending, or what follows a replay. */
function chosen(view: PlayModel, act: Extract<Act, { type: 'move' | 'end' | 'then' }>): Act[] {
  const { watch, toolbar } = view;
  const speed = toolbar?.speed ?? '1×';
  const slow = parseFloat(speed) < 1;
  const chose = (label: string) => times(`speed:${label}`);
  const pickSpeed = (atLeast = 0) => pickWeighted(speedOptions(speed, chose, times('speedsCompared') > 0, atLeast)) ?? '2×';
  switch (act.type) {
    case 'move': {
      const below = toolbarBelow(view);
      const status = view.playback.status;
      const from: From = status === 'playing' || status === 'complete' ? status : 'paused';
      const move = pickWeighted(moveOptions(times, {
        from,
        stages: view.stages ?? 'one',
        exact: view.playback.status !== 'paused' || view.playback.exact,
        phase: watch.status === 'running' ? 'try' : watch.status === 'over' ? 'over' : 'replay',
        farFromEnd: (toolbar?.slider ?? 100) <= 85,
        slowNext: view.stages === 'one' && parseFloat(speed) < 0.75,
        backAtEnd: !skipsLastStep(watch),
        kept: view.slidesKept.length > 0,
        below,
      }));
      const acts = move === null ? [] : actsOf(move, { speed: pickSpeed(), firstPause: !pauseHeld, holdMs: random(800, 1500) });
      if (move === 'pause') pauseHeld = true;
      return move !== null && goesAway(move, below, times, Math.random()) ? [{ type: 'away' }, ...acts] : acts;
    }
    case 'end':
      return endingActs(endingOf(times, pickOne), slow ? pickSpeed(1) : null);
    case 'then':
      return thenActs(pickWeighted(thenOptions(watch.status === 'over', times)) ?? 'run');
    default:
      return act satisfies never;
  }
}

/** Keeps the plan in step with the page: a crumb shown, and the segment of the game it shows. */
function follow(view: PlayModel): void {
  const { watch, arrival } = view;
  if (arrival === null || watch.status === 'away' || watch.status === 'loading') return;
  if (plan.status === 'asking') step({ type: 'shown', arrival });
  if (plan.status !== 'game' || plan.arrival !== arrival) return;
  const segment = segmentOf(watch.status, watch.status === 'ready' ? watch.stages : null, watch.tries.length);
  // A segment whose acts are all done but still shown (a click that did nothing) is planned again, so the generator never stalls.
  if (sameSegment(plan.segment, segment) && plan.acts.length > 0) return;
  const rest = segment.kind === 'replay' && !rested;
  if (rest) rested = true;
  const moves = segment.kind === 'try' ? TRY_MOVES : REPLAY_MOVES;
  // A speed about to be chosen when the try ended is still chosen, so the list is not left open.
  const carried = pendingChoice(plan.acts, view.choice.status !== 'closed');
  step({ type: 'planned', segment, acts: [...carried, ...segmentActs(segment, { swap: Math.random() < 0.5, moves: pickWeighted(moves) ?? 3, rest })] });
}

/** One action for the act under way; `done` when it is the act's last. */
function doAct(view: PlayModel, act: Act, since: number | null): ActionTemplate[] {
  const now = Date.now();
  const done = (actions: ActionTemplate[]): ActionTemplate[] => {
    step({ type: 'done' });
    return actions;
  };
  const { playback, spots, watch } = view;
  const paused = playback.status === 'paused' || playback.status === 'complete';
  switch (act.type) {
    case 'button':
      if (act.name === 'back' && playback.status === 'complete' && skipsLastStep(watch)) return done(['Wait']);
      return done(at(spots.buttons[act.name]?.target));
    case 'rail':
      if (act.at === 'nearEnd') return done([railAt(view, 97) ?? railAt(view, 95) ?? 'Wait']);
      if (act.at === 'earlier') {
        const kept = view.slidesKept.filter((value) => Math.abs(value - (view.toolbar?.slider ?? -10)) > 1);
        const action = kept.length > 0 ? railAt(view, pickOne(kept) ?? 50) : null;
        return done(action === null ? railAnywhere(view) : [action]);
      }
      return done(railAnywhere(view));
    case 'drag':
      return done(drag(view, act.to === 'pastEnd'));
    case 'menu':
      return view.choice.status === 'open' ? done(['Wait']) : done(at(spots.menu?.target));
    case 'choose': {
      if (view.choice.status !== 'open') {
        step({ type: 'replaced', acts: [{ type: 'menu' }, act] });
        return ['Wait'];
      }
      return done(at(spots.options.find((option) => option.label === act.speed)?.target));
    }
    case 'hold':
      if (act.playing && paused) return at(spots.buttons.play?.target);
      if (act.playing && playback.status === 'idle') return done(['Wait']);
      if (since === null) step({ type: 'began', at: now });
      return since !== null && now - since >= act.ms ? done(['Wait']) : ['Wait'];
    case 'untilEnd':
      if (playback.status === 'complete' || watch.status !== 'running') return done(['Wait']);
      if (since === null) step({ type: 'began', at: now });
      if (since !== null && now - since >= MOST_UNTIL_END_MS) return done(at(spots.buttons.end?.target));
      return paused ? at(spots.buttons[act.by === 'next' ? 'next' : 'play']?.target) : ['Wait'];
    case 'gameSkip':
      return done(at(view.clicks.skip));
    case 'run':
      return done(at(view.clicks.run));
    case 'swap': {
      if (watch.status !== 'ready') return done(['Wait']);
      const { board } = watch;
      const free = freeSlots(view, board.reply).filter((slot) => board.status === 'free' || slot.index !== board.slot);
      const target = pickOne(free)?.target;
      return board.status === 'picked' ? done(at(target)) : at(target);
    }
    case 'away':
      return view.scroll.y < 1 ? done(['Wait']) : [wheelTo(view, 0)];
    case 'nextCrumb':
      chooseNext(view);
      return ['Wait'];
    case 'move':
    case 'end':
    case 'then':
      step({ type: 'replaced', acts: chosen(view, act) });
      return ['Wait'];
    default:
      return act satisfies never;
  }
}

/** One move for the plan, once nothing is to be waited for. */
function move(view: PlayModel): ActionTemplate[] {
  switch (plan.status) {
    case 'asking':
      if (!plan.startedOver) {
        // The run's first crumb is chosen here, as only now it is known whether this is a phone.
        if (plan.from === null) chooseNext(view);
        step({ type: 'startedOver', from: view.arrival });
        return [startOver(plan.reply)];
      }
      return view.path === CRUMBS_PATH ? ['Reload'] : backToCrumbs(view);
    case 'game': {
      if (view.path !== CRUMBS_PATH || view.arrival !== plan.arrival) {
        chooseNext(view);
        return ['Wait'];
      }
      // Previous step that seems to have done nothing is used once more: now it must go to an earlier step.
      if (view.backAgain) {
        const backY = scrollFirst({ type: 'button', name: 'back' }, view);
        return backY === null ? at(view.spots.buttons.back?.target) : [wheelTo(view, backY)];
      }
      const act = plan.acts.at(0);
      if (act === undefined) return ['Wait'];
      // Never act on the toolbar just before playback reaches the end: by the time the action came, it may have ended the try or need Replay.
      const toolbarAct = act.type === 'button' || act.type === 'rail' || act.type === 'drag' || act.type === 'move' || act.type === 'end';
      if (toolbarAct && nearEnd(view)) return ['Wait'];
      const docY = scrollFirst(act, view);
      return docY === null ? doAct(view, act, plan.since) : [wheelTo(view, docY)];
    }
    default:
      return plan satisfies never;
  }
}

/** What an aside is told: the play model, whether the plan asks for a new crumb (after startOver), and the plan's next act. */
export type AsideContext = { view: PlayModel; asking: boolean; next: Act['type'] | null };
/** A turn aside from the game (headerActions.ts): its actions, or null to go on with the game. */
export type AsideOf = (ctx: AsideContext) => ActionTemplate[] | null;

/** Whether the toolbar waits for a Next step with one stage, which plays to the next step. */
const nextUnderWay = (view: PlayModel): boolean =>
  view.waitFor === 'toolbar' && view.stages === 'one' && view.playback.status === 'landing' && view.playback.landing.action === 'Next step';

/**
 * One action of the playback spec's generator for the play model. `aside`, when given, is asked each
 * state once the plan follows the page, before the game acts, also while the toolbar waits for a Next
 * step with one stage, which the second Next step of Next twice does not wait for (playPlan.ts, nextDue).
 */
export function playStep(view: PlayModel, aside: AsideOf | null = null): ActionTemplate[] {
  add(view.did);
  follow(view);
  const waits = view.waitFor !== null && !(nextUnderWay(view) && plan.status === 'game' && nextDue(plan.acts));
  if (waits && !(aside !== null && nextUnderWay(view))) return ['Wait'];
  const next = plan.status === 'game' ? plan.acts.at(0)?.type ?? null : null;
  const turned = aside === null ? null : aside({ view, asking: plan.status === 'asking' && plan.startedOver, next });
  if (turned !== null) return turned;
  if (waits) return ['Wait'];
  if (view.path !== CRUMBS_PATH && view.path !== HOME_PATH) return backToCrumbs(view);
  // Only a phone scrolls to what is off screen (playReach.ts).
  return view.phone ? reaching(view, () => move(view)) : move(view);
}

/** The playback spec's action generator. */
export const playActions: ActionGenerator<ActionTemplate> = actions(() => playStep(playCell.current));
