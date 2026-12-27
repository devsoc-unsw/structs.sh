// Pure parsers for the visualiser shell's text and attributes. Nothing here
// imports Bombadil, so Node can load it directly in parsers.test.mjs.
import { findInvalidSvgAttributes } from '../shared/geometry.ts';

/** The transport's step readout: "No steps yet" or "Step N of M". */
export type StepReadout =
  | { kind: 'idle' }
  | { kind: 'steps'; step: number; total: number }
  | { kind: 'invalid'; raw: string };

const STEP_READOUT = /^Step\s+(\d+)\s+of\s+(\d+)$/;

export function parseStepReadout(text: string): StepReadout {
  const trimmed = text.trim();
  if (trimmed === 'No steps yet') return { kind: 'idle' };
  const match = STEP_READOUT.exec(trimmed);
  if (match) return { kind: 'steps', step: Number(match[1]), total: Number(match[2]) };
  return { kind: 'invalid', raw: text };
}

export type PlaybackStatus = 'idle' | 'playing' | 'paused' | 'complete' | 'unknown';

/** Playback status from the play button's label; a disabled button means nothing has run. */
export function parsePlaybackStatus(
  playButtonLabel: string | null | undefined,
  disabled: boolean,
): PlaybackStatus {
  if (disabled) return 'idle';
  switch ((playButtonLabel ?? '').trim()) {
    case 'Pause':
      return 'playing';
    case 'Play':
      return 'paused';
    case 'Replay':
      return 'complete';
    default:
      return 'unknown';
  }
}

const SPEED_VALUE = /^(\d+(?:\.\d+)?)\s*[×x]?$/i;

/** The speed menu's value, such as "1.5×", as a positive number, or null. */
export function parseSpeedValue(text: string | null | undefined): number | null {
  const match = SPEED_VALUE.exec((text ?? '').trim());
  if (!match) return null;
  const speed = Number(match[1]);
  return Number.isFinite(speed) && speed > 0 ? speed : null;
}

export type NarrationState = 'idle' | 'playing' | 'paused' | 'done' | 'unknown';

/** The code panel's narration `data-state`; an absent narration is idle. */
export function parseNarrationState(stateAttr: string | null | undefined): NarrationState {
  switch (stateAttr) {
    case null:
    case undefined:
    case '':
    case 'idle':
      return 'idle';
    case 'playing':
    case 'paused':
    case 'done':
      return stateAttr;
    default:
      return 'unknown';
  }
}

export type VisualiserInputKind = 'values' | 'index' | 'value';

/** Which operation argument an input takes: a list of values, an index, or one value. */
export function classifyVisualiserInputKind(
  inputMode: string | null | undefined,
  label: string | null | undefined,
): VisualiserInputKind {
  if ((inputMode ?? '').trim().toLowerCase() === 'text') return 'values';
  if (/values/i.test(label ?? '')) return 'values';
  if (/index/i.test(label ?? '')) return 'index';
  return 'value';
}

/** Whether a CSS transform holds NaN or Infinity, with or without a unit. */
export function hasInvalidCssTransform(transform: string | null | undefined): boolean {
  if (transform === null || transform === undefined || transform === '') return false;
  return findInvalidSvgAttributes({ transform }).length > 0;
}

export type CopyLinkStatus = 'idle' | 'copied' | 'failed' | 'unknown';

/** The Copy link button's label: "Copy link", then "Link copied" or "Couldn’t copy". */
export function parseCopyLinkStatus(text: string | null | undefined): CopyLinkStatus {
  const label = (text ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  if (label === 'copy link' || label === 'copy') return 'idle';
  if (label === 'link copied') return 'copied';
  if (label === 'couldn\u2019t copy' || label === "couldn't copy") return 'failed';
  return 'unknown';
}

/** A visualiser route's topic and share-link data segment, or any other path. */
export type VisualiserRoute =
  | { kind: 'visualiser'; topic: string; dataSegment: string | null }
  | { kind: 'other'; pathname: string };

const VISUALISER_ROUTE = /^\/visualiser\/([^/?#]+)(?:\/([^/?#]*))?\/?$/i;

export function parseVisualiserRoute(pathname: string): VisualiserRoute {
  const match = VISUALISER_ROUTE.exec(pathname);
  if (!match) return { kind: 'other', pathname };
  return {
    kind: 'visualiser',
    topic: match[1].toLowerCase(),
    dataSegment: match[2] ? match[2] : null,
  };
}
