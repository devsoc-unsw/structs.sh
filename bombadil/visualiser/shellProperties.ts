// Checkpoint 1a.3 properties for the visualiser shell's operations panel, data
// actions and share-link routes. The predicates live in shellChecks.ts, which
// is unit tested in Node.
import { always, eventually } from '@antithesishq/bombadil';
import {
  dataActionsCell,
  operationsCell,
  playbackCell,
  routeCell,
  stageCell,
} from './extractors.ts';
import {
  hasCopyFeedbackSettled,
  isDataActionsConsistent,
  isOperationsConsistent,
  isVisualiserWorkspaceReady,
} from './shellChecks.ts';

/** An operation is chosen, and errors show exactly when an input is invalid, in plain words. */
export const operationsConsistent = always(() => isOperationsConsistent(operationsCell.current));

/** New, Clear and Copy link are all there and enabled, with a known Copy link label. */
export const dataActionsConsistent = always(() => isDataActionsConsistent(dataActionsCell.current));

/** "Link copied" or "Couldn’t copy" goes back to "Copy link" within 5 seconds. */
export const copyFeedbackResets = always(() => {
  const current = dataActionsCell.current;
  if (current.kind !== 'present' || current.copyStatus === 'idle') return true;
  return eventually(() => hasCopyFeedbackSettled(dataActionsCell.current)).within(5, 'seconds');
});

/** Any visualiser route, share links included, loads a working workspace within 8 seconds. */
export const workspaceLoadsOnVisualiserRoute = always(() => {
  const route = routeCell.current;
  if (route.kind !== 'visualiser') return true;
  return eventually(() => {
    const stage = stageCell.current;
    return isVisualiserWorkspaceReady(routeCell.current, {
      operations: operationsCell.current,
      playback: playbackCell.current,
      dataActions: dataActionsCell.current,
      hasSvg: stage.hasSvg,
      hasVisibleShapes: stage.hasVisibleShapes,
      cameraTransform: stage.cameraTransform,
      hasInvalidCameraTransform: stage.hasInvalidCameraTransform,
    });
  }).within(8, 'seconds');
});
