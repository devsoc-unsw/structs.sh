// Custom actions for the Configure spec (2c.3): writing its own small tree
// once, stepping forward many times in one go, and scrolling a row of the
// Configure panel into view.
import { registerCustomAction } from '@antithesishq/bombadil/browser';
import type { IFileDirNode } from '../../client/src/visualiser-debugger/Component/FileTree/FS/IFileSystem.ts';
import { ANNOTATE_PROGRAMS } from './annotatePrograms.ts';
import { CONFIG_SELECTORS, sectionHeader, sectionRows, type Section } from './configPage.ts';
import { DEBUGGER_SELECTORS, readDebugger } from './debuggerExtractor.ts';

const CONFIG_ACTIONS = { seed: 'seedConfigure', stepTo: 'stepTo', scrollRow: 'scrollRow', scrollHeader: 'scrollHeader' } as const;

/** Set once the spec's tree is written, so it is written once. */
export const CONFIG_SEEDED_KEY = 'bombadilConfigureSeeded';

/** root with the five programs, annotate.c first. */
const CONFIG_TREE: IFileDirNode = {
  name: 'root',
  path: 'root',
  type: 'dir',
  parentPath: undefined,
  children: Object.fromEntries(
    Object.entries(ANNOTATE_PROGRAMS).map(([name, { source }]) => [name, { name, path: `root/${name}`, type: 'file', parentPath: 'root', data: source }]),
  ),
};

/** Writes the spec's tree and reloads, so the page reads it. The tour runs again, as on a first visit. */
export const seedConfigure = registerCustomAction(CONFIG_ACTIONS.seed, async (_doc: Document, win: Window) => {
  win.localStorage.setItem('fileSystem', JSON.stringify(CONFIG_TREE));
  win.localStorage.setItem(CONFIG_SEEDED_KEY, '1');
  win.localStorage.removeItem('Onboarding');
  win.location.reload();
});

/** A whole run of steps gives up after this long. */
const STEP_RUN_MS = 8000;
/** One step gives up after this long: the program has ended. */
const ONE_STEP_MS = 2000;
const POLL_MS = 20;

const forwardButton = (doc: Document): HTMLButtonElement | null =>
  doc.querySelector(DEBUGGER_SELECTORS.compile)?.parentElement?.querySelector('[data-testid="RedoIcon"]')?.closest('button') ?? null;

const timeline = (doc: Document): { max: number; index: number } => {
  const page = readDebugger(doc);
  return page.kind === 'present' ? { max: page.timelineMax, index: page.timelineIndex } : { max: -1, index: -1 };
};

/**
 * Clicks Step forward until the latest step's index reaches `target`,
 * waiting in the page for each step, so a program is well on within a few
 * seconds. It stops early when a step does not come or Step forward stays
 * disabled (the program ended).
 */
export const stepTo = registerCustomAction(CONFIG_ACTIONS.stepTo, async (doc: Document, win: Window, target: number) => {
  const sleep = () => new Promise((resolve) => win.setTimeout(resolve, POLL_MS));
  const end = Date.now() + STEP_RUN_MS;
  let blockedSince = Date.now();
  while (Date.now() < end && timeline(doc).max < target) {
    const button = forwardButton(doc);
    if (!button || button.disabled) {
      // Disabled for long: the program has ended.
      if (Date.now() - blockedSince > ONE_STEP_MS) return;
      await sleep();
      continue;
    }
    const before = timeline(doc);
    button.click();
    const stepEnd = Math.min(end, Date.now() + ONE_STEP_MS);
    let moved = false;
    while (!moved && Date.now() < stepEnd) {
      await sleep();
      const now = timeline(doc);
      moved = now.max > before.max || now.index > before.index;
    }
    if (!moved) return;
    blockedSince = Date.now();
  }
});

/** Scrolls the Configure panel so the element is in view, about a third from its top. */
function scrollPanelTo(doc: Document, el: Element | null | undefined): void {
  const panel = doc.querySelector(CONFIG_SELECTORS.panel);
  if (!panel || !el) return;
  const panelBox = panel.getBoundingClientRect();
  // At once, so the boxes the next action aims at stay where they are.
  panel.scrollTo({ top: panel.scrollTop + el.getBoundingClientRect().top - panelBox.top - panelBox.height / 3, behavior: 'instant' });
}

/** Scrolls a section's header into view: the rows above it can push it out. */
export const scrollHeader = registerCustomAction(CONFIG_ACTIONS.scrollHeader, async (doc: Document, _win: Window, section: Section) => {
  scrollPanelTo(doc, sectionHeader(doc, section));
});

/** Scrolls the row with this text into view. */
export const scrollRow = registerCustomAction(CONFIG_ACTIONS.scrollRow, async (doc: Document, _win: Window, section: Section, text: string) => {
  scrollPanelTo(doc, sectionRows(doc, section)?.find((parts) => parts.text === text)?.row);
});
