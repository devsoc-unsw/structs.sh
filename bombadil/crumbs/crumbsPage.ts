// Reads /crumbs for the loading spec (3a.1): whether it says it is loading,
// shows a notice with Try again, or shows a crumb (its eyebrow, rules, goal,
// tries, slots or lists, and target tree), and where the controls that ask
// again or leave can be clicked (Go back and the home link once scrolled to
// on a phone, reachPage.ts). Class names are hashed by CSS modules, so
// parts are found by role, label and position, never by class.
import { clickTarget, type ClickTarget } from '../visualiser/clickTarget.ts';
import type { SeenPage } from './loadWatch.ts';
import { reachTarget } from './reachPage.ts';

export const CRUMBS_PATH = '/crumbs';
export const HOME_PATH = '/';
export const LABELS = { tryAgain: 'Try again', goBack: 'Go back', home: 'structs.sh home' } as const;
const LOADING_TEXT = 'Loading today’s crumb…';

export const textOf = (el: Element | null | undefined): string => el?.textContent?.trim() ?? '';

type Slot = { value: string; locked: boolean };

/** A slot's value and lock. A lock icon without `disabled`, or `disabled` without the icon, is shown in the value, so it differs. */
export function slotOf(button: HTMLButtonElement): Slot {
  const icon = button.querySelector('svg') !== null;
  const value = textOf(button);
  return { value: icon === button.disabled ? value : `${value} (disabled ${button.disabled}, lock icon ${icon})`, locked: button.disabled };
}

/** The values of a list row (OperationBuilder.tsx), or null. */
const listOf = (doc: Document, label: string): string[] | null => {
  const list = doc.querySelector(`main ol[aria-label="${label}"]`);
  return list ? Array.from(list.querySelectorAll('li'), (item) => textOf(item)) : null;
};

/** The crumb the page shows, read part by part; parts it does not show are null. */
function readCrumb(doc: Document, rules: Element): SeenPage {
  const slots = doc.querySelector('main [role="group"][aria-label="Crumb array"]');
  const tree = doc.querySelector('main figure[aria-label="Target tree"] svg');
  return {
    kind: 'crumb',
    // The eyebrow is the first child of the header just before the rules.
    eyebrow: textOf(rules.previousElementSibling?.firstElementChild),
    title: textOf(rules.querySelector('h1')),
    rule: textOf(rules.querySelector('p')),
    goal: textOf(doc.querySelector('main output[aria-label="Goal"]')),
    triesLeft: textOf(doc.querySelector('main output[aria-labelledby="crumbs-tries-label"]')),
    slots: slots ? Array.from(slots.querySelectorAll<HTMLButtonElement>(':scope > button'), slotOf) : null,
    start: listOf(doc, 'Start list'),
    target: listOf(doc, 'Target list'),
    targetTree: tree ? Array.from(tree.querySelectorAll('text'), (text) => textOf(text)) : null,
  };
}

/** The Try again button beside a notice, or null. */
const tryAgainButton = (doc: Document): HTMLButtonElement | null =>
  Array.from(doc.querySelectorAll<HTMLButtonElement>('main button')).find((button) => textOf(button) === LABELS.tryAgain) ?? null;

/** The notices: alerts beside a Try again button (Play.tsx has alerts of its own, inside the game). */
const noticeAlerts = (doc: Document): Element[] =>
  Array.from(doc.querySelectorAll('main [role="alert"]')).filter((alert) => alert.parentElement?.querySelector('button') === tryAgainButton(doc));

/** What /crumbs shows, or `away` on another path. */
export function readCrumbsPage(doc: Document, win: Window): SeenPage {
  if (win.location.pathname !== CRUMBS_PATH) return { kind: 'away' };
  const main = doc.querySelector('main');
  const loading = main ? Array.from(main.querySelectorAll(':scope > p')) : [];
  const notices = noticeAlerts(doc);
  const rules = doc.querySelectorAll('main section[aria-label="Crumb rules"]');
  const shown = [
    ...loading.map((p) => (textOf(p) === LOADING_TEXT ? 'loading' : `text ${JSON.stringify(textOf(p))}`)),
    ...notices.map(() => 'notice'),
    ...Array.from(rules, () => 'crumb'),
  ];
  if (shown.length !== 1) return { kind: 'mixed', what: shown.length === 0 ? 'nothing' : shown.join(', ') };
  if (shown[0] === 'loading') return { kind: 'loading' };
  if (notices.length === 1) {
    const button = tryAgainButton(doc);
    return { kind: 'notice', text: textOf(notices[0]), canRetry: button !== null && clickTarget(doc, win, button) !== null };
  }
  if (rules.length === 1) return readCrumb(doc, rules[0]);
  return { kind: 'mixed', what: shown[0] };
}

/** Where the controls that ask again, leave or come back can be clicked; null or empty when they cannot. */
export type CrumbsTargets = {
  tryAgain: ClickTarget | null;
  goBack: ClickTarget | null;
  home: ClickTarget | null;
  /** The landing page's links to /crumbs that are on screen; with none there, those above the window (landingLinks). */
  links: ClickTarget[];
};

const targetOf = (doc: Document, win: Window, el: Element | null | undefined): ClickTarget | null => (el ? clickTarget(doc, win, el) : null);

/**
 * The landing page's links to /crumbs on screen. It may come back scrolled down
 * (B61): with none on screen, those above the window, to scroll up to. Never
 * those below it: at the top, a covered link must leave none.
 */
function landingLinks(doc: Document, win: Window): ClickTarget[] {
  const links = Array.from(doc.querySelectorAll(`a[href="${CRUMBS_PATH}"]`));
  const shown = links.flatMap((link) => targetOf(doc, win, link) ?? []);
  return shown.length > 0 ? shown : links.flatMap((link) => reachTarget(doc, win, link) ?? []).filter(({ point }) => point.y < 0);
}

export function crumbsTargets(doc: Document, win: Window): CrumbsTargets {
  const onCrumbs = win.location.pathname === CRUMBS_PATH;
  const header = doc.querySelector('header');
  const goBack = Array.from(header?.querySelectorAll('button') ?? []).find((button) => textOf(button) === LABELS.goBack);
  const home = header?.querySelector(`a[aria-label="${LABELS.home}"]`);
  return {
    tryAgain: onCrumbs ? targetOf(doc, win, tryAgainButton(doc)) : null,
    // The header scrolls away with the page on a phone: Go back and the home link may be clicked once scrolled to.
    goBack: onCrumbs && goBack ? reachTarget(doc, win, goBack) : null,
    home: onCrumbs && home ? reachTarget(doc, win, home) : null,
    links: win.location.pathname === HOME_PATH ? landingLinks(doc, win) : [],
  };
}
