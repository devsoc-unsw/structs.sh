import { afterEach, describe, expect, it, vi } from 'vitest';
import { DataStructureType, UserAnnotation } from '../../../Types/annotationType';
import { Addr, ProgramState } from '../../../Types/programState';
import { LinkedListParser } from './linkedListParser';
import gdbState from './fixtures/gdb-linked-list-state.json';
import reverseLine24 from './fixtures/wasm-delete-reverse-line24.json';
import deleteFirstLine18 from './fixtures/wasm-delete-first-line18.json';
import freedNextLine24 from './fixtures/wasm-freed-next-line24.json';
import freedNextLine27 from './fixtures/wasm-freed-next-line27.json';

// Recorded from the GDB debugger, stopped at line 20 of
// e2e/programs/linked_list.c, after the list 1 -> 2 -> 3 has been built.
//
// The file is kept exactly as the old GDB server sent it: snake_case keys
// (frame_info, stack_data, heap_data), heap fields as { kind, value, addr: null },
// and no source text for the line. fromGdbState translates it to ProgramState,
// with the same contents under the new names, so the parser is checked on what
// GDB really showed.
type GdbField = { kind: string; value: string | number; addr: null };
type GdbState = {
  frame_info: { file: string; function: string; line_num: number };
  stack_data: ProgramState['variables'];
  heap_data: Record<string, { addr: string; typeName: string; value: Record<string, GdbField> }>;
};

const fromGdbState = ({ frame_info, stack_data, heap_data }: GdbState): ProgramState => ({
  location: {
    fileName: frame_info.file,
    lineText: '',
    lineNumber: frame_info.line_num,
    function: frame_info.function,
  },
  variables: stack_data,
  heap: Object.fromEntries(
    Object.entries(heap_data).map(([address, entry]) => [
      address,
      {
        ...entry,
        value: Object.fromEntries(
          Object.entries(entry.value).map(([name, { kind, value }]) => [
            name,
            { typeName: kind, value },
          ])
        ),
      },
    ])
  ),
});

const state = fromGdbState(gdbState as GdbState);

const annotation: UserAnnotation = {
  typeAnnotation: {
    'struct node': {
      typeName: 'struct node',
      type: DataStructureType.LinkedList,
      value: { typeName: 'int', name: 'value' },
      next: { typeName: 'struct node *', name: 'next' },
    },
  },
  stackAnnotation: {
    list: { typeName: 'struct node *' },
  },
};

type Drawing = NonNullable<ReturnType<LinkedListParser['parseState']>>;

/** The graph parseState drew, failing with `where` in the message if it drew nothing. */
const drawing = (graph: Drawing | undefined, where: string): Drawing => {
  if (graph === undefined)
    throw new Error(`${where}: parseState returned undefined instead of a drawing`);
  return graph;
};

describe('LinkedListParser', () => {
  const where = 'linked_list.c line 20 (GDB recording, list 1 -> 2 -> 3, list annotated)';
  const graph = drawing(new LinkedListParser().parseState(state, annotation), where);
  const nodeAt = (label: string) => graph.nodes.find((node) => node.label === label)!;

  it('draws one node per list element', () => {
    expect(
      graph.nodes.map((node) => node.label).sort(),
      `${where}: labels of the nodes drawn`
    ).toEqual(['1', '2', '3']);
  });

  it('links each node to the next one', () => {
    const links = graph.edges.map(
      (edge) =>
        `${graph.cacheEntity[edge.fromNodeUid].label} -> ${graph.cacheEntity[edge.toNodeUid].label}`
    );
    expect(links.sort(), `${where}: edges drawn`).toEqual(['1 -> 2', '2 -> 3']);
  });

  it('places the nodes left to right in list order', () => {
    expect(nodeAt('1').x, `${where}: x of node 1, left of node 2 at ${nodeAt('2').x}`).toBeLessThan(
      nodeAt('2').x
    );
    expect(nodeAt('2').x, `${where}: x of node 2, left of node 3 at ${nodeAt('3').x}`).toBeLessThan(
      nodeAt('3').x
    );
  });

  it('points the annotated stack variable at the head of the list', () => {
    const pointers = graph.pointers.map((pointer) => {
      const node = graph.nodes.find((candidate) => candidate.uid === pointer.attachedUid);
      return `${pointer.label} -> ${node ? `node ${node.label}` : `no drawn node (${pointer.attachedUid})`}`;
    });
    const drawn = `pointers drawn: [${pointers.join(', ')}]`;
    expect(graph.pointers.length, `${where}: pointers drawn (${drawn})`).toBe(1);
    expect(graph.pointers[0].label, `${where}: label of the one pointer (${drawn})`).toBe('list');
    expect(
      graph.pointers[0].attachedUid,
      `${where}: the uid list is attached to, which should be node 1's (${drawn})`
    ).toBe(nodeAt('1').uid);
  });
});

