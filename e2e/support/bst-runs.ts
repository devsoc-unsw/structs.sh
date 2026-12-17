import { readFileSync } from 'node:fs';
import { expect, type Page } from '@playwright/test';
import { StagePlayback } from './stage-playback';
import { TreeFrames, type WatchedStep } from './tree-frames';
import { describeTreeView, preorderOf, restingTree, type Bst, type DescribedTree } from './tree-notation';
import { TreeDrawing, type TreeStep } from './tree-steps';
import type { DetailedVisualiserPage } from './visualiser-details';

/** A tree operation as the page names it: the engine command and its argument, if it takes one. */
export interface BstOperation {
  command: 'insert' | 'delete' | 'rotateLeft' | 'rotateRight' | 'inorderTraversal' | 'preorderTraversal' | 'postorderTraversal';
  args: number[];
}

/** The narration line today's build shows for each operation ("Rotate left 20", "In-order"). */
export const narrationOf = ({ command, args }: BstOperation): string => {
  switch (command) {
    case 'insert':
      return `Insert ${args[0]}`;
    case 'delete':
      return `Delete ${args[0]}`;
    case 'rotateLeft':
      return `Rotate left ${args[0]}`;
    case 'rotateRight':
      return `Rotate right ${args[0]}`;
    case 'inorderTraversal':
      return 'In-order';
    case 'preorderTraversal':
      return 'Pre-order';
    case 'postorderTraversal':
      return 'Post-order';
    default:
      return command satisfies never;
  }
};

/** The two tree visualisers, which draw with the same tree parts and share the traversals. */
export type TreeTopic = 'binary-search-trees' | 'avl-trees';

/** How a tree operation reads in failure messages: `/visualiser/avl-trees [20, 10, 30] (preorder), delete(20)`. */
export const describeTreeRun = (topic: TreeTopic, preorder: number[], operation: BstOperation, extra = ''): string =>
  `/visualiser/${topic} [${preorder.join(', ')}] (preorder), ${operation.command}(${operation.args.join(', ')})${extra}`;

/** `describeTreeRun` on the binary search tree visualiser. */
export const describeBstRun = (preorder: number[], operation: BstOperation, extra = ''): string => describeTreeRun('binary-search-trees', preorder, operation, extra);

/** The code line marked and the drawing (`describeTreeView`'s notation) after one step. */
export type TreeShown = { line: number } & DescribedTree;

/** The code line and drawing after `step`, as `TreeShown`. */
export const shownAfter = (step: TreeStep): TreeShown => ({ line: step.line, ...describeTreeView(step.view) });

/**
 * A tree visualiser with its drawing reader and playback, and the steps tests share: the binary search tree by
 * default, or the AVL tree, which draws with the same parts.
 */
export class BstPage {
  readonly drawing: TreeDrawing;
  readonly playback: StagePlayback;
  /** Watches one step frame by frame while it plays. */
  readonly frames: TreeFrames;

  constructor(
    readonly page: Page,
    readonly visualiser: DetailedVisualiserPage,
    readonly topic: TreeTopic = 'binary-search-trees',
  ) {
    this.drawing = new TreeDrawing(page);
    this.playback = new StagePlayback(page);
    this.frames = new TreeFrames(page);
  }

  /** Opens the tree visualiser with `tree` (its share link lists it in preorder; the empty tree when none) and sets Speed `speed`×. */
  async open(tree: Bst | undefined, speed = 5): Promise<void> {
    const values = preorderOf(tree);
    await this.visualiser.open(this.topic, values.length ? values : 'empty');
    await this.visualiser.transport.setSpeed(speed);
  }

  /** Runs `operation` and waits until the narration names it, so the run has replaced whatever was shown before. */
  async run(operation: BstOperation, context: string): Promise<void> {
    await this.visualiser.run(operation.command, ...operation.args);
    await expect
      .poll(() => this.visualiser.narration(), { message: `${context}: after pressing Run, the narration line should name the operation and its arguments` })
      .toBe(narrationOf(operation));
  }

  /**
   * Runs `operation`, presses Back to the start, and waits until the readout shows `Step 0 of <steps>`, paused.
   * `readoutShown: false` reads the readout on a phone, where it is hidden.
   */
  async runFromTheStart(operation: BstOperation, steps: number, context: string, { readoutShown = true } = {}): Promise<void> {
    await this.run(operation, context);
    await this.visualiser.transport.rewindWhereShown(`${context}, run`);
    const message = `${context}, run, then Back to the start`;
    await expect
      .poll(() => this.playbackState(message, readoutShown), { message: `${message} (play button label and "Step N of M" readout)`, timeout: 10_000, intervals: [100] })
      .toEqual({ button: 'Play', step: `Step 0 of ${steps}` });
  }

