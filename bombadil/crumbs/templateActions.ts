// Guided Bombadil actions for Checkpoint 3b (six array and tree templates):
// plays quicksort, bubble, insertion, avl, forced-order and upset (unseen
// first), exercising both click-swaps and keyboard-swaps (Tab + Enter/Space),
// driving curated solved/goal and missed/tie arrangements, setting 5× speed,
// checking mid-run readouts/heights/trees and dual-stage rewind/mid sync, and
// verifying ScoreCard totals at game over. Works on both desktop and phone.
import { actions, type ActionTemplate } from '@antithesishq/bombadil/browser';
import type { ActionGenerator } from '@antithesishq/bombadil';
import type { ClickTarget } from '../visualiser/clickTarget.ts';
import { pickOne, tally } from './crumbsChoice.ts';
import { startOver } from './crumbsCustom.ts';
import { backToCrumbs, click } from './crumbsNav.ts';
import { CRUMBS_PATH, HOME_PATH } from './crumbsPage.ts';
import { KEYS } from './keyEvents.ts';
import { tabsTo } from './keyPlan.ts';
import { planTransition, sameSegment, segmentOf, type Plan, type PlanEvent } from './playPlan.ts';
import { onScreen } from './reach.ts';
import { reaching, wheelTo } from './reachActions.ts';
import { FASTEST } from './runGuards.ts';
import { templateCell, type TemplateModel } from './templateExtractor.ts';
import { TEMPLATE_REPLIES, templateSegmentActs, type TemplateAct } from './templatePlan.ts';

const MOST_ACTS = 12;
const TAB: ActionTemplate = { PressKey: { code: KEYS.tab } };
const ENTER: ActionTemplate = { PressKey: { code: KEYS.enter } };
const SPACE: ActionTemplate = { PressKey: { code: KEYS.space } };

const { add, times } = tally();
const played = tally();
let plan: Plan<TemplateAct> = { status: 'asking', reply: TEMPLATE_REPLIES[0], from: null, startedOver: false };
const step = (event: PlanEvent<TemplateAct>): void => {
  plan = planTransition(plan, event);
};

const at = (target: ClickTarget | null | undefined): ActionTemplate[] => (target ? [click(target)] : ['Wait']);

function chooseNext(): void {
  const least = Math.min(...TEMPLATE_REPLIES.map((r) => played.times(`reply:${r}`)));
  const pool = TEMPLATE_REPLIES.filter((r) => played.times(`reply:${r}`) === least);
  const reply = pickOne(pool) ?? TEMPLATE_REPLIES[0];
  step({ type: 'chose', reply });
}

function heldFor(): number {
  if (plan.status === 'game' && plan.since === null) step({ type: 'began', at: Date.now() });
  return plan.status === 'game' && plan.since !== null ? Date.now() - plan.since : 0;
}

function scrollToolbar(view: TemplateModel, y: number | null | undefined): ActionTemplate | null {
  if (!view.phone || y === null || y === undefined || onScreen(y, view.scroll)) return null;
  return wheelTo(view, y + view.scroll.y);
}

function boxMid(box: { top: number; bottom: number } | undefined): number | null {
  return box === undefined ? null : (box.top + box.bottom) / 2;
}

function keySwap(view: TemplateModel, from: number, to: number): ActionTemplate[] | null {
  const { watch } = view;
  if (watch.status !== 'ready') {
    step({ type: 'done' });
    return null;
  }
  const picked = watch.board.status === 'picked' ? watch.board.slot : null;
  const wantSlot = picked === null ? from : picked === from ? to : picked;
  const stop = `slot:${wantSlot}` as const;
  const tabs = tabsTo(view.focus, stop, view.stops);
  if (tabs === null) return at(view.clicks.slots.at(wantSlot));
  if (tabs > 0) return [TAB];
  if (!view.focusSeen) return ['Wait'];
  if (picked === from && wantSlot === to) step({ type: 'done' });
  return [wantSlot % 2 === 0 ? ENTER : SPACE];
}

function clickSwap(view: TemplateModel, from: number, to: number): ActionTemplate[] | null {
  const { watch } = view;
  if (watch.status !== 'ready') {
    step({ type: 'done' });
    return null;
  }
  const picked = watch.board.status === 'picked' ? watch.board.slot : null;
  if (picked === null) return at(view.clicks.slots.at(from));
  if (picked !== from) return at(view.clicks.slots.at(picked));
  step({ type: 'done' });
  return at(view.clicks.slots.at(to));
}