// Pointer variables that point at no drawn node: NULL, uninitialised, or at a
// node that was freed. The user saw the drawing go blank (or stay on the
// previous step's picture) at every such step, with "Cannot read properties of
// undefined (reading 'uid')" in the console.
//
// Both states were recorded from the wasm debugger (recordRun in
// Services/debugger/wasm/recording.ts, on e2e/programs/delete.c), converted
// to the ProgramState the page gets the way toProgramState() in
// Services/debugger/formatRecording.ts does, and checked against the source
// by hand. When ProgramState's fields were renamed (frame_info -> location,
// stack_data -> variables, heap_data -> heap, heap fields { kind, addr } ->
// { typeName }), the files were rewritten to the new names with the same
// values:
// - wasm-delete-reverse-line24.json: reverse(), first time round the loop,
//   stopped on line 24 before `next` is assigned. The list is 1 -> 2 -> 3.
//   head = 0x102a0 (node 1), prev = 0x0 (NULL, set on line 22), next =
//   0xaaaaaaaa (uninitialised: the wasm stack starts filled with 0xAA, which
//   is not a heap address).
// - wasm-delete-first-line18.json: delete_first(), stopped on line 18 after
//   free(head) on line 17. The heap holds nodes 2 and 1; head = 0x10280 still
//   points at the freed node 3, rest = 0x10290 (node 2).
describe('LinkedListParser with pointers that point at no drawn node', () => {
  const pointerAnnotation = (...names: string[]): UserAnnotation => ({
    typeAnnotation: annotation.typeAnnotation,
    stackAnnotation: Object.fromEntries(names.map((name) => [name, { typeName: 'struct node *' }])),
  });

  /** Parses, turning a throw into a message that says which program state it was. */
  const parse = (input: ProgramState, names: string[], where: string) => {
    try {
      return new LinkedListParser().parseState(input, pointerAnnotation(...names));
    } catch (error) {
      throw new Error(
        `${where}: LinkedListParser.parseState threw with stack pointers ${names.join(', ')} annotated: ${error}`
      );
    }
  };

  /** "node <value>" for a pointer's node, or what it is attached to if that is no node. */
  const describePointers = (graph: Drawing) =>
    graph.pointers.map((pointer) => {
      const node = graph.nodes.find((candidate) => candidate.uid === pointer.attachedUid);
      return `${pointer.label} -> ${node ? `node ${node.label}` : `no drawn node (${pointer.attachedUid})`}`;
    });

  describe('delete.c reverse() line 24: head -> node 1, prev = NULL (0x0), next uninitialised (0xaaaaaaaa)', () => {
    const where = 'delete.c reverse() line 24 (head -> node 1, prev = 0x0, next = 0xaaaaaaaa)';
    const input = reverseLine24 as unknown as ProgramState;

    it('draws every node on the heap', () => {
      const graph = drawing(parse(input, ['head', 'prev', 'next'], where), where);
      expect(
        graph.nodes.map((node) => node.label).sort(),
        `${where}: labels of the nodes drawn (the heap holds 1 -> 2 -> 3)`
      ).toEqual(['1', '2', '3']);
    });

    it('links the nodes as the heap does', () => {
      const graph = drawing(parse(input, ['head', 'prev', 'next'], where), where);
      const links = graph.edges.map(
        (edge) =>
          `${graph.cacheEntity[edge.fromNodeUid]?.label} -> ${graph.cacheEntity[edge.toNodeUid]?.label}`
      );
      expect(links.sort(), `${where}: edges drawn`).toEqual(['1 -> 2', '2 -> 3']);
    });

    it('labels only the pointer that points at a node', () => {
      const graph = drawing(parse(input, ['head', 'prev', 'next'], where), where);
      expect(
        describePointers(graph),
        `${where}: pointer labels drawn; prev (NULL) and next (uninitialised) point at no node, so only head is drawn`
      ).toEqual(['head -> node 1']);
    });
  });

  describe('delete.c delete_first() line 18: head -> freed node, rest -> node 2', () => {
    const where = 'delete.c delete_first() line 18 (head -> freed 0x10280, rest -> node 2)';
    const input = deleteFirstLine18 as unknown as ProgramState;

    it('draws the nodes still on the heap and labels only the pointer to one of them', () => {
      const graph = drawing(parse(input, ['head', 'rest'], where), where);
      expect(
        graph.nodes.map((node) => node.label).sort(),
        `${where}: labels of the nodes drawn (the heap holds 2 -> 1; node 3 was freed on line 17)`
      ).toEqual(['1', '2']);
      expect(
        describePointers(graph),
        `${where}: pointer labels drawn; head points at the freed node, so only rest is drawn`
      ).toEqual(['rest -> node 2']);
    });
  });
});

