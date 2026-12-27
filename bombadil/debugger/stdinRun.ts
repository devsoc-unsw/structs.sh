// What the two console-reading programs (sum_input.c and the bundled
// list_length_recursive.c) print for the input that has reached them, or that
// they still wait for more. Pure, so it is unit tested in Node.

/** What reached the program: each line without its newline, and whether Ctrl+D ended the input. */
export type ProgramInput = { lines: readonly string[]; eof: boolean };

export type ExpectedRun =
  // Not a program modelled here.
  | { status: 'unknown' }
  // It will stop at a scanf for more input.
  | { status: 'waits' }
  // Its console lines, blank ones dropped, without the end line.
  | { status: 'ends'; output: readonly string[]; exitCode: number };

/** One scanf("%d"): a number, a mismatch (the rest stays unread), the end of the input, or more text needed. */
type Scanned = { kind: 'number'; value: number } | { kind: 'mismatch' } | { kind: 'eof' } | { kind: 'more' };

type Reader = () => Scanned;

/** A reader over the text sent so far; every line ends with its newline. */
function readerOf(input: ProgramInput): Reader {
  const text = input.lines.map((line) => `${line}\n`).join('');
  let at = 0;
  const outOfText = (): Scanned => (input.eof ? { kind: 'eof' } : { kind: 'more' });
  return () => {
    while (at < text.length && /\s/.test(text[at])) at += 1;
    if (at === text.length) return outOfText();
    // Every line ends with a newline, so a sign or number never runs into the end of the text.
    const match = /^[+-]?\d+/.exec(text.slice(at));
    if (match === null) return { kind: 'mismatch' };
    at += match[0].length;
    return { kind: 'number', value: Number(match[0]) };
  };
}

const ends = (output: readonly string[], exitCode: number): ExpectedRun => ({ status: 'ends', output, exitCode });

/** Sums numbers until scanf fails, then prints `total N`. */
function sumInput(read: Reader): ExpectedRun {
  let total = 0;
  for (;;) {
    const scanned = read();
    if (scanned.kind === 'more') return { status: 'waits' };
    if (scanned.kind !== 'number') return ends([`total ${total}`], 0);
    total += scanned.value;
  }
}

const SIZE_PROMPT = 'Enter list size: ';

/**
 * Reads a size, then up to that many values (stopping at the first that
 * fails), and prints the list and its length. Its prompts have no newline, so
 * they join the next line printed. Errors go to stderr, which is shown before
 * the buffered prompt.
 */
function listLength(read: Reader): ExpectedRun {
  const size = read();
  if (size.kind === 'more') return { status: 'waits' };
  if (size.kind === 'mismatch') return ends(['error: failed to read list size', SIZE_PROMPT], 1);
  // scanf returns EOF (not 0) at the end of the input, so the size stays 0.
  const count = size.kind === 'number' ? size.value : 0;
  if (count < 0) return ends(['error: invalid list size', SIZE_PROMPT], 1);
  const values: number[] = [];
  while (values.length < count) {
    const value = read();
    if (value.kind === 'more') return { status: 'waits' };
    if (value.kind !== 'number') break;
    values.push(value.value);
  }
  const list = [...values.map((value) => `${value} -> `), 'X'].join('');
  const asked = count > 0 ? 'Enter list values: ' : '';
  return ends([`${SIZE_PROMPT}${asked}List: ${list}`, `Length of linked list: ${values.length}`], 0);
}

const MODELS: Record<string, (read: Reader) => ExpectedRun> = {
  'sum_input.c': sumInput,
  'list_length_recursive.c': listLength,
};

/** How the program named `programName` runs on `input`: it waits for more, ends with these lines, or is unknown. */
export function expectedRun(programName: string, input: ProgramInput): ExpectedRun {
  return Object.hasOwn(MODELS, programName) ? MODELS[programName](readerOf(input)) : { status: 'unknown' };
}

/**
 * What decides the steps the program takes on `input`: how each scanf it
 * reaches goes, with the list program's size but no other number, as those
 * only change what is stored and printed. Inputs with the same path step
 * through the same lines. Null for a program not modelled here.
 */
export function pathOf(programName: string, input: ProgramInput): string | null {
  if (!Object.hasOwn(MODELS, programName)) return null;
  const read = readerOf(input);
  const scans: string[] = [];
  MODELS[programName](() => {
    const scanned = read();
    const isSize = programName === 'list_length_recursive.c' && scans.length === 0;
    scans.push(scanned.kind === 'number' && isSize ? `size ${scanned.value}` : scanned.kind);
    return scanned;
  });
  return scans.join(', ');
}
