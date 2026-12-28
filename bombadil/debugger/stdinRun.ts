// What the two console-reading programs (sum_input.c and the bundled
// list_length_recursive.c) print for the input that has reached them, up to
// their end or the read that waits for more. Pure, so it is unit tested in
// Node.

/** What reached the program: each line without its newline, and whether Ctrl+D ended the input. */
export type ProgramInput = { lines: readonly string[]; eof: boolean };

/**
 * `output` is what reaches the console, in the pieces it arrives in, newlines
 * included: nothing typed can come inside a piece, but a piece without a
 * newline at its end is continued by whatever comes next.
 */
export type ExpectedRun =
  // Not a program modelled here.
  | { status: 'unknown' }
  // It stops at a scanf for more input, having printed `output`.
  | { status: 'waits'; output: readonly string[] }
  // It comes to its end. `output` leaves out the end line.
  | { status: 'ends'; output: readonly string[]; exitCode: number };

/** One scanf("%d"): a number, a mismatch (the rest stays unread), the end of the input, or more text needed. */
type Scanned = { kind: 'number'; value: number } | { kind: 'mismatch' } | { kind: 'eof' } | { kind: 'more' };

/** The program's stdout, line-buffered: a piece is sent at a newline, and unfinished text by `flush`. */
type Output = { pieces: readonly string[]; print: (text: string) => void; printError: (text: string) => void; flush: () => void };

function lineBufferedOutput(): Output {
  const pieces: string[] = [];
  let pending = '';
  const sendUpTo = (end: number): void => {
    if (end > 0) pieces.push(pending.slice(0, end));
    pending = pending.slice(end);
  };
  return {
    pieces,
    print: (text) => {
      pending += text;
      sendUpTo(pending.lastIndexOf('\n') + 1);
    },
    // stderr is not buffered, so it does not wait for stdout's pending text.
    printError: (text) => void pieces.push(text),
    flush: () => sendUpTo(pending.length),
  };
}

type Reader = () => Scanned;

/**
 * A reader over the text sent so far; every line ends with its newline. It
 * fetches one line at a time, and only once the line before is used up;
 * `onFetch` hears of each fetch, also one that finds no more text.
 */
function readerOf(input: ProgramInput, onFetch: () => void): Reader {
  const text = input.lines.map((line) => `${line}\n`).join('');
  let at = 0;
  let fetched = 0;
  const hasNext = (): boolean => {
    if (at < fetched) return true;
    onFetch();
    fetched = text.indexOf('\n', at) + 1 || text.length;
    return at < fetched;
  };
  return () => {
    while (hasNext() && /\s/.test(text[at])) at += 1;
    if (at === text.length) return input.eof ? { kind: 'eof' } : { kind: 'more' };
    // Every line ends with a newline, so a sign or number never runs into the end of the text.
    const match = /^[+-]?\d+/.exec(text.slice(at));
    if (match === null) return { kind: 'mismatch' };
    at += match[0].length;
    return { kind: 'number', value: Number(match[0]) };
  };
}

type Stdio = Pick<Output, 'print' | 'printError'> & { read: Reader };

/** A program: its exit code, or 'waits' when a read needs more input. */
type Model = (io: Stdio) => number | 'waits';

/** Sums numbers until scanf fails, then prints `total N`. */
const sumInput: Model = ({ read, print }) => {
  let total = 0;
  for (;;) {
    const scanned = read();
    if (scanned.kind === 'more') return 'waits';
    if (scanned.kind !== 'number') break;
    total += scanned.value;
  }
  print(`total ${total}\n`);
  return 0;
};

/**
 * Asks for a size, then for that many values (stopping at the first that
 * fails), and prints the list and its length. Its prompts have no newline.
 */
const listLength: Model = ({ read, print, printError }) => {
  print('Enter list size: ');
  const size = read();
  if (size.kind === 'more') return 'waits';
  if (size.kind === 'mismatch') {
    printError('error: failed to read list size\n');
    return 1;
  }
  // scanf returns EOF (not 0) at the end of the input, so the size stays 0.
  const count = size.kind === 'number' ? size.value : 0;
  if (count < 0) {
    printError('error: invalid list size\n');
    return 1;
  }
  if (count > 0) print('Enter list values: ');
  const values: number[] = [];
  while (values.length < count) {
    const value = read();
    if (value.kind === 'more') return 'waits';
    if (value.kind !== 'number') break;
    values.push(value.value);
  }
  print('List: ');
  values.forEach((value) => print(`${value} -> `));
  print('X\n');
  print('\n');
  print(`Length of linked list: ${values.length}\n`);
  return 0;
};

const MODELS: Record<string, Model> = {
  'sum_input.c': sumInput,
  'list_length_recursive.c': listLength,
};

/**
 * How the program named `programName` runs on `input`: it waits for more or
 * ends, with the output so far, or is unknown. A read that has to fetch a
 * line sends the pending output first, whether or not there is one (B13).
 */
export function expectedRun(programName: string, input: ProgramInput): ExpectedRun {
  if (!Object.hasOwn(MODELS, programName)) return { status: 'unknown' };
  const { pieces, print, printError, flush } = lineBufferedOutput();
  const result = MODELS[programName]({ read: readerOf(input, flush), print, printError });
  if (result === 'waits') return { status: 'waits', output: pieces };
  flush();
  return { status: 'ends', output: pieces, exitCode: result };
}

const ignore = (): void => {};

/**
 * What decides the steps the program takes on `input`: how each scanf it
 * reaches goes, with the list program's size but no other number, as those
 * only change what is stored and printed. Inputs with the same path step
 * through the same lines. Null for a program not modelled here.
 */
export function pathOf(programName: string, input: ProgramInput): string | null {
  if (!Object.hasOwn(MODELS, programName)) return null;
  const read = readerOf(input, ignore);
  const scans: string[] = [];
  const readAndNote: Reader = () => {
    const scanned = read();
    const isSize = programName === 'list_length_recursive.c' && scans.length === 0;
    scans.push(scanned.kind === 'number' && isSize ? `size ${scanned.value}` : scanned.kind);
    return scanned;
  };
  MODELS[programName]({ read: readAndNote, print: ignore, printError: ignore });
  return scans.join(', ');
}
