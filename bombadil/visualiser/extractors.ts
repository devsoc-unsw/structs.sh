// Bombadil extractors for the visualiser shell (client/src/visualiser). Each
// cell reads one area of the page into JSON, using the pure parsers so the
// parsing itself is unit tested in Node.
import { extract } from '@antithesishq/bombadil/browser';
import {
  classifyVisualiserInputKind,
  hasInvalidCssTransform,
  parseCopyLinkStatus,
  parseNarrationState,
  parsePlaybackStatus,
  parseSpeedValue,
  parseStepReadout,
  parseVisualiserRoute,
  type NarrationState,
  type PlaybackStatus,
  type StepReadout,
  type VisualiserRoute,
} from './parsers.ts';
import type { DataActionsStateInput, OperationInputState } from './shellChecks.ts';
import { isDisabledControl } from './clickTarget.ts';

export { isDisabledControl };

/** Selectors for the shell's landmarks, shared with actions.ts. */
export const SELECTORS = {
  playback: '[aria-label="Playback"]',
  playButton: 'button[aria-label="Play"], button[aria-label="Pause"], button[aria-label="Replay"]',
  progress: '[aria-label="Animation progress"]',
  speed: 'button[aria-label="Speed"], [role="combobox"][aria-label="Speed"]',
  codePanel: 'aside[aria-labelledby="code-title"]',
  codeList: 'ol[aria-label="Code for this operation"]',
  operations: 'section[aria-labelledby="ops-title"]',
  drawing: '[role="application"][aria-roledescription="drawing"]',
  dialog: '[role="dialog"]:not([hidden]):not([data-closed])',
} as const;

/** The operation inputs the user types into, without the radio group's hidden inputs. */
export function operationInputs(section: ParentNode): HTMLInputElement[] {
  return Array.from(section.querySelectorAll('input')).filter(
    (input) =>
      input.getAttribute('aria-hidden') !== 'true' &&
      !['radio', 'checkbox', 'hidden'].includes(input.type),
  );
}

const textOf = (element: Element | null | undefined): string =>
  (element?.textContent ?? '').trim();

export type PlaybackSnapshot =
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

/** The transport bar: play state, step readout, slider and speed. */
export const playbackCell = extract((state): PlaybackSnapshot => {
  const doc = state.document;
  const toolbar = doc.querySelector(SELECTORS.playback);
  if (!toolbar) return { kind: 'absent' };
  const buttons = Array.from(toolbar.querySelectorAll('button'));
  const play = toolbar.querySelector(SELECTORS.playButton);
  const readoutText = toolbar.parentElement?.querySelector(':scope > p')?.textContent ?? '';

  const thumb = doc.querySelector(SELECTORS.progress);
  let sliderValue: number | null = null;
  if (thumb) {
    const raw =
      thumb.getAttribute('aria-valuenow') ??
      (thumb instanceof HTMLInputElement ? thumb.value : null);
    const parsed = raw === null || raw === '' ? NaN : Number(raw);
    sliderValue = Number.isFinite(parsed) ? parsed : null;
  }
  const sliderRoot = thumb?.closest('[data-slot="slider"]') ?? null;

  return {
    kind: 'present',
    status: parsePlaybackStatus(
      play?.getAttribute('aria-label'),
      play ? isDisabledControl(play) : true,
    ),
    readout: parseStepReadout(readoutText),
    allTransportButtonsDisabled: buttons.length > 0 && buttons.every(isDisabledControl),
    anyTransportButtonDisabled: buttons.some(isDisabledControl),
    hasSlider: thumb !== null,
    sliderValue,
    sliderDisabled:
      (thumb !== null && isDisabledControl(thumb)) ||
      (sliderRoot !== null && isDisabledControl(sliderRoot)),
    speed: parseSpeedValue(doc.querySelector(SELECTORS.speed)?.textContent),
  };
});

export type CodePanelSnapshot =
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

