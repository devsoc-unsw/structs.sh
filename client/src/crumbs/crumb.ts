import type { CrumbResponse } from './api';
import { isI32 } from './i32';
import { reachesGoal } from './playMachine';

type CrumbBase = {
  number: number;
  values: number[];
  fixed: number[];
  goal: number;
  /** The day the crumb is for, as the server sent it. */
  date?: string;
};

type QuicksortCrumb = CrumbBase & { template: 'quicksort-most-comparisons' };

type BubbleCrumb = CrumbBase & {
  template: 'bubble-exact-passes';
  targetPasses: number;
};

type InsertionMergeCrumb = CrumbBase & { template: 'insertion-beats-merge' };

type AvlRotationsCrumb = CrumbBase & { template: 'avl-most-rotations' };

/** No slot is locked, so `fixed` is always empty; the server leaves it out. */
type ForcedOrderCrumb = CrumbBase & {
  template: 'bst-forced-order';
  fixed: [];
  /** The preorder of the tree the insert order has to build. */
  targetTree: number[];
};

type UpsetCrumb = CrumbBase & { template: 'upset-bst-beats-avl' };

/** Turn `start` into `target` with inserts and deletes by index, at the lowest cost. It has no values to arrange. */
export type IndexDriftCrumb = {
  number: number;
  template: 'linked-list-index-drift';
  start: number[];
  target: number[];
  goal: number;
  date?: string;
  values?: never;
  fixed?: never;
};

export type Crumb =
  | QuicksortCrumb
  | BubbleCrumb
  | InsertionMergeCrumb
  | AvlRotationsCrumb
  | ForcedOrderCrumb
  | UpsetCrumb
  | IndexDriftCrumb;

/** Every crumb the player solves by arranging values, which is all but index drift. */
export type ArrayCrumb = Exclude<Crumb, IndexDriftCrumb>;

export type Template = Crumb['template'];

const TITLES: Record<CrumbResponse['template'], string> = {
  'quicksort-most-comparisons': 'Quicksort',
  'bubble-exact-passes': 'Bubble sort',
  'insertion-beats-merge': 'Insertion beats merge',
  'avl-most-rotations': 'AVL tree',
  'bst-forced-order': 'Forced order',
  'upset-bst-beats-avl': 'Upset',
  'linked-list-index-drift': 'Index drift',
};

export const isTemplate = (template: unknown): template is Template =>
  typeof template === 'string' && Object.hasOwn(TITLES, template);

const isNumbers = (value: unknown): value is number[] => Array.isArray(value) && value.every(isI32);

const isEmptyList = (value: unknown) => Array.isArray(value) && value.length === 0;

const isValidBstPreorder = (keys: number[]): boolean => {
  const stack: number[] = [];
  let lower: number | null = null;
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    if (lower !== null && key <= lower) return false;
    while (stack.length > 0) {
      const top = stack[stack.length - 1];
      if (key === top) return false;
      if (key > top) {
        lower = stack.pop()!;
      } else {
        break;
      }
    }
    stack.push(key);
  }
  return true;
};

const isValidTargetTree = (values: number[], targetTree: number[]) => {
  if (!isValidBstPreorder(targetTree)) return false;
  const distinct = [...new Set(values)].sort((x, y) => x - y);
  const targetSorted = [...targetTree].sort((x, y) => x - y);
  return (
    distinct.length === targetSorted.length &&
    distinct.every((value, i) => value === targetSorted[i])
  );
};

const formatError = () => new Error('The crumb from the server is not in the expected format.');

/** Whether the server must list fixed slots, or has none and may only leave `fixed` out or empty. */
type FixedRule = 'listed' | 'none';

const parseDate = (date: unknown): string | undefined => {
  if (date !== undefined && (typeof date !== 'string' || date.trim() === '')) {
    throw new Error('The crumb date is not in the expected format.');
  }
  return date?.trim();
};