  /**
   * Opens `tree`, runs `operation` at 5×, goes back to the start (checking the run has `steps` steps), checks the
   * drawing there is `tree` at rest, steps to the end with `TreeDrawing.stepToTheEnd`, and checks the run ended
   * with `after` drawn at rest, reading the end state in one poll. That last check is soft: a test that then
   * compares each step reports both. `readoutShown: false` reads the step readout on a phone, where it is hidden.
   * `unmarkedSteps` lists the steps at which today's build marks no code line (see `StepLoopOptions`); none by default.
   */
  async stepThrough(
    tree: Bst | undefined,
    operation: BstOperation,
    steps: number,
    after: Bst | undefined,
    context: string,
    { readoutShown = true, unmarkedSteps = [] as number[] } = {},
  ): Promise<TreeStep[]> {
    await this.open(tree);
    return this.stepThroughAgain(tree, operation, steps, after, context, { readoutShown, unmarkedSteps });
  }

  /**
   * `stepThrough` without opening the page: runs `operation` on the tree the page holds now, which the caller
   * says is `tree` (checked, drawn at rest, at Back to the start). Nothing is reloaded, so the visualiser keeps
   * whatever it worked out in earlier runs on this page, such as an AVL tree's node heights.
   */
  async stepThroughAgain(
    tree: Bst | undefined,
    operation: BstOperation,
    steps: number,
    after: Bst | undefined,
    context: string,
    { readoutShown = true, unmarkedSteps = [] as number[] } = {},
  ): Promise<TreeStep[]> {
    await this.runFromTheStart(operation, steps, context, { readoutShown });
    expect(await this.drawing.describedNow(), `${context}, Back to the start: the tree as it was before the operation, at rest in today's layout`).toEqual(restingTree(tree));
    const stepped = await this.drawing.stepToTheEnd(`${context}, Back to the start, then Next step to the end`, { unmarkedSteps });
    // Soft, so the test goes on to compare each step and also names the first step that went wrong.
    await this.expectEnded(steps, after, `${context}, stepped to the last step`, { readoutShown, soft: true });
    return stepped;
  }

  /**
   * Opens `tree`, runs `operation` at 5× and goes back to the start (checking the run has `steps` steps), steps to
   * just before step `step`, sets Speed 1×, and watches step `step` play frame by frame (`TreeFrames.watchNextStep`).
   */
  async watchStep(tree: Bst | undefined, operation: BstOperation, steps: number, step: number, context: string): Promise<WatchedStep> {
    await this.open(tree);
    await this.runFromTheStart(operation, steps, context);
    await this.playback.stepTo(step - 1, context);
    await this.visualiser.transport.setSpeed(1);
    return this.frames.watchNextStep(`${context}, step ${step} watched at 1×`);
  }

  /**
   * Opens `tree`, runs `operation`, and checks in one poll that it has no steps: Play and "No steps yet", its code
   * listed with no line marked (neither aria-current="step" nor data-current on any), and `tree` still drawn at
   * rest. Returns the code it shows, one entry per line.
   */
  async runWithoutSteps(tree: Bst | undefined, operation: BstOperation, context: string): Promise<string[]> {
    await this.open(tree);
    await this.run(operation, context);
    await expect
      .poll(async () => ({ ...(await this.playback.state(context)), code: await this.visualiser.codeMarkers(), drawing: await this.drawing.describedNow() }), {
        message: `${context}: the run should have no steps (Play, "No steps yet", its code listed with no line marked by aria-current="step" or data-current) and leave the tree as it was, at rest`,
        timeout: 10_000,
        intervals: [100],
      })
      .toEqual({ button: 'Play', step: 'No steps yet', code: { listed: true, aria: [], highlight: [] }, drawing: restingTree(tree) });
    return this.visualiser.codeListing();
  }

  /**
   * The play button and the step readout. With `readoutShown` (the default) the readout must be visible, as it is
   * on screens wider than 1360px; without it, its text is read even where a narrow screen hides it.
   */
  private async playbackState(message: string, readoutShown: boolean): Promise<{ button: string; step: string }> {
    if (readoutShown) return this.playback.state(message);
    const readout = this.page.getByRole('toolbar', { name: 'Playback' }).locator('xpath=..').getByText(/^\s*(No steps yet|Step \d+ of \d+)\s*$/);
    return { button: (await this.visualiser.transport.playButton())?.name ?? '(no play button)', step: ((await readout.textContent()) ?? '').trim() };
  }

