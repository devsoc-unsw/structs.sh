// DOM reading helpers for the landing (/), 404 NotFound (/*) and destination routes.
// Registers no Bombadil extractor so it can be shared cleanly by landingExtractor.ts.
import { hasHorizontalOverflow } from '../shared/geometry.ts';
import { clickTarget, isDisabledControl, type ClickTarget } from '../visualiser/clickTarget.ts';
import { isControlVisible } from './landingVisibility.ts';
import {
  LANDING_DESTINATIONS,
  type ControlSnapshot,
  type DestinationSnapshot,
  type LandingRoute,
  type LandingSnapshot,
  type LandingThemeSnapshot,
  type NotFoundSnapshot,
  type RectBox,
  type SponsorImageSnapshot,
  type TileSnapshot,
} from './landingChecks.ts';

export type ScrollMetrics = {
  y: number;
  max: number;
  height: number;
};

export type Spot = {
  target: ClickTarget | null;
  docY: number | null;
};

export type LandingSpots = {
  brand: Spot;
  themeToggle: Spot;
  heroStructures: Spot;
  heroDebugger: Spot;
  heroCrumbs: Spot;
  tiles: Record<string, Spot>;
  detailAction: Spot;
  notFoundHome: Spot;
  notFoundStructures: Spot;
  destinationHome: Spot;
};

const EMPTY_SPOT: Spot = { target: null, docY: null };

const textOf = (el: Element | null | undefined): string => (el?.textContent ?? '').trim();

function rectOf(el: Element | null): RectBox | null {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return {
    left: r.left,
    top: r.top,
    right: r.right,
    bottom: r.bottom,
    width: r.width,
    height: r.height,
  };
}

function readControl(el: Element | null, doc: Document, win: Window): ControlSnapshot | null {
  if (!el) return null;
  const visible = isControlVisible(el, doc.documentElement, win);
  const label = (el.getAttribute('aria-label') ?? el.textContent ?? '').trim();
  return {
    label,
    href: el.getAttribute('href'),
    box: rectOf(el),
    disabled: isDisabledControl(el),
    visible,
  };
}

function spotOf(doc: Document, win: Window, el: Element | null, scrollY: number): Spot {
  if (!el || !isControlVisible(el, doc.documentElement, win)) return EMPTY_SPOT;
  const rect = el.getBoundingClientRect();
  return {
    target: clickTarget(doc, win, el),
    docY: rect.top + rect.height / 2 + scrollY,
  };
}

export function readScroll(doc: Document, win: Window): ScrollMetrics {
  const root = doc.documentElement;
  const height = win.innerHeight;
  const scrollHeight = root ? root.scrollHeight : height;
  return {
    y: win.scrollY,
    max: Math.max(0, scrollHeight - height),
    height,
  };
}

export function readHorizontalOverflow(doc: Document): boolean {
  const root = doc.documentElement;
  return root ? hasHorizontalOverflow(root.scrollWidth, root.clientWidth) : false;
}

export function readThemeSnapshot(doc: Document, win: Window): LandingThemeSnapshot {
  const pageEl = doc.querySelector('[data-theme]');
  const toggleEl = doc.querySelector('button[aria-label="Dark mode"]');
  let toggleIcon: LandingThemeSnapshot['toggleIcon'] = 'absent';
  if (toggleEl) {
    const svg = toggleEl.querySelector('svg');
    if (!svg) toggleIcon = 'unknown';
    else if (svg.querySelector('circle') !== null) toggleIcon = 'sun';
    else if (svg.querySelector('path') !== null) toggleIcon = 'moon';
    else toggleIcon = 'unknown';
  }
  let savedTheme: string | null = null;
  try {
    savedTheme = win.localStorage.getItem('structs-color-scheme');
  } catch {
    savedTheme = null;
  }
  const pageStyle = pageEl ? win.getComputedStyle(pageEl) : null;
  return {
    pageTheme: pageEl?.getAttribute('data-theme') ?? null,
    togglePressed: toggleEl?.getAttribute('aria-pressed') ?? null,
    toggleIcon,
    savedTheme,
    isSwitching: doc.documentElement.hasAttribute('data-theme-switching'),
    pageBg: pageStyle?.backgroundColor ?? '',
    pageColor: pageStyle?.color ?? '',
  };
}

function heroActionElements(doc: Document): Element[] {
  return Array.from(doc.querySelectorAll('section[aria-labelledby="hero-title"] a')).filter(
    (anchor) => !anchor.closest('header'),
  );
}

