// Reads the drawing beside the Configure panel for the drawing spec (2c.4)
// as drawingGraph.ts checks it, and which field Next Node shows for struct
// node. The panel is read as configPage.ts reads it.
import { drawingSvg, opacityOf, readShownConfig, seenGroups, textOf, translateOf } from './configPage.ts';
import type { DrawnGraph } from './drawingGraph.ts';
import type { PointerField } from './drawingProgram.ts';

const EDGE_MARKER = /^arrow-(0x[0-9a-f]+-0x[0-9a-f]+)$/i;

const numberOf = (el: Element | null, name: string): number => parseFloat(el?.getAttribute(name) ?? '');

/** A text's width in the svg's units; NaN when it cannot be measured. */
function widthOf(text: Element | null): number {
  try {
    return (text as SVGGraphicsElement | null)?.getBBox().width ?? Number.NaN;
  } catch {
    return Number.NaN;
  }
}

/** Where a g's line or path ends from where it starts, and how high a path goes from there; null when it has neither. */
function shapeOf(g: SVGGElement): { dx: number; dy: number; top: number | null } | null {
  const line = g.querySelector(':scope > line');
  if (line) return { dx: numberOf(line, 'x2') - numberOf(line, 'x1'), dy: numberOf(line, 'y2') - numberOf(line, 'y1'), top: null };
  const path = g.querySelector<SVGPathElement>(':scope > path');
  if (!path) return null;
  const start = path.getPointAtLength(0);
  const end = path.getPointAtLength(path.getTotalLength());
  return { dx: end.x - start.x, dy: end.y - start.y, top: path.getBBox().y - start.y };
}

/** Whether a g is see-through or not at full size, as while it comes in or goes out. */
const isFaded = (g: SVGGElement): boolean => opacityOf(g) < 0.99 || g.style.transform.includes('scale');

/**
 * The drawing: nodes (a g with a circle and a text), edges (a g with a
 * line or path and a marker named after the two addresses, but no text) and labels
 * (a g with a line and one text per name, each but the last ending in a
 * comma), each at its g's place, and which of them are faded.
 * Fully see-through ones are not drawn (B42).
 */
export function readDrawnGraph(doc: Document): DrawnGraph {
  const svg = drawingSvg(doc);
  if (!svg) return { nodes: [], edges: [], labels: [], faded: [] };
  const groups = seenGroups(svg);
  const faded: string[] = [];
  const noteFaded = (g: SVGGElement, what: string): void => {
    if (isFaded(g)) faded.push(what);
  };
  const nodes = groups
    .filter((g) => g.querySelector(':scope > circle'))
    .map((g) => {
      const text = g.querySelector(':scope > text');
      // Browsers measure a text wrongly while it is tiny, so only at full size.
      const textWidth = isFaded(g) ? Number.NaN : widthOf(text);
      noteFaded(g, `node ${textOf(text)}`);
      return { text: textOf(text), ...translateOf(g), textWidth };
    });
  const edges = groups.flatMap((g) => {
    const id = EDGE_MARKER.exec(g.querySelector('marker')?.id ?? '')?.[1];
    const shape = shapeOf(g);
    if (!id || !shape || g.querySelector(':scope > text')) return [];
    noteFaded(g, `edge ${id}`);
    return [{ id, ...translateOf(g), ...shape }];
  });
  const labels = groups
    .filter((g) => g.querySelector(':scope > line') && g.querySelector(':scope > text'))
    .map((g) => {
      const text = Array.from(g.querySelectorAll(':scope > text'), textOf).join('');
      noteFaded(g, `label ${text}`);
      return { names: text.split(',').map((name) => name.trim()).filter((name) => name !== ''), ...translateOf(g) };
    });
  return { nodes, edges, labels, faded };
}

/** The field Next Node shows for struct node, or null while its row or select is not shown. */
export function readNextField(doc: Document): PointerField | null {
  const row = readShownConfig(doc).types?.find((r) => r.text === 'struct node');
  const field = /\* (next|left|right)$/.exec(row?.selects[1] ?? '')?.[1];
  return field === 'next' || field === 'left' || field === 'right' ? field : null;
}
