// Guided Bombadil actions for the debugger page (/debugger). The onboarding
// tour, an unseeded file system and a closed root folder are dealt with first.
// Then they open folders and files, edit and type into the open file
// (editorActions.ts), click Compile, wait, toggle the theme and inspector
// tabs and now and then reload. A running compile is mostly left to finish,
// but is sometimes interrupted by another Compile (at most twice per compile,
// since each one queues real clang work), a file switch or a reload;
// supersedeCompile does so within one action. Edits, theme and tab clicks may
// run during any compile without using that budget. They never click Play,
// the step buttons or the slider, or type into the console: stepping has its
// own spec (stepActions.ts, specs/debugger-stepping.ts).
import {
  actions,
  extract,
  registerCustomAction,
  weighted,
  type ActionTemplate,
} from '@antithesishq/bombadil/browser';
import { reload, waitOnce } from '@antithesishq/bombadil/browser/defaults/actions';
import type { ActionGenerator } from '@antithesishq/bombadil';
import { clickTarget, type ClickTarget } from '../visualiser/clickTarget.ts';
import { DEBUGGER_SELECTORS, fileSystemSeededCell, sessionCell } from './debuggerExtractor.ts';
import { FILE_LABEL } from './filesPage.ts';
import type { CompileWatch, ExpectedOutcome } from './compileWatch.ts';
import { editorActions, isTypingInFile, outcomeChangingEdits, tabClicks, typeKeys } from './editorActions.ts';
import { CUSTOM_ACTIONS, readStoredFiles } from './editorExtractor.ts';
import { isOtherFileOpen } from './editorWatch.ts';
import { programOfFile, SEEDED_FILE_SYSTEM } from './programs.ts';

type Compiling = Extract<CompileWatch, { status: 'compiling' }>;

/** Compile clicks allowed to interrupt one running compile. */
const MAX_COMPILE_INTERRUPTIONS = 2;

/** Only every this many compile requests may be interrupted. */
const INTERRUPTIBLE_EVERY = 3;

export type ClickTargets = {
  tourSkip: ClickTarget[];
  rootFolder: { target: ClickTarget | null; expanded: boolean } | null;
  closedFolders: ClickTarget[];
  openFolders: ClickTarget[];
  files: ClickTarget[];
  offscreenFiles: string[];
  /** Files whose stored text should fail to compile, or start a session. */
  brokenFiles: ClickTarget[];
  validFiles: ClickTarget[];
  brokenFileNames: string[];
  validFileNames: string[];
  compile: ClickTarget[];
  theme: ClickTarget[];
};

/** Every clickable target on the debugger page, grouped by what it does. */
export const clickableTargets = extract((state): ClickTargets => {
  const doc = state.document;
  const target = (el: Element | null | undefined) =>
    el ? clickTarget(doc, state.window, el) : null;
  const targetsOf = (elements: Iterable<Element | null | undefined>): ClickTarget[] =>
    Array.from(elements, target).filter((t): t is ClickTarget => t !== null);
  const all = (selector: string) => Array.from(doc.querySelectorAll(selector));
  const tree = DEBUGGER_SELECTORS.fileTree;

  // A folder row is its expand icon's button plus its name; children follow it when open.
  const folderRows = all(`${tree} [data-testid="ExpandMoreIcon"]`).flatMap((icon) => {
    const row = icon.closest('button')?.parentElement;
    return row ? [{ name: row.querySelector('p'), expanded: row.nextElementSibling !== null }] : [];
  });
  const [root, ...subfolders] = folderRows;
  const fileNames = all(`${tree} ${FILE_LABEL}`);
  const pane = doc.querySelector('.Onboarding-sidebar')?.getBoundingClientRect();
  const offscreenFiles = fileNames.filter((label) => {
    const rect = label.getBoundingClientRect();
    const y = rect.top + rect.height / 2;
    return pane && (y < pane.top || y >= pane.bottom);
  });
  // Expected outcomes come from the stored text, which edits change.
  const stored = readStoredFiles(state.window);
  const expectedOf = (p: Element | null | undefined): ExpectedOutcome | null => {
    const name = p?.textContent ?? '';
    return Object.hasOwn(stored, name) ? (programOfFile(name, stored[name])?.expected ?? null) : null;
  };
  const named = (expected: ExpectedOutcome) => fileNames.filter((p) => expectedOf(p) === expected);
  const namesOf = (ps: (Element | null | undefined)[]) => ps.flatMap((p) => (p?.textContent ? [p.textContent] : []));
  return {
    tourSkip: targetsOf(all(DEBUGGER_SELECTORS.tourSkip)),
    rootFolder: root ? { target: target(root.name), expanded: root.expanded } : null,
    closedFolders: targetsOf(subfolders.filter((f) => !f.expanded).map((f) => f.name)),
    openFolders: targetsOf(subfolders.filter((f) => f.expanded).map((f) => f.name)),
    files: targetsOf(fileNames),
    offscreenFiles: namesOf(offscreenFiles),
    brokenFiles: targetsOf(named('compileError')),
    validFiles: targetsOf(named('starts')),
    brokenFileNames: namesOf(named('compileError')),
    validFileNames: namesOf(named('starts')),
    compile: targetsOf(all(DEBUGGER_SELECTORS.compile)),
    theme: targetsOf(all(DEBUGGER_SELECTORS.theme)),
  };
});