function doAct(view: TemplateModel, act: TemplateAct): ActionTemplate[] | null {
  const { watch, spots } = view;
  const drop = (): null => {
    step({ type: 'done' });
    return null;
  };
  if (view.choice.status === 'open' && act.type !== 'speed') {
    return at(spots.menu?.target);
  }
  switch (act.type) {
    case 'swap':
      return act.method === 'key' ? keySwap(view, act.from, act.to) : clickSwap(view, act.from, act.to);
    case 'speed': {
      if (view.toolbar?.speed === FASTEST) return drop();
      const scroll = scrollToolbar(view, boxMid(spots.menu?.box));
      if (scroll !== null) return [scroll];
      if (view.choice.status === 'open') {
        const fast = spots.options.find((o) => o.label === FASTEST);
        step({ type: 'done' });
        return at(fast?.target);
      }
      return at(spots.menu?.target);
    }
    case 'run':
      if (watch.status !== 'ready') return drop();
      step({ type: 'done' });
      return at(view.clicks.run);
    case 'hold':
      if (watch.status !== 'running') return drop();
      return heldFor() >= act.ms ? drop() : ['Wait'];
    case 'pause': {
      if (watch.status !== 'running' || view.playback.status === 'complete') return drop();
      if (view.playback.status === 'paused') return drop();
      const scroll = scrollToolbar(view, boxMid(spots.buttons.play?.box));
      if (scroll !== null) return [scroll];
      step({ type: 'done' });
      return at(spots.buttons.play?.target);
    }
    case 'rewind': {
      if (watch.status !== 'running' || view.playback.status === 'idle') return drop();
      const scroll = scrollToolbar(view, boxMid(spots.buttons.start?.box));
      if (scroll !== null) return [scroll];
      step({ type: 'done' });
      return at(spots.buttons.start?.target);
    }
    case 'scrubMid': {
      if (watch.status !== 'running' || spots.rail === null) return drop();
      const scroll = scrollToolbar(view, spots.rail.y);
      if (scroll !== null) return [scroll];
      const x = Math.round((spots.rail.box.left + (spots.rail.box.right - spots.rail.box.left) * 0.5) * 10) / 10;
      step({ type: 'done' });
      return [{ Click: { fingerprint: spots.rail.fingerprint, point: { x, y: spots.rail.y } } }];
    }
    case 'finish': {
      if (watch.status !== 'running') return drop();
      step({ type: 'done' });
      return at(view.clicks.skip);
    }
    case 'next':
      chooseNext();
      return ['Wait'];
    default:
      return act satisfies never;
  }
}

function follow(view: TemplateModel): void {
  const { watch, arrival } = view;
  if (arrival === null || watch.status === 'away' || watch.status === 'loading') return;
  const asking = plan.status === 'asking';
  if (asking) step({ type: 'shown', arrival });
  if (asking && plan.status === 'game') played.add([`reply:${watch.board.reply}`]);
  if (plan.status !== 'game' || plan.arrival !== arrival) return;
  const segment = segmentOf(watch.status, watch.status === 'ready' ? watch.stages : null, watch.tries.length);
  if (sameSegment(plan.segment, segment) && plan.acts.length > 0) return;
  const acts = templateSegmentActs(segment, {
    reply: watch.board.reply,
    values: watch.board.values,
    dual: view.stages === 'two',
    over: watch.status === 'over',
    times,
  });
  step({ type: 'planned', segment, acts });
}

function nextAction(view: TemplateModel): ActionTemplate[] {
  switch (plan.status) {
    case 'asking':
      if (!plan.startedOver) {
        step({ type: 'startedOver', from: view.arrival });
        return [startOver(plan.reply)];
      }
      return view.path === CRUMBS_PATH ? ['Reload'] : backToCrumbs(view);
    case 'game': {
      if (view.path !== CRUMBS_PATH || view.arrival !== plan.arrival) {
        if (view.path !== CRUMBS_PATH && view.path !== HOME_PATH) return backToCrumbs(view);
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

export const templateActions: ActionGenerator<ActionTemplate> = actions(() => {
  const view = templateCell.current;
  add(view.did);
  follow(view);
  if (view.waitFor !== null) return ['Wait'];
  return view.phone ? reaching(view, () => nextAction(view)) : nextAction(view);
});
