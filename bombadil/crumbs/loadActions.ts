// Guided Bombadil actions for the loading spec (3a.1): choose a reply (the
// chooseReply custom action), then make a request: Reload, Try again while a
// notice is shown, or leave (Go back, the home link, browser Back) and come
// back (a landing link, Back or Forward). Replies not yet seen in the run are
// favoured, about one in five is slow, and a third of the slow ones is
// interrupted on purpose by a reload or by leaving. Otherwise, while a check
// is open (loadExtractor.ts, waitFor), it only waits. Nothing else on the
// landing page is clicked, and Back is never taken from the first entry,
// which would leave the site.
import { actions, type ActionTemplate } from '@antithesishq/bombadil/browser';
import type { ActionGenerator } from '@antithesishq/bombadil';
import { REPLIES, SLOW_MS, SLOW_PREFIX } from './crumbReplies.ts';
import { pickWeighted } from './crumbsChoice.ts';
import { chooseReply } from './crumbsCustom.ts';
import { backToCrumbs, click, clicks, leaving } from './crumbsNav.ts';
import { CRUMBS_PATH } from './crumbsPage.ts';
import { shouldScrollDownBeforeLeave } from './headerReach.ts';
import { loadCell, type LoadModel } from './loadExtractor.ts';
import { reaching, wheelTo } from './reachActions.ts';

const SLOW_CHANCE = 0.2;
const INTERRUPT_CHANCE = 1 / 3;
/**
 * When an interrupt may come, after the request. Well before the answer: a
 * page left between an answer's headers and its body logs an error (B51).
 */
const INTERRUPT_FROM_MS = 150;
const INTERRUPT_BEFORE_MS = SLOW_MS - 400;

/**
 * What the generator has set up. `chosen`: the cookie names the reply for the
 * next request. `asked`: a request was seen (by its subject), to be
 * interrupted at `interruptAt` (Date.now()) or not at all.
 */
type Plan =
  | { status: 'free' }
  | { status: 'chosen'; interruptAfter: number | null }
  | { status: 'asked'; subject: string; interruptAt: number | null };
type PlanEvent =
  | { type: 'chose'; interruptAfter: number | null }
  | { type: 'asked'; subject: string; now: number }
  | { type: 'interrupted' };

const FREE: Plan = { status: 'free' };

function planTransition(plan: Plan, event: PlanEvent): Plan {
  switch (event.type) {
    case 'chose':
      return { status: 'chosen', interruptAfter: event.interruptAfter };
    case 'asked': {
      const after = plan.status === 'chosen' ? plan.interruptAfter : null;
      return { status: 'asked', subject: event.subject, interruptAt: after === null ? null : event.now + after };
    }
    case 'interrupted':
      return FREE;
    default:
      return event satisfies never;
  }
}

let plan: Plan = FREE;

/** How often each word of the trace (loadExtractor.ts, did) came up in this run. Action closures survive reloads, unlike extractor state. */
const seen = new Map<string, number>();
const countSeen = (did: readonly string[]): void => did.forEach((word) => seen.set(word, (seen.get(word) ?? 0) + 1));

/** A reply's weight: high until seen in the run (slow or not), raised until seen twice. */
function replyWeight(name: string): number {
  const times = (seen.get(`reply:${name}`) ?? 0) + (seen.get(`reply:${SLOW_PREFIX}${name}`) ?? 0);
  return times === 0 ? 12 : times === 1 ? 3 : 1;
}

/** Chooses the next reply: one not seen yet more likely, slow one time in five; a third of slow ones are to be interrupted. */
function chooseNext(): ActionTemplate[] {
  const names = Object.keys(REPLIES);
  const total = names.reduce((sum, name) => sum + replyWeight(name), 0);
  let pick = Math.random() * total;
  const name = names.find((candidate) => (pick -= replyWeight(candidate)) < 0) ?? names[0];
  const slow = Math.random() < SLOW_CHANCE;
  const interrupt = slow && Math.random() < INTERRUPT_CHANCE;
  const interruptAfter = interrupt ? INTERRUPT_FROM_MS + Math.round(Math.random() * (INTERRUPT_BEFORE_MS - INTERRUPT_FROM_MS)) : null;
  plan = planTransition(plan, { type: 'chose', interruptAfter });
  return [chooseReply(slow ? `${SLOW_PREFIX}${name}` : name)];
}

/** A request from /crumbs: Reload, Try again while a notice is shown, or leaving (to come back). */
function onCrumbs(view: LoadModel): ActionTemplate[] {
  const owedGoBack = (seen.get('reached:goBack') ?? 0) === 0;
  const owedHome = (seen.get('reached:home') ?? 0) === 0;
  if (view.seen.kind === 'crumb' && shouldScrollDownBeforeLeave(view, owedGoBack || owedHome, Math.random())) {
    return [wheelTo(view, view.scroll.max + view.scroll.height / 2)];
  }
  if (view.phone && view.scroll.y >= 100) {
    const owed: ActionTemplate[] = [
      ...(owedGoBack && view.targets.goBack ? [click(view.targets.goBack)] : []),
      ...(owedHome && view.targets.home ? [click(view.targets.home)] : []),
    ];
    const headerWays = owed.length > 0 ? owed : clicks([view.targets.goBack, view.targets.home]);
    if (headerWays.length > 0) return headerWays;
  }
  const out = leaving(view);
  const retry = view.seen.kind === 'notice' ? clicks([view.targets.tryAgain]) : [];
  return pickWeighted<ActionTemplate[]>([
    [2, ['Reload']],
    [retry.length > 0 ? 4 : 0, retry],
    [out.length > 0 ? 3 : 0, out],
  ]) ?? ['Reload'];
}

/** Leaves or reloads while a slow request is under way. */
function interrupt(view: LoadModel): ActionTemplate[] {
  plan = planTransition(plan, { type: 'interrupted' });
  return [...(['Reload'] as ActionTemplate[]), ...leaving(view)];
}

/** The loading spec's action generator. */
export const loadActions: ActionGenerator<ActionTemplate> = actions(() => {
  const view = loadCell.current;
  countSeen(view.did);
  const now = Date.now();
  if (view.asks > 0 && view.subject !== null) plan = planTransition(plan, { type: 'asked', subject: view.subject, now });
  const due = plan.status === 'asked' && plan.subject === view.subject && plan.interruptAt !== null && now >= plan.interruptAt;
  if (due && view.askedAt !== null && now < view.askedAt + INTERRUPT_BEFORE_MS) return interrupt(view);
  if (view.waitFor !== null) return ['Wait'];
  const next = (): ActionTemplate[] => {
    if (plan.status !== 'chosen') return chooseNext();
    return view.path === CRUMBS_PATH ? onCrumbs(view) : backToCrumbs(view);
  };
  return view.phone ? reaching(view, next) : next();
});
