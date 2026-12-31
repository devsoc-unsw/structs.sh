// @vitest-environment jsdom
import '@/test/setup';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import type { TypeDeclaration } from '@/Services/debugger/wasm/debugSection';
import {
  InspectorTabs,
  chooseRole,
  newUser,
  openTab,
  roleOf,
  sectionHeader,
  showStep,
  withoutAnimations,
} from '@/test/configurePanel';
import {
  fire,
  openFile,
  renderWithFiles,
  resetDebuggerAroundEachTest,
  startSession,
} from '@/test/debuggerSession';
import VisualizerMain from '@/visualiser-debugger/Component/VisualizerMain';
import { useConfigSectionsStore } from '@/visualiser-debugger/Store/configSectionsStore';
import { useFrontendStateStore } from '@/visualiser-debugger/Store/frontendStateStore';
import type { Heap, ProgramState } from '@/visualiser-debugger/Types/programState';

resetDebuggerAroundEachTest();
withoutAnimations();

beforeEach(() => {
  useConfigSectionsStore.setState(useConfigSectionsStore.getInitialState(), true);
  HTMLElement.prototype.hasPointerCapture ??= () => false;
  HTMLElement.prototype.releasePointerCapture ??= () => {};
  HTMLElement.prototype.setPointerCapture ??= () => {};
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});
afterEach(() => vi.restoreAllMocks());

const decl = (typeName: string, fields: [string, string][]): TypeDeclaration => ({
  typeName,
  fields: fields.map(([name, fieldType]) => ({ name, typeName: fieldType })),
});

const ANNOTATE_TYPES: TypeDeclaration[] = [
  decl('struct item', [
    ['id', 'int'],
    ['weight', 'double'],
    ['next', 'struct item *'],
    ['prev', 'struct item *'],
  ]),
  decl('struct pair', [
    ['a', 'int'],
    ['b', 'int'],
  ]),
  decl('struct node', [
    ['value', 'int'],
    ['next', 'struct node *'],
  ]),
];

const item = (addr: `0x${string}`, id: number, next: `0x${string}`, prev: `0x${string}`) => ({
  addr,
  typeName: 'struct item',
  value: {
    id: { typeName: 'int', value: id },
    weight: { typeName: 'double', value: id + 0.5 },
    next: { typeName: 'struct item *', value: next },
    prev: { typeName: 'struct item *', value: prev },
  },
});

const SOLO_HEAP: Heap = {
  '0x200': {
    addr: '0x200',
    typeName: 'struct node',
    value: {
      value: { typeName: 'int', value: 4 },
      next: { typeName: 'struct node *', value: '0x0' },
    },
  },
};
const SETTLED_HEAP: Heap = {
  '0x102d0': item('0x102d0', 10, '0x102b0', '0x0'),
  '0x102b0': item('0x102b0', 20, '0x10290', '0x102d0'),
  '0x10290': item('0x10290', 30, '0x0', '0x102b0'),
  ...SOLO_HEAP,
};
const SETTLED_VARS: ProgramState['variables'] = {
  list: { addr: '0x100', typeName: 'struct item *', value: '0x102d0' },
  last: { addr: '0x104', typeName: 'struct item *', value: '0x10290' },
  solo: { addr: '0x10c', typeName: 'struct node *', value: '0x200' },
};
const stepAt = (lineNumber: number, variables: ProgramState['variables'], heap: Heap) =>
  ({
    location: { fileName: 'annotate.c', lineText: '', lineNumber, function: 'main' },
    variables,
    heap,
  }) satisfies ProgramState;

const SOLO_LATER_HEAP: Heap = {
  '0x200': {
    addr: '0x200',
    typeName: 'struct node',
    value: {
      value: { typeName: 'int', value: 9 },
      next: { typeName: 'struct node *', value: '0x0' },
    },
  },
};
const LATER_HEAP: Heap = {
  '0x102d0': item('0x102d0', 10, '0x102b0', '0x0'),
  '0x102b0': item('0x102b0', 20, '0x10290', '0x102d0'),
  '0x10290': item('0x10290', 30, '0x0', '0x102b0'),
  ...SOLO_LATER_HEAP,
};
const STEP_EARLY = stepAt(35, { solo: SETTLED_VARS.solo }, SOLO_HEAP);
const STEP_SETTLED = stepAt(37, SETTLED_VARS, SETTLED_HEAP);
const STEP_LATER = stepAt(39, SETTLED_VARS, LATER_HEAP);
const NEXT_EDGES = ['0x102b0->0x10290', '0x102d0->0x102b0'];
const PREV_EDGES = ['0x10290->0x102b0', '0x102b0->0x102d0'];
const DEFAULT_DRAWING = { nodes: ['10', '20', '30', '4'], edges: NEXT_EDGES };
const DEFAULT_LATER_DRAWING = { nodes: ['10', '20', '30', '9'], edges: NEXT_EDGES };
const WEIGHT_PREV_DRAWING = { nodes: ['10.5', '20.5', '30.5', '4'], edges: PREV_EDGES };
const WEIGHT_PREV_LATER_DRAWING = { nodes: ['10.5', '20.5', '30.5', '9'], edges: PREV_EDGES };
const ONLY_NODE_DRAWING = { nodes: ['4'], edges: [] };
const ONLY_NODE_LATER_DRAWING = { nodes: ['9'], edges: [] };
const EMPTY_DRAWING = { nodes: [], edges: [] };

