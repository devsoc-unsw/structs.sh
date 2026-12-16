import type { HeapOp, HeapOrder, HeapStep } from '@/Services/crumbs/crumbs';
import { insertCodeSnippet, popCodeSnippet, rebuildCodeSnippet } from './codeSnippets';

type OpKind = HeapOp['kind'];

export type LastComparison = 'none' | 'swapped' | 'stopped';

export const snippetFor = (kind: OpKind, order: HeapOrder): string => {
  switch (kind) {
    case 'insert':
      return insertCodeSnippet(order);
    case 'pop':
      return popCodeSnippet(order);
    case 'rebuild':
      return rebuildCodeSnippet(order);
    default:
      return kind satisfies never;
  }
};

/** What `lastComparison` becomes once `step` has run: an append starts a new key's sift-up. */
export const nextLastComparison = (previous: LastComparison, step: HeapStep): LastComparison => {
  if (step.kind === 'append') return 'none';
  if (step.kind === 'compareParent' || step.kind === 'compareChildren') {
    return step.swap ? 'swapped' : 'stopped';
  }
  return previous;
};

const lineNumberOf = (snippet: string, statement: string, find: 'first' | 'last'): number => {
  const lines = snippet.split('\n');
  const has = (line: string) => line.includes(statement);
  const index = find === 'first' ? lines.findIndex(has) : lines.findLastIndex(has);
  if (index === -1) throw new Error(`No line of this snippet contains "${statement}":\n${snippet}`);
  return index + 1;
};

const firstLineWith = (snippet: string, statement: string): number =>
  lineNumberOf(snippet, statement, 'first');

const lastLineWith = (snippet: string, statement: string): number =>
  lineNumberOf(snippet, statement, 'last');

const INSERT = insertCodeSnippet('max');
const POP = popCodeSnippet('max');
const REBUILD = rebuildCodeSnippet('max');

const siftUpEndLine = (snippet: string, lastComparison: LastComparison): number =>
  firstLineWith(snippet, lastComparison === 'stopped' ? 'break;' : 'while (i > 0)');

const neverSent = (kind: OpKind, step: HeapStep): Error =>
  new Error(`The engine never sends a ${step.kind} step for ${kind}`);

const insertLine = (step: HeapStep, lastComparison: LastComparison): number => {
  switch (step.kind) {
    case 'heapFull':
      return firstLineWith(INSERT, 'return;');
    case 'append':
      return firstLineWith(INSERT, 'h->a[i] = key;');
    case 'compareParent':
      return firstLineWith(INSERT, 'if (h->a[i]');
    case 'swap':
      return firstLineWith(INSERT, 'swap(&h->a[i]');
    case 'settled':
      return siftUpEndLine(INSERT, lastComparison);
    case 'empty':
    case 'takeRoot':
    case 'poppedLast':
    case 'moveLastToRoot':
    case 'compareChildren':
    case 'startRebuild':
    case 'reinserted':
    case 'rebuilt':
      throw neverSent('insert', step);
    default:
      return step satisfies never;
  }
};

const popLine = (step: HeapStep): number => {
  switch (step.kind) {
    case 'empty':
      return firstLineWith(POP, 'return -1;');
    case 'takeRoot':
      return firstLineWith(POP, 'int root = h->a[0];');
    case 'poppedLast':
      return firstLineWith(POP, 'return root;');
    case 'moveLastToRoot':
      return firstLineWith(POP, 'h->a[0] = h->a[h->size];');
    case 'compareChildren':
      return firstLineWith(POP, 'if (h->a[best]');
    case 'swap':
      return firstLineWith(POP, 'swap(&h->a[i]');
    case 'settled':
      return lastLineWith(POP, 'return root;');
    case 'heapFull':
    case 'append':
    case 'compareParent':
    case 'startRebuild':
    case 'reinserted':
    case 'rebuilt':
      throw neverSent('pop', step);
    default:
      return step satisfies never;
  }
};

const rebuildLine = (step: HeapStep, lastComparison: LastComparison): number => {
  switch (step.kind) {
    case 'startRebuild':
      return firstLineWith(REBUILD, 'h->size = 0;');
    case 'append':
      return firstLineWith(REBUILD, 'h->a[i] = old[k];');
    case 'compareParent':
      return firstLineWith(REBUILD, 'if (h->a[i]');
    case 'swap':
      return firstLineWith(REBUILD, 'swap(&h->a[i]');
    case 'reinserted':
      return siftUpEndLine(REBUILD, lastComparison);
    case 'rebuilt':
      return REBUILD.split('\n').length;
    case 'heapFull':
    case 'empty':
    case 'takeRoot':
    case 'poppedLast':
    case 'moveLastToRoot':
    case 'compareChildren':
    case 'settled':
      throw neverSent('rebuild', step);
    default:
      return step satisfies never;
  }
};

/**
 * The 1-indexed line of `snippetFor(kind, order)` that `step` runs, the same for either order.
 * `lastComparison` says whether the last comparison since the key was appended swapped.
 */
export const lineForStep = (
  kind: OpKind,
  step: HeapStep,
  lastComparison: LastComparison
): number => {
  switch (kind) {
    case 'insert':
      return insertLine(step, lastComparison);
    case 'pop':
      return popLine(step);
    case 'rebuild':
      return rebuildLine(step, lastComparison);
    default:
      return kind satisfies never;
  }
};