  /**
   * Waits until the run has ended and reads the end state and the drawing in the same poll, so a drawing shown
   * for one frame mid-run can't pass: Replay offered at `Step <steps> of <steps>`, or Play and "No steps yet" when
   * `steps` is 0, and `tree` drawn at rest (`restingTree`: every node plain at its place in today's layout, each
   * edge plain). With `soft`, a failure is recorded and the test goes on.
   */
  async expectEnded(steps: number, tree: Bst | undefined, message: string, { timeout = 30_000, readoutShown = true, soft = false } = {}): Promise<void> {
    const end = steps === 0 ? { button: 'Play', step: 'No steps yet' } : { button: 'Replay', step: `Step ${steps} of ${steps}` };
    await expect
      .configure({ soft })
      .poll(async () => ({ ...(await this.playbackState(message, readoutShown)), drawing: await this.drawing.describedNow() }), {
        message: `${message} (play button, step readout, and the drawing: every node plain at its place in order and its depth, each edge plain, nothing stray)`,
        timeout,
        intervals: [100],
      })
      .toEqual({ ...end, drawing: restingTree(tree) });
  }
}

/** A drawing written out by hand: its nodes and edges in `describeTreeView`'s notation, nothing stray. */
export const tree = (nodes: string, edges: string): DescribedTree => ({ nodes, edges, stray: '' });

/**
 * `drawing` with colours put on chosen nodes and edges: `{ 50: 'outline', '50→30': 'lit' }` writes node 50 as
 * `50[outline]@3,0` and the edge from 50 to 30 as `50→30[lit]`; `plain` leaves one as drawn. Naming a node or edge
 * the drawing doesn't have is an error, so a typo can't pass unnoticed.
 */
export const mark = (drawing: DescribedTree, marks: Record<string, string>): DescribedTree => {
  const found = new Set<string>();
  const put = (token: string, key: string, at: number) => {
    const colour = marks[key];
    if (colour === undefined) return token;
    found.add(key);
    return colour === 'plain' ? token : `${token.slice(0, at)}[${colour}]${token.slice(at)}`;
  };
  const nodes = drawing.nodes
    .split(' ')
    .filter(Boolean)
    .map((token) => put(token, token.slice(0, token.indexOf('@')), token.indexOf('@')))
    .join(' ');
  const edges = drawing.edges
    .split(' ')
    .filter(Boolean)
    .map((token) => put(token, token, token.length))
    .join(' ');
  const missing = Object.keys(marks).filter((key) => !found.has(key));
  if (missing.length) throw new Error(`mark: the drawing has no node or edge ${missing.join(', ')}: ${JSON.stringify(drawing)}`);
  return { ...drawing, nodes, edges };
};

/** One expected step: the code line and the drawing (see `DescribedTree`). */
export const step = (line: number, drawing: DescribedTree): TreeShown => ({ line, ...drawing });

/** A step of `walk` that re-lays out the tree: the plain drawing it carries on from, and the colours on it. */
export interface Relayout {
  drawing: DescribedTree;
  marks: Record<string, string>;
}

/** `drawing` (written plain) with `marks` on it, as a `walk` step that re-lays out the tree and keeps colours. */
export const relayout = (drawing: DescribedTree, marks: Record<string, string> = {}): Relayout => ({ drawing, marks });

/**
 * The steps of a walk over `start`, each `[line, change, why]`. A change is either colours, added to those
 * already on (`{ 30: 'outline' }`, `{ '50→30': 'lit' }`, `{ 30: 'plain' }` to clear one, `{}` for a step that
 * changes nothing drawn), a whole drawing (`tree(...)`) that the walk carries on from with no colours left over,
 * or a `relayout(...)`: a plain drawing the walk carries on from with the colours given.
 */
export const walk = (start: DescribedTree, entries: [number, Record<string, string> | DescribedTree | Relayout, string][]): [TreeShown, string][] => {
  let base = start;
  let marks: Record<string, string> = {};
  return entries.map(([line, change, why]) => {
    if ('drawing' in change && 'marks' in change && typeof change.marks === 'object') {
      ({ drawing: base, marks } = change as Relayout);
    } else if ('nodes' in change && typeof change.nodes === 'string' && 'edges' in change) {
      base = change as DescribedTree;
      marks = {};
    } else {
      marks = { ...marks, ...(change as Record<string, string>) };
    }
    return [step(line, mark(base, marks)), why];
  });
};

/**
 * The values in the order they first show `colour` (`outline` or `lit`) over a run's steps, read from each node's
 * colour as drawn. A traversal lights its nodes in its own order; a walk down the tree outlines the nodes it passes.
 */
