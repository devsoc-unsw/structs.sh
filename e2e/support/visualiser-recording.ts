import { expect, test, type Page } from '@playwright/test';
import { describeGraph, readGraph } from './graph-view';
import { describeList, type ListView } from './list-notation';
import { LIST_ROLES, READ_LIST_SOURCE } from './list-view';
import { LIST_SHAPES } from './list-drawing';
import { SORTING_SHAPES, sortingOffScreen } from './sorting-drawing';
import { describeView, paintShows, READ_VIEW_SOURCE, ROLE_OF, type SortingView } from './sorting-view';
import { stepToTheEnd, type DrawingReader } from './step-loop';
import { describeTreeView, type TreeView } from './tree-notation';
import { READ_TREE_SOURCE } from './tree-view';
import { TREE_ROLES, TREE_STEP_SHAPES } from './tree-steps';
import type { VisualiserCase, VisualiserOperation, VisualiserTopic } from './visualiser-cases';
import { DetailedVisualiserPage } from './visualiser-details';

/**
 * How long a run may take to play to its end by itself: 20 s less than the test has (at most 10 minutes), so a run that
 * never ends fails with the poll's message naming the case and what the page showed, not with the test's own timeout.
 */
export const endTimeout = (): number => {
  const limit = test.info().timeout;
  return Math.min(600_000, limit > 0 ? Math.max(limit - 20_000, 10_000) : 600_000);
};

/**
 * Plays a visualiser case (visualiser-cases.ts) on today's page and reads what it shows: once Run has played it to
 * the end by itself, and after every Next step from Back to the start. The recorder
 * (e2e/record/visualiser-steps.spec.ts) saves the result, and visualiser-parity.spec.ts compares a replay with it.
 */

/** What the page shows at one point of a run. */
export interface ShownStep {
  /** The playback's readout: `Step N of M`, or `No steps yet`. */
  readout: string;
  /** The 1-based code line marked as the current step, or null when none is. */
  line: number | null;
  /** The narration line under the code panel's "Code" heading ("Insert 23"). */
  narration: string;
  /** The drawing in its topic reader's notation. */
  drawing: Record<string, string>;
}

/** One case played: what the page showed once Run played it to the end, and after each Next step from the start. */
export interface PlayedRun {
  ended: ShownStep;
  steps: ShownStep[];
}

/** Each topic's drawing reader (the one its own specs use), the shapes that must hold still, and its notation. */
const READERS: Record<VisualiserTopic, { source: string; roles: Record<string, string>; shapes: string; notation: (view: never) => Record<string, string> }> = {
  graphs: { source: readGraph.toString(), roles: {}, shapes: 'circle, text, line, path', notation: describeGraph },
  'sorting-algorithms': { source: READ_VIEW_SOURCE, roles: ROLE_OF, shapes: SORTING_SHAPES, notation: (view: SortingView) => ({ ...describeView(view) }) },
  'linked-lists': { source: READ_LIST_SOURCE, roles: LIST_ROLES, shapes: LIST_SHAPES, notation: (view: ListView) => ({ ...describeList(view) }) },
  'binary-search-trees': { source: READ_TREE_SOURCE, roles: TREE_ROLES, shapes: TREE_STEP_SHAPES, notation: (view: TreeView) => ({ ...describeTreeView(view) }) },
  'avl-trees': { source: READ_TREE_SOURCE, roles: TREE_ROLES, shapes: TREE_STEP_SHAPES, notation: (view: TreeView) => ({ ...describeTreeView(view) }) },
};

/** Runs inside the page: the narration line, as `DetailedVisualiserPage.narration` reads it. */
function readNarration(): string {
  const title = document.querySelector('aside[aria-labelledby="code-title"] [aria-live] p');
  return (title?.textContent ?? '').trim();
}

/** The reader `stepToTheEnd` runs at each step: the topic's drawing and the narration line, kept whole. */
const recordingReader = (topic: VisualiserTopic): DrawingReader => {
  const { source, roles, shapes } = READERS[topic];
  const offScreenScript =
    topic === 'sorting-algorithms'
      ? [`window.sortingPaintShows = ${paintShows.toString()};`, `window.recordingOffScreen = ${sortingOffScreen.toString()};`]
      : ['window.recordingOffScreen = () => [];'];
  return {
    script: [
      `window.recordingReadDrawing = ${source};`,
      `window.recordingReadNarration = ${readNarration.toString()};`,
      'window.recordingRead = (svg, roles) => ({ drawing: window.recordingReadDrawing(svg, roles), narration: window.recordingReadNarration() });',
      'window.recordingKeep = (view) => ({ view });',
      ...offScreenScript,
    ].join('\n'),
    read: 'recordingRead',
    record: 'recordingKeep',
    offScreen: 'recordingOffScreen',
    shapes,
    roles,
  };
};

