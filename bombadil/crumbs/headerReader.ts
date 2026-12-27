// Reads the header of /crumbs and / for the header spec (3a.6, and the header
// keys spec, 3a.7d, on top of it): the theme and About. Each state it tells a
// click on the toggle or About, and a drag that brings the pointer to rest on
// About, by where it landed in the state before (crumbsClicks.ts), and a key
// on them from the hook a keys spec gives (a toggle by key counts as a
// click; an About event by key goes to its watch); then the watches take
// them (themeWatch.ts, aboutWatch.ts) and are compared with the page
// (headerPage.ts). The theme watch lives in sessionStorage under a key of
// ours, so it outlasts a reload as the page's theme does; the client's own
// key is only read to check it. While the stages rest, their shapes are
// kept, and a theme switch there is compared once its redraw stands still
// (recolour.ts). The moment of the game (headerPlan.ts) is told from the page
// in the same way, so the trace's words say where each aside came:
// `theme:<moment>:<stages>`, `about:<moment>`, `hover:<moment>`. It registers
// no extractor (headerExtractor.ts and headerKeyReader.ts's cell do).
import type { State } from '@antithesishq/bombadil/browser';
import { NO_CHECK, checkEvent, checkTransition, checkWords, type Check } from '../debugger/configProgress.ts';
import { clickPointOf } from '../shared/actionOf.ts';
import { AWAY, aboutDifference, aboutTransition, type AboutEvent, type AboutWatch } from './aboutWatch.ts';
import { clickedBox, storage } from './crumbsClicks.ts';
import { CRUMBS_PATH, HOME_PATH } from './crumbsPage.ts';
import { NO_HEADER, headerSpots, nextBox, readAbout, readGameFacts, readShapes, readTheme, type HeaderSpots } from './headerPage.ts';
import { textSelected } from '../shared/textSelection.ts';
import { LEFT_AND_BACK, THEME_BACK, THEME_HOME, THEME_TWICE, aboutWord, comparedWord, hoverWord, momentOf, themeWord, type Moment } from './headerPlan.ts';
import type { Stages } from './playbackWatch.ts';
import { MOVING, REST_MS, recolourTransition, recolourWord, type Recolour } from './recolour.ts';
import type { Box } from './swapChecks.ts';
import { UNKNOWN, themeDifference, themeTransition, type ThemeWatch } from './themeWatch.ts';

export type HeaderModel = {
  path: string;
  theme: ThemeWatch;
  themeDifference: string | null;
  /** Changes with every toggle click, arrival and leaving; null off /crumbs and /. themeMatches is about it. */
  themeMove: string | null;
  about: AboutWatch;
  aboutDifference: string | null;
  /** Changes with every change of the About watch, arrival and leaving; null while away. aboutMatches is about it. */
  aboutMove: string | null;
  /** How a theme switch at rest changed more than colours, in the one state it was compared; else null. */
  recolourDifference: string | null;
  /** The stages have rested 300ms: a theme click now is compared. */
  restful: boolean;
  /** The moment of the game, with its stages; null when no aside may come. */
  moment: Moment | null;
  stages: Stages | null;
  /** The stages rest and draw something. */
  drawn: boolean;
  spots: HeaderSpots;
  /** Some text is selected: the generator drops it before anything else. */
  selected: boolean;
  /** The toggle cannot be clicked (on /crumbs or /), or About cannot (on /crumbs): see headerReachable. */
  blocked: boolean;
  /** The generator only waits: for the theme or About to match, a switch to be compared, or the header to be clickable. */
  waitFor: 'theme' | 'about' | 'recolour' | 'header' | null;
  did: string[];
};

/** Where the theme watch is kept over reloads. */
export const THEME_WATCH_KEY = 'bombadil-header-theme';
/** How long a check may stay open before the generator moves on anyway: 1s over its property's limit. */
const MATCH_WAIT_MS = 2000;
const RECOLOUR_WAIT_MS = 2500;
const BLOCKED_WAIT_MS = 5000;
/** A Next step with one stage is under way at most this long, and counts as landed once paused this long after the click. */
const NEXT_MOST_MS = 12000;
const NEXT_LEAST_MS = 250;

