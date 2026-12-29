// Reads the drawing's view for the view spec (2c.5): the svg's viewBox, the
// lock button (its icon and label) and the percent label below, and the
// svg's cursor. The svg is there also with nothing drawn, so it is found as
// the visualiser box's svg that is not inside a button or another svg, not
// by drawingSvg. Also which parts of the drawing lie outside the svg.
import { CONFIG_SELECTORS, seenGroups, textOf } from './configPage.ts';
import type { Box, SeenView } from './viewWatch.ts';

/** What the page shows of the view, with what controlsDifference compares. */
export type ReadView = SeenView & { cursor: string; label: string; pane: { width: number; height: number } };

export const VIEW_LABELS = { locked: 'Unlock Visualizer View', unlocked: 'Lock Visualizer View' } as const;
const VIEW_CURSORS = { locked: 'not-allowed', unlocked: 'grab' } as const;
const PERCENT = /^(\d+)%$/;

/** The svg the view belongs to, or null. */
export function viewSvg(doc: Document): SVGSVGElement | null {
  const svgs = Array.from(doc.querySelectorAll<SVGSVGElement>(`${CONFIG_SELECTORS.visualiser} svg`));
  return svgs.find((svg) => !svg.closest('button') && !svg.parentElement?.closest('svg')) ?? null;
}

/** The lock button beside the svg, or null. */
export const lockButton = (svg: SVGSVGElement): HTMLButtonElement | null => svg.parentElement?.querySelector('button') ?? null;

/** The percent label below the svg: the only leaf in the svg's outer box that reads like `100%`, or null. */
export function percentLabel(svg: SVGSVGElement): Element | null {
  const outer = svg.parentElement?.parentElement;
  const leaves = Array.from(outer?.querySelectorAll('div') ?? []).filter((div) => div.children.length === 0 && PERCENT.test(textOf(div)));
  return leaves.length === 1 ? leaves[0] : null;
}

/** The viewBox as a box, or null when it is not four finite numbers. */
function viewBoxOf(svg: SVGSVGElement): Box | null {
  const parts = (svg.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number);
  if (parts.length !== 4 || !parts.every(Number.isFinite)) return null;
  const [x, y, width, height] = parts;
  return { x, y, width, height };
}

/** The view, or null when the svg, its viewBox, the button, its icon or the label is missing. */
export function readView(doc: Document): ReadView | null {
  const svg = viewSvg(doc);
  const box = svg && viewBoxOf(svg);
  const button = svg && lockButton(svg);
  const label = svg && percentLabel(svg);
  if (!svg || !box || !button || !label) return null;
  const closed = button.querySelector('[data-testid="LockIcon"]') !== null;
  const open = button.querySelector('[data-testid="LockOpenIcon"]') !== null;
  if (closed === open) return null;
  const { width, height } = svg.getBoundingClientRect();
  const percent = PERCENT.exec(textOf(label))?.[1];
  return {
    box,
    percent: percent === undefined ? null : Number(percent),
    locked: closed,
    cursor: svg.style.cursor,
    label: button.getAttribute('aria-label') ?? '',
    pane: { width, height },
  };
}

/** Null when the icon, the button's label and the svg's cursor agree; else what differs. */
export function controlsDifference(view: ReadView): string | null {
  const status = view.locked ? 'locked' : 'unlocked';
  const wrong = [
    view.label === VIEW_LABELS[status] ? null : `label "${view.label}"`,
    view.cursor === VIEW_CURSORS[status] ? null : `cursor "${view.cursor}"`,
  ].filter((part): part is string => part !== null);
  return wrong.length === 0 ? null : `${status} icon with ${wrong.join(' and ')}`;
}

/** How far a part may stick out of the svg, in px, before it counts as cut off. */
const CUT_SLACK = 1;

/**
 * The seen nodes' circles and values, and the names under them, that stick
 * out of the svg by more than 1px, each in a few words. Measured on the page,
 * so it does not depend on how big the client thinks they are.
 */
export function unseenParts(svg: SVGSVGElement): string[] {
  const pane = svg.getBoundingClientRect();
  const out = (el: Element): boolean => {
    const rect = el.getBoundingClientRect();
    return (
      rect.left < pane.left - CUT_SLACK ||
      rect.top < pane.top - CUT_SLACK ||
      rect.right > pane.right + CUT_SLACK ||
      rect.bottom > pane.bottom + CUT_SLACK
    );
  };
  return seenGroups(svg).flatMap((g) => {
    const circle = g.querySelector(':scope > circle');
    const texts = Array.from(g.querySelectorAll(':scope > text')).filter((text) => textOf(text) !== '');
    if (circle) {
      const value = textOf(texts[0]);
      return [
        ...(out(circle) ? [`node ${value} circle`] : []),
        ...texts.filter(out).map(() => `node ${value} value`),
      ];
    }
    if (!g.querySelector(':scope > line')) return [];
    return texts.filter(out).map((text) => `name ${textOf(text)}`);
  });
}
