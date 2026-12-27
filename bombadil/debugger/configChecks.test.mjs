// configChecks.ts: whether the Configure panel matches the model (2c.3).
// configDifference checks the tab, which section contents are on the page, the
// type rows (names in order, role, select texts in order, error) and, for each
// stack row shown, its role and error. Which variables are listed is the
// stepping spec's; empty means no rows. The shown tab uses
// the model's words ('configure', 'inspect'); null when no tab is selected.
// rolesDifference checks only the tab and the role buttons, which must match
// at once. optionsDifference checks which fields an open select offers.
import { describe, it } from 'node:test';
import {
  ANNOTATE_ROWS, empty, expectCall, expectProblem, IMPOSSIBLE, listed, listNode, load, NOT_VISUALIZED, settingsWith, view,
} from './configTestKit.mjs';

const { configDifference, optionsDifference, rolesDifference } = await load('./configChecks.ts');

const LLN = 'Linked List Node';
const NVZ = 'Not Visualized';
const TYPE_ERROR = 'Error: No possible linked list annotation can be made.';
const STACK_ERROR = 'Error: Local Variable is not a pointer linked list annotation can be made.';
const row = (text, role, selects = [], error = null) => ({ text, role, selects, error });
const shown = ({ tab = 'configure', types = TYPE_ROWS, stack = STACK_ROWS } = {}) => ({ tab, types, stack });
const none = (watch, panel, why) => expectCall('configDifference', configDifference, [watch, panel], null, why);
const differs = (watch, panel, parts, why) => expectProblem('configDifference', configDifference, [watch, panel], parts, why);

const ITEM_ROW = row('struct item', LLN, ['int id', 'struct item * next']);
const PAIR_ROW = row('struct pair', NVZ);
const NODE_ROW = row('struct node', LLN, ['int value', 'struct node * next']);
const TYPE_ROWS = [ITEM_ROW, PAIR_ROW, NODE_ROW];
/** annotate.c at line 37 with the defaults: pointers on, the rest off. */
const STACK_ROWS = ANNOTATE_ROWS.map((text) => row(text, text.includes('*') ? LLN : NVZ));
const replaced = (rows, index, value) => rows.map((each, at) => (at === index ? value : each));

describe('configDifference: tab and sections', () => {
  it('null for the defaults of annotate.c', () => {
    none(listed(), shown(), 'measured: item and node lists at their first choices, pair off; pointers on');
  });
  it('empty: both sections on the page with no rows', () => {
    none(empty(), shown({ types: [], stack: [] }), 'measured: before the first step both sections are empty');
    differs(empty(), shown({ types: [ITEM_ROW], stack: [] }), ['struct item'], 'a type row before the first step');
    differs(empty(), shown({ types: [], stack: [STACK_ROWS[2]] }), ['struct item * list'], 'a stack row before the first step');
  });
  it('the tab shown must be the model tab', () => {
    differs(listed({ shownView: view({ tab: 'inspect' }) }), shown(), ['inspect', 'configure'], 'Configure shown, Inspect expected');
    differs(listed(), shown({ tab: 'inspect', types: null, stack: null }), ['configure', 'inspect'], 'Inspect shown, Configure expected');
    differs(listed(), shown({ tab: null }), ['configure'], 'no tab selected');
  });
  it('in Inspect neither section is on the page', () => {
    none(listed({ shownView: view({ tab: 'inspect' }) }), shown({ tab: 'inspect', types: null, stack: null }), 'the Configure panel is not shown');
    none(empty(view({ tab: 'inspect', typesOpen: false })), shown({ tab: 'inspect', types: null, stack: null }), 'whatever the sections were');
    differs(listed({ shownView: view({ tab: 'inspect' }) }), shown({ tab: 'inspect', stack: null }), [], 'types still on the page');
    differs(listed({ shownView: view({ tab: 'inspect' }) }), shown({ tab: 'inspect', types: null }), [], 'stack still on the page');
  });
  it('a closed section has no content; an open one has', () => {
    none(listed({ shownView: view({ typesOpen: false }) }), shown({ types: null }), 'Types closed');
    none(listed({ shownView: view({ stackOpen: false }) }), shown({ stack: null }), 'Stack Variable closed');
    none(empty(view({ typesOpen: false, stackOpen: false })), shown({ types: null, stack: null }), 'both closed before a step');
    differs(listed({ shownView: view({ typesOpen: false }) }), shown(), [], 'Types closed but its rows are still there');
    differs(listed({ shownView: view({ stackOpen: false }) }), shown(), [], 'Stack Variable closed but its rows are still there');
    differs(listed(), shown({ types: null }), [], 'Types open but its content is missing');
    differs(listed(), shown({ stack: null }), [], 'Stack Variable open but its content is missing');
    differs(empty(), shown({ types: null, stack: [] }), [], 'empty Types content is still content');
  });
});

