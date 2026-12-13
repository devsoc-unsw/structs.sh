import { test, expect } from '../support/visualiser-test';
import { StagePlayback, WIDE } from '../support/stage-playback';
import { addValue, SHELL_RUNS } from '../support/shell-topics';
import type { TopicSlug } from '../support/topics';

/** Insert at index runs refused on the list 10 20 30, and the boxes each refusal should mark invalid. */
const refusals: { title: string; input: string; args: (number | string)[]; error: string; invalid: string[] }[] = [
  {
    title: 'an index out of range marks only the Index box',
    input: 'Value 5 and Index 9',
    args: [5, 9],
    error: 'Index needs to be between 0 and 3.',
    invalid: ['Index'],
  },
  {
    title: 'an empty box marks only the empty box',
    input: 'Value 5 and the Index box left empty',
    args: [5],
    error: 'Fill in every box first.',
    invalid: ['Index'],
  },
  {
    title: 'a value out of range marks only the Value box',
    input: 'Value 150 and Index 1',
    args: [150, 1],
    error: 'Values need to be between 0 and 99.',
    invalid: ['Value'],
  },
  {
    title: 'a value that is not a whole number marks only the Value box',
    input: 'Value abc and Index 0',
    args: ['abc', 0],
    error: 'Use whole numbers only.',
    invalid: ['Value'],
  },
  {
    title: 'an empty box marks only the empty box even when another box is not a whole number',
    input: 'Value abc and the Index box left empty',
    args: ['abc'],
    error: 'Fill in every box first.',
    invalid: ['Index'],
  },
];

/**
 * Every operation in each topic's menu, with arguments, run on the cleared (empty) structure, and what today's
 * build shows once it has run: the narration line, and how many steps its run has (`steps`: the readout ends at
 * "Step M of M" with Replay offered), or null where it has no timeline ("No steps yet", Play offered).
 * `refused` is the message where the run is refused, so nothing runs and nothing is narrated. `drawn` is the
 * values drawn once the run has ended (left to right). How each run animates on an empty structure is pinned
 * elsewhere; here, what it ends with, and that the page stays usable.
 */
type EmptyRun = { command: string; args: (number | string)[]; narration: string; steps: number | null; drawn: number[]; refused?: string };
const ran = (command: string, args: (number | string)[], narration: string, steps: number | null, drawn: number[] = []): EmptyRun => ({
  command,
  args,
  narration,
  steps,
  drawn,
});

const onEmpty: Record<string, EmptyRun[]> = {
  'linked-lists': [
    ran('append', [40], 'Append 40', 3, [40]),
    ran('prepend', [5], 'Prepend 5', 3, [5]),
    ran('insert', [15, 0], 'Insert 15 at index 0', 3, [15]),
    { command: 'delete', args: [0], narration: '', steps: null, drawn: [], refused: 'The list is empty, so there is nothing to remove.' },
    ran('search', [20], 'Search 20', null),
  ],
  'binary-search-trees': [
    ran('insert', [25], 'Insert 25', 2, [25]),
    ran('delete', [20], 'Delete 20', 1),
    ran('rotateLeft', [20], 'Rotate left 20', null),
    ran('rotateRight', [20], 'Rotate right 20', null),
    ran('inorderTraversal', [], 'In-order', null),
    ran('preorderTraversal', [], 'Pre-order', null),
    ran('postorderTraversal', [], 'Post-order', null),
  ],
  'avl-trees': [
    ran('insert', [25], 'Insert 25', 2, [25]),
    ran('delete', [20], 'Delete 20', 1),
    ran('inorderTraversal', [], 'In-order', null),
    ran('preorderTraversal', [], 'Pre-order', null),
    ran('postorderTraversal', [], 'Post-order', null),
  ],
  'sorting-algorithms': [
    ran('append', ['60 70'], 'Add values 60 70', null, [60, 70]),
    ran('delete', ['10'], 'Remove values 10', null),
    ran('bubble', [], 'Bubble sort', null),
    ran('insertion', [], 'Insertion sort', null),
    ran('selection', [], 'Selection sort', 1),
    ran('merge', [], 'Merge sort', null),
    ran('quick', [], 'Quick sort', 2),
  ],
};

/** The values drawn after adding 7 to `drawn`: at the end of a list or array, in order in a tree. */
const withSeven = (topic: TopicSlug, drawn: number[]): number[] =>
  topic.endsWith('trees') ? [...drawn, 7].sort((a, b) => a - b) : [...drawn, 7];

