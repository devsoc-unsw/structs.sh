// configWatch.ts: the Configure tab as the model sees it (2c.3). Empty before
// the first step of a session; the first step lists the types with their
// default settings. Type settings: Not Visualized, a list with its Node Data and
// Next Node, or impossible (the error). Stack roles go by variable name for the
// whole session, and only what the user chose is kept. changedAt is the latest
// step at the last real change of a setting. The view (tab, open sections) and
// the settings survive toggles and tabs (B30 is gated); Compile empties it.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ANNOTATE_ROWS, ANNOTATE_TYPES, COMPILED, deepFreeze, DEFAULTS, empty, expectCall, expectSameFirst, fieldChosen, IMPOSSIBLE, ITEM, listed, listNode, load,
  NODE, NOT_VISUALIZED, PAIR, settingsWith, show, stackRole, stepArrived, tabSelected, toggled, typeRole, view,
} from './configTestKit.mjs';

const { FRESH_CONFIG, areTypesDefault, defaultSetting, stackRoleOf, transition, isFieldChanged } = await load('./configWatch.ts');

const expectNext = (state, event, expected, why) => expectCall('transition', transition, [state, event], expected, why);
const expectSame = (state, event, why) => expectSameFirst('transition', transition, [state, event], why);
/** Each [event, expected] applied in turn from `start`. */
const play = (start, steps, why) => steps.reduce((state, [event, expected]) => expectNext(state, event, expected, why), start);
const LL = 'linkedList';
const NV = 'notVisualized';
const AT5 = { latest: 5, changedAt: 0 };

describe('FRESH_CONFIG and defaultSetting', () => {
  it('FRESH_CONFIG is empty in Configure with both sections open', () => {
    const expected = empty(view());
    assert.deepEqual(FRESH_CONFIG, expected, `FRESH_CONFIG should be ${show(expected)}: measured, Configure is the default tab and both sections start open; got ${show(FRESH_CONFIG)}`);
  });
  it('a type that can be a list starts as one at its first choices; others Not Visualized', () => {
    expectCall('defaultSetting', defaultSetting, [ITEM], listNode('int id', 'struct item * next'), 'item has a self pointer; both selects start at their first choice');
    expectCall('defaultSetting', defaultSetting, [NODE], listNode('int value', 'struct node * next'), 'node has a self pointer');
    expectCall('defaultSetting', defaultSetting, [PAIR], NOT_VISUALIZED, 'pair has no self pointer');
    const bst = { name: 'struct node', values: ['int value', 'struct node * left', 'struct node * right'], nexts: ['struct node * left', 'struct node * right'] };
    expectCall('defaultSetting', defaultSetting, [bst], listNode('int value', 'struct node * left'), 'bst.c: Next Node starts at left, its first choice');
  });
});

describe('stepArrived and compiled', () => {
  it('the first step lists the types with their default settings, no stack choice, changedAt 0', () => {
    expectNext(FRESH_CONFIG, stepArrived(0), listed(), 'measured: the first step fills both sections');
    const shownView = view({ tab: 'inspect', typesOpen: false });
    expectNext(empty(shownView), stepArrived(0), listed({ shownView }), 'the view is kept');
    expectNext(FRESH_CONFIG, stepArrived(0, []), listed({ types: [], settings: {} }), 'functions.c: no types to list');
  });
  it('a later step changes only latest; types and settings stay', () => {
    const before = listed({ settings: settingsWith({ 'struct pair': IMPOSSIBLE }), stack: { list: NV }, latest: 3, changedAt: 2 });
    expectNext(before, stepArrived(4), { ...before, latest: 4 }, 'settings hold for new steps; changedAt is not a setting change');
    expectNext(before, stepArrived(4, []), { ...before, latest: 4 }, 'the types are listed once per session');
    expectSame(before, stepArrived(3), 'the same latest step: nothing changes');
  });
  it('compiled empties it and keeps the view; settings and stack choices are dropped', () => {
    const shownView = view({ stackOpen: false });
    expectNext(listed({ shownView, settings: settingsWith({ 'struct item': NOT_VISUALIZED }), stack: { list: NV }, latest: 9, changedAt: 4 }), COMPILED, empty(shownView), 'measured: Compile drops them all');
    play(listed({ stack: { list: NV }, latest: 2 }), [
      [COMPILED, empty()],
      [stepArrived(0), listed()],
    ], 'a new session starts from the defaults');
    expectSame(empty(view({ tab: 'inspect' })), COMPILED, 'already empty');
  });
});