export const toClick = ({ fingerprint, point }: ClickTarget): ActionTemplate => ({
  Click: { fingerprint, point },
});

/** Only visible, reachable panel buttons produce actions. Desktop has no panel switch. */
export const panels = extract(({ document: doc, window: win }) => {
  const nav = doc.querySelector('nav[aria-label="Debugger panels"]');
  const buttons = Array.from(nav?.querySelectorAll('button') ?? []);
  const active = buttons.find((button) => button.ariaPressed === 'true')?.textContent ?? null;
  const target = (name: string) => {
    const button = buttons.find((b) => b.textContent === name);
    return button && active !== name ? clickTarget(doc, win, button) : null;
  };
  return { active, mobile: !!nav?.getClientRects().length, Files: target('Files'), Variables: target('Variables'), Diagram: target('Diagram') };
});

/** After opening a file the phone shows Code. Switch to the panel the spec exercises. */
export function fromCode(panel: 'Variables' | 'Diagram'): ActionTemplate[] | null {
  const target = panels.current[panel];
  return panels.current.active === 'Code' && target ? [toClick(target)] : null;
}

export const showFiles = actions(() => {
  const target = panels.current.Files;
  return target ? [toClick(target)] : [];
});

/** A file choice on a phone may need a click on Files first. */
export const fileClicks = (pick: (targets: ClickTargets) => ClickTarget[]) =>
  actions(() => panels.current.Files ? showFiles.generate() : pick(clickableTargets.current).map(toClick));

export const clicksOn = (pick: (targets: ClickTargets) => ClickTarget[]) =>
  actions(() => pick(clickableTargets.current).map(toClick));

/** Waiting again and again, unlike `waitOnce`, which never waits twice in a row. */
export const wait = actions((): ActionTemplate[] => ['Wait']);

/**
 * Writes the seeded file system (bundled examples plus e2e programs) and
 * reloads. The tour only runs on a first visit and may not have appeared yet,
 * so it is made to run again.
 */
export const seedFileSystem = registerCustomAction(
  CUSTOM_ACTIONS.seed,
  async (_doc: Document, win: Window) => {
    win.localStorage.setItem('fileSystem', JSON.stringify(SEEDED_FILE_SYSTEM));
    win.localStorage.removeItem('Onboarding');
    win.location.reload();
  },
);

/**
 * Opens and compiles `first`, then `second`, in one go. clang takes about as
 * long as two or three separate actions, so clicking them one by one rarely
 * supersedes a compile before it settles.
 */
const supersedeCompile = registerCustomAction(
  CUSTOM_ACTIONS.supersede,
  async (doc: Document, _win: Window, first: string, second: string) => {
    const rows = Array.from(doc.querySelectorAll<HTMLElement>(`${DEBUGGER_SELECTORS.fileTree} ${FILE_LABEL}`));
    for (const name of [first, second]) {
      rows.find((row) => row.textContent === name)?.click();
      doc.querySelector<HTMLElement>(DEBUGGER_SELECTORS.compile)?.click();
    }
  },
);

/** Supersedes a broken program with a valid one and the reverse, so a stale result never looks right. */
const supersedes = actions((): ActionTemplate[] => {
  // The first click hides the file list on phones. Never click through a hidden panel.
  if (panels.current.mobile) return [];
  const { brokenFileNames, validFileNames } = clickableTargets.current;
  return brokenFileNames.flatMap((broken) =>
    validFileNames.flatMap((valid) => [supersedeCompile(broken, valid), supersedeCompile(valid, broken)]),
  );
});

const files = fileClicks((t) => t.files);
const compile = clicksOn((t) => t.compile);

export const theme = clicksOn((t) => t.theme);

