// Pure predicates over the sorting visualiser's drawing (GraphicalSorts).
// Nothing here imports Bombadil, so Node can load it directly in
// sortingChecks.test.mjs; sortingProperties.ts wraps them in temporal
// properties. Geometry constants mirror
// client/src/visualiser-src/sorting-visualiser/util/constants.ts.
import {
  isSettledPlayback,
  type CodePanelStateInput,
  type PlaybackStateInput,
} from './playbackChecks.ts';

/** What the narration title says ran: a sort, an Add/Remove values edit, or anything else. */
export type SortingNarrationKind = 'sort' | 'edit' | 'other';

/** The value drawn beside a bar: absent, not an integer, or an integer at its centre. */
export type SortingBarLabel =
  | { kind: 'missing' }
  | { kind: 'invalid' }
  | { kind: 'integer'; value: number; cx: number; cy: number; opacity: number };

/** One shown bar, in drawing units. */
export type SortingBarState = {
  x: number;
  cx: number;
  bottom: number;
  height: number;
  opacity: number;
  label: SortingBarLabel;
};

/** The centre of one shown pointer triangle, in drawing units. */
export type SortingPointerState = {
  cx: number;
  cy: number;
};

/** The sorting drawing: absent while loading, or its shown bars and pointers. */
export type SortingSnapshot =
  | { kind: 'absent' }
  | {
      kind: 'drawn';
      bars: SortingBarState[];
      shownPointers: SortingPointerState[];
    };

const SORT_TITLES: ReadonlySet<string> = new Set([
  'bubble sort',
  'insertion sort',
  'selection sort',
  'merge sort',
  'quick sort',
]);

const EDIT_TITLE = /^(?:add|remove)\s+values(?:\s|$)/i;

/** `textCy` in the client: the baseline row of bar labels. */
const LABEL_CY = 230;
/** Bars sit on `textCy - 10`. */
const BAR_BOTTOM = LABEL_CY - 10;
/** `leftOffset + boxWidth / 2`: the first bar's centre. */
const FIRST_BAR_CX = 95;
/** `boxWidth + whitespace`: the distance between bar centres. */
const BAR_PITCH = 60;
const BAR_BOTTOM_TOLERANCE = 4;
const LABEL_CY_TOLERANCE = 8;
const CX_TOLERANCE = 6;
const SETTLED_OPACITY = 0.9;
const POINTER_CY_MIN = 235;
const POINTER_CY_MAX = 275;
const POINTER_CX_MARGIN = 70;
const MAX_POINTERS = 2;

/** Classifies a narration title as a sort, an Add/Remove values edit, or other. */
export function classifySortingNarration(title: string): SortingNarrationKind {
  const normalized = title.trim().replace(/\s+/g, ' ');
  if (SORT_TITLES.has(normalized.toLowerCase())) return 'sort';
  if (EDIT_TITLE.test(normalized)) return 'edit';
  return 'other';
}

/** The drawn bar values sorted ascending, or null unless every bar shows an integer. */
export function sortedMultisetOf(snapshot: SortingSnapshot): number[] | null {
  if (snapshot.kind !== 'drawn') return null;
  const values: number[] = [];
  for (const bar of snapshot.bars) {
    if (bar.label.kind !== 'integer' || !Number.isInteger(bar.label.value)) return null;
    values.push(bar.label.value);
  }
  return values.sort((a, b) => a - b);
}

/** Whether `a` and `b` hold the same values with the same multiplicities. */
export function sameMultiset(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false;
  const sortedA = [...a].sort((x, y) => x - y);
  const sortedB = [...b].sort((x, y) => x - y);
  return sortedA.every((value, index) => value === sortedB[index]);
}

/** Whether every value is finite and no value is smaller than the one before it. */
export function isNonDecreasing(values: readonly number[]): boolean {
  return values.every(
    (value, index) => Number.isFinite(value) && (index === 0 || values[index - 1] <= value),
  );
}

/**
 * At most two pointers show, none without bars, and each sits in the pointer
 * row just below the labels, within a bar's pitch of the drawn bars.
 */
export function areSortingPointersValid(snapshot: SortingSnapshot): boolean {
  if (snapshot.kind !== 'drawn') return true;
  const { bars, shownPointers } = snapshot;
  if (shownPointers.length > MAX_POINTERS) return false;
  if (bars.length === 0) return shownPointers.length === 0;
  if (shownPointers.length === 0) return true;

  const finiteCx = bars.map((bar) => bar.cx).filter((cx) => Number.isFinite(cx));
  if (finiteCx.length === 0) return false;
  const minBarCx = Math.min(...finiteCx);
  const maxBarCx = Math.max(...finiteCx);

  return shownPointers.every(
    (pointer) =>
      Number.isFinite(pointer.cx) &&
      Number.isFinite(pointer.cy) &&
      pointer.cy >= POINTER_CY_MIN &&
      pointer.cy <= POINTER_CY_MAX &&
      pointer.cx >= minBarCx - POINTER_CX_MARGIN &&
      pointer.cx <= maxBarCx + POINTER_CX_MARGIN,
  );
}

