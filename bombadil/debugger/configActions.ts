// Guided Bombadil actions for the Configure tab (2c.3). After the tour, the
// spec's own tree (root with five programs, written once) and the root
// folder, they open a program (annotate.c first and most often), compile it
// and make the first step with a normal click. Then they step on, many
// steps in one go (stepTo) or one at a time, and mostly change the settings:
// a role menu opened and a role chosen, a select opened and a field chosen
// (also Escape, and the choice it already shows), sections toggled (by a
// click, or Enter or Space on the header), the Inspect tab visited (stepping there too), steps back and forward, the
// theme, now and then a recompile, another program or a reload. Settings
// change before line 37 too, with steps still to come. Kinds of change not
// yet made in the run are favoured (`untried`), so no run leaves one out.
// Rows out of view are scrolled to inside the panel. While a select is open only its options or
// Escape; while a role menu is open only its choices or its button.
// While a check is still open (configExtractor.ts, waitFor) they only wait,
// so no fast action can hide a wrong panel or drawing.
import { actions, weighted, type ActionTemplate } from '@antithesishq/bombadil/browser';
import { reload } from '@antithesishq/bombadil/browser/defaults/actions';
import type { ActionGenerator } from '@antithesishq/bombadil';
import type { ClickTarget } from '../visualiser/clickTarget.ts';
import { ANNOTATE_PROGRAMS } from './annotatePrograms.ts';
import { scrollHeader, scrollRow, seedConfigure, stepTo } from './configCustom.ts';
import { configCell, type ConfigModel } from './configExtractor.ts';
import type { Field, Section } from './configPage.ts';
import { configTargets, type ConfigTargets } from './configTargets.ts';
import { areTypesDefault, isFieldChanged, type ConfigWatch, type View } from './configWatch.ts';
import { clickableTargets, fileClicks, fromCode, panels, theme, toClick } from './debuggerActions.ts';
import { fingerprintLabel } from './editorExtractor.ts';
import { debuggerCell, sessionCell } from './debuggerExtractor.ts';

/** annotate.c's steps end at this index; line 37 (SETTLED_LINE) is at SETTLED_INDEX. */
const LAST_INDEX = 39;
const SETTLED_INDEX = 25;
const ESCAPE: ActionTemplate = { PressKey: { code: 27 } };
const ENTER: ActionTemplate = { PressKey: { code: 13 } };
const SPACE: ActionTemplate = { PressKey: { code: 32 } };
/** Choices and drawing comparisons in a session before it may be left. */
const WORK_IN_ANNOTATE = 14;
const WORK_ELSEWHERE = 4;

/** How often each word of the trace (configExtractor.ts, did) came up in this run. Action closures survive reloads, unlike extractor state. */
const seen = new Map<string, number>();
const countSeen = (did: readonly string[]): void => did.forEach((word) => seen.set(word, (seen.get(word) ?? 0) + 1));
/** A weight for what these words name: high until it was done, still raised until it was done twice, so no run leaves a kind of change out. */
const untried = (weight: number, ...words: string[]): number => {
  const least = Math.min(...words.map((word) => seen.get(word) ?? 0));
  return least === 0 ? weight * 4 : least === 1 ? weight * 2 : weight;
};

const pick = (choose: (t: ConfigTargets) => (ClickTarget | null | undefined)[]) =>
  actions(() => choose(configTargets.current).filter((t): t is ClickTarget => t != null).map(toClick));

const forward = pick((t) => t.forward);
const back = pick((t) => t.back);
const tab = (which: View['tab']) => pick((t) => [t.tabs[which]]);
/** Clicks a section's header, or first scrolls to it. For Configure only. */
const header = (section: Section) =>
  actions(() => {
    const target = configTargets.current.headers[section];
    return [target ? toClick(target) : scrollHeader(section)];
  });
const compile = pick(() => clickableTargets.current.compile);
const file = (names: readonly string[]) =>
  fileClicks((t) => t.files.filter((target) => names.includes(fingerprintLabel(target.fingerprint) ?? '')));
