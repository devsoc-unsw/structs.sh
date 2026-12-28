// Random straight-line C programs for the drawing spec (2c.4): they build,
// relink and free a list (even seeds) or a tree (odd seeds) of struct node.
// Every program keeps to the rules the page can draw (B40 and B41 gated):
// values -99 to 999 and never 0, no field followed in a circle, at most two
// nodes on one, at most 6 live nodes. Live nodes may point at a freed one,
// but nothing is allocated meanwhile, as the new node may take its address;
// and a malloc after a free may hold leftovers, so all its fields are set at
// once. Pure, so it is unit tested in Node.

export type PointerField = 'next' | 'left' | 'right';

/** Seeds are whole numbers from 0 to DRAWING_SEEDS - 1. */
export const DRAWING_SEEDS = 10000;

/** The values the programs set, but never 0 (B34). Longer ones are cut off (B41). */
export const MIN_VALUE = -99;
export const MAX_VALUE = 999;

const NAMES = ['a', 'b', 'c', 'd', 'e', 'f'] as const;
const MAX_LIVE = 6;
const MIN_STATEMENTS = 16;
const MAX_STATEMENTS = 34;
/** Weights that make a program soon have several linked nodes, as a drawing without edges checks little. */
const EARLY_VARS = 4;
const WEIGHTS = { allocateEarly: 14, allocate: 4, link: 8, relink: 2, unlink: 1, mend: 8, mendNull: 2, copy: 0.5, drop: 0.5, reuse: 1, free: 0.6, freePointed: 1, firstValue: 6, value: 4 } as const;
/** How likely calloc is after a free, for a malloc of 1. */
const CALLOC_SHARE = 0.4;
const MALLOC = 'malloc(sizeof(struct node))';
const CALLOC = 'calloc(1, sizeof(struct node))';