describe('typeRoleChosen', () => {
  it('Not Visualized on a list, then Linked List Node again: the first choices, not the old ones', () => {
    play(listed({ settings: settingsWith({ 'struct item': listNode('double weight', 'struct item * prev') }), ...AT5 }), [
      [typeRole('struct item', NV), listed({ settings: settingsWith({ 'struct item': NOT_VISUALIZED }), latest: 5, changedAt: 5 })],
      [typeRole('struct item', LL), listed({ latest: 5, changedAt: 5 })],
    ], 'turning a type on gives the default setting of a list');
  });
  it('Linked List Node on a type that cannot be a list: impossible; Not Visualized brings it back', () => {
    play(listed(AT5), [
      [typeRole('struct pair', LL), listed({ settings: settingsWith({ 'struct pair': IMPOSSIBLE }), latest: 5, changedAt: 5 })],
      [stepArrived(6), listed({ settings: settingsWith({ 'struct pair': IMPOSSIBLE }), latest: 6, changedAt: 5 })],
      [typeRole('struct pair', NV), listed({ latest: 6, changedAt: 6 })],
    ], 'measured: the error shows, no selects');
  });
  it('choosing the role a type already has changes nothing', () => {
    expectSame(listed(AT5), typeRole('struct item', LL), 'item is already a list');
    expectSame(listed({ settings: settingsWith({ 'struct item': listNode('double weight', 'struct item * prev') }), ...AT5 }), typeRole('struct item', LL), 'a list keeps its choices');
    expectSame(listed(AT5), typeRole('struct pair', NV), 'pair is already Not Visualized');
    expectSame(listed({ settings: settingsWith({ 'struct pair': IMPOSSIBLE }), ...AT5 }), typeRole('struct pair', LL), 'impossible is Linked List Node already');
  });
  it('unknown names are ignored, also names of Object.prototype', () => {
    for (const name of ['struct other', 'item', 'constructor', '__proto__', 'toString', 'hasOwnProperty']) {
      for (const role of [LL, NV]) expectSame(listed(AT5), typeRole(name, role), `${show(name)} is not a listed type`);
    }
  });
});

describe('fieldChosen', () => {
  const DATA = ['int id', 'double weight', 'struct item * next', 'struct item * prev'];
  it('Node Data: any of the four fields of item; changedAt becomes latest', () => {
    for (const choice of DATA.slice(1)) {
      expectNext(listed(AT5), fieldChosen('struct item', 'data', choice), listed({ settings: settingsWith({ 'struct item': listNode(choice, 'struct item * next') }), latest: 5, changedAt: 5 }), 'a field item offers');
    }
  });
  it('Next Node: prev, then back to next', () => {
    play(listed(AT5), [
      [fieldChosen('struct item', 'next', 'struct item * prev'), listed({ settings: settingsWith({ 'struct item': listNode('int id', 'struct item * prev') }), latest: 5, changedAt: 5 })],
      [stepArrived(7), listed({ settings: settingsWith({ 'struct item': listNode('int id', 'struct item * prev') }), latest: 7, changedAt: 5 })],
      [fieldChosen('struct item', 'next', 'struct item * next'), listed({ latest: 7, changedAt: 7 })],
    ], 'each real change moves changedAt to latest');
    expectNext(listed(AT5), fieldChosen('struct node', 'data', 'struct node * next'), listed({ settings: settingsWith({ 'struct node': listNode('struct node * next', 'struct node * next') }), latest: 5, changedAt: 5 }), 'node data can be its next pointer');
  });
  it('the choice a select already shows changes nothing, changedAt included', () => {
    expectSame(listed(AT5), fieldChosen('struct item', 'data', 'int id'), 'measured: choosing the checked option again');
    expectSame(listed(AT5), fieldChosen('struct item', 'next', 'struct item * next'), 'the same Next Node');
  });
  it('a choice the type does not offer is ignored', () => {
    const cases = [
      ['struct item', 'next', 'int id', 'an int is no next'], ['struct item', 'next', 'double weight', 'a double is no next'],
      ['struct item', 'data', 'int value', "node's field, not item's"], ['struct item', 'next', 'struct node * next', "node's pointer, not item's"],
      ['struct node', 'next', 'struct item * next', "item's pointer, not node's"], ['struct item', 'data', 'id', 'the text is `int id`'],
    ];
    for (const [name, field, choice, why] of cases) expectSame(listed(AT5), fieldChosen(name, field, choice), why);
  });
  it('ignored unless the type is a list, and for unknown names', () => {
    expectSame(listed({ settings: settingsWith({ 'struct item': NOT_VISUALIZED }), ...AT5 }), fieldChosen('struct item', 'data', 'double weight'), 'no selects while Not Visualized');
    expectSame(listed({ settings: settingsWith({ 'struct pair': IMPOSSIBLE }), ...AT5 }), fieldChosen('struct pair', 'data', 'int a'), 'no selects with the error');
    expectSame(listed(AT5), fieldChosen('struct pair', 'data', 'int a'), 'pair is Not Visualized');
    for (const name of ['constructor', '__proto__', 'struct other']) expectSame(listed(AT5), fieldChosen(name, 'data', 'int id'), `${show(name)} is not a listed type`);
  });
});

