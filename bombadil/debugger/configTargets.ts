// Where the Configure spec (2c.3) can click: the tabs, section headers, role
// buttons, open menus and selects, step buttons, read from each
// state for configActions.ts. A target is null when the row is out of view.
import { extract } from '@antithesishq/bombadil/browser';
import { clickTarget, type ClickTarget } from '../visualiser/clickTarget.ts';
import { CONFIG_SEEDED_KEY } from './configCustom.ts';
import { CONFIG_SELECTORS, focusedSection, isMenuOpen, openSelect, readOpenSelect, sectionHeader, sectionRows, type Field, type Section } from './configPage.ts';
import type { View } from './configWatch.ts';
import { DEBUGGER_SELECTORS } from './debuggerExtractor.ts';

type RowTarget = { section: Section; row: string; menuOpen: boolean; target: ClickTarget | null };

export type ConfigTargets = {
  seeded: boolean;
  tabs: Partial<Record<View['tab'], ClickTarget>>;
  headers: Partial<Record<Section, ClickTarget>>;
  /** The section whose header has the keyboard focus. */
  focused: Section | null;
  roles: RowTarget[];
  /** The open menu's choices, and whether each is the role the row shows. */
  menuOptions: { shown: boolean; target: ClickTarget }[];
  selects: { row: string; field: Field; target: ClickTarget | null }[];
  /** The field of the open select: Node Data (`data`) or Next Node (`next`). */
  openField: Field | null;
  /** The open select's options, and whether each is the one it shows. */
  options: { shown: boolean; target: ClickTarget }[];
  forward: ClickTarget[];
  back: ClickTarget[];
  /** A menu or section of the panel is growing or shrinking, so its rows move. */
  moving: boolean;
};

const stepIcon = (doc: Document, icon: string): Element | null =>
  doc.querySelector(DEBUGGER_SELECTORS.compile)?.parentElement?.querySelector(icon)?.closest('button') ?? null;

export const configTargets = extract((state): ConfigTargets => {
  const { document: doc, window: win } = state;
  const target = (el: Element | null | undefined): ClickTarget | null => (el ? clickTarget(doc, win, el) : null);
  const list = (el: Element | null | undefined): ClickTarget[] => [target(el)].filter((t): t is ClickTarget => t !== null);
  const tabs: ConfigTargets['tabs'] = {};
  for (const tab of Array.from(doc.querySelectorAll('[role="tab"]'))) {
    const label = tab.textContent?.trim();
    const t = target(tab);
    if (t && label === 'Configure') tabs.configure = t;
    if (t && label === 'Inspect') tabs.inspect = t;
  }
  const headers: ConfigTargets['headers'] = {};
  const roles: RowTarget[] = [];
  const menuOptions: ConfigTargets['menuOptions'] = [];
  const choice = (el: Element, shown: boolean) => list(el).map((t) => ({ shown, target: t }));
  for (const section of ['types', 'stack'] as const) {
    const header = target(sectionHeader(doc, section));
    if (header) headers[section] = header;
    for (const parts of sectionRows(doc, section) ?? []) {
      const menuOpen = isMenuOpen(parts.role);
      roles.push({ section, row: parts.text, menuOpen, target: target(parts.role) });
      const role = parts.role?.textContent?.trim();
      if (menuOpen) menuOptions.push(...parts.menu.flatMap((button) => choice(button, button.textContent?.trim() === role)));
    }
  }
  const selects = (sectionRows(doc, 'types') ?? []).flatMap((parts) =>
    Array.from(parts.below?.querySelectorAll(CONFIG_SELECTORS.select) ?? [], (el, i) => ({ row: parts.text, field: i === 0 ? 'data' : 'next', target: target(el) }) as const),
  );
  return {
    seeded: win.localStorage.getItem(CONFIG_SEEDED_KEY) !== null,
    tabs,
    headers,
    focused: focusedSection(doc),
    roles,
    menuOptions,
    selects,
    openField: readOpenSelect(doc)?.field ?? null,
    options: openSelect(doc) ? Array.from(doc.querySelectorAll(CONFIG_SELECTORS.option)).flatMap((el) => choice(el, el.getAttribute('data-state') === 'checked')) : [],
    forward: list(stepIcon(doc, '[data-testid="RedoIcon"]')),
    back: list(stepIcon(doc, '[data-testid="UndoIcon"]')),
    // framer-motion animates the height and leaves `height: auto` at rest.
    moving: Array.from(doc.querySelectorAll<HTMLElement>(`${CONFIG_SELECTORS.panel} [style*="height"]`)).some((el) => el.style.height !== '' && el.style.height !== 'auto'),
  };
});