// Nodes whose next is neither NULL nor a node on the heap. The user saw the
// whole drawing stop changing until the pointer was set again, with "This list
// has no node with a NULL next, so it has no end" in the console.
//
// Recorded from the wasm debugger on e2e/programs/freed_next.c, in the same
// way as the two states above:
// - wasm-freed-next-line24.json: stopped on line 24. Line 22 freed node 2
//   (0x10290) while nodes 1 and 7 both pointed at it, and line 23 set the 7 to
//   8. Node 3, which node 2 pointed at, is still on the heap.
// - wasm-freed-next-line27.json: stopped on line 27, just after malloc on line
//   26 handed out node 2's memory again. Its fields still hold what the
//   allocator left there: value 65716, next 0x100b4, which is no node.
describe('LinkedListParser with nodes whose next is not on the heap', () => {
  afterEach(() => vi.restoreAllMocks());

  const draw = (input: unknown, names: string[], where: string) => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const stackAnnotation = Object.fromEntries(
      names.map((name) => [name, { typeName: 'struct node *' }])
    );
    const graph = new LinkedListParser().parseState(input as ProgramState, {
      typeAnnotation: annotation.typeAnnotation,
      stackAnnotation,
    });
    expect(errors.mock.calls.flat(), `${where}: errors logged while drawing`).toEqual([]);
    return drawing(graph, where);
  };
  const labelOf = (graph: Drawing, uid: string) =>
    graph.nodes.find((node) => node.uid === uid)?.label ?? `no drawn node (${uid})`;
  const labels = (graph: Drawing) => graph.nodes.map((node) => node.label).sort();
  const links = (graph: Drawing) =>
    graph.edges.map((e) => `${labelOf(graph, e.fromNodeUid)} -> ${labelOf(graph, e.toNodeUid)}`);
  const pointers = (graph: Drawing) =>
    graph.pointers.map((p) => `${p.label} -> ${labelOf(graph, p.attachedUid)}`).sort();
  /** Pairs of nodes drawn less than a node's width (100) apart. */
  const overlapping = (graph: Drawing) =>
    graph.nodes.flatMap((a, i) =>
      graph.nodes
        .slice(i + 1)
        .filter((b) => Math.hypot(a.x - b.x, a.y - b.y) < 100)
        .map((b) => `${a.label} at (${a.x}, ${a.y}) and ${b.label} at (${b.x}, ${b.y})`)
    );

  it('draws every live node when two of them still point at a freed one', () => {
    const where = 'freed_next.c line 24 (nodes 1 and 8 -> freed node 2, node 3 alone)';
    const graph = draw(freedNextLine24, ['list', 'gone', 'other', 'rest'], where);
    expect(labels(graph), `${where}: labels of the nodes drawn`).toEqual(['1', '3', '8']);
    expect(links(graph), `${where}: edges drawn; none, as freed node 2 is not drawn`).toEqual([]);
    expect(pointers(graph), `${where}: pointer labels; gone points at the freed node`).toEqual([
      'list -> 1',
      'other -> 8',
      'rest -> 3',
    ]);
    expect(overlapping(graph), `${where}: nodes drawn on top of each other`).toEqual([]);
  });

  it('draws a node malloc made from freed memory before its next is set', () => {
    const where = 'freed_next.c line 27 (1 -> 3, node 8, new node with leftover next 0x100b4)';
    const graph = draw(freedNextLine27, ['list', 'gone', 'other', 'rest', 'again'], where);
    expect(labels(graph), `${where}: labels of the nodes drawn`).toEqual(['1', '3', '65716', '8']);
    expect(links(graph), `${where}: edges drawn`).toEqual(['1 -> 3']);
    expect(
      pointers(graph),
      `${where}: pointer labels; gone still holds the address malloc handed out again`
    ).toEqual(['gone, again -> 65716', 'list -> 1', 'other -> 8', 'rest -> 3']);
    expect(overlapping(graph), `${where}: nodes drawn on top of each other`).toEqual([]);
  });

  it('draws a list whose last node points back to the first', () => {
    const where = 'linked_list.c line 20 with node 3 pointing back to node 1';
    const circular = structuredClone(state);
    const uidOfValue = (value: string) =>
      Object.keys(circular.heap).find((uid) => {
        const { value: fields } = circular.heap[uid as Addr] as { value: Record<string, any> };
        return String(fields.value.value) === value;
      }) as Addr;
    const last = circular.heap[uidOfValue('3')] as { value: Record<string, any> };
    last.value.next.value = uidOfValue('1');
    const graph = draw(circular, ['list'], where);
    expect(labels(graph), `${where}: labels of the nodes drawn`).toEqual(['1', '2', '3']);
    expect(links(graph).sort(), `${where}: edges drawn`).toEqual(['1 -> 2', '2 -> 3', '3 -> 1']);
    expect(pointers(graph), `${where}: pointer labels`).toEqual(['list -> 1']);
  });
});
