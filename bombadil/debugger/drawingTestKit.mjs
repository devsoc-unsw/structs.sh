// Helpers shared by the drawing unit tests (2c.4): drawingProgram, drawingHeap,
// drawingGraph and drawingPrograms. It holds its own small reader of the C text
// (readProgram, runProgram), written from the contract alone and independent of
// drawingHeap.ts, so the two check each other; kitTrees writes a heap as the
// contract's tree strings; layOut draws a heap as the page does (the measured
// facts: 200 to the right, stacked left, labels 90 below, edges 64 and 80 from
// the nodes' centres). Inputs given to the modules are deep-frozen by expectCall.
import { deepFreeze, expectCall, expectProblem, load, show } from './configTestKit.mjs';

export { deepFreeze, expectCall, expectProblem, load, show };

export const LIST_FIELDS = Object.freeze(['next']);
export const TREE_FIELDS = Object.freeze(['left', 'right']);
/** The pointer fields of a generated program: an even seed is a list, an odd one a tree. */
export const fieldsOfSeed = (seed) => (seed % 2 === 0 ? LIST_FIELDS : TREE_FIELDS);

// Statements ---------------------------------------------------------------------
const SIZE = 'sizeof\\(struct node\\)';
const FORMS = [
  ['declare', new RegExp(`^struct node \\*([a-f]) = (malloc)\\(${SIZE}\\);$`)],
  ['declare', new RegExp(`^struct node \\*([a-f]) = (calloc)\\(1, ${SIZE}\\);$`)],
  ['allocate', new RegExp(`^([a-f]) = (malloc)\\(${SIZE}\\);$`)],
  ['allocate', new RegExp(`^([a-f]) = (calloc)\\(1, ${SIZE}\\);$`)],
  ['value', /^([a-f])->value = (-?(?:0|[1-9]\d*));$/],
  ['linkNull', /^([a-f])->([a-z]+) = NULL;$/],
  ['link', /^([a-f])->([a-z]+) = ([a-f]);$/],
  ['null', /^([a-f]) = NULL;$/],
  ['copy', /^([a-f]) = ([a-f]);$/],
  ['free', /^free\(([a-f])\);$/],
];

/** One statement of the contract's list (without its indent) as an operation, or null. */
export function parseStatement(code, fields) {
  for (const [kind, pattern] of FORMS) {
    const m = pattern.exec(code);
    if (!m) continue;
    switch (kind) {
      case 'declare':
      case 'allocate': return { kind, x: m[1], alloc: m[2] };
      case 'value': return { kind, x: m[1], value: Number(m[2]) };
      case 'linkNull': return fields.includes(m[2]) ? { kind, x: m[1], field: m[2] } : null;
      case 'link': return fields.includes(m[2]) ? { kind, x: m[1], field: m[2], y: m[3] } : null;
      case 'null': return { kind, x: m[1] };
      case 'copy': return { kind, x: m[1], y: m[2] };
      case 'free': return { kind, x: m[1] };
      default: throw new Error(`unknown form ${kind}`);
    }
  }
  return null;
}

/**
 * A generated program read as the contract writes it: its seed, fields, lines,
 * the statements of main ({ line, code, op }), the line of `return 0;`, and
 * the ways it breaks the contract's form (empty when it keeps it).
 */
export function readProgram(text) {
  const problems = [];
  const lines = text.split('\n');
  if (lines.at(-1) === '') lines.pop();
  const seedMatch = /^\/\/ drawing (0|[1-9]\d*)$/.exec(lines[0] ?? '');
  if (!seedMatch) problems.push(`line 1 should be "// drawing <seed>"; got ${show(lines[0])}`);
  const seed = seedMatch ? Number(seedMatch[1]) : Number.NaN;
  const fields = seedMatch ? fieldsOfSeed(seed) : LIST_FIELDS;
  const mainAt = lines.indexOf('int main(void) {');
  const returnAt = lines.indexOf('    return 0;', mainAt + 1);
  if (mainAt < 0 || returnAt < 0) {
    problems.push(`main should open with "int main(void) {" and end with "    return 0;"; found them at lines ${mainAt + 1} and ${returnAt + 1} (0 = missing)`);
    return { seed, fields, lines, statements: [], mainLine: mainAt + 1, returnLine: returnAt + 1, problems };
  }
  const header = lines.slice(1, mainAt).map((line) => line.trim()).filter((line) => line !== '');
  const wanted = ['#include <stdlib.h>', 'struct node {', 'int value;', ...fields.map((f) => `struct node *${f};`), '};'];
  if (show(header) !== show(wanted)) {
    problems.push(`lines 2 to ${mainAt} should hold, apart from blank lines and indents, ${show(wanted)} (seed ${seed} is ${seed % 2 === 0 ? 'even: a list' : 'odd: a tree'}); got ${show(header)}`);
  }
  if (lines.length !== returnAt + 2 || lines[returnAt + 1] !== '}') {
    problems.push(`"    return 0;" at line ${returnAt + 1} should be followed by "}" as the last line (a final newline is allowed); got ${show(lines.slice(returnAt + 1))}`);
  }
  const statements = [];
  for (let i = mainAt + 1; i < returnAt; i += 1) {
    const line = lines[i];
    const op = /^ {4}\S/.test(line) ? parseStatement(line.slice(4), fields) : null;
    if (!op) problems.push(`line ${i + 1} ${show(line)} should be one of the contract's statements, indented by 4 spaces, with fields ${show(fields)}`);
    statements.push({ line: i + 1, code: line.slice(4), op });
  }
  return { seed, fields, lines, statements, mainLine: mainAt + 1, returnLine: returnAt + 1, problems };
}