type SettledBar = { cx: number; height: number; value: number };

/** The bar's settled geometry, or null if it is not a fully shown, labelled bar on the baseline. */
function settledBarOf(bar: SortingBarState): SettledBar | null {
  const { label } = bar;
  const barFinite = [bar.x, bar.cx, bar.bottom, bar.height, bar.opacity].every(Number.isFinite);
  if (
    !barFinite ||
    bar.height < 0 ||
    bar.opacity < SETTLED_OPACITY ||
    Math.abs(bar.bottom - BAR_BOTTOM) > BAR_BOTTOM_TOLERANCE
  ) {
    return null;
  }
  if (label.kind !== 'integer' || !Number.isInteger(label.value)) return null;
  if (![label.cx, label.cy, label.opacity].every(Number.isFinite)) return null;
  if (
    label.opacity < SETTLED_OPACITY ||
    Math.abs(label.cy - LABEL_CY) > LABEL_CY_TOLERANCE ||
    Math.abs(label.cx - bar.cx) > CX_TOLERANCE
  ) {
    return null;
  }
  return { cx: bar.cx, height: bar.height, value: label.value };
}

/** Taller bars show larger magnitudes, and equal magnitudes draw equally tall. */
function areHeightsMonotonic(bars: readonly SettledBar[]): boolean {
  const byMagnitude = [...bars].sort((a, b) => Math.abs(a.value) - Math.abs(b.value));
  for (let i = 1; i < byMagnitude.length; i++) {
    const a = byMagnitude[i - 1];
    const b = byMagnitude[i];
    if (Math.abs(a.value) === Math.abs(b.value)) {
      if (Math.abs(a.height - b.height) > 1) return false;
    } else if (!(a.height < b.height)) {
      return false;
    }
  }
  return true;
}

/**
 * Once playback settles the bars form one tidy row: no pointers, every bar
 * fully shown on the baseline with its integer label beneath it, evenly
 * spaced from the left, heights ordered by magnitude, and sorted after a
 * completed sort.
 */
export function isSettledSortingValid(
  snapshot: SortingSnapshot,
  playback: PlaybackStateInput,
  codePanel: CodePanelStateInput,
): boolean {
  if (snapshot.kind !== 'drawn' || !isSettledPlayback(playback)) return true;
  if (snapshot.shownPointers.length !== 0) return false;

  const settled: SettledBar[] = [];
  for (const bar of snapshot.bars) {
    const valid = settledBarOf(bar);
    if (valid === null) return false;
    settled.push(valid);
  }

  const ordered = [...settled].sort((a, b) => a.cx - b.cx);
  const evenlySpaced = ordered.every(
    (bar, index) => Math.abs(bar.cx - (FIRST_BAR_CX + index * BAR_PITCH)) <= CX_TOLERANCE,
  );
  if (!evenlySpaced || !areHeightsMonotonic(settled)) return false;

  if (
    codePanel.kind === 'present' &&
    codePanel.narrationState !== 'idle' &&
    classifySortingNarration(codePanel.narrationTitle) === 'sort'
  ) {
    return isNonDecreasing(ordered.map((bar) => bar.value));
  }
  return true;
}

/** Add/Remove values is a zero-step edit: no run, no listing, no done narration. */
export function isSortingEditZeroStep(
  codePanel: CodePanelStateInput,
  playback: PlaybackStateInput,
): boolean {
  if (codePanel.kind !== 'present' || playback.kind !== 'present') return true;
  if (
    codePanel.narrationState === 'idle' ||
    classifySortingNarration(codePanel.narrationTitle) !== 'edit'
  ) {
    return true;
  }
  return (
    playback.readout.kind === 'idle' &&
    playback.status === 'idle' &&
    playback.allTransportButtonsDisabled &&
    playback.sliderDisabled &&
    !codePanel.hasCode &&
    codePanel.lineCount === 0 &&
    codePanel.activeLines.length === 0 &&
    !codePanel.narrationHasDoneBody
  );
}

/** Whether the step that produced `afterCode` must keep the drawn values (a sort is running). */
export function shouldPreserveSortingMultiset(afterCode: CodePanelStateInput): boolean {
  return (
    afterCode.kind === 'present' &&
    afterCode.narrationState !== 'idle' &&
    classifySortingNarration(afterCode.narrationTitle) === 'sort'
  );
}
