// Whether the debugger console shows the right text for what was typed and
// how the program should run (consoleWatch.ts, stdinRun.ts): the echoed lines
// and the program's own output, interleaved in the order things happened.
// Output without a newline at its end, such as a prompt, is continued on its
// console line by what comes next, mostly the line typed in answer (B13).
// Pure, so it is unit tested in Node.
import { PROMPT, type ConsoleWatch } from './consoleWatch.ts';
import { isSessionCommand } from './debuggerChecks.ts';
import { appendText, EMPTY_CONSOLE, type ConsoleText } from './shellWatch.ts';
import { endLineOf, STOPPED_LINE, type StepWatch } from './stepWatch.ts';
import type { ExpectedRun } from './stdinRun.ts';

type Session = Exclude<ConsoleWatch, { status: 'noSession' }>;
type KnownRun = Exclude<ExpectedRun, { status: 'unknown' }>;

/**
 * How much of the program's output the steps taken so far have shown.
 * Stepping past a statement shows what it printed, so before the first step
 * there is `none`; a step or buffer that found the program waiting for input,
 * or its end, has shown `all`; in between it is `some` first part.
 */
export type OutputShown = 'none' | 'some' | 'all';

export function outputShownOf(step: StepWatch): OutputShown {
  switch (step.status) {
    case 'waiting':
    case 'finished':
      return 'all';
    case 'ready':
    case 'stopped':
      return step.steps.length === 0 ? 'none' : 'some';
    // The output of a step comes just before the step itself.
    case 'fetching':
    case 'fetchingThenPlay':
    case 'buffering':
    case 'noSession':
    case 'broken':
      return 'some';
    default:
      return step satisfies never;
  }
}

/** What the stepping says about the console. `readsInput`: the program may read stdin, so it may leave a prompt that a typed line continues. */
export type Stepped = { shown: OutputShown; readsInput: boolean };

/** A line typed at the prompt after the session ended: it comes after the end line, the session's own lines before it. */
const isPromptLine = (line: string): boolean => line.startsWith(PROMPT);

/** Whether an echoed line may come here: in a closed session, prompt lines only after the end line, the others only before. */
const fitsEnd = (watch: Session, echoedLine: string, endShown: boolean): boolean =>
  watch.status === 'open' || isPromptLine(echoedLine) === endShown;

/** Whether the console could show `text` first and then `lines`, the last line of `text` perhaps still to be continued. */
function isStartOf(text: ConsoleText, lines: readonly string[]): boolean {
  const last = text.lines.length - 1;
  return text.lines.every((line, i) =>
    i === last && text.open ? (lines[i]?.startsWith(line) ?? false) : lines[i] === line,
  );
}

/**
 * Whether `lines` are what the console shows for some interleaving of all of
 * `watch.echoed` and all the pieces of `program`, each in order. In a closed
 * session the last piece is the end line. Every order that fits the lines is
 * tried, as an echoed line may look like output.
 */
function interleaves(watch: Session, program: readonly string[], lines: readonly string[]): boolean {
  const { echoed } = watch;
  type Way = { typed: number; text: ConsoleText };
  let ways: Way[] = [{ typed: 0, text: EMPTY_CONSOLE }];
  for (let i = 0; i < echoed.length + program.length; i += 1) {
    const next = new Map<string, Way>();
    const add = (typed: number, text: ConsoleText): void => {
      if (!isStartOf(text, lines)) return;
      // Text that `lines` start with is known by where it stops.
      const key = `${typed}:${text.lines.length}:${text.lines.at(-1)?.length}:${text.open}`;
      next.set(key, { typed, text });
    };
    for (const { typed, text } of ways) {
      const printed = i - typed;
      const endShown = watch.status === 'closed' && printed === program.length;
      if (typed < echoed.length && fitsEnd(watch, echoed[typed], endShown)) {
        add(typed + 1, appendText(text, `${echoed[typed]}\n`));
      }
      if (printed < program.length) add(typed, appendText(text, program[printed]));
    }
    ways = Array.from(next.values());
  }
  return ways.some(({ text }) => text.lines.length === lines.length && text.lines.every((line, i) => line === lines[i]));
}

/** The end line a closed session must show and whether this one is it: Ctrl+C's own line exactly when stopped. */
function isEndFor(watch: Session, line: string): boolean {
  if (watch.status !== 'closed' || endLineOf(line) === null) return false;
  return (line === STOPPED_LINE) === (watch.how === 'stopped');
}

/**
 * For a program not modelled: the echoed lines appear in order among the
 * others, with one end line exactly when the session is closed. Blank lines
 * are not shown. In a program that reads input an echoed line may come after
 * a prompt on its console line; whatever it was, the typed line ends it.
 */
