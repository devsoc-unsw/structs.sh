import {
  evaluateCrumb,
  type ArrayEvalCrumbInstance,
  type EvalCrumbInstance,
  type ListEvalCrumbInstance,
  type CrumbEvaluation,
} from '@/Services/crumbs/crumbs';
import { CanvasTarget, namedCanvasTarget } from '@/visualiser-src/common/canvasTarget';
import type { TopicSlug } from '@/visualiser/topics';
import type { PlayInput, TryScore } from './playMachine';
import type { ArrayCrumb, IndexDriftCrumb, Crumb } from './crumb';

/** A running count one stage's animation keeps. */
export type CounterSource = {
  stage: 0 | 1;
  key:
    | 'comparisons'
    | 'passes'
    | 'swaps'
    | 'rotations'
    | 'nodesPassed'
    | 'operations'
    | 'nodesWalked'
    | 'cost';
};

export type ReadoutValue =
  | { kind: 'live'; source: CounterSource }
  | { kind: 'gap'; from: CounterSource; minus: CounterSource }
  | { kind: 'fixed'; value: number };

export type Readout = { key: string; label: string; value: ReadoutValue };

/** The scored readout shown large beside the goal, then the rest. */
export type Readouts = { primary: Readout; others: Readout[] };

/** `sort` draws the arrangement and sorts it; `tree-build` starts empty and inserts the arrangement in order; `list-ops` draws the start list and runs the player's operations on it. */
export type StageMode = 'sort' | 'tree-build' | 'list-ops';

export type StageSpec = { command: string; label: string; topic: TopicSlug };

export type DualStageSpec = StageSpec & { region: string; target: CanvasTarget };

export type StagePlan =
  | { kind: 'single'; mode: StageMode; stage: StageSpec }
  | { kind: 'dual'; mode: StageMode; stages: [DualStageSpec, DualStageSpec] };

/** Pairs `i < j` with `values[i] > values[j]`. */
const outOfOrderPairs = (values: number[]) =>
  values.reduce(
    (pairs, value, i) => pairs + values.slice(i + 1).filter((later) => value > later).length,
    0
  );

/** The longest run of neighbouring values that strictly increases. */
const longestIncreasingRun = (values: number[]) => {
  let longest = 0;
  let run = 0;
  values.forEach((value, i) => {
    run = i > 0 && values[i - 1] < value ? run + 1 : 1;
    longest = Math.max(longest, run);
  });
  return longest;
};

const live = (key: string, label: string, source: CounterSource): Readout => ({
  key,
  label,
  value: { kind: 'live', source },
});

const fixed = (key: string, label: string, value: number): Readout => ({
  key,
  label,
  value: { kind: 'fixed', value },
});

export const readoutsFor = (crumb: Crumb, values: number[]): Readouts => {
  switch (crumb.template) {
    case 'bubble-exact-passes':
      return {
        primary: live('swaps', 'Swaps', { stage: 0, key: 'swaps' }),
        others: [
          live('passes', 'Passes', { stage: 0, key: 'passes' }),
          fixed('target-passes', 'Target passes', crumb.targetPasses),
        ],
      };
    case 'insertion-beats-merge':
      return {
        primary: fixed('out-of-order', 'Out-of-order pairs', outOfOrderPairs(values)),
        others: [
          live('insertion', 'Insertion comparisons', { stage: 0, key: 'comparisons' }),
          live('merge', 'Merge comparisons', { stage: 1, key: 'comparisons' }),
        ],
      };
    case 'avl-most-rotations':
      return {
        primary: live('rotations', 'Rotations', { stage: 0, key: 'rotations' }),
        others: [],
      };
    case 'bst-forced-order':
      return {
        primary: fixed('increasing-run', 'Increasing run', longestIncreasingRun(values)),
        others: [],
      };
    case 'linked-list-index-drift':
      return {
        primary: live('cost', 'Cost', { stage: 0, key: 'cost' }),
        others: [
          live('operations', 'Operations', { stage: 0, key: 'operations' }),
          live('nodes-walked', 'Nodes walked', { stage: 0, key: 'nodesWalked' }),
        ],
      };
    case 'upset-bst-beats-avl': {
      const bst: CounterSource = { stage: 0, key: 'nodesPassed' };
      const avl: CounterSource = { stage: 1, key: 'nodesPassed' };
      return {
        primary: { key: 'margin', label: 'Margin', value: { kind: 'gap', from: avl, minus: bst } },
        others: [
          live('bst-passed', 'BST nodes passed', bst),
          live('avl-passed', 'AVL nodes passed', avl),
        ],
      };
    }
    default:
      return {
        primary: live('comparisons', 'Comparisons', { stage: 0, key: 'comparisons' }),
        others: [],
      };
  }
};

const treeStage = (topic: 'BST' | 'AVL'): StageSpec =>
  topic === 'BST'
    ? { command: 'insertAll', label: 'BST drawing', topic: 'binary-search-trees' }
    : { command: 'insertAll', label: 'AVL tree drawing', topic: 'avl-trees' };

