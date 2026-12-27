// Pure predicates over the transport bar and code panel snapshots. Nothing
// here imports Bombadil, so Node can load it directly in
// playbackChecks.test.mjs; playbackProperties.ts wraps them in temporal
// properties.
import type { NarrationState, PlaybackStatus, StepReadout } from './parsers.ts';

/** What the transport bar shows: absent while loading, or its current controls. */
export type PlaybackStateInput =
  | { kind: 'absent' }
  | {
      kind: 'present';
      status: PlaybackStatus;
      readout: StepReadout;
      allTransportButtonsDisabled: boolean;
      anyTransportButtonDisabled: boolean;
      hasSlider: boolean;
      sliderValue: number | null;
      sliderDisabled: boolean;
      speed: number | null;
    };

/** What the code panel shows: absent while loading, or its listing and narration. */
export type CodePanelStateInput =
  | { kind: 'absent' }
  | {
      kind: 'present';
      hasCode: boolean;
      lineCount: number;
      activeLines: number[];
      narrationState: NarrationState;
      narrationTitle: string;
      narrationHasDoneBody: boolean;
    };

const MIN_SPEED = 0.25;
const MAX_SPEED = 5;

const isPercent = (value: number | null): value is number =>
  value !== null && Number.isFinite(value) && value >= 0 && value <= 100;

/**
 * The transport's controls agree with each other: an idle transport has
 * everything disabled at 0%, and a loaded one has everything enabled with a
 * step within its total.
 */
export function isTransportConsistent(playback: PlaybackStateInput): boolean {
  if (playback.kind === 'absent') return true;
  const { readout, status } = playback;
  if (readout.kind === 'invalid' || status === 'unknown') return false;
  if (!playback.hasSlider || !isPercent(playback.sliderValue)) return false;
  const { speed } = playback;
  if (speed === null || !Number.isFinite(speed) || speed < MIN_SPEED || speed > MAX_SPEED) {
    return false;
  }
  if (readout.kind === 'idle') {
    return (
      status === 'idle' &&
      playback.allTransportButtonsDisabled &&
      playback.sliderDisabled &&
      playback.sliderValue === 0
    );
  }
  return (
    status !== 'idle' &&
    !playback.anyTransportButtonDisabled &&
    !playback.sliderDisabled &&
    readout.total >= 1 &&
    readout.step >= 0 &&
    readout.step <= readout.total
  );
}

/** The narration state the code panel should show for a loaded transport's status. */
function expectedNarration(status: PlaybackStatus): NarrationState | null {
  switch (status) {
    case 'playing':
      return 'playing';
    case 'paused':
      return 'paused';
    case 'complete':
      return 'done';
    case 'idle':
    case 'unknown':
      return null;
  }
}

/**
 * The code panel agrees with the transport: a listing only while an
 * operation is loaded, at most one valid highlighted line, and narration that
 * follows play, pause and completion.
 */
export function isCodePanelConsistent(
  codePanel: CodePanelStateInput,
  playback: PlaybackStateInput,
): boolean {
  if (codePanel.kind === 'absent' || playback.kind === 'absent') return true;
  const { narrationState, narrationTitle } = codePanel;
  if (narrationState === 'unknown') return false;

  if (!codePanel.hasCode) {
    if (codePanel.lineCount !== 0 || codePanel.activeLines.length !== 0) return false;
  } else {
    if (codePanel.lineCount < 1 || codePanel.activeLines.length > 1) return false;
    const linesValid = codePanel.activeLines.every(
      (line) => Number.isInteger(line) && line >= 1 && line <= codePanel.lineCount,
    );
    if (!linesValid || narrationState === 'idle') return false;
  }

  if (narrationState === 'done') {
    if (!codePanel.narrationHasDoneBody) return false;
  } else if (codePanel.narrationHasDoneBody) {
    return false;
  }
  if (narrationState !== 'idle' && narrationTitle.length === 0) return false;

  if (playback.readout.kind === 'steps') {
    const expected = expectedNarration(playback.status);
    if (expected !== null && narrationState !== expected) return false;
  }
  return true;
}

const MIN_STEP_MS = 25;

/**
 * A completed run sits on its last step with the slider at the end.
 * VisualiserController treats the final 1ms of a timeline as complete, and
 * every step adds at least 25ms (`maxRunner.duration() + 25`), so a `total`-step
 * run has duration >= 25 * total and reaches complete at >= 100 - 100 / (25 * total)
 * (96% for a 25ms 1-step empty-tree delete, 99.2% for a 5-step run).
 */
export function isCompletedPlaybackAtEnd(playback: PlaybackStateInput): boolean {
  if (playback.kind === 'absent') return true;
  const { readout } = playback;
  if (readout.kind !== 'steps' || playback.status !== 'complete') {
    return true;
  }
  const minSlider = readout.total > 0 ? 100 - 100 / (MIN_STEP_MS * readout.total) : 100;
  return (
    readout.step === readout.total &&
    playback.sliderValue !== null &&
    playback.sliderValue >= minSlider
  );
}

/** No operation is loaded, or the loaded one has played to the end. */
export function isSettledPlayback(playback: PlaybackStateInput): boolean {
  return (
    playback.kind === 'present' &&
    (playback.readout.kind === 'idle' || playback.status === 'complete')
  );
}

/**
 * Whether playback that was playing with the slider at `startSlider` has since
 * stopped playing or moved the slider.
 */
export function hasPlaybackSettledOrProgressed(
  startSlider: number | null,
  next: PlaybackStateInput,
): boolean {
  return next.kind === 'absent' || next.status !== 'playing' || next.sliderValue !== startSlider;
}
