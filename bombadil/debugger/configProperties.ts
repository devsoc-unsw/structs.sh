// Checkpoint 2c.3 properties for the Configure tab: the panel shows the
// model (configWatch.ts, compared by configChecks.ts) once fades are over,
// its role buttons and tab at once, an open select offers its type's
// fields, annotate.c's settled heap is drawn as its settings say
// (configDrawing.ts), no variable that is off is labelled, and a menu or
// select closes after a choice. Each time-limited check holds for one subject (the same model, and for the drawing the same step): a
// new event restarts it. configActions.ts waits while one is open, so no
// event of the spec's cancels it (configExtractor.ts counts how often each
// was met or cancelled, for the trace).
import { always, eventually } from '@antithesishq/bombadil';
import { configCell } from './configExtractor.ts';

const model = () => configCell.current;

/** Whenever the panel differs from the model, it matches within 3s, unless the model changes first. */
export const configShown = always(() => {
  const { configDifference, version } = model();
  if (configDifference === null) return true;
  return eventually(() => model().version !== version || model().configDifference === null).within(3, 'seconds');
});

/** Role buttons and the selected tab match the model at once: no fade is involved. */
export const configRolesImmediate = always(() => model().rolesDifference === null);

/** An open select offers exactly its type's fields, in order. */
export const fieldsOffered = always(() => model().optionsDifference === null);

/** annotate.c from line 37 on, at a fresh step (B32), is drawn as its settings say within 4s, while nothing changes (B29 gated). */
export const drawingShown = always(() => {
  const drawing = model().drawing;
  if (drawing === null || drawing.difference === null) return true;
  const { subject } = drawing;
  return eventually(() => {
    const now = model().drawing;
    return now?.subject !== subject || now.difference === null;
  }).within(4, 'seconds');
});

/** At a fresh step of any program, no variable that is off, or not a row, is labelled within 3s, while nothing changes. */
export const noWrongLabels = always(() => {
  const labels = model().labels;
  if (labels === null || labels.wrong.length === 0) return true;
  const { subject } = labels;
  return eventually(() => {
    const now = model().labels;
    return now?.subject !== subject || now.wrong.length === 0;
  }).within(3, 'seconds');
});

/** After a choice the menu or select is gone within 2s, and the body takes the pointer again. */
export const menusClose = always(() => !model().menus.afterChoice || eventually(() => model().menus.closed).within(2, 'seconds'));
