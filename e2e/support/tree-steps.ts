import type { Page } from '@playwright/test';
import { clippingViewports, paintedBox, paintShows, shownStrength, strokeShows } from './drawing-geometry';
import { stepToTheEnd, type SteppedBase, type StepLoopOptions, type StepWork } from './step-loop';
import { describeTreeView, type DescribedTree, type TreeView } from './tree-notation';
import { READ_TREE_SOURCE, TREE_SHAPES } from './tree-view';

/** The colours a tree is drawn in, by theme, named after the canvas theme's tokens (client/src/visualiser/canvasThemes.ts). */
const PALETTES: Record<'light' | 'dark', Record<string, string>> = {
  light: { plain: 'rgb(35, 34, 94)', accent: 'rgb(43, 101, 166)', danger: 'rgb(197, 58, 58)', fill: 'rgb(255, 255, 255)' },
  dark: { plain: 'rgb(236, 238, 255)', accent: 'rgb(91, 141, 184)', danger: 'rgb(255, 122, 122)', fill: 'rgb(27, 27, 66)' },
};

/** Each computed colour a node, its number or an edge can be drawn in, mapped to its role, in both themes. */
export const TREE_ROLES: Record<string, string> = Object.fromEntries(
  Object.values(PALETTES).flatMap((palette) => Object.entries(palette).map(([role, colour]) => [colour, role])),
);

/** What one Next step left behind: the code line marked, the drawing, and anything drawn that was off screen. */
export interface TreeStep extends SteppedBase {
  view: TreeView;
}

/** Runs inside the page (installed by stepToTheEnd): a settled step keeps its whole view. */
function recordTreeStep(view: TreeView): { view: TreeView } {
  return { view };
}

/** The helpers treeOffScreen finds on `window`, installed by `TreeDrawing.stepToTheEnd`. */
interface OffScreenHelpers {
  treeShownStrength: typeof shownStrength;
  treePaintShows: typeof paintShows;
  treeStrokeShows: typeof strokeShows;
  treePaintedBox: typeof paintedBox;
  treeClippingViewports: typeof clippingViewports;
  treeShapes: string;
}

/**
 * Runs inside the page (installed by stepToTheEnd): every shape drawn after a step that is not wholly on screen,
 * inside both the stage and the window, or not wholly inside every viewport between it and the page that clips
 * what it paints (clippingViewports: the svg's own viewport unless its overflow is visible, and each ancestor whose
 * overflow isn't), or that the stage's own controls (the zoom buttons, the topic chip, ...) cover, or that a clip
 * or mask on it or anything above it could cut. Every drawn shape counts: each node's circle and number, and each
 * edge's line and arrowhead. A shape is drawn as tree-view.ts judges it: a line by its stroke or its arrowhead,
 * anything else by its fill or stroke, with some size, shown through every ancestor. Its extent is what it paints
 * (paintedBox: its stroke's width, its arrowhead, and a zero-length stroke's cap included). Each is named by its
 * node's value.
 */
function treeOffScreen({ svg, visible, controls }: StepWork<TreeView>): string[] {
  const {
    treeShownStrength: strength,
    treePaintShows: fills,
    treeStrokeShows: strokes,
    treePaintedBox: paintedBoxOf,
    treeClippingViewports: clippersOf,
    treeShapes: selector,
  } = window as unknown as OffScreenHelpers;
  // The shapes are mostly siblings, so each parent's clipping viewports are found once.
  const clippers = new Map<Element | null, ReturnType<typeof clippingViewports>>();
  const clippedBy = (shape: Element) => {
    if (!clippers.has(shape.parentElement)) clippers.set(shape.parentElement, clippersOf(shape));
    return clippers.get(shape.parentElement) ?? [];
  };
  const show = (b: { left: number; top: number; right: number; bottom: number }) => `x ${Math.round(b.left)}..${Math.round(b.right)}, y ${Math.round(b.top)}..${Math.round(b.bottom)}`;
  // Each node is its two lines, its circle and its number, in that order.
  const owner = (shape: Element): string => {
    let el: Element | null = shape;
    while (el && el.tagName !== 'circle') el = el.nextElementSibling;
    return el?.nextElementSibling?.textContent?.trim() ?? '?';
  };
  const name = (shape: Element): string => {
    if (shape.tagName === 'circle') return `node ${shape.nextElementSibling?.textContent?.trim() ?? '?'}`;
    if (shape.tagName === 'text') return `node ${shape.textContent?.trim()}'s number`;
    if (shape.tagName === 'line') return `node ${owner(shape)}'s ${shape.nextElementSibling?.tagName === 'line' ? 'left' : 'right'} edge`;
    return `a ${shape.tagName}`;
  };
  // A line has no inside, so it paints by its stroke and its arrowhead alone.
  const noFill = () => false;
  const out: string[] = [];
  for (const shape of Array.from(svg.querySelectorAll<SVGGraphicsElement>(selector))) {
    if (shape.closest('defs, marker, clipPath, mask, pattern, symbol') || strength(shape) === 0) continue;
    const box = paintedBoxOf(shape, shape.tagName === 'line' ? noFill : fills, strokes);
    if (!box || (box.right - box.left === 0 && box.bottom - box.top === 0)) continue;
    for (let el: Element | null = shape; el; el = el.parentElement) {
      const style = getComputedStyle(el);
      const clip = style.clipPath !== 'none' ? `clip-path ${style.clipPath}` : style.maskImage && style.maskImage !== 'none' ? `mask ${style.maskImage}` : '';
      if (clip) out.push(`${name(shape)} clipped by the ${clip} on <${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}>`);
    }
    const inside = box.left >= visible.left - 1 && box.right <= visible.right + 1 && box.top >= visible.top - 1 && box.bottom <= visible.bottom + 1;
    if (!inside) out.push(`${name(shape)} painted at ${show(box)}, outside ${show(visible)}`);
    for (const clip of clippedBy(shape)) {
      const within = box.left >= clip.left - 1 && box.right <= clip.right + 1 && box.top >= clip.top - 1 && box.bottom <= clip.bottom + 1;
      const edges = { left: clip.left, top: clip.top, right: clip.right, bottom: clip.bottom };
      if (!within) out.push(`${name(shape)} painted at ${show(box)}, cut off by ${clip.name} at ${show(edges)}`);
    }
    for (const control of controls) {
      const covered = box.right > control.left + 0.5 && box.left < control.right - 0.5 && box.bottom > control.top + 0.5 && box.top < control.bottom - 0.5;
      if (covered) out.push(`${name(shape)} painted at ${show(box)}, under the stage's control ${control.name} at ${show(control)}`);
    }
  }
  return out;
}

