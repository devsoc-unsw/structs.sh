import { describe, expect, it } from 'vitest';
import type { Recording } from './recording';
import { CLANG_TIMEOUT, outputOf, record, stepsOf } from './__tests__/recordingTestKit';

// When text the program printed without a newline, such as a prompt, is
// output. C11 7.21.3p3: stdout's pending text is sent when a read on stdin has
// to get characters from outside. Each typed line records the run again, and
// stepping goes on by step number, so a step's output must come out the same
// every time.

type Input = { text: string; eof: boolean };

const typed = (text: string): Input => ({ text, eof: false });
const typedThenEnd = (text: string): Input => ({ text, eof: true });

const describeInput = ({ text, eof }: Input) =>
  `${text === '' ? 'nothing' : JSON.stringify(text)}${eof ? ' then end-of-file' : ''}`;

const WAITING = { waitingForInput: true };
const EXITED = { exitCode: 0 };

type Case = {
  /** What main does after its declarations, the first of it on line 5. */
  body: string[];
  input: Input;
  /** Expected: each step that outputs something, as [function:line, output]. */
  outputs: [string, string][];
  end: object;
  why: string;
};

const sourceOf = (body: string[]) =>
  [
    '#include <stdio.h>', // 1
    '#include <unistd.h>', // 2
    'int main(void) {', // 3
    '    char text[16]; int n = 0, m = 0;', // 4
    ...body.map((line) => `    ${line}`), // 5 onwards
    '    return 0;',
    '}',
  ].join('\n');

const outputsOf = (recording: Recording) =>
  recording.steps
    .filter((step) => step.output !== '')
    .map((step) => [`${step.function}:${step.line}`, step.output]);

/** What a case's program outputs and how it ends, and the message for when that is wrong. */
const observe = async ({ body, input, outputs, end, why }: Case) => {
  const recording = await record('prompt.c', sourceOf(body), { input });
  const actual = { outputs: outputsOf(recording), end: recording.end };
  const statements = body.map((line, index) => `${index + 5}: ${line}`).join(' ');
  const message =
    `main with the lines \`${statements}\`, given ${describeInput(input)}: ${why}. ` +
    `Steps that output something, as [function:line, output], and how the program ends: ` +
    `expected ${JSON.stringify({ outputs, end })}, got ${JSON.stringify(actual)}; ` +
    `all steps: ${stepsOf(recording).join(', ')}`;
  return { actual, message };
};

const TWO_PROMPTS = [
  'printf("Size: ");', // 5
  'scanf("%d", &n);', // 6
  'printf("Value: ");', // 7
  'scanf("%d", &m);', // 8
  'printf("sum %d\\n", n + m);', // 9
];