// Running ------------------------------------------------------------------------
/**
 * The world before each statement and after the last: live nodes by id, each
 * with its value, links, the fields ever set and its leftovers (what a malloc
 * after a free left unset, so nobody can tell what it holds); variables in declaration order
 * with the id they hold (null for NULL; a freed id stays until reassigned).
 * faults[k] says how statement k uses something NULL, freed or not declared,
 * or declares a variable twice (null when it does not).
 */
export function runProgram(statements, fields) {
  let world = { nextId: 1, freed: false, nodes: [], vars: [] };
  const states = [world];
  const faults = [];
  for (const { op } of statements) {
    const { after, fault } = stepWorld(world, op, fields);
    faults.push(fault);
    world = after;
    states.push(world);
  }
  return { states, faults };
}

function stepWorld(world, op, fields) {
  const nodes = world.nodes.map((n) => ({ ...n, links: { ...n.links }, set: [...n.set], leftovers: [...n.leftovers] }));
  const vars = world.vars.map((v) => ({ ...v }));
  let { nextId, freed } = world;
  const faults = [];
  const variable = (name) => vars.find((v) => v.name === name) ?? null;
  const declared = (name, use) => {
    const v = variable(name);
    if (!v) faults.push(`${use} ${name}, which is not declared yet`);
    return v;
  };
  const nodeOf = (name, use) => {
    const v = declared(name, use);
    if (!v) return null;
    const node = nodes.find((n) => n.id === v.at) ?? null;
    if (v.at === null) faults.push(`${use} ${name}, which is NULL`);
    else if (!node) faults.push(`${use} ${name}, which points at freed node #${v.at}`);
    return node;
  };
  const fresh = () => {
    const leftovers = freed && op.alloc === 'malloc' ? ['value', ...fields] : [];
    const node = { id: nextId, value: null, links: Object.fromEntries(fields.map((f) => [f, null])), set: [], leftovers };
    nextId += 1;
    nodes.push(node);
    return node.id;
  };
  switch (op.kind) {
    case 'declare': {
      const v = variable(op.x);
      if (v) faults.push(`declares ${op.x} a second time`);
      const id = fresh();
      if (v) v.at = id;
      else vars.push({ name: op.x, at: id });
      break;
    }
    case 'allocate': {
      const v = declared(op.x, 'assigns');
      const id = fresh();
      if (v) v.at = id;
      break;
    }
    case 'value': {
      const n = nodeOf(op.x, 'dereferences');
      if (n) Object.assign(n, { value: op.value, leftovers: n.leftovers.filter((f) => f !== 'value') });
      break;
    }
    case 'linkNull':
    case 'link': {
      const n = nodeOf(op.x, 'dereferences');
      const to = op.kind === 'link' && nodeOf(op.y, 'copies') ? variable(op.y).at : null;
      if (n) {
        n.links[op.field] = to;
        n.set.push(op.field);
        n.leftovers = n.leftovers.filter((f) => f !== op.field);
      }
      break;
    }
    case 'null': {
      const v = declared(op.x, 'assigns');
      if (v) v.at = null;
      break;
    }
    case 'copy': {
      const v = declared(op.x, 'assigns');
      const n = nodeOf(op.y, 'copies');
      if (v && n) v.at = n.id;
      break;
    }
    case 'free': {
      const n = nodeOf(op.x, 'frees');
      if (n) nodes.splice(nodes.indexOf(n), 1);
      freed ||= n !== null;
      break;
    }
    default: throw new Error(`unknown statement ${show(op)}`);
  }
  return { after: { nextId, freed, nodes, vars }, fault: faults.length > 0 ? faults.join('; ') : null };
}

/** Whether everything the world's live nodes hold is known. */
export const isKnown = (world) => world.nodes.every((n) => n.leftovers.length === 0);

/** The live nodes of a world with a field still pointing at a freed node. */
export const danglingIn = ({ nodes }) => nodes.filter((n) => Object.values(n.links).some((to) => to !== null && !nodes.some((m) => m.id === to)));

/** The contract's Heap of a world: live nodes by id, variables on live nodes in declaration order. */
export function kitHeap(world) {
  const live = new Set(world.nodes.map((n) => n.id));
  return {
    nodes: world.nodes.map(({ id, value, links }) => ({ id, value, links: { ...links } })),
    pointers: world.vars.filter((v) => live.has(v.at)).map(({ name, at }) => ({ name, at })),
  };
}

