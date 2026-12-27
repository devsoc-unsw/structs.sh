// Guided Bombadil actions for the graph visualiser: the shell's own actions,
// plus targeted Insert vertex, Delete vertex, Add edge and Delete edge runs
// (valid ones and ones the form must reject), skipping mid-run animations to
// completion so settled outcomes are exercised thoroughly, and visiting graph
// share links (including round-tripping the drawn graph). An open popup or
// menu takes priority so it never strands the run.
import {
  actions,
  extract,
  registerCustomAction,
  weighted,
  type ActionTemplate,
} from '@antithesishq/bombadil/browser';
import type { ActionGenerator } from '@antithesishq/bombadil';
import { popupOpen, visitSharePath, visualiserActions } from './actions.ts';
import { clickTarget, type ClickTarget } from './clickTarget.ts';
import {
  operationInputs,
  operationsCell,
  playbackCell,
  routeCell,
  SELECTORS,
} from './extractors.ts';
import {
  canonicalEdgeKey,
  GRAPH_CAPACITY,
  parseEdgeKey,
  reconstructSettledGraph,
  type GraphModel,
} from './graphChecks.ts';
import { graphCell } from './graphExtractor.ts';
import { encodeGraphShareSegment } from './graphShareChecks.ts';
import { collapsedMenuOpen } from './phoneActions.ts';
import { isSettledPlayback } from './playbackChecks.ts';
import { buildSharePath } from './shellChecks.ts';

const range = (n: number, from = 0): number[] => Array.from({ length: n }, (_, i) => from + i);

/** Twenty vertices 0..19 joined in a ring: the largest graph the client draws. */
const FULL_RING = [
  GRAPH_CAPACITY,
  ...range(GRAPH_CAPACITY),
  ...range(GRAPH_CAPACITY).flatMap((v) => [v, (v + 1) % GRAPH_CAPACITY]),
].join('-');

/** Valid, full, sparse 3-digit, empty, single-vertex and malformed graph share segments. */
const GRAPH_SHARE_SEGMENTS = [
  '4-1-2-3-4-1-2-2-3-3-4-4-1',
  '5-0-1-2-3-4-0-1-0-2-0-3-0-4',
  '6-0-1-2-3-4-5-0-1-2-3',
  FULL_RING,
  '3-123-456-789-789-123',
  '0',
  '1-0',
  '2-1-1',
  '2-1-2-1-1',
  '2-1-2-1-2-2-1',
  '1-5-5-6',
  '21-' + range(21).join('-'),
  'abc',
  '3-1-2',
];

const nextFrames = (win: Window): Promise<void> =>
  new Promise<void>((resolve) =>
    win.requestAnimationFrame(() => win.requestAnimationFrame(() => resolve())),
  );

/** Selects the `opName` radio (unless disabled), fills its inputs with `values`, and submits. */
async function runGraphOperation(
  doc: Document,
  win: Window,
  opName: string,
  values: readonly number[],
): Promise<void> {
  const section = doc.querySelector(SELECTORS.operations);
  if (!section) return;
  const radio = Array.from(section.querySelectorAll<HTMLElement>('[role="radio"]')).find(
    (candidate) => (candidate.textContent ?? '').trim().toLowerCase() === opName.toLowerCase(),
  );
  if (!radio || radio.hasAttribute('disabled') || radio.getAttribute('aria-disabled') === 'true') {
    return;
  }
  if (radio.getAttribute('aria-checked') !== 'true') {
    radio.click();
    await nextFrames(win);
  }
  const inputs = operationInputs(section).filter((input) => !input.disabled);
  if (inputs.length < values.length) return;
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  if (!setValue) return;
  values.forEach((value, i) => {
    setValue.call(inputs[i], String(value));
    inputs[i].dispatchEvent(new Event('input', { bubbles: true }));
  });
  // Let React commit the controlled input values before submitting the form.
  await nextFrames(win);
  section.querySelector<HTMLFormElement>('form')?.requestSubmit();
}

/** Runs Insert vertex or Delete vertex on `vertex`. */
const runGraphSingle = registerCustomAction(
  'runGraphSingle',
  (doc: Document, win: Window, opName: string, vertex: number) =>
    runGraphOperation(doc, win, opName, [vertex]),
);

/** Runs Add edge or Delete edge between `a` and `b`. */
const runGraphEdge = registerCustomAction(
  'runGraphEdge',
  (doc: Document, win: Window, opName: string, a: number, b: number) =>
    runGraphOperation(doc, win, opName, [a, b]),
);

function buttonLabel(doc: Document, button: Element): string {
  const direct = button.getAttribute('aria-label')?.trim();
  if (direct) return direct;
  const ids = (button.getAttribute('aria-labelledby') ?? '').split(/\s+/).filter(Boolean);
  const labelled = ids
    .map((id) => (doc.getElementById(id)?.textContent ?? '').trim())
    .filter(Boolean)
    .join(' ');
  return labelled || (button.textContent ?? '').trim();
}

