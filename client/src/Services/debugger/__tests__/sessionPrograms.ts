import type { Recording, RunEnd, Step } from '../wasm/recording';

// Made-up programs for wasmDebugger.orders.test.ts, and the recording each gives for the input typed.

type Statement = {
  prints: string;
  /** How many lines it reads, printing each one. */
  reads: 0 | 1 | 2;
  /** Whether it reads once a call returns, so waiting there pauses back on the caller's line. */
  afterCall: boolean;
};

export type Program = {
  compiles: boolean;
  printsBeforeFirstStep: string;
  statements: Statement[];
  end: Extract<RunEnd, { exitCode: number } | { crashed: string } | { stepLimit: number }>;
};

export type TypedInput = { lines: string[]; eof: boolean };

const TYPES: Recording['types'] = [{ typeName: 'struct node', fields: [] }];

const CALLED_LINES_FROM = 100;

const stepAt = (line: number, output = ''): Step => ({
  ...(line < CALLED_LINES_FROM ? { function: 'main', depth: 0 } : { function: 'called', depth: 1 }),
  line,
  output,
  variables: {},
  heap: {},
});

/** What recording `program` gives with `input`: its nth statement is on line n, and calls line 100 + n. */
export const recordingOf = (program: Program, input: TypedInput): Recording => {
  const lines = [...input.lines];
  const steps: Step[] = [];
  let { end }: { end: RunEnd } = program;
  program.statements.every(({ prints, reads, afterCall }, index) => {
    const line = index + 1;
    const calls = reads > 0 && afterCall;
    if (calls) steps.push(stepAt(line));
    const step = stepAt(calls ? CALLED_LINES_FROM + line : line, prints);
    steps.push(step);
    const read = lines.splice(0, reads);
    step.output += read.map((text) => `read ${text}\n`).join('');
    if (read.length === reads) return true;
    if (input.eof) {
      step.output += 'read nothing\n';
      return true;
    }
    end = calls ? { waitingForInput: true, at: stepAt(line) } : { waitingForInput: true };
    return false;
  });
  return { steps, outputBeforeFirstStep: program.printsBeforeFirstStep, end, types: TYPES };
};

/** The program in a few words, such as `prints "a"; reads 1; then {"exitCode":0}`. */
export const describeProgram = (program: Program) => {
  if (!program.compiles) return "doesn't compile";
  const { printsBeforeFirstStep: first, statements, end } = program;
  return [
    ...(first ? [`first prints ${JSON.stringify(first)}`] : []),
    ...statements.map(({ prints, reads, afterCall }, i) => {
      const reading = reads ? `, reads ${reads}${afterCall ? ' after a call' : ''}` : '';
      return `line ${i + 1} prints ${JSON.stringify(prints)}${reading}`;
    }),
    `then ${JSON.stringify(end)}`,
  ].join('; ');
};