const sortStage = (command: string, label: string): StageSpec => ({
  command,
  label,
  topic: 'sorting-algorithms',
});

export const stagePlanFor = (crumb: Crumb): StagePlan => {
  switch (crumb.template) {
    case 'bubble-exact-passes':
      return { kind: 'single', mode: 'sort', stage: sortStage('bubble', 'Bubble sort drawing') };
    case 'insertion-beats-merge':
      return {
        kind: 'dual',
        mode: 'sort',
        stages: [
          {
            ...sortStage('insertion', 'Insertion sort drawing'),
            region: 'Insertion sort',
            target: namedCanvasTarget('crumbs-insertion'),
          },
          {
            ...sortStage('merge', 'Merge sort drawing'),
            region: 'Merge sort',
            target: namedCanvasTarget('crumbs-merge'),
          },
        ],
      };
    case 'avl-most-rotations':
      return { kind: 'single', mode: 'tree-build', stage: treeStage('AVL') };
    case 'linked-list-index-drift':
      return {
        kind: 'single',
        mode: 'list-ops',
        stage: { command: 'runOperations', label: 'Linked list drawing', topic: 'linked-lists' },
      };
    case 'bst-forced-order':
      return { kind: 'single', mode: 'tree-build', stage: treeStage('BST') };
    case 'upset-bst-beats-avl':
      return {
        kind: 'dual',
        mode: 'tree-build',
        stages: [
          { ...treeStage('BST'), region: 'BST', target: namedCanvasTarget('crumbs-bst') },
          { ...treeStage('AVL'), region: 'AVL tree', target: namedCanvasTarget('crumbs-avl') },
        ],
      };
    default:
      return { kind: 'single', mode: 'sort', stage: sortStage('quick', 'Quicksort drawing') };
  }
};

export function instanceOf(crumb: IndexDriftCrumb): ListEvalCrumbInstance;
export function instanceOf(crumb: ArrayCrumb): ArrayEvalCrumbInstance;
export function instanceOf(crumb: Crumb): EvalCrumbInstance;
export function instanceOf(crumb: Crumb): EvalCrumbInstance {
  switch (crumb.template) {
    case 'linked-list-index-drift':
      return { template: crumb.template, start: crumb.start, target: crumb.target };
    case 'bubble-exact-passes':
      return {
        template: crumb.template,
        values: crumb.values,
        fixed: crumb.fixed,
        targetPasses: crumb.targetPasses,
      };
    case 'bst-forced-order':
      return {
        template: crumb.template,
        values: crumb.values,
        targetTree: crumb.targetTree,
      };
    default:
      return { template: crumb.template, values: crumb.values, fixed: crumb.fixed };
  }
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

const missReason = (crumb: Crumb, evaluation: CrumbEvaluation & { solved: false }): string => {
  switch (evaluation.template) {
    case 'bubble-exact-passes': {
      const needed = crumb.template === 'bubble-exact-passes' ? crumb.targetPasses : 0;
      return `Took ${plural(evaluation.passes, 'pass', 'passes')} — needed ${needed}`;
    }
    case 'insertion-beats-merge':
      return `Insertion made ${plural(evaluation.insertionComparisons, 'comparison', 'comparisons')} — merge made ${evaluation.mergeComparisons}`;
    case 'bst-forced-order':
      return 'That order builds a different tree from the target.';
    case 'linked-list-index-drift':
      return 'That sequence leaves a different list from the target.';
    default:
      return `BST passed ${plural(evaluation.bstNodesPassed, 'node', 'nodes')} — AVL passed ${evaluation.avlNodesPassed}`;
  }
};

/** A try's score, or why it missed the crumb's condition. */
export const tryScoreOf = (crumb: Crumb, evaluation: CrumbEvaluation): TryScore =>
  evaluation.solved
    ? evaluation.score
    : { kind: 'unsolved', reason: missReason(crumb, evaluation) };

/** The array values to draw on the stage for `crumb` and `input`. */
export const valuesForInput = (crumb: Crumb, input: PlayInput): number[] =>
  crumb.template === 'linked-list-index-drift'
    ? crumb.start
    : input.kind === 'arrangement'
      ? input.arrangement
      : crumb.values;

/** Evaluates `input` against `crumb` through the crumb engine. */
export const scoreRun = (crumb: Crumb, input: PlayInput) => {
  if (crumb.template === 'linked-list-index-drift') {
    if (input.kind !== 'operations') {
      return Promise.reject(new Error('Expected list operations for linked-list-index-drift.'));
    }
    return evaluateCrumb(instanceOf(crumb), input.operations);
  }
  if (input.kind !== 'arrangement') {
    return Promise.reject(new Error(`Expected an arrangement for ${crumb.template}.`));
  }
  return evaluateCrumb(instanceOf(crumb), input.arrangement);
};