describe('recordRun: a prompt without a newline, before a read', () => {
  it.each([
    'scanf("%d", &n);',
    'fgets(text, 16, stdin);',
    'n = getchar();',
    'n = fread(text, 1, 1, stdin);',
  ])(
    'is output by the step that waits for input in %s',
    async (read) => {
      const { actual, message } = await observe({
        body: ['printf("Size: ");', read],
        input: typed(''),
        outputs: [['main:6', 'Size: ']],
        end: WAITING,
        why: 'the step that reads should output the prompt before it waits',
      });

      expect(actual, message).toEqual({ outputs: [['main:6', 'Size: ']], end: WAITING });
    },
    CLANG_TIMEOUT
  );

  it.each<[string, Case]>([
    [
      'when the read gets a line typed earlier',
      {
        body: TWO_PROMPTS,
        input: typed('4\n5\n'),
        outputs: [
          ['main:6', 'Size: '],
          ['main:8', 'Value: '],
          ['main:9', 'sum 9\n'],
        ],
        end: EXITED,
        why: 'each scanf fetches a line, so its step should output the prompt before it',
      },
    ],
    [
      'when the read gets end-of-file',
      {
        body: TWO_PROMPTS.slice(0, 2),
        input: typedThenEnd(''),
        outputs: [['main:6', 'Size: ']],
        end: EXITED,
        why: "looking for input should output the prompt, though there's none",
      },
    ],
    [
      'before what goes to stderr after the read',
      {
        body: ['printf("Size: ");', 'scanf("%d", &n);', 'fprintf(stderr, "bad size\\n");'],
        input: typed('x\n'),
        outputs: [
          ['main:6', 'Size: '],
          ['main:7', 'bad size\n'],
        ],
        end: EXITED,
        why: 'the error is printed after the read, so it should come after the prompt',
      },
    ],
    [
      'but not when the rest of the last line is enough for the read',
      {
        body: TWO_PROMPTS,
        input: typed('4 5\n'),
        outputs: [
          ['main:6', 'Size: '],
          ['main:9', 'Value: sum 9\n'],
        ],
        end: EXITED,
        why: 'the second scanf fetches nothing, so its prompt should come with the next newline',
      },
    ],
  ])(
    'is output %s',
    async (_name, example) => {
      const { actual, message } = await observe(example);

      expect(actual, message).toEqual({ outputs: example.outputs, end: example.end });
    },
    CLANG_TIMEOUT
  );

  const ASK_IN_A_LOOP = [
    '#include <stdio.h>',
    'int ask(int i) {',
    '    int value = 0;',
    '    printf("Value %d: ", i);',
    '    scanf("%d", &value);',
    '    return value;',
    '}',
    'int main(void) {',
    '    int total = 0;',
    '    for (int i = 0; i < 3; i++) {',
    '        total += ask(i);',
    '    }',
    '    printf("total %d\\n", total);',
    '    return 0;',
    '}',
  ].join('\n');
  // Each scanf waits right after slot() returned, so not at a step of its own.
  const READ_AFTER_A_CALL = [
    '#include <stdio.h>',
    'int slot(int i) {',
    '    return i;',
    '}',
    'int main(void) {',
    '    int values[3] = {0};',
    '    for (int i = 0; i < 3; i++) {',
    '        printf("Value %d: ", i);',
    '        scanf("%d", &values[slot(i)]);',
    '    }',
    '    printf("total %d\\n", values[0] + values[1] + values[2]);',
    '    return 0;',
    '}',
  ].join('\n');
  const ALL_ON_ONE_LINE = [
    '#include <stdio.h>',
    'int main(void) {',
    '    int a = 0, b = 0, c = 0;',
    '    printf("Value 0: "); scanf("%d", &a); printf("Value 1: "); scanf("%d", &b); printf("Value 2: "); scanf("%d", &c); printf("total %d\\n", a + b + c);',
    '    return 0;',
    '}',
  ].join('\n');

  it.each([
    ['a function that prompts and reads, called in a loop', ASK_IN_A_LOOP],
    ['a read right after a call returned', READ_AFTER_A_CALL],
    ['prompts and reads all on one line', ALL_ON_ONE_LINE],
  ])(
    'is output the same in every re-run as lines are typed: %s',
    async (name, source) => {
      const lines = ['4\n', '5\n', '6\n'];
      const full = await record('ask.c', source, { input: typed(lines.join('')) });
      const stepsWithOutput = (recording: Recording) =>
        recording.steps.map(
          (step) => `${step.function}:${step.line} ${JSON.stringify(step.output)}`
        );

      expect(outputOf(full), `${name}, given "4", "5" and "6": everything it outputs`).toBe(
        'Value 0: Value 1: Value 2: total 15\n'
      );
      for (let count = 0; count < lines.length; count += 1) {
        const input = typed(lines.slice(0, count).join(''));
        // eslint-disable-next-line no-await-in-loop
        const waiting = await record('ask.c', source, { input });
        const program = source.split('\n').map((line) => line.trim());
        const context = `${name} (${program.join(' ')}), given ${describeInput(input)} and waiting for line ${count + 1}`;
        const prompts = ['Value 0: ', 'Value 1: ', 'Value 2: '].slice(0, count + 1).join('');
        const last = waiting.steps.length - 1;
        const lastInFull = full.steps[last]?.output;

        expect(waiting.end, `${context}: end`).toMatchObject(WAITING);
        expect(outputOf(waiting), `${context}: it should have output every prompt so far`).toBe(
          prompts
        );
        expect(
          stepsWithOutput(waiting).slice(0, last),
          `${context}: each step but the last, with its output, should be as in the run given all three lines`
        ).toEqual(stepsWithOutput(full).slice(0, last));
        expect(
          lastInFull?.startsWith(waiting.steps[last].output),
          `${context}: the last step's output may only gain text at its end once more is typed; ` +
            `while waiting ${JSON.stringify(waiting.steps[last].output)}, given all three lines ${JSON.stringify(lastInFull)}`
        ).toBe(true);
      }
    },
    CLANG_TIMEOUT
  );
});

