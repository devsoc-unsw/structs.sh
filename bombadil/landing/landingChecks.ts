// Pure validation checks for the landing (/) and 404 NotFound (/*) Bombadil specs.
// Zero Bombadil imports so Node can load and unit-test this module directly.
import {
  LANDING_COLOURS,
  LANDING_DESTINATIONS,
  MIN_TAP_HEIGHT_PX,
  MIN_TOGGLE_SIZE_PX,
  MOBILE_HEADER_BREAKPOINT_PX,
  type ControlSnapshot,
  type DestinationSnapshot,
  type ExpectedTheme,
  type LandingRoute,
  type LandingSnapshot,
  type LandingThemeSnapshot,
  type NotFoundSnapshot,
  type RectBox,
  type Theme,
} from './landingTypes.ts';

export * from './landingTypes.ts';

const KNOWN_TOPICS = new Set([
  'linked-lists',
  'binary-search-trees',
  'avl-trees',
  'sorting-algorithms',
  'hash-tables',
  'heaps',
  'graphs',
]);

const EXPECTED_NOT_FOUND_BARS = ['34', '58', '22', '76', '?'] as const;

const isTheme = (value: string | null): value is Theme => value === 'light' || value === 'dark';

const normColor = (value: string): string =>
  value.trim().toLowerCase().replace(/\s*,\s*/g, ', ').replace(/\s+/g, ' ');

const isFiniteBox = (box: RectBox): boolean =>
  [box.left, box.top, box.right, box.bottom, box.width, box.height].every(Number.isFinite);

export function parseLandingRoute(pathname: string): LandingRoute {
  if (pathname === '/') return { kind: 'landing' };
  const trimmed = pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
  if (trimmed === '/crumbs') return { kind: 'crumbs' };
  if (trimmed === '/debugger') return { kind: 'debugger' };
  if (pathname.startsWith('/visualiser/')) {
    const parts = trimmed.split('/').slice(1);
    if ((parts.length === 2 || parts.length === 3) && parts.every((part) => part.length > 0)) {
      const slug = parts[1];
      const normalized = slug.toLowerCase();
      if (KNOWN_TOPICS.has(normalized)) return { kind: 'visualiser', topic: normalized };
      return { kind: 'visualiserUnknown', slug };
    }
  }
  return { kind: 'notFound', pathname };
}

export function rectsOverlap(a: RectBox, b: RectBox, tolerancePx = 1): boolean {
  if (!isFiniteBox(a) || !isFiniteBox(b)) return false;
  if (a.width <= 0 || a.height <= 0 || b.width <= 0 || b.height <= 0) return false;
  const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return overlapX > tolerancePx && overlapY > tolerancePx;
}

export function isClippedHorizontally(box: RectBox | null, viewportWidth: number, tolerancePx = 1): boolean {
  if (box === null || !Number.isFinite(viewportWidth) || !isFiniteBox(box)) return true;
  return box.width <= 0 || box.height <= 0 || box.left < -tolerancePx || box.right > viewportWidth + tolerancePx;
}

export function landingThemeDifference(route: LandingRoute, theme: LandingThemeSnapshot, expected: ExpectedTheme): string | null {
  switch (route.kind) {
    case 'landing':
    case 'notFound': {
      if (!isTheme(theme.pageTheme)) return `page data-theme is ${String(theme.pageTheme)}, expected light or dark`;
      if (expected.status === 'known' && theme.pageTheme !== expected.theme) return `page data-theme is "${theme.pageTheme}", expected "${expected.theme}"`;
      const active = theme.pageTheme;
      const wantPressed = active === 'dark' ? 'true' : 'false';
      if (theme.togglePressed !== wantPressed) return `Dark mode toggle aria-pressed is ${String(theme.togglePressed)}, expected "${wantPressed}"`;
      const wantIcon = active === 'dark' ? 'moon' : 'sun';
      if (theme.toggleIcon !== wantIcon) return `Dark mode toggle icon is "${theme.toggleIcon}", expected "${wantIcon}"`;
      if (expected.status === 'known' && (expected.chosen || theme.savedTheme !== null) && theme.savedTheme !== expected.theme) {
        return `savedTheme is ${String(theme.savedTheme)}, expected "${expected.theme}"`;
      }
      if (theme.isSwitching) return 'data-theme-switching is still active';
      const colours = LANDING_COLOURS[active];
      const wantBg = route.kind === 'landing' ? colours.landingBg : colours.notFoundBg;
      if (normColor(theme.pageBg) !== normColor(wantBg)) return `${route.kind} background is "${theme.pageBg}", expected "${wantBg}"`;
      if (normColor(theme.pageColor) !== normColor(colours.text)) return `${route.kind} text colour is "${theme.pageColor}", expected "${colours.text}"`;
      return null;
    }
    case 'visualiser':
    case 'crumbs': {
      if (theme.isSwitching) return 'data-theme-switching is still active';
      if (expected.status === 'known' && expected.chosen) {
        if (theme.pageTheme !== expected.theme) return `${route.kind} data-theme is ${String(theme.pageTheme)}, expected "${expected.theme}"`;
        if (theme.savedTheme !== expected.theme) return `${route.kind} savedTheme is ${String(theme.savedTheme)}, expected "${expected.theme}"`;
      } else if (theme.pageTheme !== null && !isTheme(theme.pageTheme)) {
        return `${route.kind} data-theme is "${theme.pageTheme}", expected light or dark`;
      }
      return null;
    }
    case 'debugger':
      return expected.status === 'known' && expected.chosen && theme.savedTheme !== expected.theme
        ? `debugger savedTheme is ${String(theme.savedTheme)}, expected "${expected.theme}"`
        : null;
    case 'visualiserUnknown':
      return null;
    default:
      return route satisfies never;
  }
}