const renderDebugger = () => {
  renderWithFiles(
    { 'annotate.c': 'int main(void) {}' },
    <>
      <InspectorTabs />
      <VisualizerMain />
    </>
  );
  openFile('root/annotate.c');
  return newUser();
};

const emitProgram = (steps: ProgramState[]) => {
  startSession();
  fire((events) => ANNOTATE_TYPES.forEach((type) => events.typeDeclaration(type)));
  fire((events) => steps.forEach((step) => events.state(step)));
};

const rowOf = (label: string): HTMLElement => {
  const pre = Array.from(document.querySelectorAll('pre')).find(
    (el) => el.textContent?.trim() === label
  );
  if (!pre) throw new Error(`no \`${label}\` row found in Configure panel`);
  let row: HTMLElement = pre;
  while (row.parentElement?.querySelectorAll('pre').length === 1) row = row.parentElement;
  return row;
};

const fieldTrigger = (typeName: string, fieldLabel: 'Node Data' | 'Next Node') =>
  within(within(rowOf(typeName)).getByText(fieldLabel).parentElement!).getByRole('combobox');

const fieldOf = (typeName: string, fieldLabel: 'Node Data' | 'Next Node') =>
  fieldTrigger(typeName, fieldLabel).textContent?.trim() ?? '';

const chooseField = async (
  user: ReturnType<typeof newUser>,
  typeName: string,
  fieldLabel: 'Node Data' | 'Next Node',
  option: string
) => {
  await user.click(fieldTrigger(typeName, fieldLabel));
  await user.click(await screen.findByRole('option', { name: option }));
};

const svg = () => {
  const el = document.querySelector('.visualizer svg');
  if (!el) throw new Error('VisualizerMain rendered no <svg>');
  return el;
};