const OTHER_PROGRAMS = Object.keys(ANNOTATE_PROGRAMS).filter((name) => name !== 'annotate.c');

/** Role buttons of a section's rows in view, and a scroll to those out of view. */
const roleClicks = (section: Section) => pick((t) => t.roles.filter((r) => r.section === section).map((r) => r.target));
/** annotate.c's variables that point at a drawn node: turning one off changes the drawing. */
const LABELLED_ROWS: readonly string[] = ['struct item * list', 'struct item * last', 'struct node * solo'];
const labelledClicks = pick((t) => t.roles.filter((r) => LABELLED_ROWS.includes(r.row)).map((r) => r.target));
const scrolls = actions(() => configTargets.current.roles.filter((r) => r.target === null).map((r) => scrollRow(r.section, r.row)));
const selectClicks = (row: string, field: Field) => pick((t) => t.selects.filter((s) => s.row === row && s.field === field).map((s) => s.target));
/**
 * Selects: struct item's offer the most; struct node's Next Node offers one
 * field only. Each of struct item's is changed with the other one changed
 * too, as a choice in one must keep the other's.
 */
const selectsOf = (program: string | null, watch: ConfigWatch): [number, ActionGenerator<ActionTemplate>][] =>
  program === 'annotate.c'
    ? [
        [isFieldChanged(watch, 'struct item', 'next') ? untried(9, 'dataKeepsOther') : 6, selectClicks('struct item', 'data')],
        [isFieldChanged(watch, 'struct item', 'data') ? untried(9, 'nextKeepsOther') : 8, selectClicks('struct item', 'next')],
        [2, selectClicks('struct node', 'data')],
        [1, selectClicks('struct node', 'next')],
      ]
    : [[4, pick((t) => t.selects.map((s) => s.target))]];
const selectScrolls = actions(() => configTargets.current.selects.filter((s) => s.target === null).map((s) => scrollRow('types', s.row)));

/** Many steps in one go: to line 37, to the end of annotate.c, or a few more. */
const stepRun = (model: ConfigModel): ActionGenerator<ActionTemplate> => {
  const { latest } = model;
  // Only while Step forward can be clicked: after the end it stays disabled.
  if (configTargets.current.forward.length === 0) return actions(() => []);
  if (model.program !== 'annotate.c') return actions(() => [stepTo(latest + 10)]);
  return weighted([
    [latest < SETTLED_INDEX ? 4 : 0, actions(() => [stepTo(SETTLED_INDEX)])],
    [latest < SETTLED_INDEX ? 0 : 1, actions(() => [stepTo(Math.min(LAST_INDEX, latest + 5))])],
    [latest < SETTLED_INDEX - 1 ? 3 : 0, actions(() => [stepTo(Math.min(SETTLED_INDEX - 1, latest + 6))])],
  ]);
};

/** Whether a section header has the focus, as after a click on it, and may be toggled. */
const canPressHeader = (): boolean => configTargets.current.focused !== null;
/** Enter or Space on the focused header. */
const headerKeys = (): ActionGenerator<ActionTemplate> =>
  weighted([
    [untried(1, 'headerKey:enter'), actions(() => [ENTER])],
    [untried(1, 'headerKey:space'), actions(() => [SPACE])],
  ]);

/** Choices other than the one shown are likelier; the same one again now and then. */
const choices = (options: ConfigTargets['options'], shown: boolean) =>
  actions(() => options.filter((o) => o.shown === shown).map((o) => toClick(o.target)));

/** In an open select: an option or Escape. */
const selectActions = (targets: ConfigTargets) =>
  weighted([
    ...targets.options.map((o): [number, ActionGenerator<ActionTemplate>] => [
      o.shown ? 1 : untried(3, `${targets.openField}=${fingerprintLabel(o.target.fingerprint)}`),
      actions(() => [toClick(o.target)]),
    ]),
    // Escape must keep the field chosen, which shows once that is not the first.
    [targets.options[0]?.shown ? 1 : untried(4, 'escapeKept'), actions((): ActionTemplate[] => [ESCAPE])],
  ]);

