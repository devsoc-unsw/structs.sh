import type { Page } from '@playwright/test';
import { stepToTheEnd, type StepWork } from './step-loop';
import {
  describeBar,
  describeLoose,
  describePointer,
  describeView,
  paintShows,
  READ_VIEW_SOURCE,
  ROLE_OF,
  type DescribedView,
  type SortingView,
} from './sorting-view';

/** Every bar drawn after a step, in brief: kept even when a long run leaves the views out. */
export interface DrawnSummary {
  /** The values of the visible bars, smallest first, so a bar that is hidden or drawn twice shows. */
  values: number[];
  /**
   * Each thing wrong with the drawing, as `bar <described bar> at <row> <place>: <what>`: a bar with no
   * number, a number not where today's build puts it, a height that doesn't match the value, two bars in one
   * place of a row, any number with no bar, and any pointer not at today's height under the numbers
   * (`pointer <described pointer>: ...`). Empty for every step of today's build.
   */
  faults: string[];
}

/** What one Next step left behind: the code line marked, the drawing, and anything the step worked on that was off screen. */
export interface SortingStep {
  /** The readout's step number after this press. */
  step: number;
  /** The 1-based code line marked as the current step, with both aria-current="step" and the data-current highlight. */
  line: number;
  view: SortingView;
  drawn: DrawnSummary;
  /**
   * The bars and pointers this step worked on that were not wholly on screen (inside both the stage and
   * the window), each as `<what> at <box>, outside <visible box>`. A step works on a bar it lit (any colour
   * but plain, bar or number) or moved within the drawing (a camera pan alone moves nothing), and on every visible pointer.
   */
  offScreen: string[];
}

interface InPage {
  describeSortingBar: typeof describeBar;
  describeSortingLoose: typeof describeLoose;
  describeSortingPointer: typeof describePointer;
  sortingPaintShows: typeof paintShows;
}

/**
 * Runs inside the page (installed by stepToTheEnd): what a settled step keeps, the view (only its pointers when
 * `views` is false) and its `drawn` summary.
 */
function recordSortingStep(view: SortingView, { views }: { views: boolean }): { view: SortingView; drawn: DrawnSummary } {
  const { describeSortingBar: describeOne, describeSortingLoose: describeNumber, describeSortingPointer: describeArrow } = window as unknown as InPage;
  const taken = new Map<string, number>();
  for (const one of view.bars) taken.set(`${one.row} ${one.slot}`, (taken.get(`${one.row} ${one.slot}`) ?? 0) + 1);
  const faults = view.bars.flatMap((one) => {
    const what = [
      ...(Number.isNaN(one.value) ? ['no number element'] : []),
      ...(one.number ? [] : ['its number is hidden']),
      ...(one.number && !one.number.under ? [`its number is at ${one.number.row} ${one.number.slot}, ${one.number.dx} across and ${one.number.dy} down from its spot`] : []),
      ...(one.wrongHeight === null ? [] : [`${one.wrongHeight} high, not the height of ${one.value}`]),
      ...(one.offBase === null ? [] : [`its base is ${one.offBase} down from its row's base`]),
      ...(one.shape === null ? [] : [`not today's width or place across (${one.shape})`]),
      ...(one.fade === null ? [] : [`not today's opacity (${one.fade}, bar/number)`]),
      ...((taken.get(`${one.row} ${one.slot}`) ?? 0) > 1 ? ['another bar is in the same place'] : []),
    ];
    return what.length ? [`bar ${describeOne(one)} at ${one.row} ${one.slot}: ${what.join(', ')}`] : [];
  });
  const loose = view.loose.map((number) => `number ${describeNumber(number)} at ${number.row} ${number.slot}: no bar of its own`);
  const pointers = view.pointers.flatMap((one) => (one.moved === null && one.shape === null ? [] : [`pointer ${describeArrow(one)}: not today's size or place under the numbers (moved is how far its top is below today's)`]));
  const drawn = { values: view.bars.map((one) => one.value).sort((a, b) => a - b), faults: [...faults, ...loose, ...pointers] };
  return { view: views ? view : { bars: [], loose: [], pointers: view.pointers }, drawn };
}