/** The playback state a run on the empty structure ends in. */
const endState = (steps: number | null) =>
  steps === null ? { button: 'Play' as const, step: 'No steps yet' } : { button: 'Replay' as const, step: `Step ${steps} of ${steps}` };

test.describe('editing data', () => {
  test.use({ viewport: WIDE });

  test.describe('on the list 10 20 30', () => {
    test.beforeEach(async ({ visualiser }) => {
      await visualiser.open('linked-lists', [10, 20, 30]);
    });

    test('an out-of-range value shows an error and changes nothing', async ({ visualiser }) => {
      await visualiser.run('append', 150);
      await expect.poll(() => visualiser.operationError('append'), { message: 'On the list 10 20 30, Append 150 should show an error' }).not.toBe('');
      await expect.poll(() => visualiser.values(), { message: 'On the list 10 20 30, Append 150 is refused: the values drawn should not change' }).toEqual([10, 20, 30]);
    });

    test('a missing value shows an error and changes nothing', async ({ visualiser }) => {
      await visualiser.run('append');
      await expect.poll(() => visualiser.operationError('append'), { message: 'On the list 10 20 30, Append with the Value box empty should show an error' }).not.toBe('');
      await expect.poll(() => visualiser.values(), { message: 'On the list 10 20 30, Append with no value is refused: the values drawn should not change' }).toEqual([10, 20, 30]);
    });

    for (const { title, input, args, error, invalid } of refusals) {
      test(title, async ({ visualiser }) => {
        await visualiser.run('insert', ...args);
        await expect
          .poll(() => visualiser.operationError('insert'), {
            message: `On the list 10 20 30, Insert at index with ${input} should be refused with this error`,
          })
          .toBe(error);
        await expect
          .poll(() => visualiser.invalidBoxes(), {
            message: `On the list 10 20 30, Insert at index with ${input} is refused with "${error}". Only the ${invalid.join(' and ')} box should be marked invalid (aria-invalid="true", red outline); received the labels of every box marked invalid`,
          })
          .toEqual(invalid);
      });
    }

    test('typing in a box clears the invalid mark', async ({ visualiser }) => {
      await visualiser.run('insert', 5, 9);
      await expect.poll(() => visualiser.operationError('insert'), { message: 'On the list 10 20 30, Insert at index with Value 5 and Index 9 should show an error' }).not.toBe('');
      await visualiser.typeInBox('Index', '1');
      await expect
        .poll(() => visualiser.invalidBoxes(), {
          message: 'After a refused Insert at index (Value 5, Index 9 on the list 10 20 30), typing 1 in the Index box should clear the error, so no box stays marked invalid',
        })
        .toEqual([]);
    });
  });

  for (const op of SHELL_RUNS) {
    const topic: TopicSlug = op.topic;
    const where = `/visualiser/${topic} [${op.data.join(', ')}]`;

    test.describe(topic, () => {
      test.beforeEach(async ({ visualiser }) => {
        await visualiser.open(topic, op.data);
      });

      test('new data replaces the current data with 5 to 12 different random values', async ({ visualiser }) => {
        let previous = op.before;
        for (const times of ['once', 'twice']) {
          const ctx = `${where}, New pressed ${times}`;
          await visualiser.createNew();
          await expect
            .poll(() => visualiser.values(), { message: `${ctx}: the values drawn should change from [${previous.join(', ')}]` })
            .not.toEqual(previous);
          await visualiser.waitForDrawingToSettle();
          const drawn = await visualiser.values();
          // New draws 8 to 12 random numbers from 1 to 99 and drops repeats, so fewer than 5 is all but impossible.
          expect(drawn.length, `${ctx}: should draw 5 to 12 values (drew [${drawn.join(', ')}])`).toBeGreaterThanOrEqual(5);
          expect(drawn.length, `${ctx}: should draw 5 to 12 values (drew [${drawn.join(', ')}])`).toBeLessThanOrEqual(12);
          expect(new Set(drawn).size, `${ctx}: the values drawn should all differ (drew [${drawn.join(', ')}])`).toBe(drawn.length);
          expect(drawn.filter((value) => value < 1 || value > 99), `${ctx}: every value drawn should be from 1 to 99 (drew [${drawn.join(', ')}])`).toEqual([]);
          previous = drawn;
        }
      });

      test('new data after a run drops the run, its narration and its code', async ({ page, visualiser }) => {
        await visualiser.runToEnd(op.command, ...op.args);
        await new StagePlayback(page).expectState({ button: 'Replay', step: `Step ${op.steps} of ${op.steps}` }, `${op.name}, Skip to the end`);
        await visualiser.createNew();
        await expect
          .poll(() => visualiser.values(), { message: `${op.name} played to its end, then New: the values drawn should change from [${op.after.join(', ')}]` })
          .not.toEqual(op.after);
        await visualiser.waitForDrawingToSettle();
        const drawn = await visualiser.values();
        expect(drawn.length, `${op.name} played to its end, then New: should draw at least 5 values (drew [${drawn.join(', ')}])`).toBeGreaterThanOrEqual(5);
        await new StagePlayback(page).expectState({ button: 'Play', step: 'No steps yet' }, `${op.name} played to its end, then New: the run should be dropped`);
        expect(await visualiser.narration(), `${op.name} played to its end, then New: the code panel should narrate nothing`).toBe('');
        expect(await visualiser.codeListing(), `${op.name} played to its end, then New: the code panel should show no code`).toEqual([]);
      });

      test('clearing removes every value and the run', async ({ page, visualiser }) => {
        await visualiser.runToEnd(op.command, ...op.args);
        await visualiser.clear();
        await expect.poll(() => visualiser.values(), { message: `${op.name}, then Clear: nothing should be drawn` }).toEqual([]);
        await new StagePlayback(page).expectState(
          { button: 'Play', step: 'No steps yet' },
          `${op.name}, then Clear: the run should be dropped`,
        );
        expect(await visualiser.narration(), `${op.name}, then Clear: the code panel should narrate nothing`).toBe('');
        expect(await visualiser.codeListing(), `${op.name}, then Clear: the code panel should show no code`).toEqual([]);
      });

      for (const { command, args, narration, steps, drawn, refused } of onEmpty[topic]) {
        const outcome = refused ? 'is refused with a message' : steps === null ? 'runs with no steps' : `runs ${steps} step(s)`;
        const message = refused ? `be refused with "${refused}"` : 'show no message';
        const narrated = refused ? 'stay empty (""), as nothing ran' : `name the operation and its arguments ("${narration}")`;
        const ends = steps === null ? 'with no timeline ("No steps yet", Play offered)' : `at its last step ("Step ${steps} of ${steps}", Replay offered)`;
        const after = withSeven(topic, drawn);

        test(`${command} on the cleared structure ${outcome}, and the page stays usable`, async ({ page, visualiser }) => {
          const playback = new StagePlayback(page);
          const ctx = `${where}, Clear, then ${command}(${args.join(', ')}) at 5×`;
          await visualiser.clear();
          await expect.poll(() => visualiser.values(), { message: `${where}, then Clear: nothing should be drawn` }).toEqual([]);
          await visualiser.transport.setSpeed(5);
          await visualiser.run(command, ...args);
          await expect.poll(() => visualiser.operationError(command), { message: `${ctx}: the message under Run should ${message}` }).toBe(refused ?? '');
          await expect.poll(() => visualiser.narration(), { message: `${ctx}: the narration line should ${narrated}` }).toBe(narration);
          await playback.expectState(endState(steps), `${ctx}: the run should end by itself ${ends}`, 30_000);
          await expect
            .poll(() => visualiser.values(), { message: `${ctx}, ended: the values drawn, left to right (in order for a tree)` })
            .toEqual(drawn);

          const seven = addValue(topic, 7);
          const usable = `${ctx}, then ${seven.command}(${seven.args.join(', ')})`;
          await visualiser.run(seven.command, ...seven.args);
          expect(await visualiser.operationError(seven.command), `${usable}: should run without an error message`).toBe('');
          // Ended and drawn together: while the add plays, Pause is offered, so a 7 drawn only mid-animation can't match.
          await expect
            .poll(
              async () => {
                const { button, step } = await playback.state(usable);
                return { ended: button === 'Replay' || step === 'No steps yet', values: await visualiser.values() };
              },
              {
                timeout: 30_000,
                message: `${usable}: the run should end by itself (Replay offered, or "No steps yet" for an operation with no timeline) with [${after.join(', ')}] drawn (7 added to [${drawn.join(', ')}])`,
              },
            )
            .toEqual({ ended: true, values: after });
        });
      }
    });
  }

});
