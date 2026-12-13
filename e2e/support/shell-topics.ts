import type { TopicSlug } from './topics';

/** One operation on one of the four visualisers whose shell (playback, theme, data, code, sharing) the specs cover. */
export interface ShellRun {
  topic: TopicSlug;
  /** The share-link data the page opens with. */
  data: number[];
  command: string;
  args: (number | string)[];
  /** The values drawn before the run, left to right (in order for a tree). */
  before: number[];
  /** The values drawn once the run has ended. */
  after: number[];
  /** How many steps the run has: its readout ends at "Step M of M". */
  steps: number;
  /**
   * The steps two presses of Previous step from the end stop at. Previous step goes to the latest step
   * boundary more than 25 ms back, so where the last two steps are closer than that (bubble sort's) it skips one.
   */
  stepsBack: [number, number];
  /** How the run reads in failure messages. */
  name: string;
}

type Shape = Pick<ShellRun, 'before' | 'after' | 'steps' | 'stepsBack'>;

const run = (topic: TopicSlug, data: number[], command: string, args: (number | string)[], shape: Shape): ShellRun => ({
  topic,
  data,
  command,
  args,
  ...shape,
  name: `/visualiser/${topic} [${data.join(', ')}], ${command}(${args.join(', ')})`,
});

/**
 * An animated operation on each of the four visualisers, with what it draws before and after and how it
 * steps. Recorded from today's build at 1× and 5× (step counts and Previous step stops are the same at both).
 */
export const SHELL_RUNS: ShellRun[] = [
  run('linked-lists', [10, 20, 30], 'append', [40], { before: [10, 20, 30], after: [10, 20, 30, 40], steps: 6, stepsBack: [5, 4] }),
  run('binary-search-trees', [20, 10, 30], 'insert', [25], { before: [10, 20, 30], after: [10, 20, 25, 30], steps: 6, stepsBack: [5, 4] }),
  run('avl-trees', [20, 10, 30], 'insert', [25], { before: [10, 20, 30], after: [10, 20, 25, 30], steps: 10, stepsBack: [9, 8] }),
  // Quirk: from the end of this bubble sort, Previous step skips step 9 and stops at step 8.
  run('sorting-algorithms', [30, 10, 20], 'bubble', [], { before: [30, 10, 20], after: [10, 20, 30], steps: 10, stepsBack: [8, 7] }),
];

/** The operation on each topic that adds `value`, used to check the page still works after something odd. */
export const addValue = (topic: TopicSlug, value: number): { command: string; args: (number | string)[] } =>
  topic === 'sorting-algorithms' ? { command: 'append', args: [String(value)] } : { command: topic === 'linked-lists' ? 'append' : 'insert', args: [value] };
