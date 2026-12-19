import type { HashSlot } from '@/Services/crumbs/crumbs';
import { graphShare } from '@/visualiser-src/graph-visualiser/util/shareEncoding';
import {
  decodeHashTableShare,
  encodeHashTableSlots,
  HASH_TABLE_CAPACITY,
  isValidLinearProbingSlots,
} from '@/visualiser-src/hash-table-visualiser/util/shareEncoding';
import { readHeapState } from '@/visualiser-src/heap-visualiser/util/heapState';
import {
  decodeHeapShare,
  encodeHeapShare,
} from '@/visualiser-src/heap-visualiser/util/shareEncoding';

export type TopicSlug =
  | 'linked-lists'
  | 'binary-search-trees'
  | 'avl-trees'
  | 'sorting-algorithms'
  | 'hash-tables'
  | 'heaps'
  | 'graphs';

export interface Topic {
  slug: TopicSlug;
  title: string;
  name: string;
  /** Lower-case noun for running text, e.g. "Add to the array". */
  noun: string;
  description: string;
  /** The label for each of the engine's commands. */
  operations: Record<string, string>;
  /** Whether the topic runs its operations in the crumbs wasm, which must load before drawing. */
  requiresWasm?: boolean;
  /** How a share link writes and reads the structure, when not as two-digit values. */
  share?: TopicShareCodec;
  /** Versions of the structure that the header's picker switches between. */
  variants?: TopicVariants;
}

/** One version of a structure: its name in the picker, and the command that switches to it. */
export interface TopicVariant {
  value: string;
  label: string;
  command: string;
}

export interface TopicVariants {
  /** The picker's accessible name. */
  label: string;
  options: TopicVariant[];
  /** The option the structure is in, from its `snapshotState`, or undefined when it can't tell. */
  current(state: unknown): string | undefined;
}

/** What a link starts the structure on: values to load, or a whole state to restore. */
export type SharedInitial = number[] | { state: unknown };

/** A topic's own share-link segment: `encode` returns undefined for a state it can't write. */
interface TopicShareCodec {
  encode(state: unknown): string | undefined;
  decode(segment: string | undefined): SharedInitial | undefined;
}

const SLOT_KINDS = ['empty', 'tombstone', 'occupied'];

const isHashSlots = (state: unknown): state is HashSlot[] =>
  Array.isArray(state) &&
  state.length === HASH_TABLE_CAPACITY &&
  state.every(
    (slot: unknown) =>
      typeof slot === 'object' &&
      slot !== null &&
      SLOT_KINDS.includes((slot as { kind?: unknown }).kind as string)
  );

const hashTableShare: TopicShareCodec = {
  encode: (state) => (isHashSlots(state) ? encodeHashTableSlots(state) : undefined),
  decode: (segment) => {
    const share = decodeHashTableShare(segment);
    if (!share) return undefined;
    if (share.kind === 'slots') {
      return isValidLinearProbingSlots(share.slots) ? { state: share.slots } : undefined;
    }
    return share.keys;
  },
};

const heapShare: TopicShareCodec = {
  encode: (state) => {
    const heap = readHeapState(state);
    return heap && encodeHeapShare(heap);
  },
  decode: (segment) => {
    const share = decodeHeapShare(segment);
    return share && { state: share };
  },
};

const heapOrders: TopicVariants = {
  label: 'Heap order',
  options: [
    { value: 'max', label: 'Max-heap', command: 'switchToMax' },
    { value: 'min', label: 'Min-heap', command: 'switchToMin' },
  ],
  current: (state) => readHeapState(state)?.order,
};

