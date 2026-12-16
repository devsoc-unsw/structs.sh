/**
 * How a reading of the tree drawing (tree-view.ts) is held and written out for assertions: the nodes and edges
 * as read, `describeTreeView`, the notation the specs compare, and `restingTree`, today's layout of a tree at
 * rest. It knows nothing about the drawing's markup.
 */

/** One node as drawn: shown when its circle or its number is drawn. */
export interface TreeNodeView {
  /** The value its number shows, `?` when it has no number. */
  value: string;
  /** Its value, with `#k` added when another drawn node has the same value (k counts from the left, from 1). */
  label: string;
  /** The grid spot it is nearest: column (x = 40 + 64 × column) and depth (y = 40 + 75 × depth). */
  column: number;
  depth: number;
  /** `plain`, `outline` (accent outline), `lit` (filled with accent), `red` (danger outline), or its fill/outline/number roles. */
  colour: string;
  /** What else is off about it compared with today's build (`moved +3,0`, `opacity 0.50/1.00`, `no number`, ...). */
  marks: string[];
}

/** One edge as drawn: a line with an arrowhead, from one node to another. */
export interface TreeEdgeView {
  /** The label of the node it starts from, else the grid spot `·column,depth` it starts from, else `?`. */
  from: string;
  /** The label of the node its tip reaches, else `↙` or `↘` for the stub spot below `from`, else the grid spot `·column,depth`, else `?`. */
  to: string;
  /** For ordering: the column of each end, -1 when it is at no spot. */
  fromColumn: number;
  toColumn: number;
  /** `plain`, `lit`, or its line/arrowhead roles. */
  colour: string;
  /** What is off about it compared with today's build (`3 off today's line 50% along`, `no arrowhead`, ...). */
  marks: string[];
}

export interface TreeView {
  /** Drawn nodes, by column, then depth. */
  nodes: TreeNodeView[];
  /** Drawn edges, by the column they start from, then the column they reach. */
  edges: TreeEdgeView[];
  /** Any other shape drawn on the canvas, described. Today's build draws none. */
  stray: string[];
}

/**
 * A tree drawing written out for assertions.
 *
 * - `nodes`: each node as `<value>@<column>,<depth>`, left to right (by column, then depth), with its colour in
 *   brackets unless plain and any marks after it: `20[outline]@1,0`, `30[lit]@2,1`, `40[red]@3,2`,
 *   `10[moved +3,0]@0,1`. A value drawn twice is told apart as `20#1` and `20#2`.
 * - `edges`: each edge as `<from>→<to>`, with `[lit]` when lit and any marks: `20→10`, `20→30[lit]`. An edge to a
 *   child the node doesn't have points at a stub spot, 32 left or right of the node and 75 below it: `20→↙[lit]`,
 *   `80→↘[lit]`. Any other end at no drawn node is the grid spot it is at, `20→·1,2` (an edge left pointing at
 *   where a freed node was), or `?`.
 * - `stray`: any other shape drawn; '' in today's build.
 */
export interface DescribedTree {
  nodes: string;
  edges: string;
  stray: string;
}

const bracket = (colour: string, marks: string[]): string => {
  const all = [...(colour === 'plain' ? [] : [colour]), ...marks];
  return all.length ? `[${all.join(' ')}]` : '';
};

export const describeTreeView = (view: TreeView): DescribedTree => ({
  nodes: view.nodes.map((node) => `${node.label}${bracket(node.colour, node.marks)}@${node.column},${node.depth}`).join(' '),
  edges: view.edges.map((edge) => `${edge.from}→${edge.to}${bracket(edge.colour, edge.marks)}`).join(' '),
  stray: view.stray.join(' '),
});

/** A binary search tree: a value and its two subtrees. */
export interface Bst {
  value: number;
  left?: Bst;
  right?: Bst;
}

/** The tree that inserting `values` in order builds; a value already there is skipped, as a share link's are. */
export const bstOf = (values: readonly number[]): Bst | undefined => {
  let root: Bst | undefined;
  for (const value of values) {
    if (!root) {
      root = { value };
      continue;
    }
    for (let at = root; ; ) {
      if (value === at.value) break;
      const side = value < at.value ? 'left' : 'right';
      const next = at[side];
      if (!next) {
        at[side] = { value };
        break;
      }
      at = next;
    }
  }
  return root;
};

/** The values of `tree` in preorder, as its share link lists them. */
export const preorderOf = (tree?: Bst): number[] => (tree ? [tree.value, ...preorderOf(tree.left), ...preorderOf(tree.right)] : []);

/**
 * `tree` drawn at rest in today's layout: each node plain at its place in order (column) and its depth, and a
 * plain edge from each node to each child. Edges are ordered as `describeTreeView` orders them.
 */
export const restingTree = (tree?: Bst): DescribedTree => {
  const placed: { value: number; column: number; depth: number }[] = [];
  const edges: { from: number; to: number; fromColumn: number; toColumn: number }[] = [];
  const columnOf = new Map<number, number>();
  const place = (node: Bst | undefined, depth: number) => {
    if (!node) return;
    place(node.left, depth + 1);
    columnOf.set(node.value, placed.length);
    placed.push({ value: node.value, column: placed.length, depth });
    place(node.right, depth + 1);
  };
  place(tree, 0);
  const link = (node?: Bst) => {
    if (!node) return;
    for (const child of [node.left, node.right]) {
      if (child) edges.push({ from: node.value, to: child.value, fromColumn: columnOf.get(node.value) ?? -1, toColumn: columnOf.get(child.value) ?? -1 });
    }
    link(node.left);
    link(node.right);
  };
  link(tree);
  edges.sort((p, q) => p.fromColumn - q.fromColumn || p.toColumn - q.toColumn);
  return {
    nodes: placed.map((node) => `${node.value}@${node.column},${node.depth}`).join(' '),
    edges: edges.map((edge) => `${edge.from}→${edge.to}`).join(' '),
    stray: '',
  };
};
