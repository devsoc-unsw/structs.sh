// Moving between / and /crumbs, shared by the loading (3a.1), swapping
// (3a.2), running (3a.3) and ending (3a.4) specs: where the history entries
// around this one lead, and the actions that leave /crumbs or come back to it. It registers no extractor.
import type { ActionTemplate, State } from '@antithesishq/bombadil/browser';
import type { ClickTarget } from '../visualiser/clickTarget.ts';
import { CRUMBS_PATH, HOME_PATH, type CrumbsTargets } from './crumbsPage.ts';

/** The path of a URL, relative ones too, or null when it does not parse. */
export const pathOf = (url: string): string | null => {
  try {
    return new URL(url, 'http://127.0.0.1').pathname;
  } catch {
    return null;
  }
};

/** Where Back and Forward lead, as the specs' models keep it. */
export type History = {
  /** The previous history entry's path when it is in the app (history.state.idx > 0), else null. */
  back: string | null;
  /** The next history entry's path when it is on this origin, else null. */
  forward: string | null;
};

export function historyOf(state: State): History {
  const { back, forward } = state.navigationHistory;
  const idx = (state.window.history.state as { idx?: unknown } | null)?.idx;
  const previous = back.at(-1);
  const next = forward[0];
  const sameOrigin = next !== undefined && next.url.startsWith(`${state.window.location.origin}/`);
  return {
    back: typeof idx === 'number' && idx > 0 && previous !== undefined ? pathOf(previous.url) : null,
    forward: sameOrigin ? pathOf(next.url) : null,
  };
}

/** What the moves below need to know of a state. */
export type Whereabouts = History & { targets: CrumbsTargets };

export const click = (target: ClickTarget): ActionTemplate => ({ Click: { fingerprint: target.fingerprint, point: target.point } });
export const clicks = (targets: (ClickTarget | null)[]): ActionTemplate[] => targets.flatMap((target) => (target ? [click(target)] : []));

/** Ways to leave /crumbs for /: Go back, the home link, and browser Back when the entry before is in the app. */
export const leaving = (view: Whereabouts): ActionTemplate[] => [
  ...clicks([view.targets.goBack, view.targets.home]),
  ...(view.back === HOME_PATH ? (['Back'] as ActionTemplate[]) : []),
];

/** Ways back to /crumbs from /: a landing link, or Back or Forward to it. */
const comingBack = (view: Whereabouts): ActionTemplate[] => [
  ...clicks(view.targets.links),
  ...(view.back === CRUMBS_PATH ? (['Back'] as ActionTemplate[]) : []),
  ...(view.forward === CRUMBS_PATH ? (['Forward'] as ActionTemplate[]) : []),
];

/**
 * The ways back to /crumbs from /. When nothing leads back, even after
 * waiting (the reachability property has failed by then): Back to any page
 * in the app, else reload.
 */
export function backToCrumbs(view: Whereabouts): ActionTemplate[] {
  const back = comingBack(view);
  if (back.length > 0) return back;
  return view.back !== null ? ['Back'] : ['Reload'];
}