/** The Skip to the end transport button, if shown. */
const skipToEndTargets = extract((state): ClickTarget[] => {
  const doc = state.document;
  // IconTooltip (`type="label"`) wires the accessible name via `aria-labelledby`.
  const skipBtn = Array.from(doc.querySelectorAll(`${SELECTORS.playback} button`)).find(
    (btn) => buttonLabel(doc, btn) === 'Skip to the end',
  );
  const target = skipBtn ? clickTarget(doc, state.window, skipBtn) : null;
  return target ? [target] : [];
});

/** Finishing an active or paused run so settled invariants and outcomes run frequently. */
const skipToEndActions = actions(() => {
  const pb = playbackCell.current;
  if (pb.kind !== 'present' || (pb.status !== 'playing' && pb.status !== 'paused')) return [];
  return skipToEndTargets.current.map(
    ({ fingerprint, point }): ActionTemplate => ({ Click: { fingerprint, point } }),
  );
});

/** The settled graph, or else just the labels currently drawn (with no known edges). */
function currentGraph(): GraphModel {
  const snapshot = graphCell.current;
  const settled = reconstructSettledGraph(snapshot);
  if (settled !== null) return settled;
  if (snapshot.kind !== 'drawn') return { vertices: [], edges: [] };
  const labels = snapshot.vertices.flatMap(({ label }) =>
    label.kind === 'integer' && Number.isSafeInteger(label.value) && label.value >= 0
      ? [label.value]
      : [],
  );
  return { vertices: [...new Set(labels)].sort((a, b) => a - b), edges: [] };
}

const smallestUnused = (used: ReadonlySet<number>): number => {
  let candidate = 0;
  while (used.has(candidate)) candidate++;
  return candidate;
};

/** The first pair of distinct vertices not joined by an edge, or null if complete. */
function unconnectedPair(graph: GraphModel): [number, number] | null {
  const edges = new Set(graph.edges);
  const { vertices } = graph;
  for (let i = 0; i < vertices.length; i++) {
    for (let j = i + 1; j < vertices.length; j++) {
      if (!edges.has(canonicalEdgeKey(vertices[i], vertices[j]))) return [vertices[i], vertices[j]];
    }
  }
  return null;
}

/** Inserts, deletes and edge edits that should succeed, plus ones the form must reject. */
const targetedGraphActions = actions(() => {
  if (operationsCell.current.kind !== 'present') return [];
  const graph = currentGraph();
  const { vertices } = graph;
  const used = new Set(vertices);
  const runs: ActionTemplate[] = [];
  const edgeEnds = graph.edges.flatMap((e) => {
    const ends = parseEdgeKey(e);
    return ends ? [ends] : [];
  });
  const connected = new Set(edgeEnds.flat());

  if (vertices.length < GRAPH_CAPACITY) {
    runs.push(runGraphSingle('Insert vertex', smallestUnused(used)));
    const threeDigit = [123, 456].find((v) => !used.has(v));
    if (threeDigit !== undefined) runs.push(runGraphSingle('Insert vertex', threeDigit));
    if (vertices.length > 0) runs.push(runGraphSingle('Insert vertex', vertices[0]));
  }

  if (vertices.length >= 1) {
    const linked = vertices.find((v) => connected.has(v));
    const isolated = vertices.find((v) => !connected.has(v));
    if (linked !== undefined) runs.push(runGraphSingle('Delete vertex', linked));
    if (isolated !== undefined) runs.push(runGraphSingle('Delete vertex', isolated));
    runs.push(runGraphSingle('Delete vertex', smallestUnused(used)));
  }

  const free = unconnectedPair(graph);
  if (vertices.length >= 2) {
    if (free) runs.push(runGraphEdge('Add edge', free[0], free[1]));
    runs.push(runGraphEdge('Add edge', vertices[0], vertices[0]));
    if (edgeEnds.length > 0) runs.push(runGraphEdge('Add edge', edgeEnds[0][1], edgeEnds[0][0]));
  }

  if (edgeEnds.length >= 1) {
    const [lo, hi] = edgeEnds[edgeEnds.length - 1];
    runs.push(runGraphEdge('Delete edge', hi, lo));
    if (free) runs.push(runGraphEdge('Delete edge', free[0], free[1]));
  }
  return runs;
});

/** Visiting other graph share links, and the one for the settled graph as drawn. */
const graphShareLinkActions = actions(() => {
  const route = routeCell.current;
  if (route.kind !== 'visualiser' || route.topic !== 'graphs') return [];
  const segments = new Set(GRAPH_SHARE_SEGMENTS);
  if (isSettledPlayback(playbackCell.current)) {
    const settled = reconstructSettledGraph(graphCell.current);
    const own = settled === null ? null : encodeGraphShareSegment(settled);
    if (own !== null) segments.add(own);
  }
  segments.delete(route.dataSegment ?? '');
  return Array.from(segments, (segment) => visitSharePath(buildSharePath('graphs', segment)));
});

/** Mostly the shell's own actions, plus finishing runs, targeted graph edits and share links. */
const shellAndGraphActions = weighted([
  [5, visualiserActions],
  [3, skipToEndActions],
  [3, targetedGraphActions],
  [1, graphShareLinkActions],
]);

/** The graph action generator: popups and menus first, then the shell's and graph's actions. */
export const graphActions: ActionGenerator<ActionTemplate> = actions(() => {
  if (popupOpen() || collapsedMenuOpen()) return visualiserActions.generate();
  return shellAndGraphActions.generate();
});
