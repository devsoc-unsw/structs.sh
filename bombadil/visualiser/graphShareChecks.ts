// Pure share-link and operation-outcome predicates for the graph visualiser.
// Kept separate from graphChecks.ts so both stay well within the 300-line
// limit. Nothing here imports Bombadil, so Node loads it in
// graphShareChecks.test.mjs.
import {
  canonicalEdgeKey,
  compareEdgeKeys,
  GRAPH_CAPACITY,
  parseEdgeKey,
  parseGraphOperationTitle,
  type GraphModel,
  type GraphOperation,
} from './graphChecks.ts';
import {
  isSettledPlayback,
  type CodePanelStateInput,
  type PlaybackStateInput,
} from './playbackChecks.ts';

export type GraphStartTransition = {
  beforePlayback: PlaybackStateInput;
  beforeCode: CodePanelStateInput;
  afterPlayback: PlaybackStateInput;
  afterCode: CodePanelStateInput;
  explicitSubmit: boolean;
};

const SEGMENT = /^\d+(?:-\d+)*$/;

const isLabelValue = (value: number): boolean => Number.isSafeInteger(value) && value >= 0;

const sameNumbers = (a: readonly number[], b: readonly number[]): boolean =>
  a.length === b.length && a.every((value, i) => value === b[i]);

const sameStrings = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((value, i) => value === b[i]);

/** `model`'s labels ascending and its edges canonical and numerically sorted, or null if invalid. */
function normalizeModel(model: GraphModel): GraphModel | null {
  const { vertices, edges } = model;
  if (vertices.length > GRAPH_CAPACITY || !vertices.every(isLabelValue)) return null;
  const labels = new Set(vertices);
  if (labels.size !== vertices.length) return null;
  const keys = new Set<string>();
  for (const edge of edges) {
    const parsed = /^(\d+)-(\d+)$/.exec(edge);
    if (!parsed) return null;
    const a = Number(parsed[1]);
    const b = Number(parsed[2]);
    if (!isLabelValue(a) || !isLabelValue(b) || a === b) return null;
    if (!labels.has(a) || !labels.has(b)) return null;
    const key = canonicalEdgeKey(a, b);
    if (keys.has(key)) return null;
    keys.add(key);
  }
  return {
    vertices: [...vertices].sort((a, b) => a - b),
    edges: [...keys].sort(compareEdgeKeys),
  };
}

/** The share segment for a valid graph, as GraphicalGraph's `data` and `graphShare.encode` write it. */
export function encodeGraphShareSegment(model: GraphModel): string | null {
  const normal = normalizeModel(model);
  if (normal === null) return null;
  return [normal.vertices.length, ...normal.vertices, ...normal.edges.flatMap((e) => e.split('-'))].join('-');
}

/** What a share segment should draw, mirroring `readGraphData` and `graphShare.decode`; null if invalid. */
export function decodeGraphShareTarget(segment: string | null | undefined): GraphModel | null {
  if (!segment || !SEGMENT.test(segment)) return null;
  const data = segment.split('-').map(Number);
  if (!data.every(isLabelValue)) return null;
  const count = data[0];
  if (count > GRAPH_CAPACITY) return null;
  const offset = 1 + count;
  const endpoints = data.length - offset;
  if (endpoints < 0 || endpoints % 2 !== 0 || endpoints > count * (count - 1)) return null;
  const vertices = data.slice(1, offset);
  const labels = new Set(vertices);
  if (labels.size !== count) return null;
  const keys = new Set<string>();
  for (let i = offset; i < data.length; i += 2) {
    const a = data[i];
    const b = data[i + 1];
    if (a === b || !labels.has(a) || !labels.has(b)) return null;
    const key = canonicalEdgeKey(a, b);
    if (keys.has(key)) return null;
    keys.add(key);
  }
  return { vertices: [...vertices].sort((a, b) => a - b), edges: [...keys].sort(compareEdgeKeys) };
}

/** Whether the drawn graph is exactly `expected`. */
export function matchesGraphModel(actual: GraphModel | null, expected: GraphModel): boolean {
  if (actual === null) return false;
  return sameNumbers(actual.vertices, expected.vertices) && sameStrings(actual.edges, expected.edges);
}

/**
 * The brand-new graph operation that just started between a settled `before`
 * state and `after`, or null if no new operation started (ignoring Replay,
 * stepping back from `complete`, and rejected submits).
 *
 * - From `idle`: Replay is disabled, so any started graph operation is new.
 * - From `complete`: new if the narration title changed (Replay never changes
 *   it), or an explicit submit (`runGraphSingle`, `runGraphEdge`, or a submit
 *   button click — never bare Enter) moved playback out of `complete` (a
 *   rejected submit leaves `complete` unchanged).
 */
