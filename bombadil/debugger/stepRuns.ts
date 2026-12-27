// How a debugger session's end shows in the console, and the run of steps one
// source and input path go through, merged across sessions for
// sameProgramSameSteps. stepWatch.ts re-exports both.

/** The console line Ctrl+C prints when it stops a running session; `The program was stopped after ...` is another ending. */
export const STOPPED_LINE = 'The program was stopped.';

const ENDINGS: readonly RegExp[] = [
  /^The program finished with exit code -?\d+\.$/,
  /^The program crashed: /,
  /^The program was stopped after /,
  /^The program was stopped because /,
  /^The program could not be run: /,
  /^The program was stopped\.$/,
];

/** The console line that reports how a program ended, or null. */
export function endLineOf(line: string): string | null {
  return ENDINGS.some((ending) => ending.test(line)) ? line : null;
}

/**
 * The lines a source stepped through on some input path, null where a step was
 * loaded but not shown. `stop`: the program ended, or waited for input, after
 * the last of them; null while that is not known.
 */
export type Run = { lines: readonly (number | null)[]; stop: null | 'ended' | 'waiting' };

/**
 * The most known of two runs of the same source and path, or null when they
 * contradict each other: another line at some step, a stop before the other
 * run's last step, or an end where the other waited. A null line or stop
 * agrees with anything and is filled in from the other run. Returns `known`
 * itself when it already knew everything `seen` shows.
 */
export function mergeRuns(known: Run, seen: Run): Run | null {
  const [short, long] = seen.lines.length > known.lines.length ? [known, seen] : [seen, known];
  const agrees = (line: number | null, i: number): boolean => {
    const other = long.lines[i];
    return line === null || other === null || line === other;
  };
  if (!short.lines.every(agrees)) return null;
  if (short.lines.length < long.lines.length && short.stop !== null) return null;
  if (short.stop !== null && long.stop !== null && short.stop !== long.stop) return null;
  const lines = long.lines.map((line, i) => line ?? short.lines[i] ?? null);
  const stop = long.stop ?? short.stop;
  const unchanged = stop === known.stop && lines.length === known.lines.length && lines.every((line, i) => line === known.lines[i]);
  return unchanged ? known : { lines, stop };
}
