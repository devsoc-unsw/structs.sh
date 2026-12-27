// Checks for the console at the prompt (2c.2) against shellWatch.ts: the
// input, its mirror and the lines shown, and the gcc line a session prints.
// Pure, so it is unit tested in Node.
import type { Path } from './filesWatch.ts';
import { promptOf } from './shellRun.ts';
import type { ShellWatch } from './shellWatch.ts';

export type ShownConsole = { value: string; mirror: string; lines: readonly string[] };

const show = (value: unknown): string => JSON.stringify(value);

/** The first difference between two lists of lines, or null. */
function linesDifference(expected: readonly string[], shown: readonly string[]): string | null {
  const count = Math.max(expected.length, shown.length);
  for (let i = 0; i < count; i += 1) {
    if (expected[i] === shown[i]) continue;
    const lines = `${expected.length} lines expected, ${shown.length} shown`;
    const wanted = i < expected.length ? show(expected[i]) : 'nothing';
    const got = i < shown.length ? show(shown[i]) : 'nothing';
    return `console line ${i + 1}: expected ${wanted}, shown ${got} (${lines})`;
  }
  return null;
}

/** The first difference between the console and the model, or null. */
export function consoleDifference(watch: ShellWatch, shown: ShownConsole): string | null {
  switch (watch.status) {
    case 'prompt':
    case 'compiling': {
      const input = promptOf(watch.cwd) + watch.draft;
      if (shown.value !== input) return `console input: expected ${show(input)}, shown ${show(shown.value)}`;
      if (shown.mirror !== input) return `console input's mirror: expected ${show(input)}, shown ${show(shown.mirror)}`;
      return linesDifference(watch.text.lines, shown.lines);
    }
    // consoleWatch.ts (2b.3) covers a running program's lines.
    case 'running':
    case 'stopping':
      return null;
    default:
      return watch satisfies never;
  }
}

/** The line the page prints when a session starts. */
export const gccLineOf = (cwd: Path, name: string): string => `${promptOf(cwd)}gcc -g ${name} -o a`;

const isPromptGcc = (line: string): boolean => line.startsWith('structs.sh/') && line.includes(' % gcc ');

/** The one prompt-led gcc line a running session shows is `<prompt of cwd>gcc -g NAME -o a`; none or another prompt is a problem. */
export function sessionLineProblem(watch: ShellWatch, name: string, lines: readonly string[]): string | null {
  if (watch.status !== 'running' && watch.status !== 'stopping') return null;
  const expected = gccLineOf(watch.cwd, name);
  const found = lines.filter(isPromptGcc);
  if (found.length === 1 && found[0] === expected) return null;
  return `session line: expected exactly ${show(expected)}, shown ${found.length === 0 ? 'none' : found.map(show).join(', ')}`;
}