export const topics: Topic[] = [
  {
    slug: 'linked-lists',
    title: 'Linked Lists',
    name: 'Linked list',
    noun: 'linked list',
    description:
      'A chain of nodes where each one points to the next. Every insert, search and delete starts at the head and follows the pointers one node at a time.',
    operations: {
      append: 'Append',
      prepend: 'Prepend',
      insert: 'Insert at index',
      search: 'Search',
      delete: 'Delete at index',
    },
  },
  {
    slug: 'binary-search-trees',
    title: 'Binary Search Trees',
    name: 'Binary search tree',
    noun: 'binary search tree',
    description:
      'Each node keeps smaller values on its left and larger values on its right, so finding a value means following a single path down from the root.',
    operations: {
      insert: 'Insert',
      delete: 'Delete',
      rotateLeft: 'Rotate left',
      rotateRight: 'Rotate right',
      inorderTraversal: 'In-order',
      preorderTraversal: 'Pre-order',
      postorderTraversal: 'Post-order',
    },
  },
  {
    slug: 'avl-trees',
    title: 'AVL Trees',
    name: 'AVL tree',
    noun: 'AVL tree',
    description:
      'A binary search tree that rotates its nodes after every insert and delete, keeping the two sides of every node within one level of each other.',
    operations: {
      insert: 'Insert',
      delete: 'Delete',
      inorderTraversal: 'In-order',
      preorderTraversal: 'Pre-order',
      postorderTraversal: 'Post-order',
    },
  },
  {
    slug: 'sorting-algorithms',
    title: 'Sorting Algorithms',
    name: 'Sorting',
    noun: 'array',
    description:
      'Bubble, insertion, selection, merge and quick sort, each run on the same array so you can compare how they move the values into order.',
    operations: {
      append: 'Add values',
      delete: 'Remove values',
      bubble: 'Bubble sort',
      insertion: 'Insertion sort',
      selection: 'Selection sort',
      merge: 'Merge sort',
      quick: 'Quick sort',
    },
  },
  {
    slug: 'hash-tables',
    title: 'Hash Tables',
    name: 'Hash table',
    noun: 'hash table',
    description:
      'Eleven buckets where each key goes to bucket key % 11, probing to the next bucket past collisions and leaving a DEL tombstone behind when a key is deleted.',
    requiresWasm: true,
    share: hashTableShare,
    operations: {
      insert: 'Insert',
      search: 'Search',
      delete: 'Delete',
    },
  },
  {
    slug: 'heaps',
    title: 'Heaps',
    name: 'Heap',
    noun: 'heap',
    description:
      'A complete binary tree kept in an array, where each parent beats its children: larger in a max-heap, smaller in a min-heap. Insert sifts a key up from the end, and pop sifts the last key down from the root.',
    requiresWasm: true,
    share: heapShare,
    variants: heapOrders,
    operations: {
      insert: 'Insert',
      pop: 'Pop',
      switchToMin: 'Switch to min-heap',
      switchToMax: 'Switch to max-heap',
    },
  },
  {
    slug: 'graphs',
    title: 'Graphs',
    name: 'Graphs',
    noun: 'graph',
    description:
      'Connect pairs of vertices with undirected edges. Add an edge to close a cycle, or remove a vertex and watch its connections disappear.',
    share: graphShare,
    operations: {
      insert: 'Insert vertex',
      delete: 'Delete vertex',
      addEdge: 'Add edge',
      deleteEdge: 'Delete edge',
    },
  },
];

export interface Destination {
  key: string;
  name: string;
  description: string;
  path: string;
  heading?: string;
  action?: string;
}

export const debuggerDestination: Destination = {
  key: 'debugger',
  name: 'Debugger',
  description:
    'Run your own C code line by line and watch the linked lists and trees it builds get drawn as they change.',
  path: '/debugger',
};

/** Old links can have capitals in the topic, so it is matched case-insensitively. */
export const findTopic = (slug: string | undefined): Topic | undefined =>
  topics.find((topic) => topic.slug === slug?.toLowerCase());

export const operationLabel = (topic: Topic, command: string): string =>
  topic.operations[command] ?? command;

export const argLabel = (arg: string): string => {
  if (arg === 'values') return 'Values';
  if (arg === 'index') return 'Index';
  return 'Value';
};

export const randomValue = (): number => Math.floor(Math.random() * 100);

const EMPTY_DATA = 'empty';

/**
 * A link that reopens the structure as it stands: in the topic's own share format when it has one,
 * otherwise the values at two digits each, as `parseSharedData` reads them.
 */
export const shareLink = (slug: TopicSlug, state: unknown, origin: string): string => {
  const own = findTopic(slug)?.share?.encode(state);
  if (own !== undefined) return `${origin}/visualiser/${slug}/${own}`;
  const data = state as number[];
  const encoded =
    data.length > 0 ? data.map((value) => String(value).padStart(2, '0')).join('') : EMPTY_DATA;
  return `${origin}/visualiser/${slug}/${encoded}`;
};

/** The values in a link's data segment: `[]` for an empty structure, undefined to start with random values. */
export const parseSharedData = (segment: string | undefined): number[] | undefined => {
  if (segment === EMPTY_DATA) return [];
  const data = (segment?.match(/.{2}/g) ?? [])
    .map((chunk) => parseInt(chunk, 10))
    .filter(Number.isFinite);
  return data.length > 0 ? data : undefined;
};

/** The start a link's data segment asks for, or undefined to start with random values. */
export const parseSharedInitial = (
  slug: TopicSlug,
  segment: string | undefined
): SharedInitial | undefined => {
  const codec = findTopic(slug)?.share;
  return codec ? codec.decode(segment) : parseSharedData(segment);
};
