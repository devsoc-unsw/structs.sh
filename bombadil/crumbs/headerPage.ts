// Reads the header of /crumbs and / for the header spec (3a.6): the theme
// the page shows (themeWatch.ts, SeenTheme), the About button with its
// tooltip (aboutWatch.ts, SeenAbout), the shapes the stages draw (recolour.ts,
// Shape), where the toggle, About and Go back are, and the plain facts the
// moment of the game is told by (headerPlan.ts, momentOf). The page is the
// element with data-theme; the toolbar's buttons have tooltips of their own,
// so About's is the one its button is described by, else the header's.
// Class names are hashed, so parts are found by role, label and position. It
// registers no extractor.
import { isShown, effectiveOpacity } from '../shared/opacity.ts';
import type { ClickTarget } from '../visualiser/clickTarget.ts';
import { CRUMBS_PATH, LABELS, textOf } from './crumbsPage.ts';
import { readToolbar } from './playPage.ts';
import { reachTarget } from './reachPage.ts';
import type { SeenAbout } from './aboutWatch.ts';
import type { Shape } from './recolour.ts';
import type { Box } from './swapChecks.ts';
import { boxOf, readGame, slotButtons } from './swapPage.ts';
import { staleColours, type SeenTheme, type Theme } from './themeWatch.ts';

/** Where the client saves a theme chosen by a click. */
export const SAVED_THEME_KEY = 'structs-color-scheme';
const TOGGLE = 'header button[aria-label="Dark mode"]';
const ABOUT = 'header button[aria-label="About Structs CRUMBS"]';
const STAGES = 'main [aria-roledescription="drawing"]';
/** The svg parts that draw something; tspans are part of their text. */
const SHAPE_TAGS = new Set(['rect', 'circle', 'ellipse', 'line', 'path', 'polygon', 'polyline', 'text']);
const CLEAR = new Set(['rgba(0, 0, 0, 0)', 'transparent']);

/** A header control on screen: its box, where to click it, and whether it is really shown and can be clicked. */
export type HeaderSpot = { box: Box; target: ClickTarget | null; clickable: boolean };
export type HeaderSpots = { toggle: HeaderSpot | null; about: HeaderSpot | null; goBack: HeaderSpot | null };
export const NO_HEADER: HeaderSpots = { toggle: null, about: null, goBack: null };

function spotOf(doc: Document, win: Window, el: Element | null | undefined): HeaderSpot | null {
  if (!el) return null;
  const target = reachTarget(doc, win, el);
  return { box: boxOf(el), target, clickable: target !== null && isShown(el, doc.body, win) };
}

/** Where the toggle, About and Go back are. */
export function headerSpots(doc: Document, win: Window): HeaderSpots {
  const goBack = Array.from(doc.querySelectorAll('header button')).find((button) => textOf(button) === LABELS.goBack);
  return { toggle: spotOf(doc, win, doc.querySelector(TOGGLE)), about: spotOf(doc, win, doc.querySelector(ABOUT)), goBack: spotOf(doc, win, goBack) };
}

/** The tooltip About is described by, else the header's; null when there is none. */
function aboutTip(doc: Document, button: Element | null): Element | null {
  const id = button?.getAttribute('aria-describedby') ?? '';
  const described = id === '' ? null : doc.getElementById(id);
  return described ?? doc.querySelector('header [role="tooltip"]');
}

/** Whether the About tooltip shows. */
const tipOpen = (doc: Document, win: Window, tip: Element | null): boolean => tip !== null && isShown(tip, doc.body, win);

/** The texts a tooltip draws, in order, each with its colour and whether it is bold (weight 600 or more). */
function textsOf(tip: Element, win: Window): { text: string; colour: string; bold: boolean }[] {
  return Array.from(tip.querySelectorAll('*')).flatMap((el) => {
    const text = Array.from(el.childNodes, (node) => (node.nodeType === 3 ? node.textContent ?? '' : '')).join('');
    if (text.trim() === '') return [];
    const style = win.getComputedStyle(el);
    return [{ text, colour: style.color, bold: Number(style.fontWeight) >= 600 }];
  });
}

/** The About button and its tooltip, or null off /crumbs. */
export function readAbout(doc: Document, win: Window): SeenAbout | null {
  if (win.location.pathname !== CRUMBS_PATH) return null;
  const button = doc.querySelector(ABOUT);
  const tip = aboutTip(doc, button);
  const open = tipOpen(doc, win, tip);
  return {
    button: button !== null,
    open,
    paragraphs: open && tip ? Array.from(tip.querySelectorAll('p'), (p) => p.textContent ?? '') : [],
    bold: open && tip ? textsOf(tip, win).filter(({ bold }) => bold).map(({ text }) => text).join('') : '',
    described: tip !== null && tip.id !== '' && button?.getAttribute('aria-describedby') === tip.id,
    box: open && tip ? boxOf(tip) : null,
    buttonBox: button === null ? null : boxOf(button),
    window: { width: win.innerWidth, height: win.innerHeight },
    scrollY: win.scrollY,
  };
}

/** The first background that is not clear, from `el` up; clear when there is none. */
function backgroundOf(win: Window, el: Element): string {
  for (let node: Element | null = el; node !== null; node = node.parentElement) {
    const colour = win.getComputedStyle(node).backgroundColor;
    if (!CLEAR.has(colour)) return colour;
  }
  return 'rgba(0, 0, 0, 0)';
}