describe('stackRoleOf', () => {
  const role = (watch, row, expected, why) => expectCall('stackRoleOf', stackRoleOf, [watch, row], expected, why);
  it('defaults: a pointer is Linked List Node, anything else Not Visualized', () => {
    const expected = [NV, NV, LL, LL, LL, LL];
    ANNOTATE_ROWS.forEach((row, index) => role(listed(), row, expected[index], 'measured defaults: a pointer type ends in *'));
    role(listed(), 'char ** argv', LL, 'a pointer to a pointer');
    role(FRESH_CONFIG, 'struct item * list', LL, 'no choices before the first step');
  });
  it("the user's choice for the name, whatever the row's type (B38)", () => {
    const stack = { list: NV, count: LL, head: NV };
    role(listed({ stack }), 'struct item * list', NV, 'list turned off');
    role(listed({ stack }), 'int count', LL, 'count turned on');
    role(listed({ stack }), 'struct node * head', NV, 'head off in one function is off in every function');
    role(listed({ stack }), 'int * head', NV, 'by name only');
    role(listed({ stack }), 'struct item * last', LL, 'last was not chosen');
  });
  it('names of Object.prototype are ordinary names', () => {
    for (const name of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) {
      role(listed(), `int * ${name}`, LL, `${show(name)} was never chosen: a pointer's default`);
      role(listed(), `int ${name}`, NV, `${show(name)} was never chosen: a non-pointer's default`);
    }
  });
});