const inBox = (point: { x: number; y: number }, box: Box | undefined): boolean =>
  box !== undefined && point.x >= box.left && point.x <= box.right && point.y >= box.top && point.y <= box.bottom;

function loadTheme(win: Window): ThemeWatch {
  try {
    const kept = JSON.parse(storage(win)?.getItem(THEME_WATCH_KEY) ?? 'null') as ThemeWatch | null;
    return kept !== null && (kept.status === 'known' || kept.status === 'unknown') ? kept : UNKNOWN;
  } catch {
    return UNKNOWN;
  }
}

/** What a key did to the header this state (headerKeys.ts): switched the theme, and what it did to About. */
export type HeaderKey = { toggled: boolean; about: AboutEvent | null };

/** A reader of the theme and About against their watches; `keyOf` gives this state's key, as a spec that presses them (3a.7d) knows it. */
export function createHeaderReader(keyOf: () => HeaderKey | null = () => null): (state: State) => HeaderModel {
  let origin: number | null = null;
  let theme: ThemeWatch = UNKNOWN;
  let about: AboutWatch = AWAY;
  let recolour: Recolour = MOVING;
  let checks: { theme: Check; about: Check } = { theme: NO_CHECK, about: NO_CHECK };
  let counts = { themeClicks: 0, aboutMoves: 0, arrivals: 0 };
  let path: string | null = null;
  let before: { spots: HeaderSpots; next: Box | null; moment: Moment | null; stages: Stages | null } = { spots: NO_HEADER, next: null, moment: null, stages: null };
  let toggledBefore = false;
  /** The stages rest after a switch was compared: a click now goes back. */
  let comparedRest = false;
  /** Left /crumbs for / by Go back, while there. */
  let leftByGoBack = false;
  /** Go back clicked on /crumbs whose navigation has not landed yet. */
  let pendingGoBack: { scrolled: boolean } | null = null;
  /** The header scrolled off the top of the window since the last header click/arrival (3a.8d). */
  let wasHeaderOff = false;
  /** Recorded `about:scrolled` for the currently open About tooltip. */
  let aboutScrolledNoted = false;
  let nextSince: number | null = null;
  let switchedAt: number | null = null;
  let blockedAt: number | null = null;

  return (state: State): HeaderModel => {
    const now = Date.now();
    const doc = state.document;
    const win = state.window;
    const action = state.lastAction;
    const did: string[] = [];
    const here = win.location.pathname;
    const onCrumbs = here === CRUMBS_PATH;
    const docOrigin = Math.round(win.performance.timeOrigin);
    const newDoc = docOrigin !== origin;
    if (newDoc) {
      origin = docOrigin;
      theme = loadTheme(win);
    }
    const arrived = onCrumbs && (newDoc || path !== CRUMBS_PATH);
    const left = path === CRUMBS_PATH && !onCrumbs;
    const clickedGoBack = clickedBox(action, before.spots.goBack ? [before.spots.goBack.box] : []) !== null;
    if (left) {
      leftByGoBack = clickedGoBack || pendingGoBack !== null;
      if ((clickedGoBack && wasHeaderOff) || pendingGoBack?.scrolled === true) did.push('scrolled:goBack');
      pendingGoBack = null;
      wasHeaderOff = false;
    } else if (onCrumbs && clickedGoBack) {
      pendingGoBack = { scrolled: wasHeaderOff };
    } else if (action !== 'Wait') {
      pendingGoBack = null;
    }
    if (arrived) {
      counts = { ...counts, arrivals: counts.arrivals + 1 };
      if (leftByGoBack && path === HOME_PATH) did.push(LEFT_AND_BACK);
      leftByGoBack = false;
      pendingGoBack = null;
      wasHeaderOff = false;
      aboutScrolledNoted = false;
    }
    const samePage = !newDoc && path === here;
    path = here;
    const isWheel = action !== null && typeof action === 'object' && ('ScrollUp' in action || 'ScrollDown' in action);
    if (samePage && onCrumbs && before.spots.toggle !== null && before.spots.toggle.box.bottom < 0) wasHeaderOff = true;

    // What this state's action was, by the boxes of the state before (on the same page only).
    const point = clickPointOf(action);
    const drag = action !== null && typeof action === 'object' && 'MouseDrag' in action ? action.MouseDrag : null;
    const key = samePage ? keyOf() : null;
    const toggled = samePage && (key?.toggled === true || clickedBox(action, before.spots.toggle ? [before.spots.toggle.box] : []) !== null);
    const aboutBox = before.spots.about?.box;
    const onAbout = samePage && point !== null && inBox(point, aboutBox);
    const rested = samePage && drag !== null && inBox(drag.to, aboutBox) && !inBox(drag.from, aboutBox);
    const pressed = samePage && (point !== null || drag !== null);

    // The theme.
    if (toggled) {
      theme = themeTransition(theme, { type: 'clicked' });
      counts = { ...counts, themeClicks: counts.themeClicks + 1 };
      if (here === HOME_PATH) did.push(THEME_HOME);
      if (before.moment !== null && before.stages !== null) did.push(themeWord(before.moment, before.stages));
      if (toggledBefore) did.push(THEME_TWICE);
      if (comparedRest) did.push(THEME_BACK);
      if (onCrumbs && wasHeaderOff) {
        did.push('scrolled:theme');
        wasHeaderOff = false;
      }
    }
    toggledBefore = toggled;
    const themed = onCrumbs || here === HOME_PATH;
    const watching = theme.status === 'known' ? theme.theme : null;
    const seenTheme = themed ? readTheme(doc, win, watching) : null;
    const themeWas = theme;
    if (seenTheme !== null) theme = themeTransition(theme, { type: 'seen', theme: seenTheme.page });
    if (theme !== themeWas || toggled) storage(win)?.setItem(THEME_WATCH_KEY, JSON.stringify(theme));
    const themeDiff = seenTheme === null ? null : themeDifference(theme, seenTheme, here === HOME_PATH);
    const themeMove = themed ? `${docOrigin}:${here}:${counts.arrivals}:${counts.themeClicks}` : null;

    // About.
    const aboutWas = about;
    const aboutStep = (event: AboutEvent): void => {
      about = aboutTransition(about, event);
    };
    if (!onCrumbs) aboutStep({ type: 'left' });
    else if (arrived) aboutStep({ type: 'arrived' });
    else if (key?.about) aboutStep(key.about);
    else if (rested) {
      aboutStep({ type: 'pressed', on: 'elsewhere' });
      aboutStep({ type: 'rested' });
    } else if (pressed) aboutStep({ type: 'pressed', on: onAbout ? 'about' : 'elsewhere' });
    const seenAbout = readAbout(doc, win);
    if (seenAbout?.open) aboutStep({ type: 'seenOpen' });
    if (about !== aboutWas) counts = { ...counts, aboutMoves: counts.aboutMoves + 1 };
    if (onAbout && before.moment !== null) did.push(aboutWord(before.moment));
    if (rested && before.moment !== null) did.push(hoverWord(before.moment));
    if (onAbout && wasHeaderOff) {
      did.push('scrolled:about');
      wasHeaderOff = false;
    }
    if (rested && wasHeaderOff) {
      did.push('scrolled:hover');
      wasHeaderOff = false;
    }
    if (!seenAbout?.open) aboutScrolledNoted = false;
    else if (!aboutScrolledNoted && seenAbout.buttonBox !== null && seenAbout.buttonBox.bottom < 0) {
      did.push('about:scrolled');
      aboutScrolledNoted = true;
    }
    if (samePage && action !== null && action !== 'Wait' && !isWheel && !toggled && !onAbout && !rested && (before.spots.toggle?.box.bottom ?? 0) >= 0) {
      wasHeaderOff = false;
    }
    const aboutDiff = aboutDifference(about, seenAbout);
    const arrival = onCrumbs ? `${docOrigin}:${counts.arrivals}` : null;
    const aboutMove = arrival && `${arrival}:${counts.aboutMoves}`;

    // The moment of the game, and where the stages rest.
    const facts = onCrumbs ? readGameFacts(doc, win) : null;
    const next = nextBox(doc);
    if (samePage && before.stages === 'one' && point !== null && before.next !== null && inBox(point, before.next)) nextSince = now;
    else if (nextSince !== null) {
      const landed = facts?.playback !== 'playing' && now - nextSince >= NEXT_LEAST_MS;
      if (landed || !samePage || (action !== 'Wait' && !toggled) || now - nextSince > NEXT_MOST_MS) nextSince = null;
    }
    const stages = facts?.stages ?? null;
    const moment = facts === null || facts.watch === 'unknown' ? null : momentOf({
      watch: facts.watch, picked: facts.picked, stages,
      playback: nextSince !== null ? 'landing' : facts.playback,
      landing: nextSince !== null ? 'Next step' : null,
    });
    const place = facts !== null && arrival !== null && nextSince === null && facts.playback !== 'playing' ? `${arrival}:${facts.place}` : null;
    const acted = action !== null && action !== 'Wait' && !toggled && !onAbout;
    const recoloured = recolourTransition(recolour, {
      place, theme: theme.status === 'known' ? theme.theme : null, clicked: toggled, acted,
      shapes: place === null ? [] : readShapes(doc, win), now, settled: themeDiff === null,
      allowed: facts?.playback === 'idle' ? 'late font' : facts?.playback === 'complete' ? 'refit' : null,
    });
    comparedRest = recoloured.words.length > 0 || (recoloured.state === recolour && comparedRest);
    recolour = recoloured.state;
    did.push(...recoloured.words);
    const drawn = recolour.status === 'resting' && recolour.shapes.length > 0;
    if (drawn && moment !== null && stages !== null && recoloured.words.some((word) => word !== recolourWord('light', 'light'))) did.push(comparedWord(moment, stages));
    switchedAt = recolour.status === 'switched' ? switchedAt ?? now : null;

    // The checks, and whether the header can be used.
    const was = checks;
    checks = {
      theme: checkTransition(checks.theme, checkEvent(themeMove, themeDiff !== null, now)),
      about: checkTransition(checks.about, checkEvent(aboutMove, aboutDiff !== null, now)),
    };
    did.push(...checkWords('theme', was.theme, checks.theme), ...checkWords('about', was.about, checks.about));
    const spots = themed ? headerSpots(doc, win) : NO_HEADER;
    const blocked = (themed && spots.toggle?.clickable !== true) || (onCrumbs && spots.about?.clickable !== true);
    blockedAt = blocked ? blockedAt ?? now : null;
    before = { spots, next, moment, stages };

    const waiting = (check: Check) => check.status === 'open' && now - check.since < MATCH_WAIT_MS;
    const waitFor = waiting(checks.theme) ? 'theme'
      : waiting(checks.about) ? 'about'
        : switchedAt !== null && now - switchedAt < RECOLOUR_WAIT_MS ? 'recolour'
          : blockedAt !== null && now - blockedAt < BLOCKED_WAIT_MS ? 'header'
            : null;
    return {
      path: here,
      theme,
      themeDifference: themeDiff,
      themeMove,
      about,
      aboutDifference: aboutDiff,
      aboutMove,
      recolourDifference: recoloured.difference,
      restful: recolour.status === 'resting' && now - recolour.since >= REST_MS,
      moment,
      stages,
      drawn,
      spots,
      selected: textSelected(win),
      blocked,
      waitFor,
      did,
    };
  };
}
