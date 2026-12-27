// Guided Bombadil actions for the drawing spec (2c.4). After the tour, the
// spec's own tree (root with drawing.c and four known programs, written
// once) and the root folder, they open drawing.c, write a generated program
// into it (a random seed; a list and a tree come first), compile it and make
// the first step with a normal click. For a tree, Next Node is set to
// `right` (always in the run's first tree, then about half of the time)
// while the latest step is step 0 (B32: a setting only changes the latest
// step). Then they step on: single steps, runs of steps (stepTo), Play, the
// slider, steps back, hurries of quick steps and the theme. A session is
// left once its end was reached and about 8 comparisons ran, or about 12
// without (drawingSession.ts; a known program needs 4). Every fifth session
// or so runs an unedited known program instead. Kinds of moves not yet made
// in the run are favoured (`untried`), so a run seldom leaves one out. While
// a step is on its way or a check is still open (drawingExtractor.ts,
// waitFor) they only wait, at most 6s, so no fast move loses a comparison
// (B10). Configure stays selected and its sections open (B30, B31).
import { actions, extract, weighted, type ActionTemplate } from '@antithesishq/bombadil/browser';
import type { ActionGenerator } from '@antithesishq/bombadil';
import type { ClickTarget } from '../visualiser/clickTarget.ts';
import { configTargets } from './configTargets.ts';
import { clickableTargets, fromCode, panels, theme, toClick } from './debuggerActions.ts';
import { sessionCell } from './debuggerExtractor.ts';
import { DRAWING_SEEDED_KEY, HURRY_PAUSES, hurry, seedDrawing, stepTo, writeDrawing } from './drawingCustom.ts';
import { drawingCell, seedOf, type DrawingModel, type SessionProgram } from './drawingExtractor.ts';
import { DRAWING_SEEDS } from './drawingProgram.ts';
import { DRAWING_FILE, KNOWN_PROGRAMS } from './drawingPrograms.ts';
import { isSessionDone } from './drawingSession.ts';
import { editorTextCell, fingerprintLabel } from './editorExtractor.ts';
import { PROGRAM_SOURCES } from './programs.ts';
import { sliderClicks, sliderDrags, sliderKeys, isSliderKeyable } from './sliderActions.ts';
import { back, filesNamed, forward, isCompilerLoading, stepTargets } from './stepActions.ts';

const ESCAPE: ActionTemplate = { PressKey: { code: 27 } };
const RIGHT = 'struct node * right';

/** How often each word of the trace (drawingExtractor.ts, did) came up in this run. Action closures survive reloads, unlike extractor state. */
const seen = new Map<string, number>();
const countSeen = (did: readonly string[]): void => did.forEach((word) => seen.set(word, (seen.get(word) ?? 0) + 1));
const timesSeen = (word: string): number => seen.get(word) ?? 0;
/** A weight for what these words name: high until it was done, still raised until it was done twice, so a run seldom leaves a kind of move out. */
const untried = (weight: number, ...words: string[]): number => {
  const least = Math.min(...words.map(timesSeen));
  return least === 0 ? weight * 4 : least === 1 ? weight * 2 : weight;
};

const drawingSeeded = extract((state): boolean => state.window.localStorage.getItem(DRAWING_SEEDED_KEY) !== null);

const pick = (choose: () => (ClickTarget | null | undefined)[]) =>
  actions(() => choose().filter((t): t is ClickTarget => t != null).map(toClick));

const compile = pick(() => clickableTargets.current.compile);
const play = pick(() => stepTargets.current.play);
/** struct node's Next Node select, when it can be clicked. */
const nextSelects = (): ClickTarget[] =>
  configTargets.current.selects.flatMap((s) => (s.row === 'struct node' && s.field === 'next' && s.target ? [s.target] : []));

/** Seeds compiled in this run, and drawing.c's first text (seed 0): each session writes a program of its own. */
const usedSeeds = new Set<number>([0]);
/** The kinds of program compiled in this run: 0 a list (an even seed), 1 a tree (an odd one). */
const kindsRun = new Set<number>();

/** A random seed, of a kind not yet run if there is one. */
function randomSeed(): number {
  const unrun = [0, 1].filter((kind) => !kindsRun.has(kind));
  const kinds = unrun.length > 0 ? unrun : [0, 1];
  return 2 * Math.floor((Math.random() * DRAWING_SEEDS) / 2) + kinds[Math.floor(Math.random() * kinds.length)];
}

/** A new program in the open drawing.c, from a few random seeds. */
const write = actions(() => Array.from({ length: 4 }, () => writeDrawing(randomSeed())));

/** Runs of steps on from the latest: longer ones at first, as the first lines have few nodes. */
const runs = (latest: number) => actions(() => (latest < 8 ? [5, 8, 12] : [3, 5, 8]).map((more) => stepTo(latest + more)));

/** Quick moves: mostly forward, some back, 0, 40 or 150 ms apart. */
const hurries = actions(() =>
  ['fff', 'ffbf', 'fbfbff', 'ffffbb', 'bbff', 'fffffff'].flatMap((moves) => HURRY_PAUSES.map((pause) => hurry(moves, pause))),
);

const slider = actions(() =>
  weighted([
    [3, sliderClicks],
    [2, sliderDrags],
    [isSliderKeyable() ? 4 : 0, sliderKeys],
  ]).generate(),
);

