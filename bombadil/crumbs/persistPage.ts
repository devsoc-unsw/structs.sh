// DOM reader for Checkpoint 3c.2 (persistence, reloads, cross-tab sync,
// QuotaExceededError alert, and 404/503 notice recovery). Registers no cell.
import type { ClickTarget } from '../visualiser/clickTarget.ts';
import { HISTORY_KEY } from './crumbsCustom.ts';
import { CRUMBS_PATH, LABELS, textOf } from './crumbsPage.ts';
import { type SeenPersistPage, type SeenPersistSlot } from './persistChecks.ts';
import { readToolbar } from './playPage.ts';
import type { SeenPlayback } from './playbackWatch.ts';
import { reachTarget, runnerBox } from './reachPage.ts';
import { slotValue } from './runPage.ts';
import { readStrip } from './stripPage.ts';
import type { Box } from './swapChecks.ts';
import { boxOf, chipItems, gameButton, scoreOutput, seenText, slotButtons } from './swapPage.ts';

const TRIES_LABEL = 'crumbs-tries-label';

export type PersistSpots = {
  slots: (ClickTarget | null)[];
  run: ClickTarget | null;
  skip: ClickTarget | null;
  tryAgain: ClickTarget | null;
};

export type PersistBoxes = {
  slots: Box[];
  run: Box | null;
  skip: Box | null;
  tryAgain: Box | null;
};

export type ReadPersistSnapshot = {
  page: SeenPersistPage | null;
  toolbar: SeenPlayback | null;
  runner: { top: number; bottom: number } | null;
  spots: PersistSpots;
  boxes: PersistBoxes;
  rawHistory: string | null;
};

function labelledScore(doc: Document, win: Window): string | null {
  const el = scoreOutput(doc);
  if (el === null) return null;
  const val = seenText(doc, win, el);
  const parent = el.parentElement;
  return parent && val === textOf(el) ? seenText(doc, win, parent) : val;
}

function streakText(doc: Document, win: Window): string | null {
  const rules = doc.querySelector('main section[aria-label="Crumb rules"]');
  const eyebrow = rules?.previousElementSibling;
  if (!eyebrow) return null;
  const spans = Array.from(eyebrow.children);
  const badge = spans.find((el) => textOf(el).includes('🔥'));
  return badge ? seenText(doc, win, badge) : null;
}

function tryAgainButton(doc: Document): HTMLButtonElement | null {
  return Array.from(doc.querySelectorAll<HTMLButtonElement>('main button')).find((b) => textOf(b) === LABELS.tryAgain) ?? null;
}

const interactiveTarget = (doc: Document, win: Window, el: Element | null): ClickTarget | null =>
  el !== null && win.getComputedStyle(el).pointerEvents !== 'none' ? reachTarget(doc, win, el) : null;

export const pickedIndexOf = (doc: Document): number | null => {
  const buttons = Array.from(doc.querySelectorAll<HTMLButtonElement>('main [role="group"][aria-label="Crumb array"] > button'));
  const idx = buttons.findIndex((b) => b.getAttribute('aria-pressed') === 'true');
  return idx >= 0 ? idx : null;
};

export function persistTriesError(
  page: SeenPersistPage | null,
  prevLeft: number | null,
): { error: string | null; nextLeft: number | null } {
  if (page?.kind !== 'crumb') return { error: null, nextLeft: prevLeft };
  const held = page.chips.filter((c) => c !== '–').length;
  if (held > 3) return { error: `${held} chips hold a try`, nextLeft: prevLeft };
  if (!/^[0-3]$/.test(page.triesLeft)) return { error: `Tries left is ${JSON.stringify(page.triesLeft)}`, nextLeft: prevLeft };
  const left = Number(page.triesLeft);
  if (prevLeft !== null && left > prevLeft) return { error: `Tries left went up from ${prevLeft} to ${left}`, nextLeft: left };
  return { error: null, nextLeft: left };
}

/** Reads /crumbs for 3c.2: notice, crumb, or null while loading/away. */
export function readPersistPage(doc: Document, win: Window): ReadPersistSnapshot {
  const empty: ReadPersistSnapshot = {
    page: null,
    toolbar: null,
    runner: null,
    spots: { slots: [], run: null, skip: null, tryAgain: null },
    boxes: { slots: [], run: null, skip: null, tryAgain: null },
    rawHistory: win.localStorage.getItem(HISTORY_KEY),
  };
  if (win.location.pathname !== CRUMBS_PATH) return empty;

  const retryBtn = tryAgainButton(doc);
  if (retryBtn !== null) {
    const alertEl = retryBtn.parentElement?.querySelector('[role="alert"]') ?? null;
    if (alertEl !== null) {
      const target = interactiveTarget(doc, win, retryBtn);
      return {
        ...empty,
        page: { kind: 'notice', text: seenText(doc, win, alertEl), canRetry: target !== null },
        spots: { ...empty.spots, tryAgain: target },
        boxes: { ...empty.boxes, tryAgain: boxOf(retryBtn) },
      };
    }
  }

  const group = doc.querySelector('main [role="group"][aria-label="Crumb array"]');
  if (group === null) return empty;
  const slotEls = slotButtons(group);
  if (slotEls.length === 0) return empty;

  const runBtn = gameButton(doc, 'Run');
  const skipBtn = gameButton(doc, 'Skip');
  const shareBtn = gameButton(doc, 'Share');
  const triesEl = doc.querySelector(`main output[aria-labelledby="${TRIES_LABEL}"]`);
  const badgeEl = doc.querySelector('main output[aria-label="Goal reached"]');
  const primaryOut = doc.querySelector('main output[aria-labelledby="crumbs-comparisons-label"]');
  const messages = Array.from(doc.querySelectorAll('main span[aria-live="polite"]')).map((el) => seenText(doc, win, el));
  const alerts = Array.from(doc.querySelectorAll('main [role="alert"]')).map((el) => seenText(doc, win, el));

  const slots: SeenPersistSlot[] = slotEls.map((btn) => ({ value: slotValue(doc, win, btn), disabled: btn.disabled }));
  return {
    page: {
      kind: 'crumb',
      slots,
      chips: chipItems(doc).map((c) => seenText(doc, win, c)),
      triesLeft: triesEl ? seenText(doc, win, triesEl) : '',
      scoreLabel: labelledScore(doc, win),
      badge: badgeEl ? seenText(doc, win, badgeEl) : null,
      streak: streakText(doc, win),
      messages,
      alerts,
      sharePresent: shareBtn !== undefined,
      runDisabled: runBtn?.disabled ?? true,
      skipDisabled: skipBtn?.disabled ?? true,
      liveScore: primaryOut ? seenText(doc, win, primaryOut) : '',
      strip: readStrip(doc, win),
    },
    toolbar: readToolbar(doc),
    runner: runnerBox(doc),
    spots: {
      slots: slotEls.map((btn) => interactiveTarget(doc, win, btn)),
      run: interactiveTarget(doc, win, runBtn ?? null),
      skip: interactiveTarget(doc, win, skipBtn ?? null),
      tryAgain: null,
    },
    boxes: {
      slots: slotEls.map((btn) => boxOf(btn)),
      run: runBtn ? boxOf(runBtn) : null,
      skip: skipBtn ? boxOf(skipBtn) : null,
      tryAgain: null,
    },
    rawHistory: empty.rawHistory,
  };
}
