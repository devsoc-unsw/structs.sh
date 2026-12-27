// The edits the debugger spec appends to a program, and what compiling the
// edited text should do. Pure, so it is unit tested in Node.
import type { ExpectedOutcome, Program } from './compileWatch.ts';

export type EditKind = 'comment' | 'unusedVariable' | 'syntaxError' | 'undeclaredName' | 'strayBrace';

/**
 * Text appended at the end of the file. The first two keep the outcome; the
 * last three always break compilation. None is a prefix of another, so an
 * edited text splits into snippets one way only.
 */
export const EDIT_SNIPPETS: Record<EditKind, string> = {
  comment: '\n// edited by bombadil\n',
  unusedVariable: '\nstatic int bombadilUnused;\n',
  syntaxError: '\nint bombadilBroken = ;\n',
  undeclaredName: '\nint bombadilUndeclared(void) { return bombadilMissing; }\n',
  strayBrace: '\n}\n',
};

export const BREAKING_EDITS: readonly EditKind[] = ['syntaxError', 'undeclaredName', 'strayBrace'];

const EDIT_KINDS = Object.keys(EDIT_SNIPPETS) as EditKind[];

/** The snippets `tail` is made of, in order, or null when it is not whole snippets. */
function snippetsOf(tail: string): EditKind[] | null {
  const kinds: EditKind[] = [];
  let rest = tail;
  while (rest !== '') {
    const kind = EDIT_KINDS.find((k) => rest.startsWith(EDIT_SNIPPETS[k]));
    if (kind === undefined) return null;
    kinds.push(kind);
    rest = rest.slice(EDIT_SNIPPETS[kind].length);
  }
  return kinds;
}

function expectedOfText(
  original: { source: string; expected: ExpectedOutcome },
  text: string,
): ExpectedOutcome {
  if (text === original.source) return original.expected;
  if (!text.startsWith(original.source)) return 'either';
  const kinds = snippetsOf(text.slice(original.source.length));
  if (kinds === null) return 'either';
  const breaks = kinds.some((kind) => BREAKING_EDITS.includes(kind));
  return breaks || original.expected === 'compileError' ? 'compileError' : original.expected;
}

/** What compiling `text` in file `original.name` should do. */
export function programOfText(
  original: { name: string; source: string; expected: ExpectedOutcome },
  text: string,
): Program {
  return { name: original.name, expected: expectedOfText(original, text) };
}