describe('configDifference: type rows', () => {
  it('a missing, extra or misplaced row', () => {
    differs(listed(), shown({ types: [ITEM_ROW, NODE_ROW] }), ['struct pair'], 'pair is missing');
    differs(listed(), shown({ types: [...TYPE_ROWS, row('struct extra', NVZ)] }), ['struct extra'], 'an extra row');
    differs(listed(), shown({ types: [ITEM_ROW, NODE_ROW, PAIR_ROW] }), ['struct pair', 'struct node'], 'measured: a fixed order, item, pair, node');
    differs(listed(), shown({ types: [] }), ['struct item'], 'no rows after a step');
    differs(listed({ types: [], settings: {} }), shown({ types: [PAIR_ROW] }), ['struct pair'], 'functions.c lists no types');
  });
  it('the role shown', () => {
    differs(listed(), shown({ types: replaced(TYPE_ROWS, 1, row('struct pair', LLN)) }), [NVZ, LLN], 'pair is Not Visualized');
    differs(listed(), shown({ types: replaced(TYPE_ROWS, 0, row('struct item', NVZ)) }), [LLN, NVZ], 'item is a list');
    none(listed({ settings: settingsWith({ 'struct item': NOT_VISUALIZED }) }), shown({ types: replaced(TYPE_ROWS, 0, row('struct item', NVZ)) }), 'item turned off: no selects');
  });
  it('the selects: their texts in order', () => {
    differs(listed(), shown({ types: replaced(TYPE_ROWS, 0, row('struct item', LLN)) }), ['int id', 'struct item * next'], 'both selects missing');
    differs(listed(), shown({ types: replaced(TYPE_ROWS, 0, row('struct item', LLN, ['int id'])) }), ['struct item * next'], 'Next Node missing');
    differs(listed(), shown({ types: replaced(TYPE_ROWS, 0, row('struct item', LLN, ['struct item * next', 'int id'])) }), ['int id', 'struct item * next'], 'Node Data comes first');
    differs(listed(), shown({ types: replaced(TYPE_ROWS, 0, row('struct item', LLN, ['double weight', 'struct item * next'])) }), ['int id', 'double weight'], 'another Node Data');
    differs(listed(), shown({ types: replaced(TYPE_ROWS, 0, row('struct item', LLN, ['int id', 'struct item * prev'])) }), ['struct item * next', 'struct item * prev'], 'another Next Node');
    differs(listed(), shown({ types: replaced(TYPE_ROWS, 1, row('struct pair', NVZ, ['int a'])) }), ['int a'], 'selects on a row that is off');
    differs(listed(), shown({ types: replaced(TYPE_ROWS, 0, row('struct item', LLN, ['int id', 'struct item * next', 'int id'])) }), [], 'an extra select');
  });
  it('the selects follow the chosen fields', () => {
    const settings = settingsWith({ 'struct item': listNode('struct item * prev', 'struct item * prev'), 'struct node': listNode('struct node * next', 'struct node * next') });
    const types = [row('struct item', LLN, ['struct item * prev', 'struct item * prev']), PAIR_ROW, row('struct node', LLN, ['struct node * next', 'struct node * next'])];
    none(listed({ settings }), shown({ types }), 'Node Data and Next Node as chosen');
    differs(listed({ settings }), shown(), ['struct item * prev', 'int id'], 'the defaults shown instead');
  });
  it('the error of an impossible type, and no error elsewhere', () => {
    const settings = settingsWith({ 'struct pair': IMPOSSIBLE });
    const types = replaced(TYPE_ROWS, 1, row('struct pair', LLN, [], TYPE_ERROR));
    none(listed({ settings }), shown({ types }), 'measured: Linked List Node, the error, no selects');
    differs(listed({ settings }), shown(), [TYPE_ERROR], 'the error is missing');
    differs(listed({ settings }), shown({ types: replaced(TYPE_ROWS, 1, row('struct pair', LLN)) }), [TYPE_ERROR], 'the role but no error');
    differs(listed({ settings }), shown({ types: replaced(TYPE_ROWS, 1, row('struct pair', LLN, ['int a'], TYPE_ERROR)) }), ['int a'], 'selects with the error');
    differs(listed(), shown({ types: replaced(TYPE_ROWS, 0, row('struct item', LLN, ['int id', 'struct item * next'], TYPE_ERROR)) }), [TYPE_ERROR], 'an error on a list');
    differs(listed({ settings }), shown({ types: replaced(TYPE_ROWS, 1, row('struct pair', LLN, [], 'Error: something else')) }), [TYPE_ERROR, 'Error: something else'], 'another error text');
  });
});

