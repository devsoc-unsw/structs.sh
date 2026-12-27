// Reads the phone's score strip above the slots on /crumbs (3a.8a), for
// stripChecks.ts: each of its texts as seen, null when it is not displayed (a
// part not really seen says so, as seenText does), and what the Step card's
// comparison says. Class names are hashed by CSS modules, so parts are found
// by role, label and position. It registers no extractor.
import { isShown } from '../shared/opacity.ts';
import { textOf } from './crumbsPage.ts';
import type { SeenStrip } from './stripChecks.ts';
import { seenText } from './swapPage.ts';

const EDITOR_GROUP = '[role="group"][aria-label="Crumb array"], [role="group"][aria-label="Operation builder"]';

/** The texts of a comparison's parts (`3 < 5`, `✓`), joined by a space; a part not really seen says so. */
function comparisonText(doc: Document, win: Window, holder: Element): string {
  return Array.from(holder.querySelectorAll(':scope > span'))
    .filter((span) => textOf(span) !== '')
    .map((span) => seenText(doc, win, span))
    .join(' ');
}

/** The strip above the editor as the page shows it, or null when it is not displayed. */
export function readStrip(doc: Document, win: Window): SeenStrip | null {
  const strip = Array.from(doc.querySelectorAll('main div[aria-hidden="true"]'))
    .find((div) => div.nextElementSibling?.querySelector(EDITOR_GROUP) != null);
  if (strip === undefined || !isShown(strip, doc.body, win)) return null;
  const [score, right] = Array.from(strip.children);
  const [value, goal, mark] = Array.from(score?.children ?? []);
  const parts = Array.from(right?.children ?? []);
  const chip = parts.length > 1 ? parts[0] : null;
  const left = parts.at(-1);
  const text = (el: Element | undefined): string => (el === undefined ? '(missing)' : seenText(doc, win, el));
  return {
    value: text(value),
    goal: text(goal),
    mark: mark === undefined ? '' : text(mark),
    comparison: chip === null ? null : comparisonText(doc, win, chip),
    left: text(left),
  };
}

/** What the Step card's comparison says (`3 < 5 ✓`), or null when it says none or there is no card. */
export function stepCardComparison(doc: Document): string | null {
  const title = Array.from(doc.querySelectorAll('main aside h2')).find((h2) => textOf(h2) === 'Step');
  const output = title?.parentElement?.querySelector('output') ?? null;
  if (output === null) return null;
  return Array.from(output.querySelectorAll(':scope > span')).map((span) => textOf(span)).filter((part) => part !== '').join(' ');
}