/** Reads the tree visualiser's drawing (#visualiser-canvas) and steps through a run; tree-view.ts says how the drawing is read. */
export class TreeDrawing {
  /** `canvas` is the drawing's `<svg>`: the visualiser's, or a named crumbs stage's such as `#crumbs-bst-canvas`. */
  constructor(
    private readonly page: Page,
    private readonly canvas = '#visualiser-canvas',
  ) {}

  /** The drawing as it is now. */
  async view(): Promise<TreeView> {
    await this.page.locator(this.canvas).waitFor({ state: 'attached' });
    return this.page.evaluate<TreeView>(`(${READ_TREE_SOURCE})(document.querySelector(${JSON.stringify(this.canvas)}), ${JSON.stringify(TREE_ROLES)})`);
  }

  /**
   * Which theme's palette every circle, number and line not at opacity 0 is painted from: `light`, `dark`,
   * `none drawn`, or `mixed: ` and the colours when they don't all come from one theme.
   */
  async palette(): Promise<string> {
    const colours = await this.page.locator('#visualiser-canvas').evaluate((svg) =>
      Array.from(svg.querySelectorAll(':scope > circle, :scope > text, :scope > line'))
        .filter((el) => Number(getComputedStyle(el).opacity) > 0)
        .flatMap((el) => {
          const style = getComputedStyle(el);
          // A circle paints its fill and outline, a number its fill, a line its stroke.
          const painted = el.tagName === 'circle' ? [style.fill, style.stroke] : el.tagName === 'text' ? [style.fill] : [style.stroke];
          return painted.filter((colour) => colour !== 'none');
        }),
    );
    if (!colours.length) return 'none drawn';
    const unique = [...new Set(colours)];
    for (const theme of ['light', 'dark'] as const) if (unique.every((colour) => Object.values(PALETTES[theme]).includes(colour))) return theme;
    return `mixed: ${unique.join(', ')}`;
  }

  /** `describeTreeView` of the drawing as it is now. */
  async describedNow(): Promise<DescribedTree> {
    return describeTreeView(await this.view());
  }

  /**
   * From a paused point, presses Next step until the run's last step, one step at a time, with the checks
   * `stepToTheEnd` in step-loop.ts makes at every step (a tap reaches Next step, the step settles in the drawing
   * and on screen, the readout and play button hold, one code line is marked, or none at the steps listed in
   * `unmarkedSteps`). Returns what each step left.
   */
  async stepToTheEnd(context: string, options: StepLoopOptions = {}): Promise<TreeStep[]> {
    return stepToTheEnd<{ view: TreeView }>(this.page, context, {
      script: [
        `window.readTreeView = ${READ_TREE_SOURCE};`,
        `window.recordTreeStep = ${recordTreeStep.toString()};`,
        `window.treeShownStrength = ${shownStrength.toString()};`,
        `window.treePaintShows = ${paintShows.toString()};`,
        `window.treeStrokeShows = ${strokeShows.toString()};`,
        `window.treePaintedBox = ${paintedBox.toString()};`,
        `window.treeClippingViewports = ${clippingViewports.toString()};`,
        `window.treeShapes = ${JSON.stringify(TREE_SHAPES)};`,
        `window.treeOffScreen = ${treeOffScreen.toString()};`,
      ].join('\n'),
      read: 'readTreeView',
      record: 'recordTreeStep',
      offScreen: 'treeOffScreen',
      shapes: ':scope > circle, :scope > line, :scope > text',
      roles: TREE_ROLES,
    }, options);
  }
}