/** The code panel: listing size, highlighted lines and narration. */
export const codePanelCell = extract((state): CodePanelSnapshot => {
  const panel = state.document.querySelector(SELECTORS.codePanel);
  if (!panel) return { kind: 'absent' };
  const lines = Array.from(panel.querySelectorAll(`${SELECTORS.codeList} > li`));
  const activeLines: number[] = [];
  lines.forEach((line, index) => {
    if (line.hasAttribute('data-current')) activeLines.push(index + 1);
  });
  const narration = panel.querySelector('[data-state]');
  return {
    kind: 'present',
    hasCode: lines.length > 0,
    lineCount: lines.length,
    activeLines,
    narrationState: parseNarrationState(narration?.getAttribute('data-state')),
    narrationTitle: textOf(narration?.querySelector('p')),
    // The finished narration adds a summary paragraph under its title.
    narrationHasDoneBody: narration ? narration.querySelectorAll('p').length > 1 : false,
  };
});

export type OperationInputSnapshot = OperationInputState;

export type OperationsSnapshot =
  | { kind: 'absent' }
  | {
      kind: 'present';
      selectedOp: string | null;
      operationCount: number;
      inputs: OperationInputSnapshot[];
      errorText: string;
    };

export function labelOf(doc: Document, input: HTMLInputElement): string {
  const labelled = input.labels?.[0];
  if (labelled) return textOf(labelled);
  const ids = (input.getAttribute('aria-labelledby') ?? '').split(/\s+/).filter(Boolean);
  return ids.map((id) => textOf(doc.getElementById(id))).join(' ');
}

/** The operations panel: chosen operation, its inputs and its error message. */
export const operationsCell = extract((state): OperationsSnapshot => {
  const doc = state.document;
  const section = doc.querySelector(SELECTORS.operations);
  if (!section) return { kind: 'absent' };
  const checked = section.querySelector('[role="radio"][aria-checked="true"]');
  const inputs = operationInputs(section).map((input): OperationInputSnapshot => {
    const label = labelOf(doc, input);
    return {
      label,
      kind: classifyVisualiserInputKind(input.getAttribute('inputmode'), label),
      value: input.value,
      invalid:
        input.getAttribute('aria-invalid') === 'true' || input.closest('[data-invalid]') !== null,
      focused: doc.activeElement === input,
    };
  });
  return {
    kind: 'present',
    selectedOp: checked ? textOf(checked) : null,
    operationCount: section.querySelectorAll('[role="radio"]').length,
    inputs,
    errorText: textOf(section.querySelector('form [role="status"]')),
  };
});

/** The New, Clear and Copy link buttons beside the drawing, without the zoom controls. */
export function dataActionButtonsOf(doc: Document): HTMLButtonElement[] {
  const frame = doc.querySelector(SELECTORS.drawing)?.parentElement;
  if (!frame) return [];
  return Array.from(frame.querySelectorAll('button')).filter(
    (button) => button.closest('[aria-label="Zoom"]') === null,
  );
}

export type DataActionsSnapshot = DataActionsStateInput;

/**
 * The data actions: New, Clear and Copy link. Copy link is whichever button
 * is neither New nor Clear, so a broken or unexpected label reads as unknown.
 */
export const dataActionsCell = extract((state): DataActionsSnapshot => {
  const doc = state.document;
  if (!doc.querySelector(SELECTORS.drawing)?.parentElement) return { kind: 'absent' };
  const buttons = dataActionButtonsOf(doc);
  const labelOfButton = (button: Element) => textOf(button).replace(/\s+/g, ' ');
  const newButton = buttons.find((button) => /^New\b/i.test(labelOfButton(button))) ?? null;
  const clearButton = buttons.find((button) => /^Clear$/i.test(labelOfButton(button))) ?? null;
  const copyButton = buttons.find((button) => button !== newButton && button !== clearButton);
  return {
    kind: 'present',
    buttonCount: buttons.length,
    hasNewButton: newButton !== null,
    hasClearButton: clearButton !== null,
    copyStatus: copyButton ? parseCopyLinkStatus(textOf(copyButton)) : 'unknown',
    anyDisabled: buttons.some(isDisabledControl),
  };
});

