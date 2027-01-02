// Guided Bombadil actions for the resize spec. While a check is open or a
// resize is settling they wait, so a page that never settles fails. Otherwise
// they steer toward resizeCell's goal (resizePlan.ts's nextResizeGoal): close
// a popup, open the Speed menu at each size, the More menu on the phone and
// the Shortcuts dialog on the landscape phone, run an operation and turn the
// phone mid-run, visit every size, then every resize topic. Off-screen
// controls are scrolled to first, always from a point off the drawing so a
// wheel never zooms the stage; a goal whose control cannot be reached waits,
// so goalControlReachable fails rather than exploration hiding it. With every
// goal met they explore: sizes, popups, operations, theme, playback,
// scrolling and topics, but never manual zoom or drags, so the stage keeps
// auto-fitting.
import { actions, registerCustomAction, weighted, type ActionTemplate } from '@antithesishq/bombadil/browser';
import { visitSharePath } from './actions.ts';
import type { ClickTarget } from './clickTarget.ts';
import { labelOf, operationInputs, operationsCell, SELECTORS } from './extractors.ts';
import { classifyVisualiserInputKind } from './parsers.ts';
import { RESIZE_TOPICS, VISUALISER_VIEWPORTS, viewportNameOf } from './resizeChecks.ts';
import type { ScrollMetrics, Spot } from './resizeDom.ts';
import { resizeCell, type ResizeModel } from './resizeExtractor.ts';
import type { ResizeGoal } from './resizePlan.ts';

const ESCAPE: ActionTemplate = { PressKey: { code: 27 } };
const WAIT: ActionTemplate = 'Wait';
const SCROLL_DISTANCE_PX = 320;
/** Leeway for sub-pixel scroll positions. */
const SCROLL_SLACK_PX = 2;

/** A valid entry for each kind of operation input. */
const VALID_INPUT = { values: '5,2,8,1', index: '0', value: '7' } as const;

/** Fills each empty operation input with a valid entry, as typing would. */
const fillOperationInputs = registerCustomAction('fillResizeInputs', async (doc: Document, win: Window) => {
  const page = win as Window & typeof globalThis;
  const section = doc.querySelector(SELECTORS.operations);
  if (!section) return;
  const setValue = Object.getOwnPropertyDescriptor(page.HTMLInputElement.prototype, 'value')?.set;
  for (const input of operationInputs(section)) {
    if (input.value.trim() !== '') continue;
    const kind = classifyVisualiserInputKind(input.getAttribute('inputmode'), labelOf(doc, input));
    setValue?.call(input, VALID_INPUT[kind]);
    input.dispatchEvent(new page.Event('input', { bubbles: true }));
  }
});

const click = ({ fingerprint, point }: ClickTarget): ActionTemplate => ({ Click: { fingerprint, point } });

/** A wheel turn from off the drawing that brings `docY` toward `anchor` (a fraction of the window's height). */
function scrollToward(docY: number, scroll: ScrollMetrics, anchor: number): ActionTemplate[] {
  if (scroll.origin === null) return [];
  const wanted = Math.min(Math.max(docY - scroll.height * anchor, 0), scroll.max);
  const distance = Math.round(wanted - scroll.y);
  if (Math.abs(distance) <= SCROLL_SLACK_PX) return [];
  return [
    distance > 0
      ? { ScrollDown: { origin: scroll.origin, distance } }
      : { ScrollUp: { origin: scroll.origin, distance: -distance } },
  ];
}

/** Click a control, or scroll it into view first; nothing when it is missing or covered. */
function reach(spot: Spot, scroll: ScrollMetrics, anchor = 0.5): ActionTemplate[] {
  if (spot.target) return [click(spot.target)];
  return spot.docY === null ? [] : scrollToward(spot.docY, scroll, anchor);
}

/**
 * The Speed menu opens above its trigger, so it is opened from the top
 * quarter of a scrolling page, where it must flip below and still fit.
 */
const SPEED_ANCHOR = 0.2;

/** Open the Speed menu, first scrolling its trigger up to the top quarter when the page scrolls that far. */
function openSpeedMenu({ speedTrigger, scroll }: ResizeModel['spots']): ActionTemplate[] {
  if (speedTrigger.docY === null) return [];
  const settled = scrollToward(speedTrigger.docY, scroll, SPEED_ANCHOR);
  return settled.length > 0 ? settled : reach(speedTrigger, scroll, SPEED_ANCHOR);
}