export const firstShown = (steps: TreeStep[], colour: string): string[] => {
  const seen: string[] = [];
  for (const { view } of steps) for (const node of view.nodes) if (node.colour === colour && !seen.includes(node.label)) seen.push(node.label);
  return seen;
};

/** One comparison for a spec to assert: `expect(actual, message).toEqual(expected)`. */
export interface Comparison {
  actual: unknown;
  expected: unknown;
  message: string;
}

/**
 * The comparisons that check a run against `expected`, one entry per step with what it should show (`why`):
 * first the code line marked after every step, so a run with a step too many or too few fails on the whole list;
 * then each step's code line and drawing, naming the step.
 */
export const compareSteps = (steps: TreeStep[], expected: [TreeShown, string][], context: string): Comparison[] => [
  {
    actual: steps.map((one) => one.line),
    expected: expected.map(([shown]) => shown.line),
    message: `${context}, Back to the start, then Next step to the end: the code line marked after each step (1-based), one entry per step`,
  },
  ...expected.map(([shown, why], index) => ({
    actual: steps[index] ? shownAfter(steps[index]) : '(no such step)',
    expected: shown,
    message: `${context}, after step ${index + 1} of ${expected.length} (${why}): the code line and the drawing`,
  })),
];

/**
 * Everything drawn off today's layout at each step, as `step N: <what>`: any mark on a node other than its colour
 * (moved off its grid spot, wrong size or opacity, a number off its circle or stretched, no circle, no number,
 * clipped, ...), any mark on an edge (off today's line between its two ends, no arrowhead, faded, dashed, ...), an
 * edge with an end at neither a node nor a grid spot, two nodes in one spot, and any stray shape. Empty for every
 * step of today's build.
 */
export const treeFaults = (steps: TreeStep[]): string[] =>
  steps.flatMap(({ step: n, view }) => {
    const taken = new Map<string, number>();
    for (const node of view.nodes) taken.set(`${node.column},${node.depth}`, (taken.get(`${node.column},${node.depth}`) ?? 0) + 1);
    return [
      ...view.nodes.flatMap((node) => [
        ...node.marks.map((mark) => `node ${node.label}: ${mark}`),
        ...(['plain', 'outline', 'lit', 'red'].includes(node.colour) ? [] : [`node ${node.label}: colours ${node.colour}`]),
        ...((taken.get(`${node.column},${node.depth}`) ?? 0) > 1 ? [`node ${node.label}: another node is in the same spot`] : []),
      ]),
      ...view.edges.flatMap((edge) => [
        ...(edge.from === '?' || edge.to === '?' ? [`edge ${edge.from}→${edge.to}: an end at no node and no grid spot`] : []),
        ...(['plain', 'lit'].includes(edge.colour) ? [] : [`edge ${edge.from}→${edge.to}: colours ${edge.colour}`]),
        ...edge.marks.map((mark) => `edge ${edge.from}→${edge.to}: ${mark}`),
      ]),
      ...view.stray.map((what) => `stray ${what}`),
    ].map((what) => `step ${n}: ${what}`);
  });

/** Each thing drawn off screen, as `step N: ...`. */
export const offScreen = (steps: TreeStep[]): string[] => steps.flatMap((one) => one.offScreen.map((what) => `step ${one.step}: ${what}`));

/** One run on a long tree recorded from today's build: the code line and the drawing after each Next step. */
export interface RecordedTreeRun {
  operation: BstOperation;
  steps: TreeShown[];
}

/** e2e/fixtures/tree-runs/<file>.json (`long.json`, the BST's, by default): every long run, by name; its `about` says how it was recorded. */
export const longTreeRecording = (file = 'long'): { about: Record<string, string>; runs: Record<string, RecordedTreeRun> } =>
  JSON.parse(readFileSync(new URL(`../fixtures/tree-runs/${file}.json`, import.meta.url), 'utf8')) as { about: Record<string, string>; runs: Record<string, RecordedTreeRun> };

/**
 * `compareSteps`, then two checks on every step: nothing is drawn off today's layout (`treeFaults`: a node off its
 * grid spot, stretched, faded or clipped, an edge off its line or missing its arrowhead, a stray shape), and every
 * drawn shape is wholly on screen in the stage and clear of its controls (`offScreen`).
 */
