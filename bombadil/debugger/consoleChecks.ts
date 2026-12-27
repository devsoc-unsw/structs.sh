// Whether the debugger console shows the right lines for what was typed and
// how the program should run (consoleWatch.ts, stdinRun.ts): the echoed lines
// and the program's own, interleaved in the order things happened. Pure, so
// it is unit tested in Node.
import { PROMPT, type ConsoleWatch } from './consoleWatch.ts';
import { isSessionCommand } from './debuggerChecks.ts';
import { endLineOf, STOPPED_LINE } from './stepWatch.ts';
import type { ExpectedRun } from './stdinRun.ts';

type Session = Exclude<ConsoleWatch, { status: 'noSession' }>;
type KnownRun = Exclude<ExpectedRun, { status: 'unknown' }>;

/** A line typed at the prompt after the session ended: it comes after the end line, the session's own lines before it. */
const isPromptLine = (line: string): boolean => line.startsWith(PROMPT);

/** Whether an echoed line may come here: in a closed session, prompt lines only after the end line, the others only before. */
const fitsEnd = (watch: Session, echoedLine: string, endShown: boolean): boolean =>
  watch.status === 'open' || isPromptLine(echoedLine) === endShown;

/**
 * Whether `lines` interleave all of `watch.echoed` and all of `program`, each
 * in order. In a closed session the last program line is the end line. Every
 * way an echoed line equal to a program line may be matched is tried: the
 * set holds how many echoed lines can have been matched so far.
 */
function interleaves(watch: Session, program: readonly string[], lines: readonly string[]): boolean {
  const { echoed } = watch;
  if (lines.length !== echoed.length + program.length) return false;
  let reachable = new Set([0]);
  lines.forEach((line, i) => {
    const next = new Set<number>();
    for (const e of reachable) {
      const p = i - e;
      const endShown = watch.status === 'closed' && p === program.length;
      if (e < echoed.length && echoed[e] === line && fitsEnd(watch, line, endShown)) next.add(e + 1);
      if (p < program.length && program[p] === line) next.add(e);
    }
    reachable = next;
  });
  return reachable.has(echoed.length);
}

/** The end line a closed session must show and whether this one is it: Ctrl+C's own line exactly when stopped. */
function isEndFor(watch: Session, line: string): boolean {
  if (watch.status !== 'closed' || endLineOf(line) === null) return false;
  return (line === STOPPED_LINE) === (watch.how === 'stopped');
}

/**
 * For a program not modelled: the echoed lines appear in order among the
 * others, with one end line exactly when the session is closed.
 */
function showsUnknownRun(watch: Session, lines: readonly string[]): boolean {
  const { echoed } = watch;
  // Each entry: echoed lines matched and whether the end line was shown.
  let reachable: [number, boolean][] = [[0, false]];
  for (const line of lines) {
    const next = new Map<string, [number, boolean]>();
    const add = (e: number, endShown: boolean) => next.set(`${e}:${endShown}`, [e, endShown]);
    for (const [e, endShown] of reachable) {
      if (e < echoed.length && echoed[e] === line && fitsEnd(watch, line, endShown)) add(e + 1, endShown);
      if (!endShown && isEndFor(watch, line)) add(e, true);
      else if (!endShown && endLineOf(line) === null) add(e, false);
    }
    reachable = Array.from(next.values());
  }
  return reachable.some(([e, endShown]) => e === echoed.length && endShown === (watch.status === 'closed'));
}

/**
 * The program lines the console may show: any first part of the output while
 * the session runs or after Ctrl+C, all of it once finished, then the end
 * line. A string when the watch rules the run out.
 */
function programLinesFor(watch: Session, run: KnownRun): (readonly string[])[] | string {
  const output = run.status === 'ends' ? run.output : [];
  const firstParts = Array.from({ length: output.length + 1 }, (_, n) => output.slice(0, n));
  if (watch.status === 'open') return firstParts;
  if (watch.how === 'stopped') return firstParts.map((part) => [...part, STOPPED_LINE]);
  if (run.status === 'waits') return 'the program ended while it should wait for more input';
  return [[...output, `The program finished with exit code ${run.exitCode}.`]];
}

const describeRun = (watch: Session, run: ExpectedRun): string => {
  const { lines, eof } = watch.input;
  const input = `input ${JSON.stringify(lines)}${eof ? ' then end of input' : ''}`;
  const expected = run.status === 'ends' ? `${JSON.stringify(run.output)} with exit code ${run.exitCode}` : run.status;
  return `${input}, echoed ${JSON.stringify(watch.echoed)}, expected ${expected} (${watch.status === 'closed' ? watch.how : 'running'})`;
};

/** Whether the console lines are the right ones for this watch and expected run: null when fine, else the reason. */
export function consoleProblem(watch: ConsoleWatch, run: ExpectedRun, consoleLines: readonly string[]): string | null {
  if (watch.status === 'noSession') return null;
  const lines = consoleLines.filter((line) => !isSessionCommand(line));
  const shown = `shown ${JSON.stringify(lines)}`;
  if (run.status === 'unknown') {
    return showsUnknownRun(watch, lines) ? null : `${describeRun(watch, run)}: ${shown}`;
  }
  const candidates = programLinesFor(watch, run);
  if (typeof candidates === 'string') return `${describeRun(watch, run)}: ${candidates}, ${shown}`;
  return candidates.some((program) => interleaves(watch, program, lines)) ? null : `${describeRun(watch, run)}: ${shown}`;
}
