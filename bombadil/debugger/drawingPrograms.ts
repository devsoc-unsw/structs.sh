// The trees the drawing spec (2c.4) expects at a line: for a generated
// program from its own text (drawingHeap.ts), for an unedited known program
// from a table written by hand from its C source. Pure, so it is unit
// tested in Node.
import { expectedTrees } from './drawingGraph.ts';
import { heapAt } from './drawingHeap.ts';
import { isDrawingSource, MAX_VALUE, MIN_VALUE, type PointerField } from './drawingProgram.ts';
import { PROGRAM_SOURCES } from './programs.ts';

/** The file the spec writes its programs into. */
export const DRAWING_FILE = 'drawing.c';

type Known = { field: PointerField; trees: Readonly<Record<number, readonly string[]>> };

/**
 * By source line of main, the trees at that line with the program's first
 * Next Node, for every line at which the picture is the same whenever it is
 * shown. `tree` or `list` may still be NULL, so it labels nothing.
 */
const KNOWN: Readonly<Record<string, Known>> = {
  'bst.c': {
    field: 'left',
    trees: {
      26: [],
      27: [],
      28: ['5<-tree'],
      29: ['3(5<-tree)'],
      30: ['3(5<-tree)', '8'],
      31: ['3(5<-tree)', '8'],
    },
  },
  // Three prepends, reverse at 37, delete_first at 38.
  'delete.c': {
    field: 'next',
    trees: {
      33: [],
      34: [],
      35: ['3<-list'],
      36: ['3(2<-list)'],
      37: ['3(2(1<-list))'],
      38: ['1(2(3<-list))'],
      39: ['1(2<-list)'],
      40: ['1(2<-list)'],
    },
  },
  'append.c': {
    field: 'next',
    trees: {
      28: [],
      29: [],
      30: ['1<-list'],
      31: ['2(1<-list)'],
      32: ['3(2(1<-list))'],
    },
  },
  // Line 17 is the loop, shown once per turn: left out.
  'loop_prepend.c': {
    field: 'next',
    trees: {
      16: [],
      18: ['1(2(3<-list))'],
      19: ['1(2(3<-list))', '8(9<-other)'],
      20: ['1(2(3<-list))', '8(9<-other)'],
    },
  },
};

export const KNOWN_PROGRAMS: readonly string[] = Object.keys(KNOWN);

/**
 * The drawn texts that only malloc can have left in a node of a generated
 * program: whole numbers no such program sets. None for any other program.
 */
export function leftoversIn(text: string, drawn: readonly string[]): string[] {
  if (!isDrawingSource(text)) return [];
  return drawn.filter((shown) => /^-?\d+$/.test(shown) && (Number(shown) < MIN_VALUE || Number(shown) > MAX_VALUE));
}

/** The trees the drawing must show at this line, or null when they are not known. */
export function treesAt(name: string, text: string, line: number, field: PointerField | null): readonly string[] | null {
  if (field === null) return null;
  if (isDrawingSource(text)) {
    const heap = heapAt(text, line);
    return heap && expectedTrees(heap, field);
  }
  const known = Object.hasOwn(KNOWN, name) ? KNOWN[name] : null;
  if (!known || text !== PROGRAM_SOURCES[name] || field !== known.field) return null;
  return Object.hasOwn(known.trees, line) ? known.trees[line] : null;
}