function checkHeaderBrandAndToggle(
  brand: ControlSnapshot | null,
  toggle: ControlSnapshot | null,
  viewportWidth: number,
): string | null {
  if (!brand || !brand.visible || brand.href !== '/' || isClippedHorizontally(brand.box, viewportWidth)) {
    return 'brand link missing, wrong href, hidden, or clipped';
  }
  if (
    !toggle ||
    !toggle.visible ||
    toggle.disabled ||
    isClippedHorizontally(toggle.box, viewportWidth) ||
    toggle.box === null ||
    toggle.box.width < MIN_TOGGLE_SIZE_PX ||
    toggle.box.height < MIN_TOGGLE_SIZE_PX
  ) {
    return 'theme toggle missing, disabled, clipped, or below minimum size';
  }
  if (brand.box && rectsOverlap(brand.box, toggle.box)) return 'brand link overlaps theme toggle';
  return null;
}

function checkActionControl(
  name: string,
  control: ControlSnapshot | null,
  expectedLabel: string,
  expectedHref: string,
  viewportWidth: number,
): string | null {
  if (!control || !control.visible || control.disabled) return `${name} action missing, hidden, or disabled`;
  if (control.label !== expectedLabel) return `${name} label is "${control.label}", expected "${expectedLabel}"`;
  if (control.href !== expectedHref) return `${name} href is ${String(control.href)}, expected "${expectedHref}"`;
  if (isClippedHorizontally(control.box, viewportWidth) || control.box === null || control.box.height < MIN_TAP_HEIGHT_PX) {
    return `${name} action is clipped or shorter than ${MIN_TAP_HEIGHT_PX}px`;
  }
  return null;
}

function checkLandingHeaderAndHero(snap: LandingSnapshot): string | null {
  const vw = snap.viewportWidth;
  const headerErr = checkHeaderBrandAndToggle(snap.brand, snap.themeToggle, vw);
  if (headerErr) return headerErr;
  const visibleNav = snap.navLinks.filter((link) => link.visible);
  const findNav = (label: string) => visibleNav.find((link) => link.label === label);
  if (findNav('Crumbs')?.href !== '/crumbs') return 'Crumbs nav link missing or wrong href';
  if (findNav('Debugger')?.href !== '/debugger') return 'Debugger nav link missing or wrong href';
  if (!findNav('GitHub')?.href?.startsWith('https://github.com/')) return 'GitHub nav link missing or wrong href';
  if (vw > MOBILE_HEADER_BREAKPOINT_PX && findNav('Visualiser')?.href !== '#structures') {
    return 'Visualiser nav link missing or wrong href on desktop';
  }
  for (const link of visibleNav) {
    if (isClippedHorizontally(link.box, vw)) return `nav link "${link.label}" is clipped horizontally`;
  }
  const headerItems = [snap.brand!, ...visibleNav, snap.themeToggle!];
  for (let i = 0; i < headerItems.length; i += 1) {
    for (let j = i + 1; j < headerItems.length; j += 1) {
      const a = headerItems[i].box;
      const b = headerItems[j].box;
      if (a && b && rectsOverlap(a, b)) return `header controls "${headerItems[i].label}" and "${headerItems[j].label}" overlap`;
    }
  }
  const requiredHero: readonly [string, string][] = [
    ['Pick a structure', '#structures'],
    ['Open the debugger', '/debugger'],
    ['Play today’s crumb', '/crumbs'],
  ];
  for (const [label, href] of requiredHero) {
    const found = snap.heroActions.find((item) => item.label === label) ?? null;
    const err = checkActionControl(`hero "${label}"`, found, label, href, vw);
    if (err) return err;
  }
  if (!snap.heroArtLabel.includes("DevSoc's <dev/> logo") || isClippedHorizontally(snap.heroArtBox, vw)) {
    return 'hero art label invalid or hero art clipped';
  }
  return null;
}

