// Guided Bombadil actions for `linked-list-index-drift` (3c.1): executes
// curated OperationBuilder sequences (boundary invalid deletes, mid-queue
// invalidation on removal, empty-list delete, Clear operations, single-op
// removal, and unsolved / costly / cheap runs) using real clicks, typing,
// Backspace, Enter, and setDriftKind for the native <select>. Works on desktop
// and phone (scrolling off-screen controls via reaching).
import { actions, type ActionTemplate } from '@antithesishq/bombadil/browser';
import type { ActionGenerator } from '@antithesishq/bombadil';
import type { ClickTarget } from '../visualiser/clickTarget.ts';
import { startOver } from './crumbsCustom.ts';
import { click } from './crumbsNav.ts';
import { CRUMBS_PATH } from './crumbsPage.ts';
import { setDriftKind } from './driftCustom.ts';
import { driftCell, type DriftModel } from './driftExtractor.ts';
import { driftGameActs, type DriftAct } from './driftPlan.ts';
import { KEYS } from './keyEvents.ts';
import { reaching } from './reachActions.ts';
import { FASTEST } from './runGuards.ts';

const BACKSPACE: ActionTemplate = { PressKey: { code: 8 } };
const ENTER: ActionTemplate = { PressKey: { code: KEYS.enter } };
const escapeRegex = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const at = (target: ClickTarget | null | undefined): ActionTemplate[] => (target ? [click(target)] : ['Wait']);

type Plan =
  | { status: 'asking'; from: string | null; startedOver: boolean }
  | { status: 'game'; arrival: string; segKey: string; acts: DriftAct[]; since: number | null };

let gameIndex = 0;
let plan: Plan = { status: 'asking', from: null, startedOver: false };

function stepDone(): void {
  if (plan.status === 'game') plan = { ...plan, acts: plan.acts.slice(1), since: null };
}

function heldFor(): number {
  if (plan.status !== 'game') return 0;
  if (plan.since === null) plan = { ...plan, since: Date.now() };
  return Date.now() - (plan.since ?? Date.now());
}

/** Drives one `<input>` (`value` or `index`) to `want` via Click, Backspace, and TypeText. */
function driveInput(
  view: DriftModel,
  which: 'value' | 'index',
  current: string,
  want: string,
): ActionTemplate[] | null {
  if (current === want) return null;
  const target = which === 'value' ? view.seen?.spots.valueInput : view.seen?.spots.indexInput;
  if (view.focused !== which) return at(target);
  if (!want.startsWith(current) || current.length > want.length) return [BACKSPACE];
  const rest = want.slice(current.length);
  return [{ TypeText: { text: { Regexp: escapeRegex(rest) } } }];
}

function doAct(view: DriftModel, act: DriftAct): ActionTemplate[] | null {
  const seen = view.seen;
  if (seen === null) return ['Wait'];
  const { editor, spots } = seen;

  if (spots.speed?.open && act.type !== 'speed') return at(spots.speed.target);

  switch (act.type) {
    case 'draft': {
      if (editor.kind !== act.kind) return [setDriftKind(act.kind)];
      if (act.kind === 'insert') {
        const vAct = driveInput(view, 'value', editor.valueInput, act.value);
        if (vAct !== null) return vAct;
      }
      const iAct = driveInput(view, 'index', editor.indexInput, act.index);
      if (iAct !== null) return iAct;
      // Hold one frame on the completed draft so the hint & disabled state are checked, then finish.
      if (heldFor() < 150) return ['Wait'];
      stepDone();
      return null;
    }
    case 'addOp': {
      const wantKind = act.op.kind;
      if (editor.kind !== wantKind) return [setDriftKind(wantKind)];
      if (act.op.kind === 'insert') {
        const vAct = driveInput(view, 'value', editor.valueInput, String(act.op.value));
        if (vAct !== null) return vAct;
      }
      const iAct = driveInput(view, 'index', editor.indexInput, String(act.op.index));
      if (iAct !== null) return iAct;
      if (editor.addDisabled) {
        stepDone();
        return null;
      }
      stepDone();
      if (act.byEnter && (view.focused === 'index' || view.focused === 'value')) return [ENTER];
      return at(spots.addBtn);
    }
    case 'remove': {
      const btn = spots.removeBtns.at(act.index);
      if (!btn) return ['Wait'];
      stepDone();
      return [click(btn)];
    }
    case 'clear': {
      if (editor.clearDisabled) {
        stepDone();
        return null;
      }
      stepDone();
      return at(spots.clearBtn);
    }
    case 'speed': {
      if (spots.speed === null || spots.speed.label === FASTEST) {
        stepDone();
        return null;
      }
      if (spots.speed.open) {
        stepDone();
        return at(spots.speed.fastest);
      }
      return at(spots.speed.target);
    }
    case 'run': {
      if (view.status !== 'ready' || editor.runDisabled) {
        stepDone();
        return null;
      }
      stepDone();
      return at(spots.run);
    }
    case 'hold': {
      if (view.status !== 'running') {
        stepDone();
        return null;
      }
      return heldFor() >= act.ms ? (stepDone(), null) : ['Wait'];
    }
    case 'skip': {
      if (view.status !== 'running') {
        stepDone();
        return null;
      }
      if (!spots.skip) return ['Wait'];
      stepDone();
      return [click(spots.skip)];
    }
    case 'next': {
      gameIndex += 1;
      plan = { status: 'asking', from: view.arrival, startedOver: false };
      return ['Wait'];
    }
    default:
      return act satisfies never;
  }
}

function follow(view: DriftModel): void {
  if (view.arrival === null || view.loading) return;
  if (plan.status === 'asking') {
    if (plan.startedOver && plan.from !== view.arrival && view.seen !== null) {
      plan = { status: 'game', arrival: view.arrival, segKey: '', acts: [], since: null };
    }
    return;
  }
  if (view.seen === null) return;
  if (plan.arrival !== view.arrival) {
    plan = { status: 'asking', from: view.arrival, startedOver: false };
    return;
  }
  const phase = view.status === 'over' ? 'over' : view.status === 'running' || view.status === 'scoring' ? 'running' : 'before';
  const segKey = `${phase}:${view.triesCount}`;
  if (plan.segKey !== segKey) {
    plan = { ...plan, segKey, acts: driftGameActs(gameIndex, view.triesCount, phase), since: null };
  }
}

function nextAction(view: DriftModel): ActionTemplate[] {
  switch (plan.status) {
    case 'asking':
      if (!plan.startedOver) {
        plan = { status: 'asking', from: view.arrival, startedOver: true };
        return [startOver('index-drift')];
      }
      return view.path === CRUMBS_PATH ? ['Reload'] : ['Back'];
    case 'game': {
      if (view.status === 'scoring') return ['Wait'];
      for (let i = 0; i < 8; i += 1) {
        const first = plan.status === 'game' ? plan.acts.at(0) : undefined;
        if (first === undefined) return ['Wait'];
        const res = doAct(view, first);
        if (res !== null) return res;
      }
      return ['Wait'];
    }
    default:
      return plan satisfies never;
  }
}

export const driftActions: ActionGenerator<ActionTemplate> = actions(() => {
  const view = driftCell.current;
  follow(view);
  if (view.waitFor !== null) return ['Wait'];
  return view.phone ? reaching(view, () => nextAction(view)) : nextAction(view);
});