const clicksOn = (spots: Spot[]): ActionTemplate[] =>
  spots.flatMap((spot) => (spot.target ? [click(spot.target)] : []));

/** Close the open popup: the Speed menu by its chosen speed, the More menu by Escape or after toggling the theme, the dialog by Close or Escape. */
function closePopup(m: ResizeModel): ActionTemplate[] {
  const { spots } = m;
  switch (m.popupKind) {
    case 'speed':
      return spots.selectedSpeedOption.target ? [click(spots.selectedSpeedOption.target)] : [ESCAPE];
    case 'menu':
      return [...clicksOn(spots.themeMenuItems), ESCAPE];
    case 'dialog':
      return [...clicksOn([spots.dialogClose]), ESCAPE];
    case 'closed':
      return [];
    default:
      return m.popupKind satisfies never;
  }
}

/** Run the chosen operation: fill its empty inputs, then submit it. */
function runOperation(m: ResizeModel): ActionTemplate[] {
  const ops = operationsCell.current;
  if (ops.kind === 'absent' || (m.activeGoal === null && ops.errorText !== '')) return [];
  if (ops.inputs.some((input) => input.value.trim() === '')) return [fillOperationInputs()];
  return reach(m.spots.submitButton, m.spots.scroll);
}

function goalActions(goal: ResizeGoal, m: ResizeModel): ActionTemplate[] {
  switch (goal.kind) {
    case 'closePopup':
      return closePopup(m);
    case 'openSpeedMenu':
      return openSpeedMenu(m.spots);
    case 'openMoreMenu':
      return reach(m.spots.moreButton, m.spots.scroll);
    case 'openShortcuts':
      return reach(m.spots.shortcutsButton, m.spots.scroll);
    case 'runOperation':
      return runOperation(m);
    case 'resize':
      return [{ SetViewport: VISUALISER_VIEWPORTS[goal.target] }];
    case 'switchTopic':
      return [visitSharePath(`/visualiser/${goal.topic}`)];
    default:
      return goal satisfies never;
  }
}

const model = (): ResizeModel => resizeCell.current;

const VIEWPORT_NAMES = Object.keys(VISUALISER_VIEWPORTS) as (keyof typeof VISUALISER_VIEWPORTS)[];

/** Turn to any other named size. */
const resizes = actions(() => {
  const current = viewportNameOf(model().viewport);
  return VIEWPORT_NAMES.filter((name) => name !== current).map(
    (name): ActionTemplate => ({ SetViewport: VISUALISER_VIEWPORTS[name] }),
  );
});

/** Scroll the page down or up from a point off the drawing. */
const scrolls = actions(() => {
  const { scroll } = model().spots;
  if (scroll.origin === null) return [];
  const moves: ActionTemplate[] = [];
  if (scroll.y < scroll.max - SCROLL_SLACK_PX) {
    moves.push({ ScrollDown: { origin: scroll.origin, distance: SCROLL_DISTANCE_PX } });
  }
  if (scroll.y > SCROLL_SLACK_PX) moves.push({ ScrollUp: { origin: scroll.origin, distance: SCROLL_DISTANCE_PX } });
  return moves;
});

/** Visit another resize topic. */
const topicSwitches = actions(() =>
  RESIZE_TOPICS.filter((topic) => topic !== model().topic).map((topic) => visitSharePath(`/visualiser/${topic}`)),
);

const reaching = (pick: (m: ResizeModel) => Spot) =>
  actions(() => reach(pick(model()), model().spots.scroll));

const exploration = weighted([
  [6, resizes],
  [4, reaching((m) => m.spots.speedTrigger)],
  [3, reaching((m) => m.spots.moreButton)],
  [2, reaching((m) => m.spots.shortcutsButton)],
  [6, actions(() => runOperation(model()))],
  [3, reaching((m) => m.spots.themeToggle)],
  [6, actions(() => clicksOn(model().spots.playbackButtons))],
  [5, scrolls],
  [3, topicSwitches],
  [2, WAIT],
]);

/**
 * The resize spec's action generator: wait while a check is open, else steer
 * to the goal, else explore. A stalled goal waits for its check to fail.
 */
export const visualiserResizeActions = actions(() => {
  const m = model();
  if (m.waiting) return [WAIT];
  if (m.activeGoal === null) return exploration.generate();
  const steps = goalActions(m.activeGoal, m);
  return steps.length > 0 ? steps : [WAIT];
});
