// Guided mouse-only Bombadil actions for the drawing mouse spec (3a.7e): no
// PressKey, only Click, MouseDrag, ScrollUp, ScrollDown, startOver, Reload,
// dropSelection, Back and Wait. Plays one-stage and two-stage array crumbs in turn (unseen
// templates first, prioritising non-'long' templates while natural 5× runs are
// still owed), dragging to pan (inside, past the stage edge, and across onto
// the other drawing), wheeling to zoom (in, out, off-centre, and to the 0.3/3
// limits), clicking a following drawing during a run and leaving it alone, dead drags/wheels outside drawings,
// swapping and running after moves, and letting 5× runs finish by themselves
// with a drawing moved on both one and two stages.
import { actions, type ActionTemplate } from '@antithesishq/bombadil/browser';
import type { ActionGenerator } from '@antithesishq/bombadil';
import type { ClickTarget } from '../visualiser/clickTarget.ts';
import { ARRAY_REPLIES, chooseArrayReply, pickOne, pickWeighted, tally } from './crumbsChoice.ts';
import { startOver } from './crumbsCustom.ts';
import { dropSelection } from '../shared/textSelection.ts';
import { backToCrumbs, click } from './crumbsNav.ts';
import { CRUMBS_PATH } from './crumbsPage.ts';
import { twoStages } from './keyPlan.ts';
import { mouseCell, type MouseModel } from './mouseExtractor.ts';
import { deadWheelDelta, drawingScrollDocY, PHONE_SIZES } from './mousePhone.ts';
import { clampPoint, dragEndpoints, limitWheel, segmentActs, wheelOrigin, type Act } from './mousePlan.ts';
import { timeOf } from './mouseWords.ts';
import { runLengthOf } from './naturalRuns.ts';
import { planTransition, sameSegment, segmentOf, type Plan, type PlanEvent } from './playPlan.ts';
import { reaching, wheelTo } from './reachActions.ts';
import { FASTEST } from './runGuards.ts';
import { lockedSlots } from './swapWatch.ts';

const AFTER_REFIT_MS = 300;
/** A run whose step does not change for this long is skipped: runMovesOn fails at 10s, so a stuck run, or a false 5×, still shows. */
const MAX_STALL_MS = 12000;
/** A tree draws nothing as its run begins: an act on it waits at most this long for it. */
const UNDRAWN_MS = 4000;
const MOST_ACTS = 12;

let plan: Plan<Act> = { status: 'asking', reply: ARRAY_REPLIES[0], from: null, startedOver: false };
const step = (event: PlanEvent<Act>): void => {
  plan = planTransition(plan, event);
};
const { add, times } = tally();
const game = tally();
let wheeledAtLimit = false;
let naturalNext = false;

const chance = (p: number): boolean => Math.random() < p;
const at = (target: ClickTarget | null | undefined): ActionTemplate[] => (target ? [click(target)] : ['Wait']);
const settling = (view: MouseModel): boolean => view.refittedAt !== null && Date.now() - view.refittedAt < AFTER_REFIT_MS;
const blank = (view: MouseModel, drawing: number): boolean =>
  view.cameras.at(drawing)?.status === 'following' && view.views.at(drawing) === null && !settling(view);

function chooseNext(): void {
  const twoCount = ARRAY_REPLIES.filter((r) => twoStages(r)).reduce((s, r) => s + game.times(`reply:${r}`), 0);
  const oneCount = ARRAY_REPLIES.filter((r) => !twoStages(r)).reduce((s, r) => s + game.times(`reply:${r}`), 0);
  const wantTwo = times('held:natural:two') === 0 && times('held:natural:one') > 0 ? true : twoCount < oneCount;
  const owedNat = times(wantTwo ? 'held:natural:two' : 'held:natural:one') === 0;
  const pool = ARRAY_REPLIES.filter((r) => twoStages(r) === wantTwo && (!owedNat || runLengthOf(r) !== 'long'));
  const among = pool.length > 0 ? pool : ARRAY_REPLIES;
  step({ type: 'chose', reply: chooseArrayReply((r) => game.times(`reply:${r}`), among) });
}

function wheelAction(origin: { x: number; y: number }, deltaY: number): ActionTemplate {
  const distance = Math.max(10, Math.round(Math.abs(deltaY)));
  return deltaY < 0 ? { ScrollUp: { origin, distance } } : { ScrollDown: { origin, distance } };
}

