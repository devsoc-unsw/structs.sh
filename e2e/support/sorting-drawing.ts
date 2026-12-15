import type { Page } from '@playwright/test';
import {
  describeBar,
  describeLoose,
  describePointer,
  describeView,
  drawingBox,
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
  readSortingView: (svg: SVGSVGElement | SVGElement, roles: Record<string, string>) => SortingView;
  describeSortingBar: typeof describeBar;
  describeSortingLoose: typeof describeLoose;
  describeSortingPointer: typeof describePointer;
  sortingPaintShows: typeof paintShows;
  sortingDrawingBox: typeof drawingBox;
}

/** Reads the sorting visualiser's drawing (#visualiser-canvas) and steps through a run; sorting-view.ts says how the drawing is read. */
export class SortingDrawing {
  constructor(private readonly page: Page) {}

  /** The drawing as it is now. */
  async view(): Promise<SortingView> {
    await this.page.locator('#visualiser-canvas').waitFor({ state: 'attached' });
    return this.page.evaluate<SortingView>(`(${READ_VIEW_SOURCE})(document.querySelector('#visualiser-canvas'), ${JSON.stringify(ROLE_OF)})`);
  }

  /** `describeView` of the drawing as it is now. */
  async describedNow(): Promise<DescribedView> {
    return describeView(await this.view());
  }