/**
 * Runs inside the page (installed by stepToTheEnd): the bars and pointers a step worked on that were not wholly
 * on screen. A step works on a bar it lit (any colour but plain, bar or number) or moved within the drawing (a
 * camera pan alone moves nothing), and on every visible pointer.
 */
export function sortingOffScreen({ roles, shapes, before, after, visible }: StepWork<SortingView>): string[] {
  const { sortingPaintShows: shows } = window as unknown as InPage;
  const offScreen: string[] = [];
  shapes.forEach((shape, index) => {
    if (shape.tagName === 'text') return;
    const style = getComputedStyle(shape);
    if (Number(style.opacity) === 0 || !shows(style)) return;
    const label = shape.tagName === 'rect' ? shape.nextElementSibling : null;
    const lit = shape.tagName === 'polygon' || roles[style.fill] !== 'plain' || (label && roles[getComputedStyle(label).fill] !== 'plain');
    const labelIndex = label ? shapes.indexOf(label) : -1;
    const moved = before[index] !== after[index] || (labelIndex >= 0 && before[labelIndex] !== after[labelIndex]);
    if (!lit && !moved) return;
    for (const part of [shape, label]) {
      if (!part) continue;
      const box = part.getBoundingClientRect();
      const inside = box.left >= visible.left - 1 && box.right <= visible.right + 1 && box.top >= visible.top - 1 && box.bottom <= visible.bottom + 1;
      if (inside) continue;
      const what = shape.tagName === 'rect' ? `bar ${label?.textContent}${part === label ? "'s number" : ''}` : 'a pointer';
      const show = (b: { left: number; top: number; right: number; bottom: number }) => `x ${Math.round(b.left)}..${Math.round(b.right)}, y ${Math.round(b.top)}..${Math.round(b.bottom)}`;
      offScreen.push(`${what} at ${show(box)}, outside ${show(visible)}`);
    }
  });
  return offScreen;
}

/** The shapes of the sorting drawing that must hold still before a step counts as settled. */
export const SORTING_SHAPES = 'rect, polygon, text';

/** Reads the sorting visualiser's drawing (#visualiser-canvas) and steps through a run; sorting-view.ts says how the drawing is read. */
export class SortingDrawing {
  /** `canvas` is the drawing's `<svg>`: the visualiser's, or a named crumbs stage's such as `#crumbs-bst-canvas`. */
  constructor(
    private readonly page: Page,
    private readonly canvas = '#visualiser-canvas',
  ) {}

  /** The drawing as it is now. */
  async view(): Promise<SortingView> {
    await this.page.locator(this.canvas).waitFor({ state: 'attached' });
    return this.page.evaluate<SortingView>(`(${READ_VIEW_SOURCE})(document.querySelector(${JSON.stringify(this.canvas)}), ${JSON.stringify(ROLE_OF)})`);
  }

  /** `describeView` of the drawing as it is now. */
  async describedNow(): Promise<DescribedView> {
    return describeView(await this.view());
  }

  /**
   * From a paused point, presses Next step until the run's last step, one step at a time, with the checks
   * `stepToTheEnd` in step-loop.ts makes at every step (a tap reaches Next step, the step settles in the drawing
   * and on screen, the readout and play button hold, one code line is marked). Returns what each step left.
   * `views: false` leaves each step's bars and numbers out of the result for long runs, but keeps its pointers
   * and its `drawn` summary.
   */
  async stepToTheEnd(context: string, { views = true } = {}): Promise<SortingStep[]> {
    return stepToTheEnd<{ view: SortingView; drawn: DrawnSummary }>(this.page, context, {
      script: [
        `window.readSortingView = ${READ_VIEW_SOURCE};`,
        `window.describeSortingBar = ${describeBar.toString()};`,
        `window.describeSortingLoose = ${describeLoose.toString()};`,
        `window.describeSortingPointer = ${describePointer.toString()};`,
        `window.sortingPaintShows = ${paintShows.toString()};`,
        `window.recordSortingStep = ${recordSortingStep.toString()};`,
        `window.sortingOffScreen = ${sortingOffScreen.toString()};`,
      ].join('\n'),
      read: 'readSortingView',
      record: 'recordSortingStep',
      offScreen: 'sortingOffScreen',
      shapes: SORTING_SHAPES,
      roles: ROLE_OF,
      options: { views },
    });
  }
}
