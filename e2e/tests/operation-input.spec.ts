import { test, expect } from '../support/visualiser-test';
import type { TopicSlug } from '../support/topics';

/**
 * Input errors for every kind of argument each topic takes: a value, an index, and a list of values.
 * Each bad input is refused with today's message, only its own box is marked invalid, nothing runs and
 * the data stays as it was, and typing in the marked box clears the mark and the message.
 */

const FILL = 'Fill in every box first.';
const WHOLE = 'Use whole numbers only.';
const RANGE = 'Values need to be between 0 and 99.';

/** The bad inputs every value box refuses, with today's message for each. */
const badValues: [string, string][] = [
  ['', FILL],
  ['abc', WHOLE],
  ['-5', WHOLE],
  ['2.5', WHOLE],
  ['100', RANGE],
];

/** The bad inputs a list-of-values box refuses: as for one value, plus a list with one bad entry. */
const badValueLists: [string, string][] = [...badValues, ['5, abc', WHOLE], ['5 100', RANGE]];

/** The bad inputs an index box refuses on a list of 3, except past the end, which depends on the operation. */
const badIndexes: [string, string][] = [
  ['', FILL],
  ['abc', WHOLE],
  ['-1', WHOLE],
  ['1.5', WHOLE],
];

interface Box {
  topic: TopicSlug;
  data: number[];
  /** The values drawn, left to right (in order for a tree), which a refused run must leave alone. */
  drawn: number[];
  command: string;
  /** The operation's boxes in order, with a good input for each; `box` is the one under test. */
  boxes: { label: string; good: string }[];
  box: string;
  bad: [string, string][];
}

const box = (topic: TopicSlug, data: number[], drawn: number[], command: string, boxes: Box['boxes'], under: string, bad: Box['bad']): Box => ({
  topic,
  data,
  drawn,
  command,
  boxes,
  box: under,
  bad,
});

const LIST = [10, 20, 30];
const TREE = [20, 10, 30];
const value = [{ label: 'Value', good: '7' }];
const insertAt = [
  { label: 'Value', good: '5' },
  { label: 'Index', good: '1' },
];

const cases: Box[] = [
  box('linked-lists', LIST, LIST, 'append', value, 'Value', badValues),
  box('linked-lists', LIST, LIST, 'prepend', value, 'Value', badValues),
  box('linked-lists', LIST, LIST, 'search', value, 'Value', badValues),
  box('linked-lists', LIST, LIST, 'insert', insertAt, 'Value', badValues),
  box('linked-lists', LIST, LIST, 'insert', insertAt, 'Index', [
    ...badIndexes,
    ['4', 'Index needs to be between 0 and 3.'],
    ['100', 'Index needs to be between 0 and 3.'],
  ]),
  box('linked-lists', LIST, LIST, 'delete', [{ label: 'Index', good: '1' }], 'Index', [
    ...badIndexes,
    ['3', 'Index needs to be between 0 and 2.'],
    ['100', 'Index needs to be between 0 and 2.'],
  ]),
  ...['insert', 'delete', 'rotateLeft', 'rotateRight'].map((command) => box('binary-search-trees', TREE, LIST, command, value, 'Value', badValues)),
  ...['insert', 'delete'].map((command) => box('avl-trees', TREE, LIST, command, value, 'Value', badValues)),
  ...['append', 'delete'].map((command) =>
    box('sorting-algorithms', [30, 10, 20], [30, 10, 20], command, [{ label: 'Values', good: '7' }], 'Values', badValueLists),
  ),
];

test.describe('operation input errors', () => {
  for (const c of cases) {
    const where = `/visualiser/${c.topic} [${c.data.join(', ')}]`;

    test(`${c.topic} ${c.command}: bad input in the ${c.box} box is refused, marks only that box, and typing clears the mark`, async ({ visualiser }) => {
      await visualiser.open(c.topic, c.data);
      for (const [text, error] of c.bad) {
        const args = c.boxes.map(({ label, good }) => (label === c.box ? text : good));
        const input = `${where}, ${c.command} with ${c.boxes.map(({ label }, i) => `${label} ${JSON.stringify(args[i])}`).join(' and ')}`;
        await visualiser.run(c.command, ...args);
        await expect.poll(() => visualiser.operationError(c.command), { message: `${input}: should be refused with this message` }).toBe(error);
        await expect
          .poll(() => visualiser.invalidBoxes(), {
            message: `${input} is refused with "${error}". Only the ${c.box} box should be marked invalid (aria-invalid="true"); received the labels of every box marked invalid`,
          })
          .toEqual([c.box]);
        expect(await visualiser.narration(), `${input} is refused: no operation should run, so the code panel narrates nothing`).toBe('');
        expect(await visualiser.values(), `${input} is refused: the values drawn should not change`).toEqual(c.drawn);

        const good = c.boxes.find(({ label }) => label === c.box)?.good ?? '';
        await visualiser.typeInBox(c.box, good);
        await expect
          .poll(() => visualiser.invalidBoxes(), { message: `${input} refused, then typing ${good} in the ${c.box} box: no box should stay marked invalid` })
          .toEqual([]);
        expect(await visualiser.operationError(c.command), `${input} refused, then typing ${good} in the ${c.box} box: the message should clear`).toBe('');
      }
    });
  }
});