export function startedGraphOperation(t: GraphStartTransition): GraphOperation | null {
  const { beforePlayback, beforeCode, afterPlayback, afterCode } = t;
  if (beforePlayback.kind !== 'present' || afterPlayback.kind !== 'present') return null;
  if (afterPlayback.readout.kind !== 'steps') return null;
  if (afterCode.kind !== 'present' || afterCode.narrationState === 'idle') return null;
  const op = parseGraphOperationTitle(afterCode.narrationTitle);
  if (op.kind === 'other') return null;
  if (beforePlayback.status === 'idle') return op;
  if (!isSettledPlayback(beforePlayback)) return null;
  if (beforeCode.kind === 'present' && afterCode.narrationTitle !== beforeCode.narrationTitle) {
    return op;
  }
  if (t.explicitSubmit && afterPlayback.status !== 'complete') return op;
  return null;
}

const touches = (edge: string, vertex: number): boolean => {
  const ends = parseEdgeKey(edge);
  return ends !== null && (ends[0] === vertex || ends[1] === vertex);
};

/**
 * Every accepted graph operation produces at least one animation step, and
 * `resetPlayback` clears both readout and narration together. So a non-idle
 * narration alongside an idle ("No steps yet") readout means an invalid edit
 * bypassed validation and started an empty run.
 */
export function isGraphNarrationAligned(
  playback: PlaybackStateInput,
  codePanel: CodePanelStateInput,
): boolean {
  if (playback.kind !== 'present' || codePanel.kind !== 'present') return true;
  return (playback.readout.kind === 'idle') === (codePanel.narrationState === 'idle');
}

export type ShareLoadVerdict = 'pass' | 'fail' | 'wait';

export type ShareLoadCheckInput = {
  sameSegment: boolean;
  resetAction: boolean;
  matchesTarget: boolean;
  graphKind: 'absent' | 'drawn';
  selfAnimating: boolean;
};

/**
 * Step verdict after the one pre-commit grace frame for a valid graph share
 * URL:
 * - Route moved on, New/Clear replaced the graph, or the drawing matches -> 'pass'.
 * - Drawing is still absent or fading in -> 'wait'.
 * - Drawing is present and settled on the wrong graph (even if a new operation
 *   or rejected submit already ran on that wrong graph) -> 'fail'.
 */
export function shareLoadStepVerdict(input: ShareLoadCheckInput): ShareLoadVerdict {
  if (!input.sameSegment || input.resetAction || input.matchesTarget) return 'pass';
  if (input.graphKind === 'absent' || input.selfAnimating) return 'wait';
  return 'fail';
}

/**
 * Whether a completed graph operation was valid on `before` and produced
 * exactly `after`: Insert adds a new vertex below capacity, Delete removes an
 * existing vertex and every edge touching it, Add edge adds a new canonical
 * pair between two existing vertices, and Delete edge removes an existing one.
 */
export function matchesCompletedGraphOutcome(
  before: GraphModel,
  op: GraphOperation,
  after: GraphModel,
): boolean {
  switch (op.kind) {
    case 'insert':
      if (before.vertices.length >= GRAPH_CAPACITY || before.vertices.includes(op.vertex)) {
        return false;
      }
      return (
        sameNumbers(after.vertices, [...before.vertices, op.vertex].sort((a, b) => a - b)) &&
        sameStrings(after.edges, before.edges)
      );
    case 'delete':
      if (!before.vertices.includes(op.vertex)) return false;
      return (
        sameNumbers(
          after.vertices,
          before.vertices.filter((v) => v !== op.vertex),
        ) && sameStrings(after.edges, before.edges.filter((e) => !touches(e, op.vertex)))
      );
    case 'addEdge': {
      const key = canonicalEdgeKey(op.a, op.b);
      if (
        op.a === op.b ||
        !before.vertices.includes(op.a) ||
        !before.vertices.includes(op.b) ||
        before.edges.includes(key)
      ) {
        return false;
      }
      return (
        sameNumbers(after.vertices, before.vertices) &&
        sameStrings(after.edges, [...before.edges, key].sort(compareEdgeKeys))
      );
    }
    case 'deleteEdge': {
      const key = canonicalEdgeKey(op.a, op.b);
      if (
        op.a === op.b ||
        !before.vertices.includes(op.a) ||
        !before.vertices.includes(op.b) ||
        !before.edges.includes(key)
      ) {
        return false;
      }
      return (
        sameNumbers(after.vertices, before.vertices) &&
        sameStrings(after.edges, before.edges.filter((e) => e !== key))
      );
    }
    case 'other':
      return true;
    default:
      return op satisfies never;
  }
}