describe('recordRun: pending output that a read leaves alone', () => {
  it.each<[string, Case]>([
    [
      'a fully buffered stdout, while a read waits',
      {
        body: ['setvbuf(stdout, NULL, _IOFBF, 1024);', 'printf("Size: ");', 'scanf("%d", &n);'],
        input: typed(''),
        outputs: [],
        end: WAITING,
        why: 'only a line-buffered stdout is output by a read',
      },
    ],
    [
      'a fully buffered stdout, until the program exits',
      {
        body: ['setvbuf(stdout, NULL, _IOFBF, 1024);', 'printf("Size:\\n");', 'scanf("%d", &n);'],
        input: typed('4\n'),
        outputs: [['main:8', 'Size:\n']],
        end: EXITED,
        why: 'only a line-buffered stdout is output by a read, so this should wait for the exit',
      },
    ],
    [
      'a raw read(0, ...) that waits',
      {
        body: ['printf("Size: ");', 'read(0, text, 1);'],
        input: typed(''),
        outputs: [],
        end: WAITING,
        why: "read() isn't a stdio read, so it shouldn't output stdout's pending text",
      },
    ],
    [
      'a raw read(0, ...) that gets a line',
      {
        body: ['printf("Size: ");', 'read(0, text, 1);', 'printf("read\\n");'],
        input: typed('4\n'),
        outputs: [['main:7', 'Size: read\n']],
        end: EXITED,
        why: "read() isn't a stdio read, so the text should come with the next newline",
      },
    ],
    [
      'a program that never reads',
      {
        body: ['printf("one ");', 'printf("two\\nthree ");', 'n = 1;', 'printf("four");'],
        input: typed(''),
        outputs: [
          ['main:6', 'one two\n'],
          ['main:9', 'three four'],
        ],
        end: EXITED,
        why: 'text should be output at a newline and at the exit, as before',
      },
    ],
  ])(
    '%s',
    async (_name, example) => {
      const { actual, message } = await observe(example);

      expect(actual, message).toEqual({ outputs: example.outputs, end: example.end });
    },
    CLANG_TIMEOUT
  );
});

describe('recordRun: a program that prompts and reads', () => {
  it(
    'shows only its own steps, functions, variables and types',
    async () => {
      const source = [
        '#include <stdio.h>', // 1
        'struct pair { int first; int second; };', // 2
        'int ask(void) {', // 3
        '    int value = 0;', // 4
        '    printf("Value: ");', // 5
        '    scanf("%d", &value);', // 6
        '    return value;', // 7
        '}', // 8
        'int main(void) {', // 9
        '    struct pair p = {0, 0};', // 10
        '    p.first = ask();', // 11
        '    return p.first - 4;', // 12
        '}', // 13
      ].join('\n');

      const recording = await record('pair.c', source, { input: typed('4\n') });

      expect(recording.end, 'pair.c given "4": end').toEqual(EXITED);
      expect(
        recording.steps.map(
          (step) =>
            `${step.function}:${step.line}@${step.depth} ${Object.keys(step.variables).join(' ')}`
        ),
        'pair.c given "4": steps as function:line@depth and the variables in scope, only what pair.c itself has'
      ).toEqual([
        'main:10@0 p',
        'main:11@0 p',
        'ask:4@1 value',
        'ask:5@1 value',
        'ask:6@1 value',
        'ask:7@1 value',
        'main:12@0 p',
      ]);
      expect(
        recording.types.map((type) => type.typeName),
        'pair.c: names of the types in the recording, only the struct it declares'
      ).toEqual(['struct pair']);
    },
    CLANG_TIMEOUT
  );
});
