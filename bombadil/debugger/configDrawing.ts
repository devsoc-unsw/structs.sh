// The drawing annotate.c must show from SETTLED_LINE on (2c.3), and the
// drawing the page shows, both as chains of nodes left to right with the
// names labelled below them, plus the edges. Pure, so it is unit tested in
// Node.
import type { FieldName } from './annotatePrograms.ts';
import { stackRoleOf, type ConfigWatch, type TypeSetting } from './configWatch.ts';

export type Drawing = {
  nodes: readonly { text: string; x: number; y: number }[];
  /** Edge markers' ids without `arrow-`, such as `0x102d0-0x102b0`. */
  edges: readonly string[];
  labels: readonly { names: readonly string[]; x: number; y: number }[];
};

/** Chains of `text<-names`, left to right, chains sorted, and the edges sorted. */
export type Expected = { chains: readonly (readonly string[])[]; edges: readonly string[] };

type Listed = Extract<ConfigWatch, { status: 'listed' }>;

/** Positions closer than this are the same. */
const NEAR = 2;
/** The client draws the nodes of a list this far apart. */
const NODE_GAP = 200;

type HeapNode = { address: string; fields: Readonly<Record<FieldName, string>> };

const item = (address: string, id: number, next: string, prev: string): HeapNode => ({
  address,
  fields: {
    'int id': String(id),
    'double weight': String(id + 0.5),
    'struct item * next': next,
    'struct item * prev': prev,
  },
});

/** annotate.c's struct item nodes from SETTLED_LINE on, in the order `next` links them. */
const ITEMS: readonly HeapNode[] = [
  item('0x102d0', 10, '0x102b0', '0x0'),
  item('0x102b0', 20, '0x10290', '0x102d0'),
  item('0x10290', 30, '0x0', '0x102b0'),
];

/** Its one struct node; its address is never needed, as it has no edge. */
const SOLO: HeapNode = { address: 'solo', fields: { 'int value': '4', 'struct node * next': '0x0' } };

/** Stack pointers from SETTLED_LINE on: row as shown and the node it points at. */
const POINTERS: readonly { row: string; at: string }[] = [
  { row: 'struct item * list', at: '0x102d0' },
  { row: 'struct item * last', at: '0x10290' },
  { row: 'struct node * solo', at: 'solo' },
];

/** One chain, laid out as the client does: the node whose next is NULL ends it on the right. */
function chainOf(nodes: readonly HeapNode[], setting: Extract<TypeSetting, { status: 'linkedList' }>, watch: Listed) {
  const ordered: HeapNode[] = [];
  let at: HeapNode | undefined = nodes.find((n) => n.fields[setting.next] === '0x0');
  while (at && !ordered.includes(at)) {
    ordered.unshift(at);
    const address = at.address;
    at = nodes.find((n) => n.fields[setting.next] === address);
  }
  const labelOf = (address: string) =>
    POINTERS.filter((p) => p.at === address && stackRoleOf(watch, p.row) === 'linkedList').map((p) => p.row.split(' ').at(-1));
  const chain = ordered.map((n) => {
    const names = labelOf(n.address);
    return names.length > 0 ? `${n.fields[setting.data]}<-${names.join(',')}` : n.fields[setting.data];
  });
  const edges = nodes.flatMap((n) => (n.fields[setting.next] === '0x0' ? [] : [`${n.address}-${n.fields[setting.next]}`]));
  return { chain, edges };
}

/** What annotate.c must draw from SETTLED_LINE on with these settings; null while B29 applies. */
export function expectedDrawing(watch: Listed): Expected | null {
  const settingOf = (name: string) => (Object.hasOwn(watch.settings, name) ? watch.settings[name] : null);
  const lists = [
    { setting: settingOf('struct item'), nodes: ITEMS },
    { setting: settingOf('struct node'), nodes: [SOLO] },
  ];
  // B29: a type set to Not Visualized is still drawn, so there is nothing right to compare.
  if (lists.some(({ setting }) => setting?.status === 'notVisualized')) return null;
  const drawn = lists.flatMap(({ setting, nodes }) => (setting?.status === 'linkedList' ? [chainOf(nodes, setting, watch)] : []));
  return { chains: drawn.map((list) => list.chain).sort(), edges: drawn.flatMap((list) => list.edges).sort() };
}

const near = (a: number, b: number): boolean => Math.abs(a - b) <= NEAR;

type Node = Drawing['nodes'][number];
type Label = Drawing['labels'][number];

/** The node a label belongs to: the nearest above it with its x. */
function nodeOfLabel(nodes: readonly Node[], label: Label): Node | null {
  const above = nodes.filter((n) => near(n.x, label.x) && n.y < label.y);
  return above.reduce<Node | null>((best, n) => (best === null || n.y > best.y ? n : best), null);
}

/**
 * Nodes in rows of the same y, each row left to right. Null unless each row
 * is level (all its nodes within 2px) and spaced as the client lays it out.
 */
function rowsOf(nodes: readonly Node[]): Node[][] | null {
  if (nodes.some((n) => !Number.isFinite(n.x) || !Number.isFinite(n.y))) return null;
  const rows: Node[][] = [];
  for (const node of [...nodes].sort((a, b) => a.y - b.y)) {
    const row = rows.at(-1);
    if (row && near(row[row.length - 1].y, node.y)) row.push(node);
    else rows.push([node]);
  }
  const level = rows.every((row) => near(row[0].y, row[row.length - 1].y));
  for (const row of rows) row.sort((a, b) => a.x - b.x);
  const spaced = rows.every((row) => row.every((n, i) => i === 0 || near(n.x - row[i - 1].x, NODE_GAP)));
  return level && spaced ? rows : null;
}

/** The drawing in the expected shape; null while nodes are not in level rows (still moving). */
export function drawnAs(drawing: Drawing): Expected | null {
  const rows = rowsOf(drawing.nodes);
  if (rows === null) return null;
  const names = new Map<Node, string[]>();
  for (const label of drawing.labels) {
    const node = nodeOfLabel(drawing.nodes, label);
    if (node) names.set(node, [...(names.get(node) ?? []), ...label.names]);
  }
  const textOf = (n: Node) => (names.has(n) ? `${n.text}<-${names.get(n)?.join(',')}` : n.text);
  return { chains: rows.map((row) => row.map(textOf)).sort(), edges: [...drawing.edges].sort() };
}

const show = (value: unknown): string => JSON.stringify(value);

/** The first difference between the expected drawing and the one shown, or null. */
export function drawingDifference(expected: Expected, drawing: Drawing): string | null {
  const stray = drawing.labels.find((label) => nodeOfLabel(drawing.nodes, label) === null);
  if (stray) return `label ${show(stray.names)} at x ${stray.x} is below no node`;
  const drawn = drawnAs(drawing);
  if (drawn === null) return 'nodes are not in level rows yet';
  if (show(drawn.chains) !== show(expected.chains)) return `expected chains ${show(expected.chains)}, drawn ${show(drawn.chains)}`;
  if (show(drawn.edges) !== show(expected.edges)) return `expected edges ${show(expected.edges)}, drawn ${show(drawn.edges)}`;
  return null;
}

/** Labels drawn for variables that are off or not shown as rows: must be empty for any program. */
export function wrongLabels(watch: ConfigWatch, rows: readonly string[], drawing: Drawing): string[] {
  const rowOf = (name: string) => rows.find((row) => row.trim().split(' ').at(-1) === name);
  return drawing.labels.flatMap((label) =>
    label.names.filter((name) => {
      const row = rowOf(name);
      return row === undefined || stackRoleOf(watch, row) === 'notVisualized';
    }),
  );
}