describe('configDifference: stack rows', () => {
  it('the role of each row shown follows stackRoleOf', () => {
    differs(listed(), shown({ stack: replaced(STACK_ROWS, 2, row('struct item * list', NVZ)) }), [LLN, NVZ], 'list is a pointer, on by default');
    differs(listed(), shown({ stack: replaced(STACK_ROWS, 0, row('int count', LLN, [], STACK_ERROR)) }), [NVZ, LLN], 'count is off by default');
    none(listed({ stack: { list: 'notVisualized' } }), shown({ stack: replaced(STACK_ROWS, 2, row('struct item * list', NVZ)) }), 'list turned off');
    differs(listed({ stack: { list: 'notVisualized' } }), shown(), [NVZ, LLN], 'list turned off but shown on');
  });
  it('by name for the whole session (B38)', () => {
    none(listed({ stack: { head: 'notVisualized' } }), shown({ stack: [row('struct node * head', NVZ), row('int * head', NVZ)] }), 'head off in every function');
    differs(listed({ stack: { head: 'notVisualized' } }), shown({ stack: [row('struct node * head', LLN)] }), [NVZ, LLN], 'head was turned off');
  });
  it('the error of a non-pointer turned on, and no error elsewhere', () => {
    const stack = replaced(STACK_ROWS, 0, row('int count', LLN, [], STACK_ERROR));
    none(listed({ stack: { count: 'linkedList' } }), shown({ stack }), 'measured: the error shows');
    differs(listed({ stack: { count: 'linkedList' } }), shown({ stack: replaced(STACK_ROWS, 0, row('int count', LLN)) }), [STACK_ERROR], 'the error is missing');
    differs(listed(), shown({ stack: replaced(STACK_ROWS, 2, row('struct item * list', LLN, [], STACK_ERROR)) }), [STACK_ERROR], 'a pointer has no error');
    differs(listed(), shown({ stack: replaced(STACK_ROWS, 1, row('struct pair p', NVZ, [], STACK_ERROR)) }), [STACK_ERROR], 'no error while off');
  });
  it('which variables are listed is not checked here', () => {
    none(listed(), shown({ stack: [] }), 'empty means no rows');
    none(listed(), shown({ stack: [STACK_ROWS[4], STACK_ROWS[2]] }), 'some rows, in any order');
    none(listed(), shown({ stack: [row('struct node * head', LLN), row('int i', NVZ)] }), 'rows of another function');
  });
  it('names of Object.prototype are ordinary names', () => {
    for (const name of ['constructor', '__proto__', 'toString']) {
      none(listed(), shown({ stack: [row(`int * ${name}`, LLN), row(`int ${name}`, NVZ)] }), `${name} was never chosen: the defaults`);
      differs(listed(), shown({ stack: [row(`int * ${name}`, NVZ)] }), [LLN, NVZ], `${name} is a pointer, on by default`);
    }
  });
});