/** mulberry32: a small seeded generator, the same in Node and the page. */
function randomOf(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Node = { value: number | null; links: Record<string, number | null>; set: Set<string> };

/** The program so far, as the generator follows it. */
type Build = {
  fields: readonly PointerField[];
  random: () => number;
  vars: Map<string, number | null>;
  nodes: Map<number, Node>;
  allocated: number;
  freedAny: boolean;
  lines: string[];
};

/** A statement the program may take next: its weight, and what it does. */
type Move = { weight: number; apply: () => void };

const pickOf = <T>(b: Build, items: readonly T[]): T => items[Math.floor(b.random() * items.length)];

/** A value the programs may set, other than `not`. */
function valueOf(b: Build, not: number | null): number {
  for (;;) {
    const value = Math.floor(b.random() * (MAX_VALUE - MIN_VALUE + 1)) + MIN_VALUE;
    if (value !== 0 && value !== not) return value;
  }
}

const liveOf = (b: Build, name: string): number | null => b.vars.get(name) ?? null;
const live = (b: Build): string[] => Array.from(b.vars.keys()).filter((name) => liveOf(b, name) !== null);

/** Whether a node's `field` points at a freed node. */
const dangles = (b: Build, node: Node, field: string): boolean => {
  const to = node.links[field];
  return to !== null && !b.nodes.has(to);
};

/** Live nodes that point at `id` along `field`. */
const pointingAt = (b: Build, id: number, field: string): number[] =>
  Array.from(b.nodes.entries()).filter(([, node]) => node.links[field] === id).map(([at]) => at);

/** Whether `from->field = to` keeps the field free of circles and of more than one node with two coming in. */
function canLink(b: Build, from: number, field: string, to: number): boolean {
  if (b.nodes.get(from)?.links[field] === to) return false;
  for (let at: number | null = to; at !== null; at = b.nodes.get(at)?.links[field] ?? null) {
    if (at === from) return false;
  }
  const coming = pointingAt(b, to, field).filter((at) => at !== from).length;
  if (coming >= 2) return false;
  const doubled = Array.from(b.nodes.keys()).filter((id) => id !== to && pointingAt(b, id, field).length >= 2);
  return coming === 0 || doubled.length === 0;
}

function allocate(b: Build): number {
  b.allocated += 1;
  b.nodes.set(b.allocated, { value: null, links: Object.fromEntries(b.fields.map((f) => [f, null])), set: new Set() });
  return b.allocated;
}

/** The moves allowed now, by the rules in the contract. */
function movesOf(b: Build): Move[] {
  const moves: Move[] = [];
  const add = (weight: number, line: string, effect: () => void) => moves.push({ weight, apply: () => (b.lines.push(line), effect()) });
  const dangling = Array.from(b.nodes.values()).some((node) => b.fields.some((field) => dangles(b, node, field)));
  const room = b.nodes.size < MAX_LIVE && !dangling;
  const fresh = NAMES.find((name) => !b.vars.has(name));
  if (room && fresh) addAllocations(b, fresh, `struct node *${fresh}`, b.vars.size < EARLY_VARS ? WEIGHTS.allocateEarly : WEIGHTS.allocate, add);
  for (const x of b.vars.keys()) {
    const at = liveOf(b, x);
    if (room && b.freedAny) addAllocations(b, x, x, WEIGHTS.reuse, add);
    if (at !== null) addNodeMoves(b, x, at, add);
    if (at !== null && live(b).length > 1) add(WEIGHTS.drop, `${x} = NULL;`, () => b.vars.set(x, null));
    for (const y of live(b)) {
      if (y !== x && liveOf(b, y) !== at) add(WEIGHTS.copy, `${x} = ${y};`, () => b.vars.set(x, liveOf(b, y)));
    }
  }
  return moves;
}

type Add = (weight: number, line: string, effect: () => void) => void;

/**
 * Allocations into `x`, written `target`. The heap is zeroed until the first
 * free. From then on malloc may hand out leftovers nobody can foretell, so its
 * value and every field are set at once. A leftover field may even point at a
 * live node: calloc is used while two nodes point at one, as there may be no
 * third (B40).
 */
function addAllocations(b: Build, x: string, target: string, weight: number, add: Add): void {
  const point = () => b.vars.set(x, allocate(b));
  if (!b.freedAny) {
    add(weight, `${target} = ${MALLOC};`, point);
    return;
  }
  add(weight * CALLOC_SHARE, `${target} = ${CALLOC};`, point);
  const doubled = b.fields.some((field) => Array.from(b.nodes.keys()).some((id) => pointingAt(b, id, field).length >= 2));
  if (doubled || b.lines.length + 2 + b.fields.length > MAX_STATEMENTS) return;
  add(weight, `${target} = ${MALLOC};`, () => {
    point();
    const node = b.nodes.get(b.allocated) as Node;
    node.value = valueOf(b, null);
    b.lines.push(`${x}->value = ${node.value};`);
    for (const field of b.fields) {
      const others = live(b).filter((y) => canLink(b, b.allocated, field, liveOf(b, y) as number));
      const to = others.length > 0 ? pickOf(b, others) : null;
      node.links[field] = to === null ? null : liveOf(b, to);
      node.set.add(field);
      b.lines.push(`${x}->${field} = ${to ?? 'NULL'};`);
    }
  });
}

/** Statements on the node `x` points at: its value, its fields and freeing it. */
function addNodeMoves(b: Build, x: string, at: number, add: Add): void {
  const node = b.nodes.get(at) as Node;
  const value = valueOf(b, node.value);
  add(node.value === null ? WEIGHTS.firstValue : WEIGHTS.value, `${x}->value = ${value};`, () => (node.value = value));
  for (const field of b.fields) {
    const setField = () => node.set.add(field);
    const mend = dangles(b, node, field);
    // A first `x->f = NULL` on a fresh node is the one statement that may change nothing.
    if (node.links[field] !== null || !node.set.has(field)) add(mend ? WEIGHTS.mendNull : WEIGHTS.unlink, `${x}->${field} = NULL;`, () => ((node.links[field] = null), setField()));
    for (const y of live(b)) {
      const to = liveOf(b, y) as number;
      const weight = mend ? WEIGHTS.mend : node.links[field] === null ? WEIGHTS.link : WEIGHTS.relink;
      if (canLink(b, at, field, to)) add(weight, `${x}->${field} = ${y};`, () => ((node.links[field] = to), setField()));
    }
  }
  const holders = Array.from(b.vars.keys()).filter((name) => liveOf(b, name) === at);
  if (b.lines.length + 1 + holders.length <= MAX_STATEMENTS) {
    const pointed = b.fields.some((field) => pointingAt(b, at, field).length > 0);
    add(pointed ? WEIGHTS.freePointed : WEIGHTS.free, `free(${x});`, () => {
      b.nodes.delete(at);
      b.freedAny = true;
      // Every variable on the freed node is set to NULL at once.
      for (const name of holders) {
        b.lines.push(`${name} = NULL;`);
        b.vars.set(name, null);
      }
    });
  }
}

/** One try at a body; null when it got stuck before its length. */
function bodyOf(seed: number, attempt: number): string[] | null {
  const random = randomOf(seed * 7919 + attempt);
  const fields: PointerField[] = seed % 2 === 0 ? ['next'] : ['left', 'right'];
  const b: Build = { fields, random, vars: new Map(), nodes: new Map(), allocated: 0, freedAny: false, lines: [] };
  const length = MIN_STATEMENTS + Math.floor(random() * (MAX_STATEMENTS - MIN_STATEMENTS + 1));
  while (b.lines.length < length) {
    const moves = movesOf(b);
    if (moves.length === 0) return null;
    let roll = random() * moves.reduce((sum, move) => sum + move.weight, 0);
    const move = moves.find((m) => (roll -= m.weight) < 0) ?? (moves.at(-1) as Move);
    move.apply();
  }
  return b.lines.length <= MAX_STATEMENTS ? b.lines : null;
}

const cache = new Map<number, string>();

/** The program for a seed: the same text for the same seed. */
export function drawingSource(seed: number): string {
  const known = cache.get(seed);
  if (known !== undefined) return known;
  let body: string[] | null = null;
  for (let attempt = 0; body === null; attempt += 1) body = bodyOf(seed, attempt);
  const fields = seed % 2 === 0 ? ['    struct node *next;'] : ['    struct node *left;', '    struct node *right;'];
  const text = [
    `// drawing ${seed}`,
    '#include <stdlib.h>',
    'struct node {',
    '    int value;',
    ...fields,
    '};',
    'int main(void) {',
    ...body.map((line) => `    ${line}`),
    '    return 0;',
    '}',
    '',
  ].join('\n');
  cache.set(seed, text);
  return text;
}

/** Whether the text is exactly the program of the seed its first line names. */
export function isDrawingSource(text: string): boolean {
  const match = /^\/\/ drawing (0|[1-9]\d*)\n/.exec(text);
  const seed = match ? Number(match[1]) : -1;
  return seed >= 0 && seed < DRAWING_SEEDS && text === drawingSource(seed);
}
