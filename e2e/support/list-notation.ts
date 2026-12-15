/**
 * How a reading of the linked list drawing (list-view.ts) is held and written out for assertions: the nodes,
 * arrows and pointers as read, and `describeList`, the notation the specs compare. It knows nothing about the
 * drawing's markup.
 */

/** One node's arrow as drawn. */
export interface ListArrow {
  /** `straight`, or `curved` when its middle is more than 1 unit off the line between its ends. */
  kind: 'straight' | 'curved';
  /** The label of the node its tip lands on (see `ListView.nodes`), or null when it lands on none. */
  to: string | null;
  /** What is off about it compared with today's build, e.g. `start +3,0` or `opacity 0.50`; empty when nothing. */
  marks: string[];
}

/** One node as drawn: shown when its circle, its number or its arrow is drawn. */
export interface ListNode {
  /** The value its number shows, `?` when it has no number element. */
  value: string;
  /** Its value, with `#k` added when another drawn node has the same value (k counts from the left, from 1). */
  label: string;
  /** `row`, or `below` the row (where insert and prepend first draw a node). */
  row: 'row' | 'below';
  /** Its place on the row, or for a node below it the gap it is under. */
  place: number;
  /** Its circle's colour role (`plain`, `accent`, `danger`, or the raw colour). */
  colour: string;
  /** What else is off about the node compared with today's build (`label danger`, `no number`, `moved +3,0`, ...). */
  marks: string[];
  /** Its arrow, or null when the arrow is hidden. */
  arrow: ListArrow | null;
}

export interface ListPointer {
  name: 'curr' | 'prev';
  /** The row place it sits under. */
  place: number;
  marks: string[];
}

export interface ListView {
  /** The word `head`: null when it is hidden, else what is off about it. */
  headLabel: string[] | null;
  headArrow: ListArrow | null;
  /** Drawn nodes, left to right. */
  nodes: ListNode[];
  /** The visible pointers, `curr` first. */
  pointers: ListPointer[];
  /** Any other shape drawn on the canvas, described. Today's build draws none. */
  stray: string[];
}

/**
 * A view written out for assertions.
 *
 * - `head`: where the head arrow points, `→10` (straight) or `⌒20` (curved), or `hidden`; then any marks on the
 *   arrow and `[label ...]` for anything off about the word `head` itself.
 * - `row`: the nodes on the row by place, `·` for an empty place. A node is its value, with its colour role in
 *   brackets unless plain (`20[accent]`, `10[danger]`) and any other marks, then its arrow: `→30` straight to 30,
 *   `⌒40` curved over to 40, nothing when hidden, `→?` when its tip lands on no node. A value drawn twice is
 *   told apart as `20#1` and `20#2` in arrows and pointers.
 * - `below`: a node below the row as `gap <g>: <node>`, under the space before row place g; '' when none.
 * - `pointers`: `curr@<node>` and `prev@<node>` for the node each sits under (`curr@place 4` for an empty place),
 *   in that order, each left out when hidden.
 * - `stray`: any other shape drawn; '' in today's build.
 */
export interface DescribedList {
  head: string;
  row: string;
  below: string;
  pointers: string;
  stray: string;
}

const describeArrow = (arrow: ListArrow): string => `${arrow.kind === 'curved' ? '⌒' : '→'}${arrow.to ?? '?'}${arrow.marks.length ? `[${arrow.marks.join(' ')}]` : ''}`;

const describeNode = (node: ListNode): string => {
  const marks = [...(node.colour === 'plain' ? [] : [node.colour]), ...node.marks];
  return `${node.value}${marks.length ? `[${marks.join(' ')}]` : ''}${node.arrow ? describeArrow(node.arrow) : ''}`;
};

export const describeList = (view: ListView): DescribedList => {
  const row = view.nodes.filter((node) => node.row === 'row');
  const places = new Map<number, string[]>();
  for (const node of row) places.set(node.place, [...(places.get(node.place) ?? []), describeNode(node)]);
  const last = Math.max(-1, ...row.map((node) => node.place));
  const first = Math.min(0, ...row.map((node) => node.place));
  const cells: string[] = [];
  for (let place = first; place <= last; place += 1) cells.push(places.get(place)?.join('+') ?? '·');
  const headLabel = view.headLabel === null ? ['label hidden'] : view.headLabel.map((mark) => `label ${mark}`);
  return {
    head: `${view.headArrow ? describeArrow(view.headArrow) : 'hidden'}${headLabel.length ? ` [${headLabel.join(' ')}]` : ''}`,
    row: cells.join(' '),
    below: view.nodes
      .filter((node) => node.row === 'below')
      .map((node) => `gap ${node.place}: ${describeNode(node)}`)
      .join(' '),
    pointers: view.pointers.map((pointer) => `${pointer.name}@${view.nodes.find((node) => node.row === 'row' && node.place === pointer.place)?.label ?? `place ${pointer.place}`}${pointer.marks.length ? `[${pointer.marks.join(' ')}]` : ''}`).join(' '),
    stray: view.stray.join(' '),
  };
};
