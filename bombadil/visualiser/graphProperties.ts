// Checkpoint 1e.2 properties for the graph visualiser. The predicates live in
// graphChecks.ts and graphShareChecks.ts, which are unit tested in Node.
import { always, eventually, next, type Formula } from '@antithesishq/bombadil';
import { isDrawingFading } from './drawingHelpers.ts';
import { codePanelCell, playbackCell, routeCell } from './extractors.ts';
import { alwaysOnceFadedIn } from './fadeProperties.ts';
import {
  isGraphCapacityConsistent,
  isGraphCountBounded,
  isSettledGraphValid,
  reconstructSettledGraph,
} from './graphChecks.ts';
import {
  graphCapacityControlsCell,
  graphCell,
  graphExplicitSubmitCell,
  graphResetActionCell,
  graphSubmitActionCell,
} from './graphExtractor.ts';
import {
  decodeGraphShareTarget,
  isGraphNarrationAligned,
  matchesCompletedGraphOutcome,
  matchesGraphModel,
  shareLoadStepVerdict,
  startedGraphOperation,
} from './graphShareChecks.ts';
import { isSettledPlayback } from './playbackChecks.ts';

const TOPIC = 'graphs';

/** The current graphs route's share segment, or undefined off the graphs topic. */
const graphSegment = (): string | null | undefined => {
  const route = routeCell.current;
  return route.kind === 'visualiser' && route.topic === TOPIC ? route.dataSegment : undefined;
};

/** The drawing never shows more than twenty vertices, nor more than 190 edges. */
export const graphCountBounded = always(() => isGraphCountBounded(graphCell.current));

/** Once settled, Insert vertex is disabled exactly at twenty vertices; other operations never are. */
export const graphCapacityControlsConsistent = always(() =>
  isGraphCapacityConsistent(
    graphCell.current,
    graphCapacityControlsCell.current,
    playbackCell.current,
  ),
);

/** Narration is idle iff the step readout is idle (rejects 0-step runs from unvalidated edits). */
export const graphNarrationAligned = always(() =>
  isGraphNarrationAligned(playbackCell.current, codePanelCell.current),
);

/**
 * Once playback settles, the drawing is a valid undirected graph: uniquely
 * labelled vertices on their circle positions and plain edges joining distinct
 * pairs. A drawing still fading in must finish within 1s first.
 */
export const graphSettledValid = alwaysOnceFadedIn(() =>
  isSettledGraphValid(graphCell.current, playbackCell.current),
);

/**
 * When a new Insert vertex, Delete vertex, Add edge or Delete edge starts
 * from a settled graph, if it finishes uninterrupted it must leave exactly
 * the expected vertices and edges.
 */
export const graphOperationOutcomeValid = always(() => {
  const beforePlayback = playbackCell.current;
  if (isDrawingFading() || !isSettledPlayback(beforePlayback)) return true;
  const beforeModel = reconstructSettledGraph(graphCell.current);
  if (beforeModel === null) return true;
  const beforeCode = codePanelCell.current;
  const beforeRoute = routeCell.current;
  const beforeSegment = beforeRoute.kind === 'visualiser' ? beforeRoute.dataSegment : null;

  return next(() => {
    if (graphSegment() !== beforeSegment) return true;
    const afterCode = codePanelCell.current;
    const op = startedGraphOperation({
      beforePlayback,
      beforeCode,
      afterPlayback: playbackCell.current,
      afterCode,
      explicitSubmit: graphExplicitSubmitCell.current,
    });
    if (op === null) return true;
    const runTitle = afterCode.kind === 'present' ? afterCode.narrationTitle : '';

    const checkFinished = (): boolean | null => {
      if (graphSegment() !== beforeSegment) return true;
      const pb = playbackCell.current;
      const cp = codePanelCell.current;
      if (pb.kind !== 'present' || pb.status === 'idle') return true;
      if (cp.kind !== 'present' || cp.narrationTitle !== runTitle) return true;
      if (pb.status !== 'complete' || cp.narrationState !== 'done') return null;
      if (isDrawingFading()) return null;
      const afterModel = reconstructSettledGraph(graphCell.current);
      if (afterModel === null) return false;
      return matchesCompletedGraphOutcome(beforeModel, op, afterModel);
    };

    const immediate = checkFinished();
    if (immediate !== null) return immediate;

    const watch = (): boolean | Formula => {
      if (graphSubmitActionCell.current) return true;
      const verdict = checkFinished();
      return verdict === null ? next(watch) : verdict;
    };
    return next(watch);
  });
});

/**
 * Opening a new valid graph share URL draws the graph its segment encodes
 * (decoded via the spec's mirror of `readGraphData`) within 8s. At most one
 * pre-commit grace frame is tolerated; once drawn, a wrong graph fails
 * immediately (even if a new operation or rejected submit runs on it), while
 * navigating away or clicking New/Clear legitimately ends the check.
 */
export const graphShareLinkRoundTrips = always(() => {
  const beforeRoute = routeCell.current;
  const beforeSegment = beforeRoute.kind === 'visualiser' ? beforeRoute.dataSegment : null;
  return next(() => {
    const afterSegment = graphSegment();
    if (afterSegment === undefined || afterSegment === beforeSegment) return true;
    const target = decodeGraphShareTarget(afterSegment);
    if (target === null) return true;
    if (matchesGraphModel(reconstructSettledGraph(graphCell.current), target)) return true;

    const stepVerdict = () => {
      const snap = graphCell.current;
      return shareLoadStepVerdict({
        sameSegment: graphSegment() === afterSegment,
        resetAction: graphResetActionCell.current,
        matchesTarget: matchesGraphModel(reconstructSettledGraph(snap), target),
        graphKind: snap.kind,
        selfAnimating: isDrawingFading(),
      });
    };

    const watch = (): boolean | Formula => {
      const verdict = stepVerdict();
      switch (verdict) {
        case 'pass':
          return true;
        case 'fail':
          return false;
        case 'wait':
          return next(watch);
        default:
          return verdict satisfies never;
      }
    };

    const withinLimit = eventually(() => stepVerdict() !== 'wait').within(8, 'seconds');
    return next(watch).and(next(withinLimit));
  });
});