/** The current route: a visualiser topic and its share-link data segment, or another path. */
export const routeCell = extract(
  (state): VisualiserRoute => parseVisualiserRoute(state.window.location.pathname),
);

export type StageSnapshot = {
  theme: 'light' | 'dark' | 'unknown';
  hasSvg: boolean;
  cameraTransform: string;
  hasInvalidCameraTransform: boolean;
  hasVisibleShapes: boolean;
  hasDialog: boolean;
};

const VISIBLE_SHAPES = 'circle, ellipse, line, path, polygon, polyline, rect, text, image';
const NON_RENDERED_SVG = 'defs, marker, clipPath, mask, pattern, symbol';

/** The shown non-empty shapes in `svg` that Stage's camera will fit, one at a time. */
export function* visibleSvgShapes(svg: SVGSVGElement, win: Window): Generator<SVGGraphicsElement> {
  for (const shape of Array.from(svg.querySelectorAll<SVGGraphicsElement>(VISIBLE_SHAPES))) {
    if (shape.closest(NON_RENDERED_SVG)) continue;
    let shown = true;
    for (let node: Element | null = shape; node && node !== svg; node = node.parentElement) {
      const style = win.getComputedStyle(node);
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
        shown = false;
        break;
      }
    }
    if (!shown) continue;
    const box = shape.getBBox();
    if (box.width > 0 && box.height > 0) yield shape;
  }
}

/** Whether `svg` holds any shown non-empty shape, stopping at the first. */
function hasVisibleSvgShapes(svg: SVGSVGElement, win: Window): boolean {
  return !visibleSvgShapes(svg, win).next().done;
}

/** Reads the `style.transform` React last passed to `element`, before CSSOM drops invalid values. */
function reactIntendedTransform(element: Element): string {
  const record = element as unknown as Record<string, unknown>;
  const key = Object.keys(record).find((name) => name.startsWith('__reactProps$'));
  if (!key) return '';
  const props = record[key] as { style?: { transform?: unknown } } | undefined;
  return typeof props?.style?.transform === 'string' ? props.style.transform : '';
}

/** The drawing's camera transform, and whether it holds NaN or Infinity or went missing once fitted. */
export function readCameraTransform(svg: SVGSVGElement | null): {
  cameraTransform: string;
  hasInvalidCameraTransform: boolean;
} {
  const cameraTransform = svg?.style.transform ?? '';
  const intendedTransform = svg ? reactIntendedTransform(svg) : '';
  // Stage renders `{ opacity: 0 }` while unfitted and `{ transform: ... }` once
  // fitted. Chrome's CSSOM silently drops `NaN`/`Infinity` style assignments,
  // either leaving a fitted SVG with an empty transform or keeping the old one;
  // checking React's intended prop catches post-fit NaN/Infinity updates too.
  const missingFittedTransform = svg !== null && svg.style.opacity !== '0' && cameraTransform === '';
  return {
    cameraTransform: intendedTransform || cameraTransform,
    hasInvalidCameraTransform:
      hasInvalidCssTransform(intendedTransform) ||
      hasInvalidCssTransform(cameraTransform) ||
      missingFittedTransform,
  };
}

/** The stage: theme, the drawing's camera transform and how much is drawn. */
export const stageCell = extract((state): StageSnapshot => {
  const doc = state.document;
  const themeAttr = doc.querySelector('[data-theme]')?.getAttribute('data-theme');
  const svg = doc.querySelector(SELECTORS.drawing)?.querySelector('svg') ?? null;
  return {
    theme: themeAttr === 'light' || themeAttr === 'dark' ? themeAttr : 'unknown',
    hasSvg: svg !== null,
    ...readCameraTransform(svg),
    hasVisibleShapes: svg ? hasVisibleSvgShapes(svg, state.window) : false,
    hasDialog: doc.querySelector(SELECTORS.dialog) !== null,
  };
});
