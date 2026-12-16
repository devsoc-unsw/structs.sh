import type { HashRunResult, HashTableRequest } from './hashTableTypes';
import type { HeapRequest, HeapRunResult } from './heapTypes';

export type { HashOp, HashRunResult, HashSlot, HashStep, HashTableRequest } from './hashTableTypes';
export type { HeapOp, HeapOrder, HeapRequest, HeapRunResult, HeapStep } from './heapTypes';

const CRUMBS_URL = new URL('./generated/crumbs.wasm', import.meta.url);

export type CrumbInstance = { template: string; values: number[]; fixed: number[] };

/** What the crumbs wasm exports: see game-server/crumbs/src/ffi.rs. */
type CrumbsExports = {
  memory: WebAssembly.Memory;
  alloc: (length: number) => number;
  score: (pointer: number, length: number) => number;
  step_log: (pointer: number, length: number) => number;
  result_ptr: () => number;
  result_len: () => number;
  free_result: () => void;
};

const readBytes = async (url: URL) => {
  if (url.protocol === 'file:') {
    const { readFile } = await import('node:fs/promises');
    return new Uint8Array(await readFile(url));
  }
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
  return new Uint8Array(await response.arrayBuffer());
};

type LoaderState =
  | { status: 'unloaded' }
  | { status: 'loading'; promise: Promise<CrumbsExports> }
  | { status: 'loaded'; exports: CrumbsExports };

let loader: LoaderState = { status: 'unloaded' };

/** Loads the crumbs wasm once (client/src/Services/crumbs/generated/crumbs.wasm, built by `pnpm run crumbs` from the repo root). A failed load can be tried again. */
export const loadCrumbs = (): Promise<unknown> => {
  if (loader.status === 'loaded') return Promise.resolve(loader.exports);
  if (loader.status === 'loading') return loader.promise;
  const promise = readBytes(CRUMBS_URL)
    .then((bytes) => WebAssembly.instantiate(bytes, {}))
    .then(({ instance }) => {
      const exports = instance.exports as unknown as CrumbsExports;
      loader = { status: 'loaded', exports };
      return exports;
    })
    .catch((error) => {
      loader = { status: 'unloaded' };
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(
        `The crumbs could not be loaded (run "pnpm run crumbs" to build them): ${reason}`
      );
    });
  loader = { status: 'loading', promise };
  return promise;
};

/** Whether `loadCrumbs()` has resolved, so the wasm build can be called synchronously. */
export const isCrumbsLoaded = (): boolean => loader.status === 'loaded';

const callWasm = (crumbs: CrumbsExports, entry: 'score' | 'step_log', body: object): unknown => {
  const request = new TextEncoder().encode(JSON.stringify(body));
  const pointer = crumbs.alloc(request.length);
  new Uint8Array(crumbs.memory.buffer, pointer, request.length).set(request);
  const status = crumbs[entry](pointer, request.length);
  // Read after the call: the wasm's memory may have grown.
  const reply = new TextDecoder().decode(
    new Uint8Array(crumbs.memory.buffer, crumbs.result_ptr(), crumbs.result_len())
  );
  crumbs.free_result();
  if (status !== 0) throw new Error(reply);
  return JSON.parse(reply);
};

const requestReply = async (request: object): Promise<unknown> => {
  const crumbs = (await loadCrumbs()) as CrumbsExports;
  return callWasm(crumbs, 'score', request);
};

const loadedExports = (): CrumbsExports => {
  if (loader.status !== 'loaded') {
    throw new Error('Crumbs wasm is not loaded yet; await loadCrumbs() first.');
  }
  return loader.exports;
};

/** Runs `request.op` on the linear-probing hash table in the wasm build and returns the table and step log. Throws if `loadCrumbs()` has not resolved yet. */
export const runHashTableStepLog = (request: HashTableRequest): HashRunResult => {
  const crumbs = loadedExports();
  const { capacity, slots, op } = request;
  return callWasm(crumbs, 'step_log', {
    algorithm: 'hash-table-linear',
    capacity,
    slots,
    op,
  }) as HashRunResult;
};

/** Runs `request.op` on the binary heap in the wasm build and returns the heap and step log. Throws if `loadCrumbs()` has not resolved yet. */
export const runHeapStepLog = (request: HeapRequest): HeapRunResult => {
  const crumbs = loadedExports();
  const { order, capacity, items, op } = request;
  return callWasm(crumbs, 'step_log', {
    algorithm: 'binary-heap',
    order,
    capacity,
    items,
    op,
  }) as HeapRunResult;
};

const MULTI_OUTCOME_TEMPLATES = new Set([
  'bubble-exact-passes',
  'insertion-beats-merge',
  'avl-most-rotations',
  'bst-forced-order',
  'upset-bst-beats-avl',
  'linked-list-index-drift',
]);