/** The open file, if any. */
const openFile = (): string | null => (sessionCell.current.editor.status === 'open' ? sessionCell.current.editor.name : null);

/** Known programs run so far: those not yet run come first. */
const knownRun = new Set<string>();

function countProgram(program: SessionProgram): void {
  if (program.kind === 'known') knownRun.add(program.name);
  if (program.kind !== 'generated') return;
  usedSeeds.add(program.seed);
  kindsRun.add(program.seed % 2);
}

/** Starting the next session: every fifth or so an unedited known program, else a new generated one in drawing.c. */
function startActions(model: DrawingModel): ActionGenerator<ActionTemplate> {
  const open = openFile();
  const wantKnown = timesSeen('generated') >= 4 * timesSeen('known') + 3;
  if (wantKnown) {
    const others = KNOWN_PROGRAMS.filter((name) => model.program.kind !== 'known' || name !== model.program.name);
    const unrun = others.filter((name) => !knownRun.has(name));
    const fresh = unrun.length > 0 ? unrun : others;
    const ready = open !== null && fresh.includes(open) && editorTextCell.current === PROGRAM_SOURCES[open];
    return ready ? compile : filesNamed(fresh);
  }
  if (open !== DRAWING_FILE) return filesNamed([DRAWING_FILE]);
  const written = seedOf(editorTextCell.current);
  return written === null || usedSeeds.has(written) ? write : compile;
}

/** Clicks on Next Node to set it to `right` for the first time in this run. */
let firstRightTries = 0;
const MAX_FIRST_RIGHT_TRIES = 5;

/**
 * At step 0 of a generated tree, Next Node is set to `right`: always in the
 * run's first tree, then about half of the time. Known programs keep their
 * first field, the one their table is written for.
 */
function choosesRight(model: DrawingModel): boolean {
  if (model.program.kind !== 'generated' || model.field !== 'left' || model.latest !== 0 || nextSelects().length === 0) return false;
  if (timesSeen('field:right') > 0 || firstRightTries >= MAX_FIRST_RIGHT_TRIES) return Math.random() < 0.5;
  firstRightTries += 1;
  return true;
}

/** Stepping through a session: each way of reaching a step, favoured until done. */
function stepActions(model: DrawingModel): ActionGenerator<ActionTemplate> {
  const { index, latest } = model;
  const canForward = stepTargets.current.forward.length > 0;
  const ended = model.session.status === 'ended';
  return weighted([
    [index < latest ? untried(8, 'by:forward') : untried(5, 'by:forward'), forward],
    [canForward && !ended ? untried(4, 'by:run') : 0, runs(latest)],
    [ended ? 0 : untried(2, 'by:play'), play],
    [latest > 0 ? untried(3, 'by:slider') : 0, slider],
    [index > 0 ? untried(3, 'by:back') : 0, back],
    [untried(3, 'by:hurry'), hurries],
    [1, theme],
  ]);
}

/** Skipping the tour, writing the spec's tree and opening the root folder, or null once done. */
function setupActions(): ActionTemplate[] | null {
  const targets = clickableTargets.current;
  if (targets.tourSkip.length > 0) return targets.tourSkip.map(toClick);
  if (!drawingSeeded.current) return [seedDrawing()];
  if (targets.rootFolder && !targets.rootFolder.expanded) return targets.rootFolder.target ? [toClick(targets.rootFolder.target)] : ['Wait'];
  return null;
}

/** In an open select: `right` at step 0, else Escape. */
function selectActions(model: DrawingModel): ActionTemplate[] {
  const right = configTargets.current.options.filter((o) => !o.shown && fingerprintLabel(o.target.fingerprint) === RIGHT);
  return model.latest === 0 && right.length > 0 ? right.map((o) => toClick(o.target)) : [ESCAPE];
}

/** The drawing spec's action generator. */
export const drawingActions: ActionGenerator<ActionTemplate> = actions(() => {
  const setup = setupActions();
  if (setup !== null) return setup;
  // Next Node lives in Variables. Choose it at step zero before showing the drawing.
  const panel = fromCode('Variables');
  if (panel) return panel;
  const model = drawingCell.current;
  countSeen(model.did);
  countProgram(model.program);
  const compiling = sessionCell.current.compile.status === 'compiling';
  // A step on its way or a check still open: leave the page alone until it has really been compared.
  if (model.waitFor !== null || compiling || isCompilerLoading()) return ['Wait'];
  if (configTargets.current.openField !== null) return selectActions(model);
  if (sessionCell.current.compile.status !== 'started' || isSessionDone(model.session)) return startActions(model).generate();
  // Reusing drawing.c starts another session without a file click or a visit to Code.
  const variables = panels.current.Variables;
  if (model.latest < 0 && panels.current.active === 'Diagram' && variables) return [toClick(variables)];
  // B31: the first step can take a while to arrive (Step forward is disabled meanwhile).
  if (model.latest < 0) return stepTargets.current.forward.length > 0 && model.typesShown ? forward.generate() : ['Wait'];
  if (choosesRight(model)) return nextSelects().map(toClick);
  const diagram = panels.current.Diagram;
  if (panels.current.active === 'Variables' && diagram) return [toClick(diagram)];
  return stepActions(model).generate();
});
