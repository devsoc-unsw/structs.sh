// What the heap holds just before a line of a straight-line C program runs
// (2c.4): a tiny interpreter for the few statements drawingProgram.ts
// writes, read from the C text alone, never from the page. Pure, so it is
// unit tested in Node.

export type HeapNode = { id: number; value: number | null; links: Readonly<Record<string, number | null>> };
export type Heap = { nodes: readonly HeapNode[]; pointers: readonly { name: string; at: number }[] };

const NAME = '[a-z]';
const SIZE = 'sizeof\\(struct node\\)';
const ALLOC = `(malloc\\(${SIZE}\\)|calloc\\(1, ${SIZE}\\))`;

/** The statements, each as a pattern of one whole trimmed line. */
const STATEMENTS = {
  declare: new RegExp(`^struct node \\*(${NAME}) = ${ALLOC};$`),
  allocate: new RegExp(`^(${NAME}) = ${ALLOC};$`),
  value: new RegExp(`^(${NAME})->value = (-?\\d+);$`),
  linkNull: new RegExp(`^(${NAME})->([a-z]+) = NULL;$`),
  link: new RegExp(`^(${NAME})->([a-z]+) = (${NAME});$`),
  setNull: new RegExp(`^(${NAME}) = NULL;$`),
  copy: new RegExp(`^(${NAME}) = (${NAME});$`),
  free: new RegExp(`^free\\((${NAME})\\);$`),
} as const;

type Node = {
  id: number;
  value: number | null;
  links: Record<string, number | null>;
  /** What malloc may have left in it and no statement has set since: `value` and pointer fields. */
  leftovers: Set<string>;
};

/** The interpreter's state: variables in the order declared, and every node ever allocated. */
type Machine = {
  /** Pointer fields of struct node, and whether it has an int value. */
  fields: readonly string[];
  hasValue: boolean;
  vars: Map<string, number | null>;
  nodes: Map<number, Node>;
  freed: Set<number>;
  allocated: number;
};

/** The struct's pointer fields and whether it has `int value`; null when there is no struct node. */
function structOf(lines: readonly string[]): { fields: string[]; hasValue: boolean } | null {
  const start = lines.findIndex((line) => line.trim() === 'struct node {');
  if (start < 0) return null;
  const fields: string[] = [];
  let hasValue = false;
  for (const line of lines.slice(start + 1)) {
    const text = line.trim();
    if (text === '};') return { fields, hasValue };
    const pointer = /^struct node \*([a-z]+);$/.exec(text);
    if (pointer) fields.push(pointer[1]);
    else if (text === 'int value;') hasValue = true;
  }
  return null;
}

/** The node a variable points at, while it is live; null otherwise. */
function liveNodeOf(m: Machine, name: string): Node | null {
  const at = m.vars.get(name);
  if (at === undefined || at === null || m.freed.has(at)) return null;
  return m.nodes.get(at) ?? null;
}

const liveNodes = (m: Machine): Node[] => Array.from(m.nodes.values()).filter((node) => !m.freed.has(node.id));

/**
 * Points `name` at a new node; false while something points at a freed one,
 * as the new node may take its address. The heap is zeroed until the first
 * free, but after it only calloc's memory is.
 */
function allocate(m: Machine, name: string, call: string): boolean {
  const held = [...liveNodes(m).flatMap((node) => Object.values(node.links)), ...Array.from(m.vars.entries()).flatMap(([v, at]) => (v === name ? [] : [at]))];
  if (held.some((at) => at !== null && m.freed.has(at))) return false;
  m.allocated += 1;
  const leftovers = new Set(m.freed.size > 0 && call.startsWith('malloc') ? ['value', ...m.fields] : []);
  m.nodes.set(m.allocated, { id: m.allocated, value: null, links: Object.fromEntries(m.fields.map((f) => [f, null])), leftovers });
  m.vars.set(name, m.allocated);
  return true;
}

/** Runs one statement; false when it is not one of the statements, or would dereference, free or copy what it may not. */
function run(m: Machine, text: string): boolean {
  let match: RegExpExecArray | null;
  if ((match = STATEMENTS.declare.exec(text))) {
    return !m.vars.has(match[1]) && allocate(m, match[1], match[2]);
  }
  if ((match = STATEMENTS.allocate.exec(text))) {
    return m.vars.has(match[1]) && allocate(m, match[1], match[2]);
  }
  if ((match = STATEMENTS.value.exec(text))) {
    const node = liveNodeOf(m, match[1]);
    if (!node || !m.hasValue) return false;
    node.value = Number(match[2]);
    node.leftovers.delete('value');
    return true;
  }
  if ((match = STATEMENTS.linkNull.exec(text))) {
    const node = liveNodeOf(m, match[1]);
    if (!node || !m.fields.includes(match[2])) return false;
    node.links[match[2]] = null;
    node.leftovers.delete(match[2]);
    return true;
  }
  if ((match = STATEMENTS.link.exec(text))) {
    const node = liveNodeOf(m, match[1]);
    if (!node || !m.fields.includes(match[2]) || !m.vars.has(match[3])) return false;
    node.links[match[2]] = m.vars.get(match[3]) ?? null;
    node.leftovers.delete(match[2]);
    return true;
  }
  if ((match = STATEMENTS.setNull.exec(text))) {
    if (!m.vars.has(match[1])) return false;
    m.vars.set(match[1], null);
    return true;
  }
  if ((match = STATEMENTS.copy.exec(text))) {
    if (!m.vars.has(match[1]) || !m.vars.has(match[2])) return false;
    m.vars.set(match[1], m.vars.get(match[2]) ?? null);
    return true;
  }
  if ((match = STATEMENTS.free.exec(text))) {
    const at = m.vars.get(match[1]);
    if (at === undefined) return false;
    // free(NULL) does nothing; freeing freed memory is not allowed.
    if (at === null) return true;
    if (m.freed.has(at)) return false;
    m.freed.add(at);
    return true;
  }
  return false;
}

/**
 * The heap just before 1-based `line` runs, or null when that is not a
 * statement line of main (the return counts as one) or a statement before it
 * is not one this interpreter knows, or a live node may still hold what
 * malloc left there. Nodes are live ones by id, whose links may be the id of
 * a freed node; pointers the variables on a live node, in the order declared.
 */
export function heapAt(source: string, line: number): Heap | null {
  const lines = source.split('\n');
  const struct = structOf(lines);
  const main = lines.findIndex((text) => text.trim() === 'int main(void) {');
  if (struct === null || main < 0 || !Number.isInteger(line)) return null;
  const end = lines.findIndex((text, i) => i > main && text.trim() === '}');
  // Lines of main's body, 1-based: from the one after `int main(void) {` to the one before `}`.
  if (end < 0 || line <= main + 1 || line > end || lines[line - 1].trim() === '') return null;
  const m: Machine = { ...struct, vars: new Map(), nodes: new Map(), freed: new Set(), allocated: 0 };
  for (let i = main + 1; i < line - 1; i += 1) {
    if (!run(m, lines[i].trim())) return null;
  }
  if (liveNodes(m).some((node) => node.leftovers.size > 0)) return null;
  const nodes = liveNodes(m).map((node): HeapNode => ({ id: node.id, value: node.value, links: { ...node.links } }));
  const pointers = Array.from(m.vars.entries()).flatMap(([name, at]) => (at !== null && !m.freed.has(at) ? [{ name, at }] : []));
  return { nodes, pointers };
}
