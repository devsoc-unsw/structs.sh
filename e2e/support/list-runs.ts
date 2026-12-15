import { readFileSync } from 'node:fs';
import { expect, type Page } from '@playwright/test';
import { ListDrawing, type ListStep } from './list-drawing';
import { describeList, type DescribedList, type ListNode } from './list-notation';
import { StagePlayback } from './stage-playback';
import type { DetailedVisualiserPage } from './visualiser-details';

/** A list operation as the page names it: the engine command and its arguments. */
export interface ListOperation {
  command: 'append' | 'prepend' | 'insert' | 'delete' | 'search';
  args: number[];
}

/** The narration line today's build shows for each operation ("Insert 15 at index 1"). */
export const narrationOf = ({ command, args }: ListOperation): string => {
  switch (command) {
    case 'append':
      return `Append ${args[0]}`;
    case 'prepend':
      return `Prepend ${args[0]}`;
    case 'insert':
      return `Insert ${args[0]} at index ${args[1]}`;
    case 'delete':
      return `Delete at index ${args[0]}`;
    case 'search':
      return `Search ${args[0]}`;
    default:
      return command satisfies never;
  }
};

/** How a list operation reads in failure messages: `/visualiser/linked-lists [10, 20, 30], insert(15, 1)`. */
export const describeListRun = (values: number[], operation: ListOperation, extra = ''): string =>
  `/visualiser/linked-lists [${values.join(', ')}], ${operation.command}(${operation.args.join(', ')})${extra}`;

/** The code line marked and the drawing (`describeList`'s notation) after one step. */
export type ListShown = { line: number } & DescribedList;

/** The drawing of `values` at rest: the head arrow straight to the first node, each node plain and linked straight to the next, no pointers. */
export const restingList = (values: number[]): DescribedList => {
  const labels = values.map((value, index) => (values.filter((other) => other === value).length > 1 ? `${value}#${values.slice(0, index + 1).filter((other) => other === value).length}` : String(value)));
  return {
    head: values.length ? `→${labels[0]}` : 'hidden',
    row: values.map((value, index) => `${value}${index + 1 < values.length ? `→${labels[index + 1]}` : ''}`).join(' '),
    below: '',
    pointers: '',
    stray: '',
  };
};

/** The code line and drawing after `step`, as `ListShown`. */
export const shownAfter = (step: ListStep): ListShown => ({ line: step.line, ...describeList(step.view) });

/**
 * Where `curr` and `prev` sit after each step, as `curr@<place>` and `prev@<place>` (row places from 0), `-` when
 * hidden: read from the view, so a pointer drawn away from any node still shows its place.
 */
export const pointerPlaces = (steps: ListStep[]): string[] =>
  steps.map((step) => ['curr', 'prev'].map((name) => `${name}@${step.view.pointers.find((pointer) => pointer.name === name)?.place ?? '-'}`).join(' '));

/** The linked list visualiser with its drawing reader and playback, and the steps tests share. */
export class ListPage {
  readonly drawing: ListDrawing;
  readonly playback: StagePlayback;

  constructor(
    readonly page: Page,
    readonly visualiser: DetailedVisualiserPage,
  ) {
    this.drawing = new ListDrawing(page);
    this.playback = new StagePlayback(page);
  }

  /** Opens the linked list visualiser with `values` (the empty list when none) and sets Speed `speed`×. */
  async open(values: number[], speed = 5): Promise<void> {
    await this.visualiser.open('linked-lists', values.length ? values : 'empty');
    await this.visualiser.transport.setSpeed(speed);
  }

  /** Runs `operation` and waits until the narration names it, so the run has replaced whatever was shown before. */
  async run(operation: ListOperation, context: string): Promise<void> {
    await this.visualiser.run(operation.command, ...operation.args);
    await expect
      .poll(() => this.visualiser.narration(), { message: `${context}: after pressing Run, the narration line should name the operation and its arguments` })
      .toBe(narrationOf(operation));
  }

  /**
   * Runs `operation`, presses Back to the start, and waits until the readout shows `Step 0 of <steps>`, paused.
   * `readoutShown: false` reads the readout on a phone, where it is hidden.
   */
  async runFromTheStart(operation: ListOperation, steps: number, context: string, { readoutShown = true } = {}): Promise<void> {
    await this.run(operation, context);
    await this.visualiser.transport.rewindWhereShown(`${context}, run`);
    const message = `${context}, run, then Back to the start`;
    await expect
      .poll(() => this.playbackState(message, readoutShown), { message: `${message} (play button label and "Step N of M" readout)`, timeout: 10_000, intervals: [100] })
      .toEqual({ button: 'Play', step: `Step 0 of ${steps}` });
  }

