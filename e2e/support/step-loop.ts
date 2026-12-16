import type { Page } from '@playwright/test';
import { drawingBox } from './drawing-geometry';

/**
 * How a visualiser's drawing is read inside the page, for `stepToTheEnd`. `script` is the content of a script
 * tag that defines, on `window`, the three functions named here:
 *
 * - `read(svg, roles)`: the drawing as it is now, as a value that can be compared with JSON.
 * - `record(view, options)`: what to keep from a settled step's view (for example the view itself, or a summary).
 * - `offScreen(work)`: what the step worked on that was not wholly on screen, as strings.
 */
export interface DrawingReader {
  script: string;
  read: string;
  record: string;
  offScreen: string;
  /** A CSS selector for the drawing's shapes: their boxes, in the drawing's units and on screen, must hold still. */
  shapes: string;
  /** Each computed colour the reader names, mapped to its role, passed to `read` and `offScreen`. */
  roles: Record<string, string>;
  /** Passed to `record` as it is. */
  options?: unknown;
}

/** What one run expects of the code panel, besides one marked line at every step. */
export interface StepLoopOptions {
  /**
   * The step numbers (1-based) at which today's build marks no code line: neither aria-current="step" nor the
   * data-current highlight on any line, recorded as line 0. The list is exact: such a step marking any line is an
   * error, and so is any other step that doesn't mark exactly one, the same with both. Empty by default.
   */
  unmarkedSteps?: number[];
}

/** What `offScreen` is given after each step. */
export interface StepWork<View> {
  svg: SVGSVGElement;
  view: View;
  roles: Record<string, string>;
  /** The elements matched by the reader's `shapes`, in document order. */
  shapes: Element[];
  /** Each shape's box in the drawing's own units before and after this step (rounded, `left,top,right,bottom`). */
  before: string[];
  after: string[];
  /** The part of the window the stage shows, in screen pixels. */
  visible: { left: number; top: number; right: number; bottom: number };
  /**
   * The stage's own controls drawn over it (the zoom buttons, the topic chip and anything else the stage's frame
   * holds outside the drawing), each named and boxed in screen pixels: every visible button or link whole, and
   * every visible leaf outside one, cut down to what shows inside the stage and inside every ancestor that clips
   * its overflow. A box of 1 px² or less (the stage's visually hidden copy of the code) draws nothing over it.
   */
  controls: { name: string; left: number; top: number; right: number; bottom: number }[];
}

/** What one Next step left behind, besides what the reader's `record` keeps. */
export interface SteppedBase {
  /** The readout's step number after this press. */
  step: number;
  /**
   * The 1-based code line marked as the current step, with both aria-current="step" and the data-current
   * highlight; 0 at a step the run lists in `unmarkedSteps`, which marks no line.
   */
  line: number;
  /** What the reader's `offScreen` reported for this step. */
  offScreen: string[];
}

type Window = Record<string, (...args: never[]) => unknown>;
type BoxIn = typeof drawingBox;

/**
 * From a paused point, presses Next step until the run's last step, one step at a time. Before each press,
 * the centre of the Next step button must be inside the window with the button itself (or something inside it)
 * on top there, as a tap would find it; otherwise it is an error naming the step and what is on top. Each press
 * waits until the step readout shows the next step with playback not playing, then for the drawing, the readout
 * and the play button to hold still, the drawing both in its own units (transforms on shapes and their groups
 * included) and on screen (camera pan included), for two frames with no camera transition running. From then on,
 * every sample must show exactly `Step N of M` with a visible Play button (Replay on the last step); anything
 * else, or a step that doesn't settle within 5 s, is an error naming the step and what was shown. Every sample
 * from then on must also show the code listing and mark exactly one of its lines with aria-current="step", and
 * the same one line with the data-current highlight (none of either at the steps in `unmarkedSteps`), the same
 * in every sample until the step settles; otherwise it is an error naming the step and both lists of lines, so a
 * marker that flickers while the drawing settles fails too. Returns what each step left. The loop runs
 * inside the page so a run of a thousand steps doesn't pay a round trip per step. It reads the `Step N of M`
 * readout even where narrow screens hide it. Errors start with `context`.
 */