export function readLandingSnapshot(doc: Document, win: Window): LandingSnapshot {
  const brand = readControl(doc.querySelector('header a[href="/"]'), doc, win);
  const themeToggle = readControl(doc.querySelector('button[aria-label="Dark mode"]'), doc, win);
  const navLinks = Array.from(doc.querySelectorAll('header nav[aria-label="Main"] a'))
    .map((el) => readControl(el, doc, win))
    .filter((item): item is ControlSnapshot => item !== null);
  const heroActions = heroActionElements(doc)
    .map((el) => readControl(el, doc, win))
    .filter((item): item is ControlSnapshot => item !== null);
  const heroSvg = doc.querySelector('section[aria-labelledby="hero-title"] svg[role="img"]');
  const tiles: TileSnapshot[] = Array.from(
    doc.querySelectorAll('#structures [role="radiogroup"] [role="radio"]'),
  ).map((el) => ({
    name: textOf(el),
    checked: el.getAttribute('aria-checked') === 'true',
    box: rectOf(el),
  }));
  const detailLive = doc.querySelector('#structures [aria-live="polite"]');
  const detailBody = detailLive?.firstElementChild ?? null;
  const about = doc.querySelector('section[aria-label="About structs.sh"]');
  const sponsorImages: SponsorImageSnapshot[] = Array.from(
    doc.querySelectorAll<HTMLImageElement>('section[aria-labelledby="sponsors-title"] img'),
  ).map((img) => ({
    alt: img.alt,
    complete: img.complete,
    naturalWidth: img.naturalWidth,
    box: rectOf(img),
  }));
  const footer = doc.querySelector('footer');
  return {
    title: doc.title,
    h1Text: textOf(doc.querySelector('h1')),
    viewportWidth: win.innerWidth,
    brand,
    themeToggle,
    navLinks,
    heroActions,
    heroArtBox: rectOf(heroSvg),
    heroArtLabel: heroSvg?.getAttribute('aria-label') ?? '',
    tiles,
    detailHeading: textOf(detailLive?.querySelector('h3')),
    detailDescription: textOf(detailLive?.querySelector('p')),
    detailAction: readControl(detailLive?.querySelector('a') ?? null, doc, win),
    detailActive: detailBody?.hasAttribute('data-active') ?? false,
    aboutHeadingCount: about?.querySelectorAll('h2').length ?? 0,
    featureCount: about?.querySelectorAll('ul li').length ?? 0,
    sponsorImages,
    footerText: textOf(footer),
    footerLinkCount: footer?.querySelectorAll('a').length ?? 0,
  };
}

export function readNotFoundSnapshot(doc: Document, win: Window): NotFoundSnapshot {
  const arrayEl = doc.querySelector('main ol[aria-hidden="true"]');
  const arrayBars = Array.from(arrayEl?.querySelectorAll('li') ?? []).map((li) =>
    textOf(li.firstElementChild),
  );
  return {
    title: doc.title,
    h1Text: textOf(doc.querySelector('h1')),
    displayedPath: doc.querySelector('main p code')?.textContent ?? null,
    viewportWidth: win.innerWidth,
    brand: readControl(doc.querySelector('header a[href="/"]'), doc, win),
    themeToggle: readControl(doc.querySelector('button[aria-label="Dark mode"]'), doc, win),
    homeAction: readControl(doc.querySelector('main a[href="/"]'), doc, win),
    structuresAction: readControl(doc.querySelector('main a[href="/#structures"]'), doc, win),
    arrayBars,
    arrayBox: rectOf(arrayEl),
  };
}

export function readDestinationSnapshot(doc: Document): DestinationSnapshot {
  return {
    h1Text: textOf(doc.querySelector('h1')),
    hasVisualiserNav: doc.querySelector('nav[aria-label="Data structures"]') !== null,
    hasVisualiserStage: doc.querySelector('[aria-roledescription="drawing"] svg') !== null,
    hasCrumbsContent:
      doc.querySelector('main section[aria-label="Crumb rules"]') !== null &&
      doc.querySelector('main [role="alert"]') === null,
    hasDebuggerRoot:
      doc.querySelector(
        '.Onboarding-codeEditor, .Onboarding-sidebar, button[aria-label="Start Onboardings"]',
      ) !== null,
    bodyNonEmpty: textOf(doc.body).length > 0,
  };
}

export function readSpots(doc: Document, win: Window, route: LandingRoute): LandingSpots {
  const scrollY = win.scrollY;
  const heroLinks = route.kind === 'landing' ? heroActionElements(doc) : [];
  const findHero = (href: string) =>
    heroLinks.find((el) => el.getAttribute('href') === href) ?? null;
  const tileEls =
    route.kind === 'landing'
      ? Array.from(doc.querySelectorAll('#structures [role="radiogroup"] [role="radio"]'))
      : [];
  const tiles: Record<string, Spot> = {};
  for (const dest of LANDING_DESTINATIONS) {
    const match = tileEls.find((el) => textOf(el) === dest.name) ?? null;
    tiles[dest.key] = spotOf(doc, win, match, scrollY);
  }
  const detailLink =
    route.kind === 'landing' ? doc.querySelector('#structures [aria-live="polite"] a') : null;
  const destHome =
    route.kind === 'visualiser' || route.kind === 'crumbs'
      ? doc.querySelector('header a[href="/"]')
      : null;
  return {
    brand: spotOf(doc, win, doc.querySelector('header a[href="/"]'), scrollY),
    themeToggle: spotOf(doc, win, doc.querySelector('button[aria-label="Dark mode"]'), scrollY),
    heroStructures: spotOf(doc, win, findHero('#structures'), scrollY),
    heroDebugger: spotOf(doc, win, findHero('/debugger'), scrollY),
    heroCrumbs: spotOf(doc, win, findHero('/crumbs'), scrollY),
    tiles,
    detailAction: spotOf(doc, win, detailLink, scrollY),
    notFoundHome: spotOf(
      doc,
      win,
      route.kind === 'notFound' ? doc.querySelector('main a[href="/"]') : null,
      scrollY,
    ),
    notFoundStructures: spotOf(
      doc,
      win,
      route.kind === 'notFound' ? doc.querySelector('main a[href="/#structures"]') : null,
      scrollY,
    ),
    destinationHome: spotOf(doc, win, destHome, scrollY),
  };
}