describe('stackRoleChosen', () => {
  it('records the choice by name and moves changedAt', () => {
    play(listed(AT5), [
      [stackRole('struct item * list', NV), listed({ stack: { list: NV }, latest: 5, changedAt: 5 })],
      [stepArrived(8), listed({ stack: { list: NV }, latest: 8, changedAt: 5 })],
      [stackRole('int count', LL), listed({ stack: { list: NV, count: LL }, latest: 8, changedAt: 8 })],
    ], 'only what the user chose is kept, by variable name');
  });
  it('turning a choice back keeps it as an explicit choice, so it holds for the name everywhere', () => {
    const back = play(listed({ stack: { count: LL }, ...AT5 }), [
      [stackRole('int count', NV), listed({ stack: { count: NV }, latest: 5, changedAt: 5 })],
    ], 'count off after on');
    expectCall('stackRoleOf', stackRoleOf, [back, 'int * count'], NV, 'the client stores null for the name: a pointer named count is off too');
    expectNext(listed({ stack: { list: NV }, ...AT5 }), stackRole('struct item * list', LL), listed({ stack: { list: LL }, latest: 5, changedAt: 5 }), 'list back on');
  });
  it('choosing what the row already shows changes nothing, whatever its default', () => {
    expectSame(listed(AT5), stackRole('struct item * list', LL), 'a pointer is on by default');
    expectSame(listed(AT5), stackRole('int count', NV), 'a non-pointer is off by default');
    expectSame(listed({ stack: { count: LL }, ...AT5 }), stackRole('int count', LL), 'already on');
    expectSame(listed({ stack: { head: NV }, ...AT5 }), stackRole('struct node * head', NV), 'off by name in another call');
    expectSame(listed({ stack: { head: NV }, ...AT5 }), stackRole('int * head', NV), 'off by name in another function');
  });
  it('any name counts, also names of Object.prototype', () => {
    for (const name of ['constructor', '__proto__', 'toString']) {
      const next = transition(deepFreeze(listed(AT5)), deepFreeze(stackRole(`int * ${name}`, NV)));
      assert.equal(next.status, 'listed', `${name}: still listed`);
      assert.ok(Object.hasOwn(next.stack, name) && next.stack[name] === NV, `stackRoleChosen(int * ${name}, notVisualized) should record ${show(name)}: ${show(NV)} as an own key; got ${show(next.stack)}`);
      assert.equal(Object.keys(next.stack).length, 1, `only ${show(name)} was chosen; got keys ${show(Object.keys(next.stack))}`);
      assert.equal(next.changedAt, 5, `a real change moves changedAt to 5; got ${next.changedAt}`);
      assert.equal(stackRoleOf(next, `int * ${name}`), NV, `stackRoleOf should read the choice for ${show(name)} back`);
      expectSame(listed(AT5), stackRole(`int * ${name}`, LL), `${show(name)} is a pointer, on by default`);
    }
  });
  it('ignored before the first step: no rows are shown', () => {
    expectSame(FRESH_CONFIG, stackRole('int count', LL), 'the sections are empty');
  });
});

describe('the view: sections and tabs', () => {
  it('sectionToggled flips its own section, empty or listed', () => {
    expectNext(FRESH_CONFIG, toggled('types'), empty(view({ typesOpen: false })), 'a click closes Types');
    expectNext(empty(view({ typesOpen: false })), toggled('types'), empty(), 'and opens it again');
    expectNext(FRESH_CONFIG, toggled('stack'), empty(view({ stackOpen: false })), 'a click closes Stack Variable');
    expectNext(listed({ ...AT5, shownView: view({ tab: 'inspect' }) }), toggled('stack'), listed({ ...AT5, shownView: view({ tab: 'inspect', stackOpen: false }) }), 'only the view changes');
  });
  it('tabSelected changes the tab; the same tab changes nothing', () => {
    expectNext(FRESH_CONFIG, tabSelected('inspect'), empty(view({ tab: 'inspect' })), 'Inspect');
    expectNext(listed({ shownView: view({ tab: 'inspect', typesOpen: false }) }), tabSelected('configure'), listed({ shownView: view({ typesOpen: false }) }), 'back to Configure: the sections as they were');
    expectSame(FRESH_CONFIG, tabSelected('configure'), 'already Configure');
    expectSame(listed({ shownView: view({ tab: 'inspect' }) }), tabSelected('inspect'), 'already Inspect');
  });
  it('settings, stack choices and changedAt survive toggles and tabs (what is right; B30 gated)', () => {
    const settings = settingsWith({ 'struct item': listNode('double weight', 'struct item * prev'), 'struct pair': IMPOSSIBLE, 'struct node': NOT_VISUALIZED });
    const start = listed({ settings, stack: { list: NV, count: LL }, latest: 12, changedAt: 9 });
    const at = (shownView) => listed({ shownView, settings, stack: { list: NV, count: LL }, latest: 12, changedAt: 9 });
    play(start, [
      [toggled('types'), at(view({ typesOpen: false }))],
      [tabSelected('inspect'), at(view({ tab: 'inspect', typesOpen: false }))],
      [toggled('stack'), at(view({ tab: 'inspect', typesOpen: false, stackOpen: false }))],
      [tabSelected('configure'), at(view({ typesOpen: false, stackOpen: false }))],
      [toggled('types'), at(view({ stackOpen: false }))],
      [toggled('stack'), at(view())],
    ], 'the view changes nothing else');
  });
  it('compiled keeps the view', () => {
    const shownView = view({ tab: 'inspect', typesOpen: false, stackOpen: false });
    expectNext(listed({ shownView }), COMPILED, empty(shownView), 'Compile does not touch the tab or sections');
  });
});