const stagesOf = (doc: Document): Element[] => Array.from(doc.querySelectorAll(STAGES));
const shapesIn = (stage: Element): Element[] => Array.from(stage.querySelectorAll('svg *')).filter((el) => SHAPE_TAGS.has(el.tagName.toLowerCase()));

/** Every fill and stroke the stages draw shown shapes with: faded ones are left as they were. */
function stageColours(doc: Document, win: Window): string[] {
  return stagesOf(doc).flatMap((stage) => shapesIn(stage).flatMap((el) => {
    if (!isShown(el, doc.body, win)) return [];
    const style = win.getComputedStyle(el);
    return [style.fill, style.stroke];
  }));
}

/** What the page shows of its theme; `theme` is the one it must show, for the colours left over from the other. */
export function readTheme(doc: Document, win: Window, theme: Theme | null): SeenTheme {
  const page = doc.querySelector('[data-theme]');
  const style = page === null ? null : win.getComputedStyle(page);
  const heading = doc.querySelector('h1');
  const tip = win.location.pathname === CRUMBS_PATH ? aboutTip(doc, doc.querySelector(ABOUT)) : null;
  const tipTexts = tip !== null && tipOpen(doc, win, tip) ? textsOf(tip, win) : [];
  const tipColours = (bold: boolean) => [...new Set(tipTexts.filter((one) => one.bold === bold).map(({ colour }) => colour))];
  const icon = doc.querySelector(`${TOGGLE} svg`);
  let saved: string | null = null;
  try {
    saved = win.localStorage.getItem(SAVED_THEME_KEY);
  } catch {
    saved = '(localStorage refused)';
  }
  return {
    page: page?.getAttribute('data-theme') ?? null,
    pressed: doc.querySelector(TOGGLE)?.getAttribute('aria-pressed') ?? null,
    icon: icon === null ? null : icon.querySelector('circle') === null ? 'moon' : 'sun',
    saved,
    switching: doc.documentElement.hasAttribute('data-theme-switching'),
    background: style?.backgroundColor ?? '(no page)',
    text: style?.color ?? '(no page)',
    heading: heading === null ? null : win.getComputedStyle(heading).color,
    stages: stagesOf(doc).map((stage) => backgroundOf(win, stage)),
    tip: tip !== null && tipOpen(doc, win, tip) ? win.getComputedStyle(tip).backgroundColor : null,
    tipText: tipColours(false),
    tipBold: tipColours(true),
    stale: theme === null ? [] : staleColours(theme, stageColours(doc, win)),
  };
}

const round = (n: number): number => Math.round(n * 100) / 100;

/** The shapes the stages draw, in order; read only while they rest or a switch is compared. */
export function readShapes(doc: Document, win: Window): Shape[] {
  return stagesOf(doc).flatMap((stage, i) => shapesIn(stage).map((el): Shape => {
    const style = win.getComputedStyle(el);
    const box = el.getBoundingClientRect();
    const tag = el.tagName.toLowerCase();
    return {
      stage: i,
      tag,
      text: tag === 'text' ? textOf(el) : '',
      fill: style.fill,
      stroke: style.stroke,
      line: round(parseFloat(style.strokeWidth) || 0),
      opacity: round(effectiveOpacity(el, doc.body, win)),
      box: [round(box.x), round(box.y), round(box.width), round(box.height)],
    };
  }));
}

/** The box of the toolbar's Next step (its fourth button), or null when there is no toolbar. */
export function nextBox(doc: Document): Box | null {
  const next = doc.querySelectorAll('main [role="toolbar"][aria-label="Playback"] button')[3];
  return next === undefined ? null : boxOf(next);
}

/** The plain facts of the game the page shows, for momentOf; null off /crumbs or with no game. */
export type GameFacts = {
  watch: 'ready' | 'running' | 'over' | 'unknown';
  picked: boolean;
  /** The toolbar: idle with no run on it, else by Play's label. */
  playback: 'idle' | 'playing' | 'paused' | 'complete';
  stages: 'one' | 'two' | null;
  /** What tells where the stages are: the slots' values, or the toolbar's place. */
  place: string;
};

export function readGameFacts(doc: Document, win: Window): GameFacts | null {
  const read = readGame(doc, win);
  if (read === null) return null;
  const { game, group } = read;
  const slots = slotButtons(group);
  const toolbar = readToolbar(doc);
  const count = stagesOf(doc).length;
  const loaded = toolbar !== null && toolbar.on.slider;
  const playback = !loaded ? 'idle' : toolbar.label === 'Pause' ? 'playing' : toolbar.label === 'Replay' ? 'complete' : 'paused';
  const values = slots.map((slot) => textOf(slot)).join(',');
  return {
    watch: game.skip === 'on' ? 'running' : game.share !== 'missing' ? 'over' : game.run === 'on' ? 'ready' : 'unknown',
    picked: slots.some((slot) => slot.getAttribute('aria-pressed') === 'true'),
    playback,
    stages: count === 1 ? 'one' : count === 2 ? 'two' : null,
    place: loaded ? `${toolbar.label}:${toolbar.slider ?? 'none'}:${toolbar.caption}:${values}` : `idle:${values}`,
  };
}