function visitAction(view: MouseModel, drawing: number): ActionTemplate | null {
  const stage = view.stages.at(drawing);
  if (!stage) return null;
  const other = view.stages.length === 2 ? view.stages[1 - drawing] : null;
  const stageTag = view.stages.length === 2 ? 'two' : 'one';
  const time = timeOf(view.watch.status) ?? 'idle';
  const ow = (w: string) => (times(w) === 0 ? 8 : 0);
  type MoveKind = 'dragIn' | 'dragOut' | 'dragAcross' | 'wheelIn' | 'wheelOut';
  const options: [number, MoveKind][] = [
    [2 + ow(`drag:${stageTag}`) + ow(`drag:${time}`), 'dragIn'],
    [1 + ow('drag:outside'), 'dragOut'],
    [other ? 1 + ow('drag:across') : 0, 'dragAcross'],
    [2 + ow(`wheel:in:${stageTag}`) + ow(`wheel:in:${time}`) + ow('wheel:offCentre'), 'wheelIn'],
    [2 + ow(`wheel:out:${stageTag}`) + ow(`wheel:out:${time}`) + ow('wheel:offCentre'), 'wheelOut'],
  ];
  const chosen = pickWeighted(options.filter(([w]) => w > 0)) ?? 'dragIn';
  if (chosen === 'wheelIn' || chosen === 'wheelOut') {
    const offCentre = times('wheel:offCentre') === 0 || chance(0.65);
    const origin = wheelOrigin(stage, offCentre, view.viewport);
    return origin ? wheelAction(origin, chosen === 'wheelIn' ? -140 : 160) : null;
  }
  const mode = chosen === 'dragAcross' ? 'across' : chosen === 'dragOut' ? 'outside' : 'inside';
  const ends = dragEndpoints(stage, mode, view.viewport, other) ?? dragEndpoints(stage, 'inside', view.viewport);
  return ends ? { MouseDrag: { from: ends.from, to: ends.to, steps: 4, delayMillis: 10 } } : null;
}

function outsidePoint(view: MouseModel): { x: number; y: number } | null {
  if (view.phone) {
    const p = view.wheelFrom;
    const insideAny = view.stages.some((s) => p.x >= s.x && p.x <= s.x + s.width && p.y >= s.y && p.y <= s.y + s.height);
    return insideAny ? null : p;
  }
  const first = view.stages[0];
  if (!first) return null;
  const raw = first.x >= 24 ? { x: first.x - 20, y: first.y + first.height / 2 } : { x: view.viewport.width - 12, y: first.y + first.height / 2 };
  const p = clampPoint(raw, view.viewport, 6);
  const insideAny = view.stages.some((s) => p.x >= s.x && p.x <= s.x + s.width && p.y >= s.y && p.y <= s.y + s.height);
  return insideAny ? null : p;
}

/** Since when the first act is held (ms); it begins now when it was not. */
function heldFor(): number {
  if (plan.status === 'game' && plan.since === null) step({ type: 'began', at: Date.now() });
  return plan.status === 'game' && plan.since !== null ? Date.now() - plan.since : 0;
}

function doAct(view: MouseModel, act: Act): ActionTemplate[] | null {
  const { watch, clicks } = view;
  const drop = (): null => {
    step({ type: 'done' });
    return null;
  };
  if (clicks.speed?.open && act.type !== 'speed') return at(clicks.speed.target);
  const needsSettled = act.type === 'visit' || act.type === 'limit' || act.type === 'clickDrawing' || act.type === 'deadDrag' || act.type === 'deadWheel' || act.type === 'resize';
  if (needsSettled && settling(view)) return ['Wait'];
  if ((act.type === 'visit' || act.type === 'limit' || act.type === 'clickDrawing') && blank(view, act.drawing)) {
    return watch.status === 'running' && heldFor() < UNDRAWN_MS ? ['Wait'] : drop();
  }
  if (act.type === 'visit' || act.type === 'limit' || act.type === 'clickDrawing' || act.type === 'deadDrag') {
    const docY = drawingScrollDocY(view.stages.at(act.drawing), view);
    if (docY !== null) return [wheelTo(view, docY)];
  }

  switch (act.type) {
    case 'visit': {
      if (act.left <= 0) return drop();
      const action = visitAction(view, act.drawing);
      if (action === null) return drop();
      step({ type: 'replaced', acts: [{ ...act, left: act.left - 1 }] });
      return [action];
    }
    case 'limit': {
      const cam = view.cameras.at(act.drawing);
      const stage = view.stages.at(act.drawing);
      const next = !cam || !stage || act.left <= 0 ? null : limitWheel(cam, act.way, wheeledAtLimit);
      if (next === null) {
        wheeledAtLimit = false;
        return drop();
      }
      wheeledAtLimit = cam?.status === 'moved' && (act.way === 'in' ? cam.view.scale >= 3 : cam.view.scale <= 0.3);
      const origin = wheelOrigin(stage!, false, view.viewport);
      if (origin === null) return drop();
      step({ type: 'replaced', acts: [{ ...act, left: act.left - 1 }] });
      return [wheelAction(origin, next.deltaY)];
    }
    case 'clickDrawing': {
      const target = view.drawingTargets.at(act.drawing);
      step({ type: 'done' });
      return target ? [click(target)] : null;
    }
    case 'deadDrag': {
      const stage = view.stages.at(act.drawing);
      const from = outsidePoint(view);
      const to = stage ? wheelOrigin(stage, false, view.viewport) : null;
      step({ type: 'done' });
      return from && to ? [{ MouseDrag: { from, to, steps: 4, delayMillis: 10 } }] : null;
    }
    case 'deadWheel': {
      const origin = outsidePoint(view);
      step({ type: 'done' });
      return origin ? [wheelAction(origin, deadWheelDelta(view.views, view.phone, view.scroll))] : null;
    }
    case 'swap': {
      if (watch.status !== 'ready') return drop();
      const locked = lockedSlots(watch.board.reply);
      const free = clicks.slots.flatMap((t, i) => (t && !locked.includes(i) ? [{ i, t }] : []));
      if (free.length < 2) return drop();
      if (watch.board.status === 'free') return [click(pickOne(free)!.t)];
      const pickedSlot = watch.board.slot;
      const other = pickOne(free.filter((s) => s.i !== pickedSlot));
      step({ type: 'done' });
      return other ? [click(other.t)] : null;
    }
    case 'speed': {
      if (clicks.speed === null || clicks.speed.label === FASTEST) return drop();
      // Temporary (B63): the 373px Speed list overflows a 390px-tall landscape phone; turn back to portrait first.
      if (view.phone && view.viewport.height < 420 && !clicks.speed.open) return [{ SetViewport: PHONE_SIZES.portrait }];
      if (clicks.speed.open) {
        step({ type: 'done' });
        return at(clicks.speed.fastest?.target);
      }
      return at(clicks.speed.target);
    }
    case 'run':
      if (watch.status !== 'ready') return drop();
      step({ type: 'done' });
      return at(clicks.run);
    case 'hold': {
      if (watch.status !== 'running') return drop();
      return heldFor() >= act.ms ? drop() : ['Wait'];
    }
    case 'skip':
      if (watch.status !== 'running') return drop();
      step({ type: 'done' });
      return at(clicks.skip);
    case 'naturalWait': {
      if (watch.status !== 'running') return drop();
      return Date.now() - view.progressSince >= MAX_STALL_MS ? at(clicks.skip) : ['Wait'];
    }
    case 'resize':
      step({ type: 'done' });
      return [{ SetViewport: PHONE_SIZES[act.size] }];
    case 'next':
      chooseNext();
      return ['Wait'];
    default:
      return act satisfies never;
  }
}