describe('areTypesDefault', () => {
  const is = (watch, expected, why) => expectCall('areTypesDefault', areTypesDefault, [watch], expected, why);
  it('true when empty or every type has its default setting', () => {
    is(FRESH_CONFIG, true, 'empty');
    is(listed(), true, 'the defaults');
    is(listed({ stack: { list: NV } }), true, 'stack choices are not type settings');
    is(listed({ types: [], settings: {} }), true, 'no types');
    const changed = transition(deepFreeze(listed()), deepFreeze(fieldChosen('struct item', 'data', 'double weight')));
    is(transition(changed, deepFreeze(fieldChosen('struct item', 'data', 'int id'))), true, 'changed and changed back');
  });
  it('false when any type differs from its default', () => {
    is(listed({ settings: settingsWith({ 'struct item': NOT_VISUALIZED }) }), false, 'item off');
    is(listed({ settings: settingsWith({ 'struct item': listNode('int id', 'struct item * prev') }) }), false, 'item Next Node prev');
    is(listed({ settings: settingsWith({ 'struct node': listNode('struct node * next', 'struct node * next') }) }), false, 'node Node Data next');
    is(listed({ settings: settingsWith({ 'struct pair': IMPOSSIBLE }) }), false, 'pair impossible');
  });
});

describe('every state and event', () => {
  it('nothing but stepArrived and the view changes an empty watch', () => {
    const events = [COMPILED, typeRole('struct item', NV), typeRole('struct pair', LL), fieldChosen('struct item', 'data', 'double weight'), stackRole('struct item * list', NV), stackRole('int count', LL)];
    for (const event of events) expectSame(FRESH_CONFIG, event, `${event.type} before the first step: the sections are empty`);
  });
  it('an unknown event type throws (exhaustive switch)', () => {
    for (const state of [FRESH_CONFIG, listed()]) {
      assert.throws(() => transition(state, { type: 'bogus' }), `transition(${state.status}, {type: 'bogus'}) should throw: assertNever`);
    }
  });
  it('DEFAULTS are what the first step of annotate.c gives', () => {
    expectCall('transition', transition, [FRESH_CONFIG, stepArrived(0, ANNOTATE_TYPES)], listed({ settings: DEFAULTS, latest: 0, changedAt: 0 }), 'item and node lists, pair off; changedAt 0 at first');
  });
});

describe('isFieldChanged', () => {
  const is = (watch, name, field, expected, why) => expectCall('isFieldChanged', isFieldChanged, [watch, name, field], expected, why);
  it('true only for a field that is not the first choice', () => {
    const prev = listed({ settings: settingsWith({ 'struct item': listNode('int id', 'struct item * prev') }) });
    is(prev, 'struct item', 'next', true, 'prev is the second choice');
    is(prev, 'struct item', 'data', false, 'id is the first choice');
    is(prev, 'struct node', 'next', false, 'another type');
    is(listed({ settings: settingsWith({ 'struct item': listNode('double weight', 'struct item * next') }) }), 'struct item', 'data', true, 'weight is the second choice');
  });
  it('false without a list to have fields', () => {
    is(FRESH_CONFIG, 'struct item', 'data', false, 'nothing listed yet');
    is(listed({ settings: settingsWith({ 'struct item': NOT_VISUALIZED }) }), 'struct item', 'data', false, 'not a list now');
    is(listed({ settings: settingsWith({ 'struct pair': IMPOSSIBLE }) }), 'struct pair', 'next', false, 'cannot be a list');
    is(listed(), 'constructor', 'data', false, 'an unknown name');
  });
});
