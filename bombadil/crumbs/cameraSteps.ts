// The steps of the drawing keys spec's generator (3a.7c, cameraActions.ts)
// that the header keys spec's (3a.7d, headerKeyActions.ts) takes as they
// are: the next crumb (one-stage and two-stage ones in turn, unseen
// templates first), a key pressed only where the page has the focus the
// watch says, the acts of cameraPlan.ts (visits to a drawing, a zoom to its
// limit, dead camera keys, holds, swaps, Run and Skip by keys), and the loop
// that Tabs to the stop of the first act before it is done. Within 300ms of a
// refit no camera key is pressed. It registers no extractor: the generators
// give it their model, plan and tally.
import type { ActionTemplate } from '@antithesishq/bombadil/browser';
import { CAMERA_KEYS, cameraKeyOf } from './cameraKeys.ts';
import { deadKeyOf, limitKey, stopOf, visitOptions, type Act, type Times } from './cameraPlan.ts';
import type { CameraModel } from './cameraReader.ts';
import { stopAt, timeOf } from './cameraWords.ts';
import { ARRAY_REPLIES, chooseArrayReply, pickOne, pickWeighted } from './crumbsChoice.ts';
import { KEYS } from './keyEvents.ts';
import { tabsTo, twoStages } from './keyPlan.ts';
import type { PlanEvent } from './playPlan.ts';
import { swapActs } from './toolKeyVisits.ts';
import { TOOL_KEYS } from './toolKeys.ts';

/** At most this many acts are looked through in one state before it waits. */
const MOST_ACTS = 12;
/** No camera key within this long of a refit: the client fits again two frames after a new layout. */
const AFTER_REFIT_MS = 300;
export const TAB: ActionTemplate = { PressKey: { code: KEYS.tab } };

/** What the steps read of the model. */
export type StepView = Pick<CameraModel, 'watch' | 'cameras' | 'views' | 'away' | 'resting' | 'refittedAt' | 'focus' | 'focusSeen' | 'stops'>;

/** What a generator gives the steps: its plan's events, since when the hold under way began, its tally, and its way on to the next crumb. */
export type StepHooks = { step: (event: PlanEvent<Act>) => void; since: () => number | null; times: Times; next: () => void };

const enterOrSpace = (): number => pickOne([KEYS.enter, KEYS.space]) ?? KEYS.enter;

/** The next array reply: with the number of stages played least (`played`: how often a reply's game was), unseen templates first. */
export function nextArrayReply(played: (reply: string) => number): string {
  const games = (two: boolean) => ARRAY_REPLIES.filter((reply) => twoStages(reply) === two).reduce((sum, reply) => sum + played(reply), 0);
  const two = games(true) < games(false);
  return chooseArrayReply(played, ARRAY_REPLIES.filter((reply) => twoStages(reply) === two));
}

/** Whether a camera key must wait: it would come within 300ms of a refit. */
export const settling = (view: StepView): boolean => view.refittedAt !== null && Date.now() - view.refittedAt < AFTER_REFIT_MS;

/** Whether a drawing shows nothing to move (a tree before a run): keys on it do nothing, so a visit is dropped. */
export const blank = (view: StepView, drawing: number): boolean =>
  view.cameras.at(drawing)?.status === 'following' && view.views.at(drawing) === null && !settling(view);

