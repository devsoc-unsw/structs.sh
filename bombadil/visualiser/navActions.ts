// Guided Bombadil actions that switch visualiser topics mid-run: StructureNav's
// topic links, its More menu and the topics (and, on a phone, the Dark mode
// item) inside that menu, on top of the shell's own actions. An open menu
// takes priority so it never strands the run.
import {
  actions,
  extract,
  weighted,
  type ActionTemplate,
} from '@antithesishq/bombadil/browser';
import type { ActionGenerator } from '@antithesishq/bombadil';
import { popupOpen, visualiserActions } from './actions.ts';
import { isAriaHidden, OPEN_MENU, STRUCTURE_NAV } from './chromeExtractors.ts';
import { clickTarget, type ClickTarget } from './clickTarget.ts';

type NavTargets = {
  topicLinks: ClickTarget[];
  moreButtons: ClickTarget[];
  menuItems: ClickTarget[];
  themeMenuItems: ClickTarget[];
  hasOpenMenu: boolean;
};

/** StructureNav's other topics, its More button, and the topics and Dark mode item in an open menu. */
const navTargets = extract((state): NavTargets => {
  const doc = state.document;
  const targetsOf = (selector: string, keep: (element: Element) => boolean = () => true) => {
    const targets: ClickTarget[] = [];
    for (const element of Array.from(doc.querySelectorAll(selector))) {
      if (isAriaHidden(element) || !keep(element)) continue;
      const target = clickTarget(doc, state.window, element);
      if (target) targets.push(target);
    }
    return targets;
  };
  return {
    topicLinks: targetsOf(`${STRUCTURE_NAV} a[href^="/visualiser/"]:not([aria-current="page"])`),
    moreButtons: targetsOf(`${STRUCTURE_NAV} button`),
    menuItems: targetsOf('[role="menu"] [role="menuitem"]', (item) => {
      const href = item.getAttribute('href') ?? item.querySelector('a[href]')?.getAttribute('href');
      return href?.startsWith('/visualiser/') ?? false;
    }),
    themeMenuItems: targetsOf(`${OPEN_MENU} [role="menuitemcheckbox"]`),
    hasOpenMenu: doc.querySelector(OPEN_MENU) !== null,
  };
});

const clicksOn = (pick: (targets: NavTargets) => ClickTarget[]) =>
  actions(() =>
    pick(navTargets.current).map(
      ({ fingerprint, point }): ActionTemplate => ({ Click: { fingerprint, point } }),
    ),
  );

const ESCAPE: ActionTemplate = { PressKey: { code: 27 } };

/** An open More menu: switch to one of its topics, toggle Dark mode, or close it with Escape. */
const menuActions = weighted([
  [10, clicksOn((t) => t.menuItems)],
  [4, clicksOn((t) => t.themeMenuItems)],
  [3, ESCAPE],
]);

/** Mostly the shell's own actions, now and then switching topic through StructureNav. */
const navActions = weighted([
  [16, visualiserActions],
  [5, clicksOn((t) => t.topicLinks)],
  [2, clicksOn((t) => t.moreButtons)],
]);

/** The cross-topic action generator: an open menu, then popups, then the shell and nav. */
export const visualiserNavActions: ActionGenerator<ActionTemplate> = actions(() => {
  const { hasOpenMenu, menuItems, themeMenuItems } = navTargets.current;
  if (hasOpenMenu || menuItems.length > 0 || themeMenuItems.length > 0) {
    return menuActions.generate();
  }
  if (popupOpen()) return visualiserActions.generate();
  return navActions.generate();
});