const parseBase = (data: unknown, rule: FixedRule): CrumbBase => {
  const raw = data as Partial<CrumbBase> | null;
  const crumb =
    raw && rule === 'none' && (raw.fixed === undefined || isEmptyList(raw.fixed))
      ? { ...raw, fixed: [] }
      : raw;
  const length = Array.isArray(crumb?.values) ? crumb.values.length : 0;
  if (
    !crumb ||
    !Number.isFinite(crumb.number) ||
    !isNumbers(crumb.values) ||
    crumb.values.length === 0 ||
    !isNumbers(crumb.fixed) ||
    (rule === 'none' && crumb.fixed.length > 0) ||
    !crumb.fixed.every((index) => Number.isInteger(index) && index >= 0 && index < length) ||
    !Number.isFinite(crumb.goal)
  ) {
    throw formatError();
  }
  const date = parseDate((crumb as { date?: unknown }).date);
  const { number, values, fixed, goal } = crumb as CrumbBase;
  return date === undefined
    ? { number, values, fixed, goal }
    : { number, values, fixed, goal, date };
};

const MAX_U32 = 0xffffffff;

const parseForcedOrder = (data: unknown): ForcedOrderCrumb => {
  const base = parseBase(data, 'none');
  const { targetTree } = data as { targetTree?: unknown };
  if (!isNumbers(targetTree) || !isValidTargetTree(base.values, targetTree)) throw formatError();
  return { template: 'bst-forced-order', ...base, fixed: [], targetTree };
};

const parseIndexDrift = (data: object): IndexDriftCrumb => {
  const { number, start, target, goal } = data as Partial<Record<string, unknown>>;
  if (
    Object.hasOwn(data, 'values') ||
    Object.hasOwn(data, 'fixed') ||
    !Number.isFinite(number) ||
    !isNumbers(start) ||
    !isNumbers(target) ||
    !Number.isFinite(goal)
  ) {
    throw formatError();
  }
  const date = parseDate((data as { date?: unknown }).date);
  const crumb: IndexDriftCrumb = {
    number: number as number,
    template: 'linked-list-index-drift',
    start,
    target,
    goal: goal as number,
  };
  return date === undefined ? crumb : { ...crumb, date };
};

export const parseCrumb = (data: unknown): Crumb => {
  const { template, targetPasses } = (data ?? {}) as { template?: unknown; targetPasses?: unknown };
  if (!isTemplate(template)) throw formatError();
  if (template === 'bst-forced-order') return parseForcedOrder(data);
  if (template === 'linked-list-index-drift') return parseIndexDrift(data as object);
  const base = parseBase(data, 'listed');
  if (template !== 'bubble-exact-passes') return { template, ...base };
  if (
    !Number.isInteger(targetPasses) ||
    (targetPasses as number) < 0 ||
    (targetPasses as number) > MAX_U32
  ) {
    throw formatError();
  }
  return { template, ...base, targetPasses: targetPasses as number };
};

/** "quicksort-most-comparisons" is shown as "Quicksort". */
export const crumbTitle = (template: Template) => TITLES[template];

/** A try's score, or null when the try did not solve the crumb. */
export type SharedScore = number | null;

/** One line per try: its score, marked ⭐ at the goal, or ✗ when unsolved, then the streak when there is one. Never the try's input. */
export const shareText = (
  crumb: Pick<Crumb, 'number' | 'template' | 'goal'>,
  scores: SharedScore[],
  streak?: number
) =>
  [
    `Structs CRUMBS #${crumb.number} · ${crumbTitle(crumb.template)} · Goal ${crumb.goal}`,
    ...scores.map((score) => {
      if (score === null) return '✗';
      return `${score}${reachesGoal(crumb, score) ? ' ⭐' : ''}`;
    }),
    ...(streak !== undefined && streak > 0
      ? [`Streak: ${streak} ${streak === 1 ? 'day' : 'days'} 🔥`]
      : []),
    'structs.sh/crumbs',
  ].join('\n');