/** The steps of cameraPlan.ts's acts, for one generator. */
export function createCameraSteps(hooks: StepHooks) {
  const { step, times } = hooks;
  /** Whether the zoom of the limit act under way was pressed at its limit. */
  let pressedAtLimit = false;

  /** A key on the focused stop, only when the page has the focus where the watch says; else on to the next crumb. */
  function press(view: StepView, code: number): ActionTemplate[] {
    if (!view.focusSeen) {
      hooks.next();
      return ['Wait'];
    }
    return [{ PressKey: { code } }];
  }

  /** The Tabs to the stop of an act: 0 when it needs none, null when it has none now (the act is dropped). */
  function tabsFor(view: StepView, act: Act): number | null {
    const stop = stopOf(act, (place) => stopAt(place, view.stops));
    return stop === null ? (act.type === 'dead' ? null : 0) : tabsTo(view.focus, stop, view.stops);
  }

  /** One action for the act under way; null when it is done without one. */
  function doAct(view: StepView, act: Act): ActionTemplate[] | null {
    const { watch } = view;
    const replace = (...acts: Act[]): null => {
      step({ type: 'replaced', acts });
      return null;
    };
    // A camera key waits out a refit before its act moves on.
    const camera = act.type === 'visit' || act.type === 'limit' || act.type === 'dead' || (act.type === 'key' && cameraKeyOf(act.code) !== null);
    if (camera && settling(view)) return ['Wait'];
    switch (act.type) {
      case 'key':
        step({ type: 'done' });
        return press(view, act.code);
      case 'visit': {
        const camera = view.cameras.at(act.drawing);
        const time = timeOf(watch.status);
        if (act.left <= 0 || camera === undefined || time === null || blank(view, act.drawing)) return replace();
        const code = pickWeighted(visitOptions(times, { stage: view.cameras.length === 2 ? 'two' : 'one', time, away: view.away.at(act.drawing) === true })) ?? CAMERA_KEYS.up;
        step({ type: 'replaced', acts: [{ ...act, left: act.left - 1 }] });
        return press(view, code);
      }
      case 'limit': {
        const camera = view.cameras.at(act.drawing);
        const key = camera === undefined || act.left <= 0 || blank(view, act.drawing) ? null : limitKey(camera, act.way, pressedAtLimit);
        if (key === null) {
          pressedAtLimit = false;
          return replace();
        }
        pressedAtLimit = camera?.status === 'moved' && (act.way === 'in' ? camera.view.scale >= 3 : camera.view.scale <= 0.3);
        step({ type: 'replaced', acts: [{ ...act, left: act.left - 1 }] });
        return press(view, CAMERA_KEYS[key]);
      }
      case 'dead': {
        const code = deadKeyOf(times, pickWeighted, view.away.some(Boolean), view.resting);
        step({ type: 'done' });
        return code === null ? null : press(view, code);
      }
      case 'hold': {
        if (watch.status !== 'running') return replace();
        if (hooks.since() === null) step({ type: 'began', at: Date.now() });
        const since = hooks.since();
        return since !== null && Date.now() - since >= act.ms ? replace() : ['Wait'];
      }
      case 'swap': {
        // A swap by keys: Enter on a free slot, Right to the next free one, Escape there.
        const keys = swapActs(watch, pickOne(['enter', 'space'] as const) ?? 'enter', pickOne).flatMap((swap): Act[] =>
          swap.type === 'key' && !swap.key.startsWith('digit:') ? [{ type: 'key', stop: swap.stop, code: TOOL_KEYS[swap.key as keyof typeof TOOL_KEYS] }] : swap.type === 'swap' ? [{ type: 'swap' }] : []);
        return replace(...keys);
      }
      case 'run':
        return replace(...(watch.status === 'ready' ? [{ type: 'key', stop: 'run', code: enterOrSpace() } as const] : []));
      case 'skip':
        return replace(...(watch.status === 'running' ? [{ type: 'key', stop: 'skip', code: enterOrSpace() } as const] : []));
      case 'next':
        hooks.next();
        return ['Wait'];
      default:
        return act satisfies never;
    }
  }

  /** A new segment starts with no limit act under way. */
  function dropLimit(): void {
    pressedAtLimit = false;
  }

  return { press, tabsFor, doAct, dropLimit };
}

/** What the loop needs of a plan: its first act (undefined when none or no game), and that it was done. */
export type ActQueue<A> = { first: () => A | undefined; done: () => void };

/** One action for a plan's acts: Tabs to the stop of the first (`tabsFor`), then the act (`doAct`); acts done without an action are passed on the way. */
export function playActs<A>(queue: ActQueue<A>, tabsFor: (act: A) => number | null, doAct: (act: A) => ActionTemplate[] | null): ActionTemplate[] {
  for (let i = 0; i < MOST_ACTS; i++) {
    const act = queue.first();
    if (act === undefined) return ['Wait'];
    const tabs = tabsFor(act);
    if (tabs === null) queue.done();
    else if (tabs > 0) return [TAB];
    else {
      const action = doAct(act);
      if (action !== null) return action;
    }
  }
  return ['Wait'];
}