/** The score of playing `arrangement` (the whole array, in slot order) on a numeric-score `crumb`, computed by the Rust code in the wasm build. */
export const scoreCrumb = async (crumb: CrumbInstance, arrangement: number[]): Promise<number> => {
  const { template, values, fixed } = crumb;
  if (MULTI_OUTCOME_TEMPLATES.has(template)) {
    throw new Error(`Use evaluateCrumb for "${template}".`);
  }
  const reply = (await requestReply({ template, values, fixed, arrangement })) as {
    score?: unknown;
  };
  if (typeof reply.score !== 'number') {
    throw new Error(`Template "${template}" did not return a numeric score; use evaluateCrumb.`);
  }
  return reply.score;
};

/** One step of an index drift try, as the wasm build reads it. */
export type ListOperation =
  | { kind: 'insert'; value: number; index: number }
  | { kind: 'delete'; index: number };

export type ArrayEvalCrumbInstance =
  | { template: 'quicksort-most-comparisons'; values: number[]; fixed: number[] }
  | { template: 'bubble-exact-passes'; values: number[]; fixed: number[]; targetPasses: number }
  | { template: 'insertion-beats-merge'; values: number[]; fixed: number[] }
  | { template: 'avl-most-rotations'; values: number[]; fixed: number[] }
  | { template: 'bst-forced-order'; values: number[]; targetTree: number[] }
  | { template: 'upset-bst-beats-avl'; values: number[]; fixed: number[] };

export type ListEvalCrumbInstance = {
  template: 'linked-list-index-drift';
  start: number[];
  target: number[];
};

export type EvalCrumbInstance = ArrayEvalCrumbInstance | ListEvalCrumbInstance;

type Outcome<Counts> = ({ solved: true; score: number } | { solved: false; score: null }) & Counts;

type ArrayCrumbEvaluation =
  | { template: 'quicksort-most-comparisons'; solved: true; score: number }
  | ({ template: 'bubble-exact-passes' } & Outcome<{ passes: number; swaps: number }>)
  | ({ template: 'insertion-beats-merge' } & Outcome<{
      insertionComparisons: number;
      mergeComparisons: number;
      inversions: number;
    }>)
  | { template: 'avl-most-rotations'; solved: true; score: number; rotations: number }
  | ({ template: 'bst-forced-order' } & Outcome<{ longestIncreasingRun: number }>)
  | ({ template: 'upset-bst-beats-avl' } & Outcome<{
      bstNodesPassed: number;
      avlNodesPassed: number;
      margin: number;
    }>);

type IndexDriftEvaluation = { template: 'linked-list-index-drift' } & Outcome<{
  operations: number;
  nodesWalked: number;
  cost: number;
}>;

export type CrumbEvaluation = ArrayCrumbEvaluation | IndexDriftEvaluation;

/** The exact fields the wasm build takes for `crumb`, dropping anything else the server response carried. */
const wireRequest = (crumb: EvalCrumbInstance, input: number[] | ListOperation[]): object => {
  switch (crumb.template) {
    case 'linked-list-index-drift': {
      const { template, start, target } = crumb;
      return { template, start, target, operations: input };
    }
    case 'bst-forced-order': {
      const { template, values, targetTree } = crumb;
      return { template, values, targetTree, arrangement: input };
    }
    case 'bubble-exact-passes': {
      const { template, values, fixed, targetPasses } = crumb;
      return { template, values, fixed, targetPasses, arrangement: input };
    }
    case 'quicksort-most-comparisons':
    case 'insertion-beats-merge':
    case 'avl-most-rotations':
    case 'upset-bst-beats-avl':
    default: {
      const { template, values, fixed } = crumb;
      return { template, values, fixed, arrangement: input };
    }
  }
};

/** What playing `operations` (in order) on an index drift `crumb` did: whether it reached the target, its cost, and the counts behind it, from the wasm build. */
export async function evaluateCrumb(
  crumb: ListEvalCrumbInstance,
  operations: ListOperation[]
): Promise<IndexDriftEvaluation>;
/** What playing `arrangement` on `crumb` did: whether it solved the crumb, its score, and the counts behind it, from the wasm build. */
export async function evaluateCrumb(
  crumb: ArrayEvalCrumbInstance,
  arrangement: number[]
): Promise<ArrayCrumbEvaluation>;
export async function evaluateCrumb(
  crumb: EvalCrumbInstance,
  input: number[] | ListOperation[]
): Promise<CrumbEvaluation> {
  const reply = await requestReply(wireRequest(crumb, input));
  if (crumb.template === 'quicksort-most-comparisons') {
    const { score } = reply as { score: number };
    return { template: crumb.template, solved: true, score };
  }
  return { template: crumb.template, ...(reply as object) } as CrumbEvaluation;
}
