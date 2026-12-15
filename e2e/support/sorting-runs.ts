import { readFileSync } from 'node:fs';
import { expect, type Page } from '@playwright/test';
import { SortingDrawing, type SortingStep } from './sorting-drawing';
import type { DescribedView } from './sorting-view';
import { StagePlayback } from './stage-playback';
import { operationLabels } from './topics';
import type { DetailedVisualiserPage } from './visualiser-details';

export const SORTS = ['bubble', 'insertion', 'selection', 'merge', 'quick'] as const;
export type Sort = (typeof SORTS)[number];

/** One sort on one input, recorded from today's build. */
export interface RecordedSortRun {
  /** How many steps the run has: its readout ends at "Step M of M". 0 when it shows "No steps yet". */
  steps: number;
  /** The values left to right once the run has ended. */
  end: number[];
  /** The 1-based code line marked after each Next step from the start; null when the run has no steps. */
  lines: number[] | null;
}

export interface SortingRecording {
  /** Where, when and how the recording was made. */
  about: Record<string, string>;
  /** Each input by name, the values the page was opened with. */
  inputs: Record<string, number[]>;
  runs: Record<Sort, Record<string, RecordedSortRun>>;
}

/** e2e/fixtures/sorting-runs/every-input.json; its `about` says how it was made. */
export const sortingRecording = (): SortingRecording =>
  JSON.parse(readFileSync(new URL('../fixtures/sorting-runs/every-input.json', import.meta.url), 'utf8')) as SortingRecording;

/** The share-link data for `values`: the values, or 'empty' for none. */
export const linkData = (values: number[]): number[] | string => (values.length ? values : 'empty');

/** How a sort on some values reads in failure messages. */
export const describeRun = (sort: string, values: number[], extra = ''): string =>
  `/visualiser/sorting-algorithms [${values.join(', ')}], ${sort} sort${extra}`;

/** The sorting visualiser with its drawing reader and playback, and the steps tests share. */
export class SortingPage {
  readonly drawing: SortingDrawing;
  readonly playback: StagePlayback;

  constructor(
    readonly page: Page,
    readonly visualiser: DetailedVisualiserPage,
  ) {
    this.drawing = new SortingDrawing(page);
    this.playback = new StagePlayback(page);
  }

  /** Opens the sorting visualiser with `values` (the empty list when none) and sets Speed `speed`×. */
  async open(values: number[], speed = 5): Promise<void> {
    await this.visualiser.open('sorting-algorithms', linkData(values));
    await this.visualiser.transport.setSpeed(speed);
  }

  /** Runs `sort` and waits until the narration names it, so the run has replaced whatever was shown before. */
  async runSort(sort: Sort, context: string): Promise<void> {
    await this.visualiser.run(sort);
    await expect
      .poll(() => this.visualiser.narration(), { message: `${context}: after pressing Run, the narration line should name the sort` })
      .toBe(operationLabels[sort]);
  }

  /** Runs `sort`, presses Back to the start, and waits until the readout shows `Step 0 of <steps>`, paused. */
  async runSortFromTheStart(sort: Sort, steps: number, context: string): Promise<void> {
    await this.runSort(sort, context);
    await this.visualiser.transport.rewindWhereShown(`${context}, run`);
    await this.playback.expectState({ button: 'Play', step: `Step 0 of ${steps}` }, `${context}, run, then Back to the start`);
  }

  /**
   * Waits until the run has ended and reads the values and the drawing in the same poll, so values drawn for one
   * frame mid-run can't pass: Replay offered at `Step <steps> of <steps>`, or Play and "No steps yet" when `steps`
   * is 0, and the drawing every one of `values` as a plain bar at full strength, in order, each with its own number
   * where today's build puts it and the height of its value, and no pointers (`describeView`'s notation). Every
   * sort ends that way in today's build, a run with no steps included.
   */
  async expectEnded(steps: number, values: number[], message: string, timeout = 60_000): Promise<void> {
    const end = steps === 0 ? { button: 'Play', step: 'No steps yet' } : { button: 'Replay', step: `Step ${steps} of ${steps}` };
    const drawing: DescribedView = { top: values.join(' '), below: '', pointers: '' };
    await expect
      .poll(async () => ({ ...(await this.playback.state(message)), values: await this.visualiser.values(), drawing: await this.drawing.describedNow() }), {
        message: `${message} (play button, step readout, the values left to right, and the drawing: plain bars in order, each with its own number, no pointers)`,
        timeout,
        intervals: [100],
      })
      .toEqual({ ...end, values, drawing });
  }

  /**
   * From the end of a run, presses Back to the start, waits for `Step 0 of M`, then steps to the end with
   * `SortingDrawing.stepToTheEnd`. A run that shows "No steps yet" has nothing to step through: [].
   */
  async stepFromTheStart(context: string, options: { views?: boolean } = {}): Promise<SortingStep[]> {
    const at = await this.playback.position(context);
    if (!at) return [];
    await this.visualiser.transport.rewindWhereShown(context);
    await this.playback.expectState({ button: 'Play', step: `Step 0 of ${at.of}` }, `${context}: Back to the start`);
    return this.drawing.stepToTheEnd(`${context}: Back to the start, then Next step to the end`, options);
  }

  /**
   * What the page shows now: the narration line, the play button, the step readout, the values left to right,
   * and the drawing as `describeView` writes it (each visible bar with its number, any number with no bar).
   */
  async shown(context: string): Promise<{ narration: string; button: string; step: string; values: number[]; drawing: DescribedView }> {
    return {
      narration: await this.visualiser.narration(),
      ...(await this.playback.state(context)),
      values: await this.visualiser.values(),
      drawing: await this.drawing.describedNow(),
    };
  }
}