export function landingStructureDifference(snap: LandingSnapshot): string | null {
  if (snap.title !== 'structs.sh') return `title is "${snap.title}", expected "structs.sh"`;
  if (snap.h1Text !== 'structs.sh') return `h1 is "${snap.h1Text}", expected "structs.sh"`;
  const topErr = checkLandingHeaderAndHero(snap);
  if (topErr) return topErr;
  const vw = snap.viewportWidth;
  if (snap.tiles.length !== LANDING_DESTINATIONS.length) return `expected ${LANDING_DESTINATIONS.length} tiles, found ${snap.tiles.length}`;
  let checkedIndex = -1;
  for (let i = 0; i < LANDING_DESTINATIONS.length; i += 1) {
    const tile = snap.tiles[i];
    if (tile.name !== LANDING_DESTINATIONS[i].name) return `tile ${i} is "${tile.name}", expected "${LANDING_DESTINATIONS[i].name}"`;
    if (isClippedHorizontally(tile.box, vw)) return `tile "${tile.name}" is clipped horizontally`;
    if (tile.checked) {
      if (checkedIndex !== -1) return 'more than one structure tile is checked';
      checkedIndex = i;
    }
  }
  if (checkedIndex === -1) return 'no structure tile is checked';
  for (let i = 0; i < snap.tiles.length; i += 1) {
    for (let j = i + 1; j < snap.tiles.length; j += 1) {
      const a = snap.tiles[i].box;
      const b = snap.tiles[j].box;
      if (a && b && rectsOverlap(a, b)) return `tiles "${snap.tiles[i].name}" and "${snap.tiles[j].name}" overlap`;
    }
  }
  const dest = LANDING_DESTINATIONS[checkedIndex];
  if (!snap.detailActive) return 'detail panel does not have data-active';
  if (snap.detailHeading !== dest.heading) return `detail heading is "${snap.detailHeading}", expected "${dest.heading}"`;
  if (snap.detailDescription.trim().length === 0) return 'detail description is empty';
  const detailErr = checkActionControl('detail', snap.detailAction, dest.action, dest.path, vw);
  if (detailErr) return detailErr;
  if (snap.aboutHeadingCount < 2 || snap.featureCount < 3) return 'About section headings or features incomplete';
  if (snap.sponsorImages.length < 1) return 'no sponsor images found';
  for (const img of snap.sponsorImages) {
    if (!img.complete || img.naturalWidth <= 0 || isClippedHorizontally(img.box, vw)) {
      return `sponsor image "${img.alt}" failed to load or is clipped`;
    }
  }
  if (!snap.footerText.includes('DevSoc UNSW') || snap.footerLinkCount < 1) return 'footer text or links incomplete';
  return null;
}

export function notFoundStructureDifference(snap: NotFoundSnapshot, expectedPathname: string): string | null {
  if (snap.title !== 'Page not found | structs.sh') return `404 title is "${snap.title}", expected "Page not found | structs.sh"`;
  if (snap.h1Text !== '404') return `404 h1 is "${snap.h1Text}", expected "404"`;
  if (snap.displayedPath !== expectedPathname) return `displayedPath is ${String(snap.displayedPath)}, expected "${expectedPathname}"`;
  const vw = snap.viewportWidth;
  const headerErr = checkHeaderBrandAndToggle(snap.brand, snap.themeToggle, vw);
  if (headerErr) return headerErr;
  const homeErr = checkActionControl('home', snap.homeAction, 'Go to the home page', '/', vw);
  if (homeErr) return homeErr;
  const structuresErr = checkActionControl('structures', snap.structuresAction, 'Pick a structure', '/#structures', vw);
  if (structuresErr) return structuresErr;
  if (snap.homeAction?.box && snap.structuresAction?.box && rectsOverlap(snap.homeAction.box, snap.structuresAction.box)) {
    return '404 home and structures actions overlap';
  }
  if (snap.arrayBars.length !== EXPECTED_NOT_FOUND_BARS.length || snap.arrayBars.some((bar, i) => bar !== EXPECTED_NOT_FOUND_BARS[i])) {
    return `404 array bars are [${snap.arrayBars.join(', ')}], expected [${EXPECTED_NOT_FOUND_BARS.join(', ')}]`;
  }
  if (isClippedHorizontally(snap.arrayBox, vw)) return '404 array visual is clipped horizontally';
  return null;
}

export function destinationLoadedDifference(route: LandingRoute, snap: DestinationSnapshot): string | null {
  switch (route.kind) {
    case 'visualiser':
      if (snap.h1Text === '404') return `visualiser/${route.topic} rendered 404`;
      if (!snap.hasVisualiserNav) return `visualiser/${route.topic} missing structure nav`;
      if (!snap.hasVisualiserStage) return `visualiser/${route.topic} missing stage drawing`;
      return null;
    case 'crumbs':
      return snap.h1Text === '404' ? 'crumbs rendered 404' : snap.hasCrumbsContent ? null : 'crumbs missing main content';
    case 'debugger':
      if (snap.h1Text === '404') return 'debugger rendered 404';
      if (!snap.hasDebuggerRoot) return 'debugger missing root UI';
      return snap.bodyNonEmpty ? null : 'debugger body is empty';
    case 'landing':
    case 'notFound':
    case 'visualiserUnknown':
      return null;
    default:
      return route satisfies never;
  }
}
