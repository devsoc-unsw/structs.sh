// Helpers shared by the Configure tab unit tests (2c.3): annotatePrograms,
// configWatch, configDrawing and configChecks. Inputs are deep-frozen, so a
// function that mutates them throws. Results are compared as plain data (a JSON
// round trip), so a record may be a plain or a null-prototype object.
//
// programs.ts imports the e2e programs as text (`with { type: 'text' }`), which
// plain node cannot load. The hook below loads any `.c` file as a module whose
// default export is its text, so a module under test may import programs.ts.
// Static imports are linked before this file runs, so tests load the modules
// under test with `await load(...)`.
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { deepFreeze, show } from './filesWatchTestKit.mjs';
import { expectProblem, expectSameFirst } from './shellTestKit.mjs';

export { deepFreeze, expectProblem, expectSameFirst, show };

const C_TEXT_HOOKS = `
import { readFile } from 'node:fs/promises';
export async function load(url, context, next) {
  if (!url.endsWith('.c')) return next(url, context);
  const text = await readFile(new URL(url), 'utf8');
  return { format: 'module', source: 'export default ' + JSON.stringify(text) + ';', shortCircuit: true };
}`;
register(`data:text/javascript,${encodeURIComponent(C_TEXT_HOOKS)}`);

/** The module at `path`, relative to this folder, loaded after the hook. */
export const load = (path) => import(new URL(path, import.meta.url).href);

// Types of annotate.c, as the contract lists them -------------------------------
export const ITEM = { name: 'struct item', values: ['int id', 'double weight', 'struct item * next', 'struct item * prev'], nexts: ['struct item * next', 'struct item * prev'] };
export const PAIR = { name: 'struct pair', values: [], nexts: [] };
export const NODE = { name: 'struct node', values: ['int value', 'struct node * next'], nexts: ['struct node * next'] };
export const ANNOTATE_TYPES = deepFreeze([ITEM, PAIR, NODE]);

// Type settings, views, watches ------------------------------------------------
export const listNode = (data, next) => ({ status: 'linkedList', data, next });
export const NOT_VISUALIZED = { status: 'notVisualized' };
export const IMPOSSIBLE = { status: 'impossible' };
/** The settings of annotate.c's types after the first step: lists at their first choices. */
export const DEFAULTS = {
  'struct item': listNode('int id', 'struct item * next'),
  'struct pair': NOT_VISUALIZED,
  'struct node': listNode('int value', 'struct node * next'),
};
/** DEFAULTS with `changes` applied. */
export const settingsWith = (changes) => ({ ...DEFAULTS, ...changes });

export const view = ({ tab = 'configure', typesOpen = true, stackOpen = true } = {}) => ({ tab, typesOpen, stackOpen });
export const empty = (shownView = view()) => ({ status: 'empty', view: shownView });
export const listed = ({ shownView = view(), types = ANNOTATE_TYPES, settings = DEFAULTS, stack = {}, latest = 0, changedAt = 0 } = {}) =>
  ({ status: 'listed', view: shownView, types, settings, stack, latest, changedAt });

// Stack rows of annotate.c from line 37 on, in the order shown ------------------
export const ANNOTATE_ROWS = ['int count', 'struct pair p', 'struct item * list', 'struct item * last', 'struct node * solo', 'int * num'];

// Events ------------------------------------------------------------------------
export const COMPILED = { type: 'compiled' };
export const stepArrived = (latest, types = ANNOTATE_TYPES) => ({ type: 'stepArrived', latest, types });
export const typeRole = (name, role) => ({ type: 'typeRoleChosen', name, role });
export const fieldChosen = (name, field, choice) => ({ type: 'fieldChosen', name, field, choice });
export const stackRole = (row, role) => ({ type: 'stackRoleChosen', row, role });
export const toggled = (section) => ({ type: 'sectionToggled', section });
export const tabSelected = (tab) => ({ type: 'tabSelected', tab });

// Drawings ----------------------------------------------------------------------
/**
 * A settled band of nodes at height `y`: each entry is [text, ...names], drawn
 * 200px apart from x = 200, with its label (if any names) 90px below the node,
 * as the client draws pointer labels below their node.
 */
export const band = (y, ...entries) => ({
  nodes: entries.map(([text], index) => ({ text, x: 200 * (index + 1), y })),
  labels: entries.flatMap(([, ...names], index) => (names.length > 0 ? [{ names, x: 200 * (index + 1), y: y + 90 }] : [])),
});
/** A drawing of `bands` and `edges`, plus any `extra` labels. */
export const drawing = (bands, edges, extra = []) => ({
  nodes: bands.flatMap((b) => b.nodes),
  edges,
  labels: [...bands.flatMap((b) => b.labels), ...extra],
});
/** annotate.c drawn with the default settings, as measured: 10 20 30, and 4 in a band below. */
export const DEFAULT_DRAWING = deepFreeze(drawing(
  [band(100, ['10', 'list'], ['20'], ['30', 'last']), band(700, ['4', 'solo'])],
  ['0x102d0-0x102b0', '0x102b0-0x10290'],
));
export const DEFAULT_EXPECTED = deepFreeze({ chains: [['10<-list', '20', '30<-last'], ['4<-solo']], edges: ['0x102b0-0x10290', '0x102d0-0x102b0'] });

// Assertions --------------------------------------------------------------------
const plain = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));
const call = (name, args) => `${name}(${args.map(show).join(', ')})`;

/** `fn` on frozen `args` gives a value equal, as plain data, to `expected`. Returns it. */
export const expectCall = (name, fn, args, expected, why) => {
  const frozen = args.map(deepFreeze);
  const actual = fn(...frozen);
  assert.deepEqual(plain(actual), plain(expected), `${call(name, frozen)} should be ${show(expected)} because ${why}; got ${show(actual)}`);
  return actual;
};