function showsUnknownRun(watch: Session, readsInput: boolean, lines: readonly string[]): boolean {
  const echoed = watch.echoed.filter((line) => line !== '');
  const isEcho = (line: string, typed: string): boolean =>
    line === typed || (readsInput && !isPromptLine(typed) && endLineOf(line) === null && line.endsWith(typed));
  // Each entry: echoed lines matched and whether the end line was shown.
  let reachable: [number, boolean][] = [[0, false]];
  for (const line of lines) {
    const next = new Map<string, [number, boolean]>();
    const add = (e: number, endShown: boolean) => next.set(`${e}:${endShown}`, [e, endShown]);
    for (const [e, endShown] of reachable) {
      if (e < echoed.length && isEcho(line, echoed[e]) && fitsEnd(watch, echoed[e], endShown)) add(e + 1, endShown);
      if (!endShown && isEndFor(watch, line)) add(e, true);
      else if (!endShown && endLineOf(line) === null) add(e, false);
    }
    reachable = Array.from(next.values());
  }
  return reachable.some(([e, endShown]) => e === echoed.length && endShown === (watch.status === 'closed'));
}

/** The end as the page prints it: always on a line of its own. */
const endPiece = (line: string): string => `\n${line}\n`;

/**
 * The output the console may show: as much as the steps taken have shown
 * while the session runs or after Ctrl+C, all of it once finished, then the
 * end line. A string when the watch rules the run out.
 */
function programPiecesFor(watch: Session, run: KnownRun, shown: OutputShown): (readonly string[])[] | string {
  const { output } = run;
  const least = shown === 'all' ? output.length : 0;
  const most = shown === 'none' ? 0 : output.length;
  const firstParts = Array.from({ length: most - least + 1 }, (_, n) => output.slice(0, least + n));
  if (watch.status === 'open') return firstParts;
  if (watch.how === 'stopped') return firstParts.map((part) => [...part, endPiece(STOPPED_LINE)]);
  if (run.status === 'waits') return 'the program ended while it should wait for more input';
  return [[...output, endPiece(`The program finished with exit code ${run.exitCode}.`)]];
}

const describeExpected = (run: ExpectedRun, { shown }: Stepped): string => {
  switch (run.status) {
    case 'unknown':
      return 'unknown';
    case 'waits':
      return `${shown} of ${JSON.stringify(run.output)}, then waiting`;
    case 'ends':
      return `${shown} of ${JSON.stringify(run.output)} with exit code ${run.exitCode}`;
    default:
      return run satisfies never;
  }
};

const describeRun = (watch: Session, run: ExpectedRun, stepped: Stepped): string => {
  const { lines, eof } = watch.input;
  const input = `input ${JSON.stringify(lines)}${eof ? ' then end of input' : ''}`;
  const status = watch.status === 'closed' ? watch.how : 'running';
  return `${input}, echoed ${JSON.stringify(watch.echoed)}, expected ${describeExpected(run, stepped)} (${status})`;
};

const withoutCommands = (consoleLines: readonly string[]): readonly string[] =>
  consoleLines.filter((line) => !isSessionCommand(line));

/** Whether the console lines are the right ones for this watch, expected run and stepping: null when fine, else the reason. */
export function consoleProblem(
  watch: ConsoleWatch,
  run: ExpectedRun,
  stepped: Stepped,
  consoleLines: readonly string[],
): string | null {
  if (watch.status === 'noSession') return null;
  const lines = withoutCommands(consoleLines);
  const problem = `${describeRun(watch, run, stepped)}: shown ${JSON.stringify(lines)}`;
  if (run.status === 'unknown') return showsUnknownRun(watch, stepped.readsInput, lines) ? null : problem;
  const candidates = programPiecesFor(watch, run, stepped.shown);
  if (typeof candidates === 'string') return `${problem}: ${candidates}`;
  return candidates.some((program) => interleaves(watch, program, lines)) ? null : problem;
}

/**
 * Within a session text is only ever added at the console's end, so what it
 * showed before must still come first. This is what puts a line typed at a
 * prompt after it, and one typed before the prompt was shown before it. Null
 * when fine, else the reason.
 */
export function growthProblem(before: readonly string[], now: readonly string[]): string | null {
  const [shown, lines] = [withoutCommands(before), withoutCommands(now)];
  if (isStartOf({ lines: shown, open: true }, lines)) return null;
  return `the console showed ${JSON.stringify(shown)}, which should still come first, shown ${JSON.stringify(lines)}`;
}