const drawing = () => ({
  nodes: Array.from(svg().querySelectorAll('circle'), (c) =>
    (c.parentElement?.querySelector('text')?.textContent ?? '').trim()
  ).sort(),
  edges: Array.from(svg().querySelectorAll('line[marker-end], path[marker-end]'))
    .map((el) => el.getAttribute('marker-end')?.match(/^url\(#arrow-(0x[^-]+)-(0x[^)]+)\)$/))
    .filter((m): m is RegExpMatchArray => m !== null)
    .map((m) => `${m[1]}->${m[2]}`)
    .sort(),
});

const drawnPointers = () =>
  Array.from(svg().querySelectorAll('g'))
    .filter((g) => !g.querySelector('circle') && g.querySelector('text'))
    .flatMap((g) =>
      Array.from(g.querySelectorAll('text'), (t) => (t.textContent ?? '').replace(/,$/, '').trim())
    )
    .sort();

const typeSettings = () => ({
  item: {
    role: roleOf('struct item'),
    data: fieldOf('struct item', 'Node Data'),
    next: fieldOf('struct item', 'Next Node'),
  },
  node:
    roleOf('struct node') === 'Linked List Node'
      ? {
          role: roleOf('struct node'),
          data: fieldOf('struct node', 'Node Data'),
          next: fieldOf('struct node', 'Next Node'),
        }
      : { role: roleOf('struct node') },
  pair: {
    role: roleOf('struct pair'),
    hasError: /No possible linked list annotation/i.test(rowOf('struct pair').textContent ?? ''),
  },
});

describe('B29: setting a type to Not Visualized removes it from the drawing', () => {
  test('changing struct item to Not Visualized removes its nodes and edges while keeping struct node', async () => {
    const user = renderDebugger();
    emitProgram([STEP_SETTLED]);
    showStep(0);
    await waitFor(() => expect(drawing(), 'settled step initially').toEqual(DEFAULT_DRAWING));

    await chooseRole(user, 'struct item', 'Not Visualized');
    await waitFor(() => {
      expect(roleOf('struct item'), 'struct item set to Not Visualized: role').toBe(
        'Not Visualized'
      );
      expect(drawing(), 'struct item set to Not Visualized: drawing').toEqual(ONLY_NODE_DRAWING);
    });
  });

  test('re-selecting Linked List Node keeps custom fields, while Not Visualized then Linked List Node restores defaults', async () => {
    const user = renderDebugger();
    emitProgram([STEP_SETTLED]);
    showStep(0);
    await waitFor(() => expect(drawing(), 'initial drawing').toEqual(DEFAULT_DRAWING));

    await chooseField(user, 'struct item', 'Node Data', 'double weight');
    await chooseField(user, 'struct item', 'Next Node', 'struct item * prev');
    await waitFor(() =>
      expect(drawing(), 'struct item set to weight/prev').toEqual(WEIGHT_PREV_DRAWING)
    );

    await chooseRole(user, 'struct item', 'Linked List Node');
    expect(
      { data: fieldOf('struct item', 'Node Data'), next: fieldOf('struct item', 'Next Node') },
      're-selecting Linked List Node while already Linked List Node: fields kept'
    ).toEqual({ data: 'double weight', next: 'struct item * prev' });
    expect(drawing(), 're-selecting Linked List Node: drawing kept').toEqual(WEIGHT_PREV_DRAWING);

    await chooseRole(user, 'struct item', 'Not Visualized');
    await waitFor(() => expect(drawing(), 'switched to Not Visualized').toEqual(ONLY_NODE_DRAWING));

    await chooseRole(user, 'struct item', 'Linked List Node');
    await waitFor(() => {
      expect(
        { data: fieldOf('struct item', 'Node Data'), next: fieldOf('struct item', 'Next Node') },
        'switched back to Linked List Node: default fields restored'
      ).toEqual({ data: 'int id', next: 'struct item * next' });
      expect(drawing(), 'switched back to Linked List Node: default drawing').toEqual(
        DEFAULT_DRAWING
      );
    });
  });
});

describe('B30: type settings survive collapsing Types and visiting Inspect, and reset on Compile', () => {
  test('custom roles, fields, and error persist across collapse and tab switch, then reset on new Compile', async () => {
    const user = renderDebugger();
    emitProgram([STEP_SETTLED]);
    showStep(0);
    await waitFor(() => expect(drawing(), 'initial drawing').toEqual(DEFAULT_DRAWING));

    await chooseField(user, 'struct item', 'Node Data', 'double weight');
    await chooseField(user, 'struct item', 'Next Node', 'struct item * prev');
    await chooseRole(user, 'struct node', 'Not Visualized');
    await chooseRole(user, 'struct pair', 'Linked List Node');

    const customTypes = {
      item: { role: 'Linked List Node', data: 'double weight', next: 'struct item * prev' },
      node: { role: 'Not Visualized' },
      pair: { role: 'Linked List Node', hasError: true },
    };
    const customDrawing = { nodes: ['10.5', '20.5', '30.5'], edges: PREV_EDGES };

    await waitFor(() =>
      expect(typeSettings(), 'after applying custom settings').toEqual(customTypes)
    );

    await user.click(sectionHeader('Types'));
    await waitFor(() =>
      expect(sectionHeader('Types').getAttribute('aria-expanded'), 'Types collapsed').toBe('false')
    );
    await user.click(sectionHeader('Types'));
    await waitFor(() => {
      expect(typeSettings(), 'after collapsing and re-opening Types: settings').toEqual(
        customTypes
      );
      expect(drawing(), 'after collapsing and re-opening Types: drawing').toEqual(customDrawing);
    });

    await openTab(user, 'Inspect');
    await openTab(user, 'Configure');
    await waitFor(() => {
      expect(typeSettings(), 'after visiting Inspect and returning: settings').toEqual(customTypes);
      expect(drawing(), 'after visiting Inspect and returning: drawing').toEqual(customDrawing);
    });

    emitProgram([STEP_SETTLED]);
    showStep(0);
    await waitFor(() => {
      expect(typeSettings(), 'after new Compile: settings reset to defaults').toEqual({
        item: { role: 'Linked List Node', data: 'int id', next: 'struct item * next' },
        node: { role: 'Linked List Node', data: 'int value', next: 'struct node * next' },
        pair: { role: 'Not Visualized', hasError: false },
      });
      expect(drawing(), 'after new Compile: default drawing').toEqual(DEFAULT_DRAWING);
    });
  });
});

describe('B31: steps arriving while Types is closed or Inspect is open still draw', () => {
  test('draws immediately when Inspect tab is open before types and step arrive', async () => {
    const user = renderDebugger();
    await openTab(user, 'Inspect');
    expect(
      screen.queryByRole('button', { name: 'Types' }),
      'Inspect open before compile'
    ).toBeNull();

    emitProgram([STEP_SETTLED]);
    showStep(0);
    await waitFor(() =>
      expect(drawing(), 'Inspect stayed open while types/step arrived').toEqual(DEFAULT_DRAWING)
    );
  });

  test('draws immediately when Types section is collapsed before types and step arrive', async () => {
    const user = renderDebugger();
    await user.click(sectionHeader('Types'));
    await waitFor(() =>
      expect(sectionHeader('Types').getAttribute('aria-expanded'), 'Types collapsed').toBe('false')
    );

    emitProgram([STEP_SETTLED]);
    showStep(0);
    await waitFor(() =>
      expect(drawing(), 'Types stayed closed while types/step arrived').toEqual(DEFAULT_DRAWING)
    );
  });
});

describe('B32: changing a setting redraws any displayed step, not only the latest', () => {
  test('settings changed while on the latest step also apply when stepping back to an earlier step', async () => {
    const user = renderDebugger();
    emitProgram([STEP_EARLY, STEP_SETTLED, STEP_LATER]);
    showStep(2);
    await waitFor(() =>
      expect(drawing(), 'at latest step 2 initially').toEqual(DEFAULT_LATER_DRAWING)
    );

    await chooseField(user, 'struct item', 'Node Data', 'double weight');
    await chooseField(user, 'struct item', 'Next Node', 'struct item * prev');
    await chooseRole(user, 'struct item * list', 'Not Visualized');
    await waitFor(() => {
      expect(drawing(), 'at step 2 after edits').toEqual(WEIGHT_PREV_LATER_DRAWING);
      expect(drawnPointers(), 'at step 2 after hiding list').toEqual(['last', 'solo']);
    });

    showStep(1);
    await waitFor(() => {
      expect(drawing(), 'stepped back to earlier step 1').toEqual(WEIGHT_PREV_DRAWING);
      expect(drawnPointers(), 'stepped back to step 1: list pointer hidden').toEqual([
        'last',
        'solo',
      ]);
    });
  });

  test('changing a type setting while viewing an earlier step immediately redraws it and the latest step', async () => {
    const user = renderDebugger();
    emitProgram([STEP_EARLY, STEP_SETTLED, STEP_LATER]);
    showStep(1);
    await waitFor(() =>
      expect(drawing(), 'stepped back to step 1 initially').toEqual(DEFAULT_DRAWING)
    );

    const weightNext = { nodes: ['10.5', '20.5', '30.5', '4'], edges: NEXT_EDGES };
    const weightNextLater = { nodes: ['10.5', '20.5', '30.5', '9'], edges: NEXT_EDGES };
    await chooseField(user, 'struct item', 'Node Data', 'double weight');
    await waitFor(() => expect(drawing(), 'Node Data changed on step 1').toEqual(weightNext));
    showStep(2);
    await waitFor(() =>
      expect(drawing(), 'stepped forward to step 2 after Node Data edit').toEqual(weightNextLater)
    );

    showStep(1);
    await chooseRole(user, 'struct item', 'Not Visualized');
    await waitFor(() =>
      expect(drawing(), 'struct item hidden on step 1').toEqual(ONLY_NODE_DRAWING)
    );
    showStep(2);
    await waitFor(() =>
      expect(drawing(), 'stepped forward to step 2 after hiding struct item').toEqual(
        ONLY_NODE_LATER_DRAWING
      )
    );
  });

  test('draws no nodes while no step has arrived (currentIndex -1), then shows step 0 with edits made meanwhile', async () => {
    const user = renderDebugger();
    emitProgram([]);
    const index = () => useFrontendStateStore.getState().currentIndex;

    expect(index(), 'types arrived, 0 steps: currentIndex').toBe(-1);
    expect(drawing(), 'types arrived, 0 steps (currentIndex -1): drawing').toEqual(EMPTY_DRAWING);

    await chooseField(user, 'struct item', 'Node Data', 'double weight');
    expect(index(), '0 steps, Node Data edited: currentIndex stays').toBe(-1);
    expect(drawing(), '0 steps, Node Data edited (currentIndex -1): drawing').toEqual(
      EMPTY_DRAWING
    );

    fire((events) => [STEP_EARLY, STEP_SETTLED, STEP_LATER].forEach((step) => events.state(step)));
    expect(index(), '3 steps arrived after the edit at -1: currentIndex shows the first step').toBe(
      0
    );
    await waitFor(() =>
      expect(drawing(), '3 steps arrived: step 0 (only the solo node) is drawn').toEqual(
        ONLY_NODE_DRAWING
      )
    );

    showStep(1);
    await waitFor(() =>
      expect(drawing(), 'stepped to step 1: reflects the Node Data edit made at -1').toEqual({
        nodes: ['10.5', '20.5', '30.5', '4'],
        edges: NEXT_EDGES,
      })
    );
  });
});