function follow(view: MouseModel): void {
  const { watch, arrival } = view;
  if (arrival === null || watch.status === 'away' || watch.status === 'loading') return;
  const asking = plan.status === 'asking';
  if (asking) step({ type: 'shown', arrival });
  if (asking && plan.status === 'game') game.add([`reply:${watch.board.reply}`]);
  if (plan.status !== 'game' || plan.arrival !== arrival) return;
  const segment = segmentOf(watch.status, watch.status === 'ready' ? watch.stages : null, watch.tries.length);
  if (sameSegment(plan.segment, segment) && plan.acts.length > 0) return;
  wheeledAtLimit = false;
  const reply = watch.board.reply;
  const drawings = view.cameras.length;
  const natWord = drawings === 2 ? 'held:natural:two' : 'held:natural:one';
  if (segment.kind === 'before' || (segment.kind === 'replay' && watch.status !== 'over')) {
    naturalNext = runLengthOf(reply) !== 'long' && (times(natWord) === 0 || chance(0.25));
  }
  const natural = segment.kind === 'try' ? naturalNext && view.clicks.speed?.label === FASTEST && runLengthOf(reply) !== 'long' : naturalNext;
  const acts = segmentActs(segment, { drawings, over: watch.status === 'over', reply, natural, times, chance, weigh: pickWeighted, phone: view.phone, viewport: view.viewport });
  step({ type: 'planned', segment, acts });
}

function nextAction(view: MouseModel): ActionTemplate[] {
  switch (plan.status) {
    case 'asking':
      if (!plan.startedOver) {
        step({ type: 'startedOver', from: view.arrival });
        return [startOver(plan.reply)];
      }
      return view.path === CRUMBS_PATH ? ['Reload'] : backToCrumbs(view);
    case 'game': {
      if (view.path !== CRUMBS_PATH || view.arrival !== plan.arrival) {
        chooseNext();
        return ['Wait'];
      }
      for (let i = 0; i < MOST_ACTS; i += 1) {
        const first = plan.status === 'game' ? plan.acts.at(0) : undefined;
        if (first === undefined) return ['Wait'];
        const action = doAct(view, first);
        if (action !== null) return action;
      }
      return ['Wait'];
    }
    default:
      return plan satisfies never;
  }
}

export const mouseActions: ActionGenerator<ActionTemplate> = actions(() => {
  const view = mouseCell.current;
  add(view.did);
  follow(view);
  // A drag may leave text selected, which Linux would drag on the next press.
  if (view.selected) return [dropSelection()];
  if (view.waitFor !== null) return ['Wait'];
  return view.phone ? reaching(view, () => nextAction(view)) : nextAction(view);
});