/** How a case reads in failure messages: `binary-search-trees/insert-15-on-full: /visualiser/binary-search-trees [50, 30] then insert(15)`. */
export const describeCase = (c: VisualiserCase): string =>
  `${c.topic}/${c.name}: /visualiser/${c.topic} [${c.data.join(', ')}]${[...c.before, c.operation].map((op, i) => `${i ? ', then' : ' then'} ${op.command}(${op.args.join(', ')})`).join('')}`;

/** Use the same share link to open the case and to identify it in the recording. */
export const caseSegment = (c: VisualiserCase): string => {
  if (c.topic === 'graphs') return c.data.join('-');
  return c.data.length ? c.data.map(v => String(v).padStart(2, '0')).join('') : 'empty';
};

/** Whether `play` only records the run, or also enforces desktop sorting checks (visible readout and on-screen bounds). */
export type PlaybackCheckMode = 'record' | 'desktop-sorting';

/** Plays one case and reads it: the visualiser's narration, readout, marked line and drawing. */
export class VisualiserRecording {
  private readonly visualiser: DetailedVisualiserPage;

  constructor(readonly page: Page) {
    this.visualiser = new DetailedVisualiserPage(page);
  }

  /** The readout's text, read even where a narrow screen hides it unless `mode` requires visibility. */
  private async readout(context: string, mode: PlaybackCheckMode): Promise<string> {
    const readout = this.visualiser.transport.toolbar.locator('xpath=..').getByText(/^\s*(No steps yet|Step \d+ of \d+)\s*$/);
    if (mode === 'desktop-sorting') {
      await expect(
        readout,
        `${context}: the playback should show a visible "Step N of M" or "No steps yet" readout (shown on screens wider than 1360px)`,
      ).toBeVisible();
    }
    return ((await readout.textContent()) ?? '').trim();
  }

  /** The one line the code panel marks with both markers, null when it marks none; anything else is an error. */
  private async line(context: string): Promise<number | null> {
    const { aria, highlight } = await this.visualiser.codeMarkers();
    if (aria.length === 0 && highlight.length === 0) return null;
    if (aria.length === 1 && highlight.length === 1 && aria[0] === highlight[0]) return aria[0];
    throw new Error(`${context}: the code panel should mark one line with both aria-current="step" and data-current, or none; aria-current is on [${aria.join(', ')}], data-current on [${highlight.join(', ')}]`);
  }

  /** What the page shows now, with the play button offered. */
  private async now(topic: VisualiserTopic, context: string, mode: PlaybackCheckMode): Promise<ShownStep & { button: string }> {
    const { source, roles, notation } = READERS[topic];
    const view = await this.page.evaluate(`(${source})(document.querySelector('#visualiser-canvas'), ${JSON.stringify(roles)})`);
    return {
      button: (await this.visualiser.transport.playButton())?.name ?? '(no play button)',
      readout: await this.readout(context, mode),
      line: await this.line(context),
      narration: await this.visualiser.narration(),
      drawing: notation(view as never),
    };
  }