export async function stepToTheEnd<Kept>(page: Page, context: string, reader: DrawingReader, { unmarkedSteps = [] }: StepLoopOptions = {}): Promise<(SteppedBase & Kept)[]> {
  const toolbar = page.getByRole('toolbar', { name: 'Playback' });
  const handles = {
    svg: await page.locator('#visualiser-canvas').elementHandle(),
    stage: await page.locator('[role="application"][aria-roledescription="drawing"]').first().elementHandle(),
    next: await toolbar.getByRole('button', { name: 'Next step' }).elementHandle(),
    readout: await toolbar.locator('xpath=..').getByText(/^\s*(No steps yet|Step \d+ of \d+)\s*$/).elementHandle(),
    toolbar: await toolbar.elementHandle(),
  };
  await page.addScriptTag({ content: `${reader.script}\nwindow.stepLoopDrawingBox = ${drawingBox.toString()};` });
  const { script: _script, ...names } = reader;
  const result = await page.evaluate(
    async ({ svg, stage, next, readout, toolbar: bar, unmarkedSteps: unmarkedAt, names: { read, record, offScreen, shapes: selector, roles, options } }) => {
      const inPage = window as unknown as Window;
      const readView = inPage[read] as unknown as (svg: SVGSVGElement, roles: Record<string, string>) => unknown;
      const keep = inPage[record] as unknown as (view: unknown, options: unknown) => Record<string, unknown>;
      const outside = inPage[offScreen] as unknown as (work: unknown) => string[];
      const boxOf = inPage.stepLoopDrawingBox as unknown as BoxIn;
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
      // The code listing's lines, and which carry each marker.
      const codeLines = () => {
        const items = Array.from(document.querySelectorAll('ol[aria-label="Code for this operation"] > li'));
        const marked = (has: (item: Element) => boolean) => items.flatMap((item, index) => (has(item) ? [index + 1] : []));
        return { listed: items.length, aria: marked((item) => item.getAttribute('aria-current') === 'step'), highlight: marked((item) => item.hasAttribute('data-current')) };
      };
      type CodeLines = ReturnType<typeof codeLines>;
      // What is wrong with the markers at a step, or null: one line marked with both, or none of either where unmarked.
      const markerFault = (lines: CodeLines, unmarked: boolean) => {
        const both = `aria-current="step" is on lines [${lines.aria.join(', ')}], data-current on lines [${lines.highlight.join(', ')}]`;
        if (lines.listed === 0) return 'the code panel shows no code listing (no lines in the list "Code for this operation")';
        if (unmarked) {
          return lines.aria.length || lines.highlight.length ? `the code panel should mark no line at this step, as today's build doesn't, with neither aria-current="step" nor data-current; ${both}` : null;
        }
        return lines.aria.length === 1 && lines.highlight.length === 1 && lines.aria[0] === lines.highlight[0]
          ? null
          : `the code panel should mark exactly one line as the current step, the same line with aria-current="step" and with the data-current highlight; ${both}`;
      };
      // The stage's camera eases its transform over about 420 ms; the drawing isn't settled while it runs.
      const panning = () =>
        stage.getAnimations({ subtree: true }).some((animation) => animation instanceof CSSTransition && animation.transitionProperty === 'transform' && animation.playState === 'running');
      const sample = () => {
        const shapes = Array.from(svg.querySelectorAll<SVGGraphicsElement>(selector));
        return {
          readout: (readout.textContent ?? '').trim(),
          button: playButton(),
          code: codeLines(),
          view: readView(drawing, roles),
          // Where each shape is in the drawing's own units, its own and its groups' transforms applied, so a
          // camera pan doesn't count as a move but a transform on a shape does.
          boxes: shapes.map((shape) => {
            const box = boxOf(drawing, shape);
            return [box.left, box.top, box.right, box.bottom].map((edge) => Math.round(edge)).join(',');
          }),
          // Where each shape is on screen, camera included, to the tenth of a pixel.
          screen: shapes.map((shape) => {
            const box = shape.getBoundingClientRect();
            return [box.left, box.top, box.right, box.bottom].map((edge) => edge.toFixed(1)).join(',');
          }),
        };
      };
      // What the stage's frame draws over the drawing: see StepWork.controls.
      const stageControls = () => {
        const frameOf = stage.parentElement;
        if (!frameOf) return [];
        const area = stage.getBoundingClientRect();
        const whole = 'button, a[href], input, select, textarea, [role="button"], [role="link"]';
        return Array.from(frameOf.querySelectorAll('*')).flatMap((el) => {
          if (stage.contains(el) || el.parentElement?.closest(whole)) return [];
          if (!el.matches(whole) && el.children.length > 0) return [];
          // Its box cut down by every ancestor in the frame that clips what overflows it, and by the stage.
          const own = el.getBoundingClientRect();
          const box = { left: Math.max(own.left, area.left), top: Math.max(own.top, area.top), right: Math.min(own.right, area.right), bottom: Math.min(own.bottom, area.bottom) };
          for (let up = el.parentElement; up && up !== frameOf.parentElement; up = up.parentElement) {
            const style = getComputedStyle(up);
            if (style.overflowX === 'visible' && style.overflowY === 'visible') continue;
            const clip = up.getBoundingClientRect();
            [box.left, box.top, box.right, box.bottom] = [Math.max(box.left, clip.left), Math.max(box.top, clip.top), Math.min(box.right, clip.right), Math.min(box.bottom, clip.bottom)];
          }
          const shown = (box.right - box.left) * (box.bottom - box.top);
          if (box.right <= box.left || box.bottom <= box.top || shown <= 1 || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return [];
          const label = el.getAttribute('aria-label') ?? (el.textContent ?? '').trim().slice(0, 30);
          return [{ name: `<${el.tagName.toLowerCase()}${label ? ` "${label}"` : ''}>`, left: box.left, top: box.top, right: box.right, bottom: box.bottom }];
        });
      };
      const steps: Record<string, unknown>[] = [];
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
        const unmarked = unmarkedAt.includes(want);
        let settled = sample();
        const first = settled.code;
        for (let seen = ''; ; ) {
          if (settled.readout !== expected.readout || settled.button !== expected.button) {
            return {
              error: `step ${want} of ${total}: once the readout reached ${expected.readout}, every sample while the drawing settled should show exactly "${expected.readout}" with a visible ${expected.button} button, but one showed "${settled.readout}" with ${settled.button}`,
            };
          }
          const fault = markerFault(settled.code, unmarked);
          if (fault) return { error: `step ${want} of ${total}: once the readout reached ${expected.readout}, in a sample while the drawing settled, ${fault}` };
          if (JSON.stringify(settled.code) !== JSON.stringify(first)) {
            return {
              error: `step ${want} of ${total}: the code panel's marked line changed while the drawing settled: first aria-current="step" on [${first.aria.join(', ')}] and data-current on [${first.highlight.join(', ')}], then on [${settled.code.aria.join(', ')}] and [${settled.code.highlight.join(', ')}]`,
            };
          }
          const now = JSON.stringify(settled);
          if (now === seen && !panning()) break;
          seen = now;
          if (performance.now() - stopped > 5_000) {
            return { error: `step ${want} of ${total}: the drawing was still moving 5 s after the readout reached Step ${want} (shapes changing in the drawing or on screen, or the camera still panning)` };
          }
          await frame();
          settled = sample();
        }
        const shown = stage.getBoundingClientRect();
        const visible = {
          left: Math.max(shown.left, 0),
          top: Math.max(shown.top, 0),
          right: Math.min(shown.right, window.innerWidth),
          bottom: Math.min(shown.bottom, window.innerHeight),
        };
        const shapes = Array.from(svg.querySelectorAll(selector));
        const off = outside({ svg: drawing, view: settled.view, roles, shapes, before, after: settled.boxes, visible, controls: stageControls() });
        before = settled.boxes;
        steps.push({ ...keep(settled.view, options), step: want, line: unmarked ? 0 : settled.code.aria[0], offScreen: off });
        at = position() ?? at;
      }
      return { steps };
    },
    { ...handles, unmarkedSteps, names },
  );
  if ('error' in result) throw new Error(`${context}: ${result.error}`);
  return result.steps as (SteppedBase & Kept)[];
}
