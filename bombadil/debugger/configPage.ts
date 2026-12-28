// Reads the Configure tab (2c.3) and the drawing beside it from the page:
// the panel as configChecks.ts compares it, the drawing as configDrawing.ts
// reads it, and the boxes a click can land on, so the extractor can tell
// what the last click did from the state before it.
import type { FieldName } from './annotatePrograms.ts';
import { ROLE_NAMES, type OpenSelect, type ShownConfig, type ShownRow } from './configChecks.ts';
import type { Drawing } from './configDrawing.ts';
import type { Role, View } from './configWatch.ts';

export const CONFIG_SELECTORS = {
  panel: '.Onboarding-configureMenu',
  visualiser: '.Onboarding-visualiserBox',
  rowText: '.syntax-highlighter-custom',
  select: '[role="combobox"]',
  option: '[role="option"]',
} as const;

export type Section = 'types' | 'stack';
export type Field = 'data' | 'next';

const SECTION_TITLES: Record<Section, string> = { types: 'Types', stack: 'Stack Variable' };
const FIELDS: readonly Field[] = ['data', 'next'];

/** An element's text with its white space collapsed. */
export const textOf = (el: Element | null | undefined): string => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

/** The selected inspector tab, or null. */
function selectedTab(doc: Document): View['tab'] | null {
  const label = textOf(doc.querySelector('[role="tab"][aria-selected="true"]'));
  return label === 'Configure' ? 'configure' : label === 'Inspect' ? 'inspect' : null;
}

/** A section's header button in the Configure panel, or null. */
export function sectionHeader(doc: Document, section: Section): HTMLButtonElement | null {
  const buttons = Array.from(doc.querySelectorAll<HTMLButtonElement>(`${CONFIG_SELECTORS.panel} button`));
  return buttons.find((button) => textOf(button) === SECTION_TITLES[section]) ?? null;
}

/** The section whose header has the keyboard focus, or null. */
export const focusedSection = (doc: Document): Section | null =>
  (['types', 'stack'] as const).find((section) => doc.activeElement !== null && doc.activeElement === sectionHeader(doc, section)) ?? null;

/** A row's parts: its text, its role button and menu, and the part below it (selects or error). */
export type RowParts = { row: Element; text: string; role: HTMLButtonElement | null; menu: HTMLButtonElement[]; below: Element | null };

/** The rows of a section, or null when its content is not on the page. */
export function sectionRows(doc: Document, section: Section): RowParts[] | null {
  const content = sectionHeader(doc, section)?.nextElementSibling;
  if (!content) return null;
  const rows = Array.from(content.firstElementChild?.children ?? []);
  return rows.map((row) => {
    const buttons = Array.from(row.children[0]?.querySelectorAll<HTMLButtonElement>('button') ?? []);
    return { row, text: textOf(row.querySelector(CONFIG_SELECTORS.rowText)), role: buttons[0] ?? null, menu: buttons.slice(1), below: row.children[1] ?? null };
  });
}