  /**
   * Presses Run for `operation` and waits until that run has ended by itself: Replay offered at `Step M of M`, or
   * Play with "No steps yet", with the same reading twice in a row. A new run has started once the narration,
   * readout or play button differs from before Run, so the end of the run before can't pass for it.
   */
  private async runToTheEnd(topic: VisualiserTopic, operation: VisualiserOperation, context: string, mode: PlaybackCheckMode): Promise<ShownStep> {
    const { button: _button, ...before } = await this.now(topic, context, mode);
    await this.visualiser.run(operation.command, ...operation.args);
    let started = false;
    let previous = '';
    let ended: ShownStep | null = null;
    await expect
      .poll(
        async () => {
          const { button, ...shown } = await this.now(topic, context, mode);
          const playing = `${button} at "${shown.readout}"`;
          started ||= button === 'Pause' || JSON.stringify(shown) !== JSON.stringify(before);
          if (!started) return `not started: still ${playing}, narration "${shown.narration}"`;
          const end = /^Step (\d+) of \1$/.test(shown.readout) ? button === 'Replay' : shown.readout === 'No steps yet' && button === 'Play';
          if (!end) return `still playing: ${playing}`;
          const now = JSON.stringify(shown);
          const settled = now === previous;
          previous = now;
          ended = shown;
          return settled ? 'ended' : `ended, settling: ${now}`;
        },
        { message: `${context}: Run ${operation.command}(${operation.args.join(', ')}) should play to its end by itself (Replay at "Step M of M", or Play and "No steps yet") and hold still`, timeout: endTimeout(), intervals: [100] },
      )
      .toBe('ended');
    if (!ended) throw new Error(`${context}: no reading of the end of the run`);
    return ended;
  }

  /**
   * Opens the case at Speed 5×, runs its `before` operations and then its operation, each to its end by itself,
   * then presses Back to the start and Next step to the end with `stepToTheEnd` (step-loop.ts), which checks each
   * step settles, the readout reads `Step N of M` and the code panel marks one line (or none) that holds still.
   */
  async play(c: VisualiserCase, context: string, mode: PlaybackCheckMode = 'record'): Promise<PlayedRun> {
    await this.visualiser.open(c.topic, caseSegment(c));
    await this.visualiser.transport.setSpeed(5);
    let ended: ShownStep | null = null;
    for (const operation of [...c.before, c.operation]) ended = await this.runToTheEnd(c.topic, operation, context, mode);
    if (!ended) throw new Error(`${context}: the case runs no operation`);
    if (mode === 'desktop-sorting') {
      expect(
        (await this.visualiser.values()).join(' '),
        `${context}, once Run played to its end: visible integer labels on screen (visualiser.values()) should match the ended drawing left to right`,
      ).toBe(ended.drawing.top);
    }
    const total = /^Step \d+ of (\d+)$/.exec(ended.readout)?.[1];
    if (!total) return { ended, steps: [] };
    await this.visualiser.transport.rewindWhereShown(context);
    await expect
      .poll(async () => `${(await this.visualiser.transport.playButton())?.name} at "${await this.readout(`${context}, Back to the start`, mode)}"`, { message: `${context}: Back to the start should show Step 0, paused` })
      .toBe(`Play at "Step 0 of ${total}"`);
    const stepped = await stepToTheEnd<{ view: { drawing: unknown; narration: string } }>(this.page, `${context}, Back to the start, then Next step to the end`, recordingReader(c.topic), { codePanel: 'either' });
    if (mode === 'desktop-sorting') {
      expect(
        await this.readout(`${context}, after stepping to the end`, mode),
        `${context}, after stepping to the end: the visible step readout should show Step ${total} of ${total}`,
      ).toBe(`Step ${total} of ${total}`);
      expect(
        (await this.visualiser.values()).join(' '),
        `${context}, after stepping to the end: visible integer labels on screen (visualiser.values()) should match the ended drawing left to right`,
      ).toBe(ended.drawing.top);
      if (c.topic === 'sorting-algorithms') {
        const offScreen = stepped.flatMap((step) => step.offScreen.map((what) => `step ${step.step}: ${what}`));
        expect(
          offScreen.length > 40 ? [...offScreen.slice(0, 40), `... and ${offScreen.length - 40} more`] : offScreen,
          `${context}, Back to the start, then Next step to the end: after every step, the bars it lit or moved and the pointers should be wholly on screen inside the stage; received each one that wasn't`,
        ).toEqual([]);
      }
    }
    const { notation } = READERS[c.topic];
    const steps = stepped.map(({ step, line, view }) => ({ readout: `Step ${step} of ${total}`, line: line || null, narration: view.narration, drawing: notation(view.drawing as never) }));
    return { ended, steps };
  }
}

/** What is wrong with a played run on its own: the end Run reached by itself should be its last step. Empty when right. */
export const runProblems = ({ ended, steps }: PlayedRun): string[] => {
  const last = steps.at(-1);
  if (!last || JSON.stringify(last) === JSON.stringify(ended)) return [];
  return [`the page after Run played to the end by itself (${JSON.stringify(ended)}) differs from the last Next step (${JSON.stringify(last)})`];
};