describe('rolesDifference: role buttons and the tab, at once', () => {
  const none = (watch, panel, why) => expectCall('rolesDifference', rolesDifference, [watch, panel], null, why);
  const differs = (watch, panel, parts, why) => expectProblem('rolesDifference', rolesDifference, [watch, panel], parts, why);
  it('null for the defaults, whatever the selects and errors show', () => {
    none(listed(), shown(), 'the defaults');
    none(listed(), shown({ types: [row('struct item', LLN), PAIR_ROW, NODE_ROW] }), 'selects not shown yet: only the role counts');
    none(listed({ settings: settingsWith({ 'struct pair': IMPOSSIBLE }) }), shown({ types: [ITEM_ROW, row('struct pair', LLN), NODE_ROW] }), 'the error may still be fading in');
  });
  it('the tab', () => {
    differs(listed(), shown({ tab: 'inspect', types: null, stack: null }), ['configure', 'inspect'], 'the model says Configure');
    differs(empty(), shown({ tab: null, types: null, stack: null }), ['configure', 'null'], 'no tab selected');
  });
  it('a type role', () => {
    differs(listed({ settings: settingsWith({ 'struct item': NOT_VISUALIZED }) }), shown(), ['struct item', NVZ, LLN], 'item was turned off');
    differs(listed(), shown({ types: [ITEM_ROW, row('struct pair', LLN), NODE_ROW] }), ['struct pair', NVZ, LLN], 'pair is off by default');
  });
  it('a stack role', () => {
    differs(listed({ stack: { list: 'notVisualized' } }), shown(), ['struct item * list', NVZ, LLN], 'list was turned off');
    differs(listed({ stack: { count: 'linkedList' } }), shown(), ['int count', LLN, NVZ], 'count was turned on');
  });
  it('rows the model does not list, an empty model and absent sections are skipped', () => {
    none(listed({ types: [] }), shown(), 'type rows left over from the session before');
    none(empty(), shown({ types: TYPE_ROWS, stack: [row('struct item * list', NVZ)] }), 'nothing listed yet');
    none(listed({ shownView: view({ typesOpen: false, stackOpen: false }) }), shown({ types: null, stack: null }), 'nothing on the page');
  });
});

describe('optionsDifference: the fields an open select offers', () => {
  const VALUES = ['int id', 'double weight', 'struct item * next', 'struct item * prev'];
  const NEXTS = ['struct item * next', 'struct item * prev'];
  const select = (field, options, name = 'struct item') => ({ row: name, field, options });
  const none = (watch, open, why) => expectCall('optionsDifference', optionsDifference, [watch, open], null, why);
  const differs = (watch, open, parts, why) => expectProblem('optionsDifference', optionsDifference, [watch, open], parts, why);
  it('null when no select is open', () => {
    none(listed(), null, 'nothing is open');
    none(empty(), null, 'nothing is open and nothing is listed');
  });
  it('null for every field of the type, in order', () => {
    none(listed(), select('data', VALUES), 'Node Data offers all four fields');
    none(listed(), select('next', NEXTS), 'Next Node offers the two self pointers');
  });
  it('a missing, extra or moved field', () => {
    differs(listed(), select('next', NEXTS.slice(0, 1)), ['struct item', 'next', 'struct item * prev'], 'prev is missing');
    differs(listed(), select('next', VALUES), ['struct item', 'next', 'double weight'], 'weight is no pointer');
    differs(listed(), select('data', [...VALUES].reverse()), ['struct item', 'data'], 'the wrong order');
    differs(listed(), select('data', []), ['struct item', 'data', 'int id'], 'no options at all');
  });
  it('a select of a type the model does not list', () => {
    differs(listed(), select('data', ['int a'], 'struct other'), ['struct other', 'int a'], 'an unknown type offers nothing');
    differs(empty(), select('data', VALUES), ['struct item'], 'nothing is listed yet');
  });
});