export const checkRun = (steps: TreeStep[], expected: [TreeShown, string][], context: string): Comparison[] => [
  ...compareSteps(steps, expected, context),
  {
    actual: treeFaults(steps),
    expected: [],
    message: `${context}, Back to the start, then Next step to the end: after every step, every node and edge should be drawn where and as today's build draws it; received everything drawn off that layout`,
  },
  {
    actual: offScreen(steps),
    expected: [],
    message: `${context}, Back to the start, then Next step to the end: after every step, every node, number, edge and arrowhead should be wholly on screen inside the stage by what it paints, and clear of the stage's own controls; received each one that wasn't`,
  },
];

/** The tree that inserting values in sorted order builds: a chain of 14, each value the right child of the one before (New draws 8 to 12). */
export const CHAIN_VALUES = [5, 12, 19, 26, 33, 40, 47, 54, 61, 68, 75, 82, 89, 96];

/** A full tree of 31 (five levels), the multiples of 3 from 3 to 93: 48 at the root, 3 at the bottom left, 93 at the bottom right. */
export const WIDE_VALUES = [48, 24, 12, 6, 3, 9, 18, 15, 21, 36, 30, 27, 33, 42, 39, 45, 72, 60, 54, 51, 57, 66, 63, 69, 84, 78, 75, 81, 90, 87, 93];

/** One long run: on which tree, the operation, and the tree it leaves. Named as in e2e/fixtures/tree-runs/long.json. */
export interface LongTreeRun {
  name: string;
  /** The tree's values in preorder (CHAIN_VALUES or WIDE_VALUES). */
  values: number[];
  operation: BstOperation;
  /** The tree it leaves, in preorder. */
  after: number[];
  /** The values outlined, in the order they first are (the walk down, or the order a traversal enters nodes). */
  outlined: number[];
  /** The values filled, in the order they first are (the node found, the node inserted, or a traversal's visits). */
  lit: number[];
}

const without = (values: number[], value: number) => values.filter((other) => other !== value);

/** The long runs on CHAIN_VALUES and WIDE_VALUES, recorded in e2e/fixtures/tree-runs/long.json. */
export const LONG_RUNS: LongTreeRun[] = [
  { name: 'chain: insert 99', values: CHAIN_VALUES, operation: { command: 'insert', args: [99] }, after: [...CHAIN_VALUES, 99], outlined: CHAIN_VALUES, lit: [99] },
  { name: 'chain: delete 5', values: CHAIN_VALUES, operation: { command: 'delete', args: [5] }, after: without(CHAIN_VALUES, 5), outlined: [], lit: [5] },
  { name: 'chain: delete 96', values: CHAIN_VALUES, operation: { command: 'delete', args: [96] }, after: without(CHAIN_VALUES, 96), outlined: without(CHAIN_VALUES, 96), lit: [96] },
  {
    name: 'chain: rotate left 47',
    values: CHAIN_VALUES,
    operation: { command: 'rotateLeft', args: [47] },
    after: [5, 12, 19, 26, 33, 40, 54, 47, 61, 68, 75, 82, 89, 96],
    outlined: [5, 12, 19, 26, 33, 40],
    lit: [47, 54],
  },
  { name: 'chain: postorder', values: CHAIN_VALUES, operation: { command: 'postorderTraversal', args: [] }, after: CHAIN_VALUES, outlined: CHAIN_VALUES, lit: [...CHAIN_VALUES].reverse() },
  { name: 'wide: insert 94', values: WIDE_VALUES, operation: { command: 'insert', args: [94] }, after: [...WIDE_VALUES, 94], outlined: [48, 72, 84, 90, 93], lit: [94] },
  {
    name: 'wide: delete 48',
    values: WIDE_VALUES,
    operation: { command: 'delete', args: [48] },
    after: [51, ...WIDE_VALUES.slice(1).filter((value) => value !== 51)],
    outlined: [],
    lit: [48],
  },
  { name: 'wide: delete 3', values: WIDE_VALUES, operation: { command: 'delete', args: [3] }, after: without(WIDE_VALUES, 3), outlined: [48, 24, 12, 6], lit: [3] },
  {
    name: 'wide: rotate right 48',
    values: WIDE_VALUES,
    operation: { command: 'rotateRight', args: [48] },
    after: [24, 12, 6, 3, 9, 18, 15, 21, 48, 36, 30, 27, 33, 42, 39, 45, 72, 60, 54, 51, 57, 66, 63, 69, 84, 78, 75, 81, 90, 87, 93],
    outlined: [],
    lit: [48, 24],
  },
  { name: 'wide: preorder', values: WIDE_VALUES, operation: { command: 'preorderTraversal', args: [] }, after: WIDE_VALUES, outlined: WIDE_VALUES, lit: WIDE_VALUES },
];