  /**
   * From a paused point, presses Next step until the run's last step, one step at a time. Before each press,
   * the centre of the Next step button must be inside the window with the button itself (or something inside it)
   * on top there, as a tap would find it; otherwise it is an error naming the step and what is on top. Each press
   * waits until the step readout shows the next step with playback not playing, then for the drawing, the readout
   * and the play button to hold still, the drawing both in its own units (transforms on shapes and their groups
   * included) and on screen (camera pan included), for two frames with no camera transition running. From then on,
   * every sample must show exactly `Step N of M` with a visible Play button (Replay on the last step); anything
   * else, or a step that doesn't settle within 5 s, is an error naming the step and what was shown. Returns what
   * each step left. The loop runs inside the page so a run of a thousand steps doesn't pay a round trip per step.
   * It reads the `Step N of M` readout even where narrow screens hide it. `views: false` leaves each step's bars
   * and numbers out of the result for long runs, but keeps its pointers and its `drawn` summary. A step that
   * doesn't mark exactly one code line with aria-current="step", and the same one line with the data-current
   * highlight, is an error naming the step and both lists of lines.
   */
  async stepToTheEnd(context: string, { views = true } = {}): Promise<SortingStep[]> {
    const toolbar = this.page.getByRole('toolbar', { name: 'Playback' });
    const handles = {
      svg: await this.page.locator('#visualiser-canvas').elementHandle(),
      stage: await this.page.locator('[role="application"][aria-roledescription="drawing"]').first().elementHandle(),
      next: await toolbar.getByRole('button', { name: 'Next step' }).elementHandle(),
      readout: await toolbar.locator('xpath=..').getByText(/^\s*(No steps yet|Step \d+ of \d+)\s*$/).elementHandle(),
      toolbar: await toolbar.elementHandle(),
    };
    await this.page.addScriptTag({
      content: [
        `window.readSortingView = ${READ_VIEW_SOURCE};`,
        `window.describeSortingBar = ${describeBar.toString()};`,
        `window.describeSortingLoose = ${describeLoose.toString()};`,
        `window.describeSortingPointer = ${describePointer.toString()};`,
        `window.sortingPaintShows = ${paintShows.toString()};`,
        `window.sortingDrawingBox = ${drawingBox.toString()};`,
      ].join('\n'),
    });
    const result = await this.page.evaluate(
      async ({ svg, stage, next, readout, toolbar: bar, roles, views: keep }) => {
        const inPage = window as unknown as InPage;
        const { readSortingView: readViewIn, describeSortingBar: describeOne, describeSortingLoose: describeNumber, describeSortingPointer: describeArrow } = inPage;
        if (!svg || !stage || !next || !readout || !bar) return { error: 'the drawing, stage, Next step button or step readout is missing' };
        const drawing = svg as SVGSVGElement;
        const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        const position = () => {
          const match = /Step (\d+) of (\d+)/.exec(readout.textContent ?? '');
          return match ? { step: Number(match[1]), of: Number(match[2]) } : null;
        };
        // The first visible Play, Pause or Replay button in the toolbar, as a user sees it.
        const playButton = () => {
          for (const button of Array.from(bar.querySelectorAll('button'))) {
            const name = (button.getAttribute('aria-label') ?? button.textContent ?? '').trim();
            const box = button.getBoundingClientRect();
            const seen = (box.width > 0 || box.height > 0) && button.checkVisibility({ opacityProperty: true, visibilityProperty: true });
            if ((name === 'Play' || name === 'Pause' || name === 'Replay') && seen) return name;
          }
          return '(no play button)';
        };
        // What a tap at the centre of Next step would land on: null when it lands on the button.
        const tapBlocked = () => {
          const box = next.getBoundingClientRect();
          const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
          if (x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight) {
            return `its centre (${Math.round(x)}, ${Math.round(y)}) is outside the ${window.innerWidth}x${window.innerHeight} window`;
          }
          const top = document.elementFromPoint(x, y);
          if (top && next.contains(top)) return null;
          const name = top ? `<${top.tagName.toLowerCase()}${top.id ? ` id="${top.id}"` : ''}${top.getAttribute('class') ? ` class="${top.getAttribute('class')}"` : ''}${top.getAttribute('aria-label') ? ` aria-label="${top.getAttribute('aria-label')}"` : ''}> "${(top.textContent ?? '').trim().slice(0, 40)}"` : 'nothing';
          return `${name} is on top at its centre (${Math.round(x)}, ${Math.round(y)})`;
        };
        const codeLines = () => {
          const items = Array.from(document.querySelectorAll('ol[aria-label="Code for this operation"] > li'));
          const marked = (has: (item: Element) => boolean) => items.flatMap((item, index) => (has(item) ? [index + 1] : []));
          return { aria: marked((item) => item.getAttribute('aria-current') === 'step'), highlight: marked((item) => item.hasAttribute('data-current')) };
        };
        // The stage's camera eases its transform over about 420 ms; the drawing isn't settled while it runs.
        const panning = () =>
          stage.getAnimations({ subtree: true }).some((animation) => animation instanceof CSSTransition && animation.transitionProperty === 'transform' && animation.playState === 'running');
        const sample = () => {
          const shapes = Array.from(svg.querySelectorAll<SVGGraphicsElement>('rect, polygon, text'));
          return {
            readout: (readout.textContent ?? '').trim(),
            button: playButton(),
            view: readViewIn(drawing, roles),
            // Where each shape is in the drawing's own units, its own and its groups' transforms applied, so a
            // camera pan doesn't count as a move but a transform on a bar does.
            boxes: shapes.map((shape) => {
              const box = inPage.sortingDrawingBox(drawing, shape);
              return [box.left, box.top, box.right, box.bottom].map((edge) => Math.round(edge)).join(',');
            }),
            // Where each shape is on screen, camera included, to the tenth of a pixel.
            screen: shapes.map((shape) => {
              const box = shape.getBoundingClientRect();
              return [box.left, box.top, box.right, box.bottom].map((edge) => edge.toFixed(1)).join(',');
            }),
          };
        };
        const summarise = (view: SortingView): DrawnSummary => {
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
          return { values: view.bars.map((one) => one.value).sort((a, b) => a - b), faults: [...faults, ...loose, ...pointers] };
        };
        const steps: SortingStep[] = [];
        let at = position();
        if (!at) return { error: `the readout shows "${readout.textContent}", not "Step N of M"` };
        let before = sample().boxes;
        while (at.step < at.of) {
          const want = at.step + 1;
          const total = at.of;
          const expected = { readout: `Step ${want} of ${total}`, button: want === total ? 'Replay' : 'Play' };
          const blocked = tapBlocked();
          if (blocked) return { error: `step ${want} of ${total}: a tap on Next step from Step ${at.step} wouldn't reach the button: ${blocked}` };
          (next as HTMLElement).click();
          const started = performance.now();
          for (;;) {
            await frame();
            const shown = (readout.textContent ?? '').trim();
            if (shown === expected.readout && playButton() !== 'Pause') break;
            const now = /Step (\d+) of (\d+)/.exec(shown);
            if (now && Number(now[1]) > want) return { error: `step ${want} of ${total}: Next step from Step ${at.step}, but the readout moved past it, to "${shown}", before it showed ${expected.readout}, paused` };
            if (now && Number(now[2]) !== total) return { error: `step ${want} of ${total}: Next step from Step ${at.step}, but the readout's total changed, to "${shown}", before it showed ${expected.readout}, paused` };
            if (performance.now() - started > 20_000) return { error: `Next step from Step ${at.step} of ${total} didn't stop at Step ${want} within 20 s; the readout shows "${shown}" with ${playButton()}` };
          }
          const stopped = performance.now();
          let settled = sample();
          for (let seen = ''; ; ) {
            if (settled.readout !== expected.readout || settled.button !== expected.button) {
              return {
                error: `step ${want} of ${total}: once the readout reached ${expected.readout}, every sample while the drawing settled should show exactly "${expected.readout}" with a visible ${expected.button} button, but one showed "${settled.readout}" with ${settled.button}`,
              };
            }
            const now = JSON.stringify(settled);
            if (now === seen && !panning()) break;
            seen = now;
            if (performance.now() - stopped > 5_000) {
              return { error: `step ${want} of ${total}: the drawing was still moving 5 s after the readout reached Step ${want} (bars, numbers or pointers changing in the drawing or on screen, or the camera still panning)` };
            }
            await frame();
            settled = sample();
          }
          const lines = codeLines();
          if (lines.aria.length !== 1 || lines.highlight.length !== 1 || lines.aria[0] !== lines.highlight[0]) {
            return {
              error: `step ${want} of ${total}: the code panel should mark exactly one line as the current step, the same line with aria-current="step" and with the data-current highlight; aria-current="step" is on lines [${lines.aria.join(', ')}], data-current on lines [${lines.highlight.join(', ')}]`,
            };
          }
          const { view, boxes: after } = settled;
          const shown = stage.getBoundingClientRect();
          const visible = {
            left: Math.max(shown.left, 0),
            top: Math.max(shown.top, 0),
            right: Math.min(shown.right, window.innerWidth),
            bottom: Math.min(shown.bottom, window.innerHeight),
          };
          const offScreen: string[] = [];
          const shapes = Array.from(svg.querySelectorAll('rect, polygon, text'));
          shapes.forEach((shape, index) => {
            if (shape.tagName === 'text') return;
            const style = getComputedStyle(shape);
            if (Number(style.opacity) === 0 || !inPage.sortingPaintShows(style)) return;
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
          before = after;
          steps.push({ step: want, line: lines.aria[0], view: keep ? view : { bars: [], loose: [], pointers: view.pointers }, drawn: summarise(view), offScreen });
          at = position() ?? at;
        }
        return { steps };
      },
      { ...handles, roles: ROLE_OF, views },
    );
    if ('error' in result) throw new Error(`${context}: ${result.error}`);
    return result.steps;
  }
}