/** Text of a program, numbered, with `>` at `line` and `radius` lines around it. */
export function around(text, line, radius = 3) {
  return text.split('\n')
    .map((l, i) => `${i + 1 === line ? '>' : ' '}${String(i + 1).padStart(3)}| ${l}`)
    .slice(Math.max(0, line - 1 - radius), line + radius)
    .join('\n');
}

/**
 * A program of the generated form, written by hand: `body` statements (without
 * indent) in main. Its first statement is at line `first`, its return at `returnLine`.
 */
export function handWritten(fields, body) {
  const header = [
    `// drawing ${fields.length === 1 ? 2 : 3}`, '#include <stdlib.h>', '', 'struct node {', '    int value;',
    ...fields.map((f) => `    struct node *${f};`), '};', '', 'int main(void) {',
  ];
  const text = [...header, ...body.map((s) => `    ${s}`), '    return 0;', '}', ''].join('\n');
  return { text, first: header.length + 1, returnLine: header.length + body.length + 1 };
}

// Trees ------------------------------------------------------------------------
/** A heap node: id, value (null when never set) and links. */
export const hn = (id, value, links) => ({ id, value, links });
/** A heap of `nodes` and `pointers` given as [name, id] pairs. */
export const heapOf = (nodes, pointers = []) => ({ nodes, pointers: pointers.map(([name, at]) => ({ name, at })) });

/** The contract's tree strings of `heap` along `field`, sorted. */
export function kitTrees(heap, field) {
  const live = new Set(heap.nodes.map((n) => n.id));
  const render = (node) => {
    const names = heap.pointers.filter((p) => p.at === node.id).map((p) => p.name).sort();
    const kids = heap.nodes.filter((n) => n.links[field] === node.id).map(render).sort();
    const text = node.value === null ? '?' : String(node.value);
    return `${text}${names.length > 0 ? `<-${names.join(',')}` : ''}${kids.length > 0 ? `(${kids.join(' ')})` : ''}`;
  };
  return heap.nodes.filter((n) => !live.has(n.links[field])).map(render).sort();
}

// Drawn graphs -----------------------------------------------------------------
/** A made-up but fixed address per heap id, as the page's edge ids show them. */
export const addressOf = (id) => `0x${(0x10000 + 0x20 * id).toString(16)}`;
/** Measured at full size: `999` is 79 wide and `1000` is 102. */
export const widthOf = (text) => 23 * text.length + 10;
/** A drawn node. */
export const dn = (text, x, y) => ({ text, x, y, textWidth: widthOf(text) });
/** A drawn label of `names` under a node at `at`. */
export const labelUnder = (names, at) => ({ names, x: at.x, y: at.y + 90 });

/** The edge `id` from the node at `a` to the node at `b`, as drawn: g at a + 64u, line ending at b - 80u. */
export function edgeBetween(a, b, id) {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const ux = (b.x - a.x) / length;
  const uy = (b.y - a.y) / length;
  const x = a.x + 64 * ux;
  const y = a.y + 64 * uy;
  return { id, x, y, dx: b.x - 80 * ux - x, dy: b.y - 80 * uy - y };
}

/**
 * `heap` drawn along `field` as the page lays it out: a node 200 left of the
 * node it points at, nodes pointing at one node stacked 300 apart with it at
 * their mean, each end node's group in rows of its own from y 100 down; an
 * unset value shows `??`; one label per node with names, 90 below it.
 * Nodes keep heap order. Returns the graph and each id's place.
 */
export function layOut(heap, field) {
  const live = new Set(heap.nodes.map((n) => n.id));
  const into = (id) => heap.nodes.filter((n) => n.links[field] === id);
  const depth = (node) => Math.max(0, ...into(node.id).map((kid) => 1 + depth(kid)));
  const place = new Map();
  let row = 100;
  const put = (node, x) => {
    const kids = into(node.id);
    let y = row;
    if (kids.length === 0) row += 300;
    else y = kids.map((kid) => put(kid, x - 200)).reduce((sum, ky) => sum + ky, 0) / kids.length;
    place.set(node.id, { x, y });
    return y;
  };
  for (const end of heap.nodes.filter((n) => !live.has(n.links[field]))) put(end, 100 + 200 * depth(end));
  const graph = {
    nodes: heap.nodes.map((n) => {
      const text = n.value === null ? '??' : String(n.value);
      return dn(text, place.get(n.id).x, place.get(n.id).y);
    }),
    edges: heap.nodes.filter((n) => live.has(n.links[field])).map((n) =>
      edgeBetween(place.get(n.id), place.get(n.links[field]), `${addressOf(n.id)}-${addressOf(n.links[field])}`)),
    labels: heap.nodes.flatMap((n) => {
      const names = heap.pointers.filter((p) => p.at === n.id).map((p) => p.name);
      return names.length > 0 ? [labelUnder(names, place.get(n.id))] : [];
    }),
    faded: [],
  };
  return { graph, place };
}