  /**
   * Opens `values`, runs `operation` at 5×, goes back to the start (checking the run has `steps` steps), steps to
   * the end with `ListDrawing.stepToTheEnd`, and checks the run ended with the list `after` drawn at rest, reading
   * the end state in one poll. `readoutShown: false` reads the step readout on a phone, where it is hidden.
   */
  async stepThrough(values: number[], operation: ListOperation, steps: number, after: number[], context: string, { readoutShown = true } = {}): Promise<ListStep[]> {
    await this.open(values);
    await this.runFromTheStart(operation, steps, context, { readoutShown });
    const stepped = await this.drawing.stepToTheEnd(`${context}, Back to the start, then Next step to the end`);
    await this.expectEnded(steps, after, `${context}, stepped to the last step`, { readoutShown });
    return stepped;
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
   * Waits until the run has ended and reads the end state, the values and the drawing in the same poll, so a
   * drawing shown for one frame mid-run can't pass: Replay offered at `Step <steps> of <steps>`, or Play and "No
   * steps yet" when `steps` is 0, and the drawing `values` at rest (`restingList`). `readoutShown: false` reads
   * the readout on a phone, where it is hidden.
   */
  async expectEnded(steps: number, values: number[], message: string, { timeout = 30_000, readoutShown = true } = {}): Promise<void> {
    const end = steps === 0 ? { button: 'Play', step: 'No steps yet' } : { button: 'Replay', step: `Step ${steps} of ${steps}` };
    await expect
      .poll(async () => ({ ...(await this.playbackState(message, readoutShown)), values: await this.visualiser.values(), drawing: await this.drawing.describedNow() }), {
        message: `${message} (play button, step readout, the values left to right, and the drawing: the head arrow to the first node, plain nodes each linked straight to the next, no pointers)`,
        timeout,
        intervals: [100],
      })
      .toEqual({ ...end, values, drawing: restingList(values) });
  }
}

/** One expected step: the code line, where the head arrow points, the row, and optionally a node below it and the pointers. */
export const step = (line: number, head: string, row: string, { below = '', pointers = '' }: { below?: string; pointers?: string } = {}): ListShown => ({
  line,
  head,
  row,
  below,
  pointers,
  stray: '',
});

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
export const compareSteps = (steps: ListStep[], expected: [ListShown, string][], context: string): Comparison[] => [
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
 * A list of 20 values, longer than New ever draws (8 to 12 nodes, generateNumbers), opened from a share link.
 * Each value is there once, and 5, 8 and 3 are one digit.
 */
export const LONG_LIST = [42, 17, 88, 5, 63, 29, 71, 34, 96, 50, 13, 77, 8, 59, 24, 91, 46, 3, 68, 35];

/** One operation on LONG_LIST recorded from today's build: the code line and the drawing after each Next step. */
export interface RecordedListRun {
  operation: ListOperation;
  steps: ListShown[];
}

/** e2e/fixtures/list-runs/long.json: every operation on LONG_LIST, by name; its `about` says how it was recorded. */
export const longListRecording = (): { about: Record<string, string>; runs: Record<string, RecordedListRun> } =>
  JSON.parse(readFileSync(new URL('../fixtures/list-runs/long.json', import.meta.url), 'utf8')) as { about: Record<string, string>; runs: Record<string, RecordedListRun> };

/** The row of `values` at rest, with `marks` on chosen places: `{ 2: 'accent' }` draws the third node as `30[accent]→40`. */
export const rowOf = (values: number[], marks: Record<number, string> = {}): string =>
  restingList(values)
    .row.split(' ')
    .map((cell, index) => {
      const [value, arrow] = cell.split('→');
      const marked = marks[index] ? `${value}[${marks[index]}]` : value;
      return arrow === undefined ? marked : `${marked}→${arrow}`;
    })
    .join(' ');

/**
 * Everything drawn off today's layout at each step, as `step N: <what>`: any mark on a node other than its colour
 * role (moved, wrong size or opacity, a number off its circle, no circle, no number, ...), any mark on an arrow or
 * on the head arrow (an arrow that starts or ends away from its nodes, has no arrowhead, is faded, ...), an arrow
 * whose tip lands on no node, anything off about the word head or about `curr` and `prev`, two nodes in one place,
 * and any stray shape. Empty for every step of today's build.
 */
export const listFaults = (steps: ListStep[]): string[] =>
  steps.flatMap(({ step: n, view }) => {
    const taken = new Map<string, number>();
    for (const node of view.nodes) taken.set(`${node.row} ${node.place}`, (taken.get(`${node.row} ${node.place}`) ?? 0) + 1);
    const arrowFaults = (owner: string, arrow: ListNode['arrow']) =>
      arrow ? [...(arrow.to === null ? [`${owner}'s arrow lands on no node`] : []), ...arrow.marks.map((mark) => `${owner}'s arrow: ${mark}`)] : [];
    return [
      ...(view.headLabel === null ? ['the word head is hidden'] : view.headLabel.map((mark) => `the word head: ${mark}`)),
      ...arrowFaults('head', view.headArrow),
      ...view.nodes.flatMap((node) => [
        ...node.marks.map((mark) => `node ${node.label}: ${mark}`),
        ...((taken.get(`${node.row} ${node.place}`) ?? 0) > 1 ? [`node ${node.label}: another node is in the same place`] : []),
        ...arrowFaults(`node ${node.label}`, node.arrow),
      ]),
      ...view.pointers.flatMap((pointer) => pointer.marks.map((mark) => `${pointer.name}: ${mark}`)),
      ...view.stray.map((what) => `stray ${what}`),
    ].map((what) => `step ${n}: ${what}`);
  });
