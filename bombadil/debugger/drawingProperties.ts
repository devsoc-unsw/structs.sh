// Checkpoint 2c.4 properties for the drawing beside the Configure panel: at
// every step of a generated program (but those where a node may still hold
// what malloc left in it, which nobody can foretell), and at the lines of the
// known programs whose picture is always the same, the drawing is the heap at
// the line shown (drawingHeap.ts, drawingGraph.ts). For any program it
// settles into the client's layout, its nodes keep apart and its values fit
// their circles. Each time-limited check holds for one subject (the session,
// the step shown and the field): a new one restarts it. drawingActions.ts
// waits while one is open, so no move of the spec's cancels it
// (drawingExtractor.ts counts how often each was met or cancelled, for the
// trace). Gates for client bugs: B41 in the generated programs' values
// (drawingProgram.ts) and in what malloc left in their nodes (leftoversIn),
// B40 in drawingGraph.ts's overlaps, B42 in configPage.ts's seenGroups.
import { always, eventually } from '@antithesishq/bombadil';
import { drawingCell } from './drawingExtractor.ts';

const model = () => drawingCell.current;

/** Whenever the drawing differs from the expected trees, it matches within 4s, unless the subject changes. */
export const drawingMatches = always(() => {
  const { difference, subject } = model();
  if (difference === null) return true;
  return eventually(() => model().subject !== subject || model().difference === null).within(4, 'seconds');
});

/** Next Node is not shown, though a program of the spec's own has a step. Without it nothing could be compared. */
const fieldMissing = (): boolean => {
  const { program, latest, field } = model();
  return (program.kind === 'generated' || program.kind === 'known') && latest >= 0 && field === null;
};

/** Once a program of the spec's own has a step, struct node's Next Node is shown within 4s. */
export const nextNodeShown = always(() => !fieldMissing() || eventually(() => !fieldMissing()).within(4, 'seconds'));

/** For any program and step, a drawing out of the client's layout settles within 4s, unless the subject changes. */
export const drawingHoldsTogether = always(() => {
  const { unsettled, subject } = model();
  if (unsettled === null) return true;
  return eventually(() => model().subject !== subject || model().unsettled === null).within(4, 'seconds');
});

/** No two nodes are drawn less than a circle apart within 4s, unless the subject changes (B40 gated). */
export const nodesApart = always(() => {
  const { overlaps, subject } = model();
  if (overlaps.length === 0) return true;
  return eventually(() => model().subject !== subject || model().overlaps.length === 0).within(4, 'seconds');
});

/** Every value fits its circle, as soon as its node is at full size (B41 gated). */
export const valuesFit = always(() => model().cutValues.length === 0);