/** The chevron of a role button turns over while its menu is open. */
export const isMenuOpen = (role: HTMLButtonElement | null): boolean =>
  /rotate\(180/.test(role?.querySelector('svg')?.getAttribute('style') ?? '');

function shownRow(parts: RowParts): ShownRow {
  const below = textOf(parts.below);
  return {
    text: parts.text,
    role: textOf(parts.role),
    selects: Array.from(parts.below?.querySelectorAll(CONFIG_SELECTORS.select) ?? [], textOf),
    error: below.startsWith('Error:') ? below : null,
  };
}

/** The panel as configChecks.ts compares it. */
export function readShownConfig(doc: Document): ShownConfig {
  const rows = (section: Section) => sectionRows(doc, section)?.map(shownRow) ?? null;
  return { tab: selectedTab(doc), types: rows('types'), stack: rows('stack') };
}

/** The open select's trigger, or null. Radix marks it expanded. */
export const openSelect = (doc: Document): Element | null => doc.querySelector(`${CONFIG_SELECTORS.select}[aria-expanded="true"]`);

/** Whether a role menu is on the page (open or still fading out), a select is open, or the body still blocks the pointer. */
export function menusShown(doc: Document): { menus: number; select: boolean; bodyBlocked: boolean } {
  const rows = [...(sectionRows(doc, 'types') ?? []), ...(sectionRows(doc, 'stack') ?? [])];
  return {
    menus: rows.filter((parts) => parts.menu.length > 0).length,
    select: openSelect(doc) !== null || doc.querySelector(CONFIG_SELECTORS.option) !== null,
    bodyBlocked: doc.body?.style.pointerEvents === 'none',
  };
}

/** The translate of a framer-motion group, in the svg's units; NaN when it has none. */
export function translateOf(el: Element): { x: number; y: number } {
  const transform = (el as HTMLElement).style?.transform ?? '';
  const read = (axis: 'X' | 'Y') => {
    const match = new RegExp(`translate${axis}\\((-?[\\d.e+-]+)px\\)`).exec(transform);
    return match ? parseFloat(match[1]) : Number.NaN;
  };
  return { x: read('X'), y: read('Y') };
}

const EDGE_MARKER = /^arrow-(0x[0-9a-f]+-0x[0-9a-f]+)$/i;

/** The svg the heap is drawn in: the one beside the panel with a node, an edge or a label (which have markers), or null. */
export function drawingSvg(doc: Document): SVGSVGElement | null {
  const svgs = Array.from(doc.querySelectorAll<SVGSVGElement>(`${CONFIG_SELECTORS.visualiser} svg`));
  return svgs.find((s) => s.querySelector('circle, marker')) ?? null;
}

/** How much of a group can be seen, 0 to 1. The client's animations write opacity as an attribute, which the computed style includes. */
export const opacityOf = (g: Element): number => Number(g.ownerDocument.defaultView?.getComputedStyle(g).opacity ?? 1);

/** The groups of the drawing that can be seen at all: parts that left can stay in the page, fully see-through (B42). */
export const seenGroups = (svg: SVGSVGElement): SVGGElement[] => Array.from(svg.querySelectorAll('g')).filter((g) => opacityOf(g) >= 0.01);

/** The drawing: nodes with their text, edges by their markers, and pointer labels below their nodes. */
export function readDrawing(doc: Document): Drawing {
  const svg = drawingSvg(doc);
  if (!svg) return { nodes: [], edges: [], labels: [] };
  const groups = seenGroups(svg);
  const nodes = groups
    .filter((g) => g.querySelector(':scope > circle'))
    .map((g) => ({ text: textOf(g.querySelector(':scope > text')), ...translateOf(g) }));
  const labels = groups
    .filter((g) => g.querySelector(':scope > line') && g.querySelector(':scope > text'))
    .map((g) => {
      const text = Array.from(g.querySelectorAll(':scope > text'), textOf).join('');
      return { names: text.split(',').map((name) => name.trim()).filter((name) => name !== ''), ...translateOf(g) };
    })
    .filter((label) => label.names.length > 0);
  const edges = groups.flatMap((g) => EDGE_MARKER.exec(g.querySelector('marker')?.id ?? '')?.[1] ?? []);
  return { nodes, edges, labels };
}

type Box = { left: number; top: number; right: number; bottom: number };

/** What a click on a box does. */
export type AreaWhat =
  | { kind: 'tab'; tab: View['tab'] }
  | { kind: 'section'; section: Section }
  | { kind: 'role'; section: Section; row: string }
  | { kind: 'menuOption'; section: Section; row: string; role: Role }
  | { kind: 'select'; row: string; field: Field }
  | { kind: 'option'; row: string; field: Field; choice: FieldName };

/** `label` is the text the click's fingerprint names. */
export type Area = { what: AreaWhat; box: Box; label: string };

const boxOf = (el: Element): Box => {
  const { left, top, right, bottom } = el.getBoundingClientRect();
  return { left, top, right, bottom };
};

const roleOf = (label: string): Role | null =>
  label === ROLE_NAMES.linkedList ? 'linkedList' : label === ROLE_NAMES.notVisualized ? 'notVisualized' : null;

const areaOf = (what: AreaWhat, el: Element): Area => ({ what, box: boxOf(el), label: textOf(el) });

/** A row's boxes in page order: role button, menu, selects. */
function rowAreas(section: Section, parts: RowParts): Area[] {
  const areas: Area[] = [];
  if (parts.role) areas.push(areaOf({ kind: 'role', section, row: parts.text }, parts.role));
  for (const button of parts.menu) {
    const role = roleOf(textOf(button));
    if (role) areas.push(areaOf({ kind: 'menuOption', section, row: parts.text, role }, button));
  }
  Array.from(parts.below?.querySelectorAll(CONFIG_SELECTORS.select) ?? []).forEach((select, i) => {
    if (i < FIELDS.length) areas.push(areaOf({ kind: 'select', row: parts.text, field: FIELDS[i] }, select));
  });
  return areas;
}

/** The open select's row and field, from its trigger, and its option elements; null when none is open. */
function openSelectParts(doc: Document): { row: string; field: Field; options: Element[] } | null {
  const trigger = openSelect(doc);
  const rows = sectionRows(doc, 'types') ?? [];
  const parts = trigger ? rows.find((p) => p.below?.contains(trigger)) : undefined;
  const field = parts ? FIELDS[Array.from(parts.below?.querySelectorAll(CONFIG_SELECTORS.select) ?? []).indexOf(trigger as Element)] : undefined;
  return parts && field ? { row: parts.text, field, options: Array.from(doc.querySelectorAll(CONFIG_SELECTORS.option)) } : null;
}

/** The open select as configChecks.ts compares it, or null. */
export function readOpenSelect(doc: Document): OpenSelect | null {
  const select = openSelectParts(doc);
  return select && { ...select, options: select.options.map(textOf) };
}

/** The open select's options, as areas. */
function optionAreas(doc: Document): Area[] {
  const select = openSelectParts(doc);
  if (!select) return [];
  const { row, field, options } = select;
  return options.map((option) => areaOf({ kind: 'option', row, field, choice: textOf(option) }, option));
}

/** Every box a click can land on, in page order. */
export function readAreas(doc: Document): Area[] {
  const tabs = Array.from(doc.querySelectorAll('[role="tab"]'), (tab): Area | null => {
    const label = textOf(tab);
    const what = label === 'Configure' ? 'configure' : label === 'Inspect' ? 'inspect' : null;
    return what ? areaOf({ kind: 'tab', tab: what }, tab) : null;
  }).filter((area): area is Area => area !== null);
  const sections = (['types', 'stack'] as const).flatMap((section) => {
    const header = sectionHeader(doc, section);
    const headerArea: Area[] = header ? [areaOf({ kind: 'section', section }, header)] : [];
    return [...headerArea, ...(sectionRows(doc, section) ?? []).flatMap((parts) => rowAreas(section, parts))];
  });
  return [...tabs, ...sections, ...optionAreas(doc)];
}

/**
 * What a click at this point did, from the areas of the state before it.
 * Boxes overlap while a menu opens or closes (it overflows its row, and
 * while fading it is drawn over the rows below), so the box is the one the
 * click aims at: the generator clicks an element's centre, and the clicked
 * element's text names it. Failing that, the last box there with that text.
 * Rows scrolled out of the panel keep their boxes, so a box alone is not enough.
 */
export function areaAt(areas: readonly Area[], point: { x: number; y: number }, label: string | null): AreaWhat | null {
  const named = areas.filter((area) => area.label === label);
  const centred = ({ box }: Area) => Math.abs((box.left + box.right) / 2 - point.x) < 1 && Math.abs((box.top + box.bottom) / 2 - point.y) < 1;
  const inside = ({ box }: Area) => point.x >= box.left && point.x <= box.right && point.y >= box.top && point.y <= box.bottom;
  return (named.find(centred) ?? areas.find(centred) ?? named.filter(inside).at(-1))?.what ?? null;
}