/** Exploring while no compile runs: open folders and files, edit, compile, wait, theme, tabs, reload. */
const exploreActions = (compileWeight: number) =>
  weighted([
    [4, clicksOn((t) => t.closedFolders)],
    [1, clicksOn((t) => t.openFolders)],
    [6, files],
    [1, clicksOn((t) => t.brokenFiles)],
    [compileWeight, compile],
    [3, supersedes],
    [3, waitOnce],
    [2, theme],
    [8, editorActions],
    [1, reload],
  ]);

/** With a program open Compile is likely; without one it only shows a toast, so it is rare. */
const withProgramActions = exploreActions(7);
const withoutProgramActions = exploreActions(1);

/** Once Ace has focus, a short burst of typing is likely before anything else. */
const typingActions = weighted([
  [2, typeKeys],
  [2, withProgramActions],
]);

/** Files whose compile should end the other way, so a stale result would be noticed. */
const oppositeFiles: Record<ExpectedOutcome, ActionGenerator<ActionTemplate>> = {
  starts: clicksOn((t) => t.brokenFiles),
  compileError: clicksOn((t) => t.validFiles),
  either: files,
};

/** Whether the open file is not the one being compiled. */
const isAwayFrom = (watch: Compiling): boolean => isOtherFileOpen(sessionCell.current.editor, watch.program.name);

/** Edits, theme and tab clicks during a compile: they must not change its outcome. */
const sideActions = (watch: Compiling) =>
  weighted([
    // With another file open, an edit cannot touch the running compile.
    [5, isAwayFrom(watch) ? wait : outcomeChangingEdits[watch.program.expected]],
    [2, editorActions],
    [1, theme],
    [1, tabClicks],
  ]);

/** Interrupting a compile with a file switch, another Compile or a reload, or just waiting. */
const interruptingActions = (watch: Compiling) =>
  weighted([
    [1, wait],
    [4, oppositeFiles[watch.program.expected]],
    [1, files],
    [1, reload],
    [1, sideActions(watch)],
    // With another file open, compiling it supersedes the running compile.
    [isAwayFrom(watch) ? 12 : 2, compile],
  ]);

/** The same, once another Compile may not interrupt it. */
const interruptingNoCompileActions = (watch: Compiling) =>
  weighted([
    [1, wait],
    [2, files],
    [1, reload],
    [1, sideActions(watch)],
  ]);

/** A compile left to settle: mostly waiting, sometimes an edit, theme or tab click. */
const settlingActions = (watch: Compiling) =>
  weighted([
    [3, wait],
    [1, sideActions(watch)],
  ]);

/**
 * Actions take tens of milliseconds, faster than clang, so most compiles are
 * left alone until they settle: only every third compile may be interrupted,
 * and at most twice by Compile. Each Compile interruption raises both the
 * requestId and the count, so their difference names the first click.
 */
function compilingActions(watch: Compiling): ActionGenerator<ActionTemplate> {
  const { requestId, interruptions } = watch;
  if ((requestId - interruptions) % INTERRUPTIBLE_EVERY !== 0) return settlingActions(watch);
  return interruptions < MAX_COMPILE_INTERRUPTIONS
    ? interruptingActions(watch)
    : interruptingNoCompileActions(watch);
}

/** Skipping the tour, seeding the file system and opening the root folder, or null once done. */
export function setupActions(): ActionTemplate[] | null {
  const targets = clickableTargets.current;
  if (targets.tourSkip.length > 0) return targets.tourSkip.map(toClick);
  if (!fileSystemSeededCell.current) return [seedFileSystem()];
  if (targets.rootFolder && !targets.rootFolder.expanded) {
    return targets.rootFolder.target ? [toClick(targets.rootFolder.target)] : ['Wait'];
  }
  return null;
}

/** Clicks opening each folder still closed below the root. */
export const closedFolderClicks = (): ActionTemplate[] => clickableTargets.current.closedFolders.map(toClick);

/** The debugger action generator: tour, seeding and root folder first, then exploring. */
export const debuggerActions: ActionGenerator<ActionTemplate> = actions(() => {
  const setup = setupActions();
  if (setup !== null) return setup;
  const { compile: watch, openProgram } = sessionCell.current;
  if (watch.status === 'compiling') {
    // A rejection reveals Code. A file tap queued just before that switch
    // would hit the editor instead, while its fingerprint still names the file.
    if (panels.current.mobile && panels.current.active === 'Files' && watch.program.expected !== 'starts') {
      return ['Wait'];
    }
    return compilingActions(watch).generate();
  }
  if (isTypingInFile()) return typingActions.generate();
  return (openProgram ? withProgramActions : withoutProgramActions).generate();
});