/** In an open role menu: a role, or the menu's button again, which closes it. A menu below the panel's view is scrolled to. */
function menuActions(targets: ConfigTargets): ActionGenerator<ActionTemplate> {
  const open = targets.roles.filter((r) => r.menuOpen);
  const hidden = targets.menuOptions.length < 2;
  return weighted([
    [8, choices(targets.menuOptions, false)],
    [hidden ? 0 : 1, choices(targets.menuOptions, true)],
    [1, pick(() => open.map((r) => r.target))],
    [hidden ? 6 : 0, actions(() => open.map((r) => scrollRow(r.section, r.row)))],
  ]);
}

/** No started session: open annotate.c, or compile the open program. */
function startActions(): ActionGenerator<ActionTemplate> {
  const open = sessionCell.current.openProgram;
  return weighted([
    [open ? 12 : 0, compile],
    [open?.name === 'annotate.c' ? 0 : 6, file(['annotate.c'])],
    // annotate.c first: only its drawing is compared.
    [open && seen.has('reached37') ? 1 : 0, file(OTHER_PROGRAMS)],
  ]);
}

/** Before the first step: step forward whether Configure/Types are open or not, or toggle the view first. */
function firstStepActions(watch: ConfigWatch): ActionGenerator<ActionTemplate> {
  const { view } = watch;
  const inConfigure = view.tab === 'configure';
  return weighted([
    [10, forward],
    [inConfigure ? 0 : 3, tab('configure')],
    [inConfigure && !view.typesOpen ? 3 : 0, header('types')],
    [inConfigure ? 3 : 0, tab('inspect')],
    [inConfigure && view.typesOpen ? 2 : 0, header('types')],
    [1, theme],
  ]);
}

/** In a session with steps, in Configure or Inspect. */
function sessionActions(model: ConfigModel, watch: ConfigWatch): ActionGenerator<ActionTemplate> {
  const { view } = watch;
  const { latest, index, program } = model;
  const annotate = program === 'annotate.c';
  const settled = !annotate || latest >= SETTLED_INDEX;
  const rarestDone = seen.has('stepWithOffInInspect');
  const inConfigure = view.tab === 'configure';
  const stackChanged = watch.status === 'listed' && Object.keys(watch.stack).length > 0;
  const changed = watch.status === 'listed' && (!areTypesDefault(watch) || stackChanged);
  const openName = sessionCell.current.editor.status === 'open' ? sessionCell.current.editor.name : null;
  const switched = openName !== null && openName !== program;
  if (!inConfigure) {
    return weighted([
      [latest < LAST_INDEX ? 2 : 12, tab('configure')],
      [index < latest || model.labelOff ? 12 : 5, forward],
      [latest < LAST_INDEX ? 3 : 0, stepRun(model)],
      [1, back],
      [1, theme],
    ]);
  }
  // It makes the rarest mix first: a label turned off, then a step made in Inspect, where it must stay off.
  // Only at a settled step: an earlier one can show another function's variables, without a label to turn off.
  if (annotate && index >= SETTLED_INDEX && latest < LAST_INDEX && !rarestDone) {
    if (model.labelOff) return tab('inspect');
    return weighted([[6, labelledClicks], [1, scrolls], [view.stackOpen ? 0 : 6, header('stack')]]);
  }
  const inSettled = annotate && index >= SETTLED_INDEX;
  const done = model.work >= (annotate ? WORK_IN_ANNOTATE : WORK_ELSEWHERE);
  const atEnd = configTargets.current.forward.length === 0 || (annotate && latest >= LAST_INDEX);
  return weighted([
    [latest >= LAST_INDEX ? 0 : settled ? 2 : 10, stepRun(model)],
    [index < latest ? 12 : inSettled && latest < LAST_INDEX ? (stackChanged ? untried(6, 'stepWithOff') : 3) : 1, forward],
    [index > 0 ? (index === latest ? 5 : 8) : 0, back],
    [settled ? untried(3, 'typeRole', 'impossible') : 3, roleClicks('types')],
    [untried(2, 'nonPointerOn'), roleClicks('stack')],
    [annotate ? untried(5, 'stackRole') : 0, labelledClicks],
    ...selectsOf(program, watch),
    [2, scrolls],
    [1, selectScrolls],
    [view.typesOpen ? untried(2, 'closed:types') : 12, header('types')],
    [view.stackOpen ? (stackChanged ? untried(2, 'closedWithChoices') : 1) : 12, header('stack')],
    [canPressHeader() ? untried(4, 'headerKey:enter', 'headerKey:space') : 0, headerKeys()],
    // Inspect is visited mostly with steps still to come, so steps are made there too.
    [latest >= LAST_INDEX || !annotate ? 2 : stackChanged ? untried(8, 'stepWithOffInInspect') : 3, tab('inspect')],
    // A closed section must still be closed on coming back.
    [!(view.typesOpen && view.stackOpen) ? untried(4, 'tab:configureWithClosed') : 0, tab('inspect')],
    [1, theme],
    // A session is left (recompiled, another program, a reload) once enough was done in it, most often at its end.
    // annotate.c shows the most, so another program is soon left for it.
    [switched ? 40 : done && (changed || atEnd) ? (annotate && atEnd ? 8 : 2) : 0, compile],
    [annotate ? (done ? 1 : 0) : done || atEnd ? 12 : 0, file(annotate ? OTHER_PROGRAMS : ['annotate.c'])],
    [done ? 1 : 0, reload],
  ]);
}

/** Skipping the tour, writing the spec's tree and opening the root folder, or null once done. */
function setupActions(): ActionTemplate[] | null {
  const targets = clickableTargets.current;
  if (targets.tourSkip.length > 0) return targets.tourSkip.map(toClick);
  if (!configTargets.current.seeded) return [seedConfigure()];
  if (targets.rootFolder && !targets.rootFolder.expanded) return targets.rootFolder.target ? [toClick(targets.rootFolder.target)] : ['Wait'];
  return null;
}

const isCompilerLoading = (): boolean => {
  const page = debuggerCell.current;
  return page.kind === 'present' && page.compilerLoad.kind === 'loading';
};

/** The Configure spec's action generator. */
export const configActions: ActionGenerator<ActionTemplate> = actions(() => {
  const setup = setupActions();
  if (setup !== null) return setup;
  // Files is only opened mid-session to choose a different program.
  const open = sessionCell.current.openProgram;
  if (panels.current.mobile && panels.current.active === 'Files' && open) {
    return file(open.name === 'annotate.c' ? OTHER_PROGRAMS : ['annotate.c']).generate();
  }
  const panel = fromCode('Variables');
  if (panel) return panel;
  const model = configCell.current;
  countSeen(model.did);
  const compileWatch = sessionCell.current.compile;
  // A check still open: leave the page alone until it has really been compared.
  if (model.waitFor !== null || compileWatch.status === 'compiling' || isCompilerLoading()) return ['Wait'];
  const targets = configTargets.current;
  // An open menu's choices keep their place while it grows; other clicks aimed while the rows move can land on another one.
  const menuReady = targets.menuOptions.length === 2;
  if (targets.moving && !menuReady) return ['Wait'];
  if (model.menus.select) return selectActions(targets).generate();
  if (targets.roles.some((r) => r.menuOpen)) return menuActions(targets).generate();
  if (compileWatch.status !== 'started') return startActions().generate();
  const watch = model.watch as ConfigWatch;
  return (model.latest < 0 ? firstStepActions(watch) : sessionActions(model, watch)).generate();
});
