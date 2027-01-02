// Constants and pure JSON-compatible types for the landing (/) and 404 (/*) checks.
// Zero Bombadil imports so Node can load this module directly.

export type Theme = 'light' | 'dark';

export type LandingDestination = {
  readonly key: string;
  readonly name: string;
  readonly heading: string;
  readonly path: string;
  readonly action: string;
};

export const LANDING_DESTINATIONS: readonly LandingDestination[] = [
  { key: 'crumbs', name: 'Crumbs', heading: 'Structs CRUMBS', path: '/crumbs', action: 'Play today’s crumb' },
  { key: 'linked-lists', name: 'Linked Lists', heading: 'Linked Lists', path: '/visualiser/linked-lists', action: 'Open Linked Lists' },
  { key: 'binary-search-trees', name: 'Binary Search Trees', heading: 'Binary Search Trees', path: '/visualiser/binary-search-trees', action: 'Open Binary Search Trees' },
  { key: 'avl-trees', name: 'AVL Trees', heading: 'AVL Trees', path: '/visualiser/avl-trees', action: 'Open AVL Trees' },
  { key: 'sorting-algorithms', name: 'Sorting Algorithms', heading: 'Sorting Algorithms', path: '/visualiser/sorting-algorithms', action: 'Open Sorting Algorithms' },
  { key: 'hash-tables', name: 'Hash Tables', heading: 'Hash Tables', path: '/visualiser/hash-tables', action: 'Open Hash Tables' },
  { key: 'heaps', name: 'Heaps', heading: 'Heaps', path: '/visualiser/heaps', action: 'Open Heaps' },
  { key: 'graphs', name: 'Graphs', heading: 'Graphs', path: '/visualiser/graphs', action: 'Open Graphs' },
  { key: 'debugger', name: 'Debugger', heading: 'Debugger', path: '/debugger', action: 'Open Debugger' },
] as const;

export const NOT_FOUND_PATHS: readonly string[] = [
  '/does-not-exist',
  '/not/a/real/route',
  '/visualiser',
  '/crumbs/extra',
  '/averylongunknownroutesegmentthatmustwrapcleanlywithoutoverflowingmobile0123456789',
] as const;

export const UNKNOWN_VISUALISER_REDIRECT_PATH = '/visualiser/unknown-structure';

export const LANDING_VIEWPORTS = {
  desktop: { width: 1280, height: 800 },
  phone: { width: 390, height: 844 },
  landscape: { width: 844, height: 390 },
} as const;

export const LANDING_COLOURS = {
  light: {
    landingBg: 'rgb(237, 241, 250)',
    notFoundBg: 'rgb(227, 233, 247)',
    text: 'rgb(31, 29, 92)',
  },
  dark: {
    landingBg: 'rgb(16, 14, 43)',
    notFoundBg: 'rgb(16, 14, 43)',
    text: 'rgb(238, 240, 255)',
  },
} as const;

export const MIN_TAP_HEIGHT_PX = 40;
export const MIN_TOGGLE_SIZE_PX = 36;
export const MOBILE_HEADER_BREAKPOINT_PX = 700;

export type LandingRoute =
  | { kind: 'landing' }
  | { kind: 'visualiser'; topic: string }
  | { kind: 'visualiserUnknown'; slug: string }
  | { kind: 'crumbs' }
  | { kind: 'debugger' }
  | { kind: 'notFound'; pathname: string };

export type RectBox = {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
};

export type ControlSnapshot = {
  label: string;
  href: string | null;
  box: RectBox | null;
  disabled: boolean;
  visible: boolean;
};

export type TileSnapshot = {
  name: string;
  checked: boolean;
  box: RectBox | null;
};

export type SponsorImageSnapshot = {
  alt: string;
  complete: boolean;
  naturalWidth: number;
  box: RectBox | null;
};

export type LandingThemeSnapshot = {
  pageTheme: string | null;
  togglePressed: string | null;
  toggleIcon: 'sun' | 'moon' | 'unknown' | 'absent';
  savedTheme: string | null;
  isSwitching: boolean;
  pageBg: string;
  pageColor: string;
};

export type LandingSnapshot = {
  title: string;
  h1Text: string;
  viewportWidth: number;
  brand: ControlSnapshot | null;
  themeToggle: ControlSnapshot | null;
  navLinks: ControlSnapshot[];
  heroActions: ControlSnapshot[];
  heroArtBox: RectBox | null;
  heroArtLabel: string;
  tiles: TileSnapshot[];
  detailHeading: string;
  detailDescription: string;
  detailAction: ControlSnapshot | null;
  detailActive: boolean;
  aboutHeadingCount: number;
  featureCount: number;
  sponsorImages: SponsorImageSnapshot[];
  footerText: string;
  footerLinkCount: number;
};

export type NotFoundSnapshot = {
  title: string;
  h1Text: string;
  displayedPath: string | null;
  viewportWidth: number;
  brand: ControlSnapshot | null;
  themeToggle: ControlSnapshot | null;
  homeAction: ControlSnapshot | null;
  structuresAction: ControlSnapshot | null;
  arrayBars: string[];
  arrayBox: RectBox | null;
};

export type DestinationSnapshot = {
  h1Text: string;
  hasVisualiserNav: boolean;
  hasVisualiserStage: boolean;
  hasCrumbsContent: boolean;
  hasDebuggerRoot: boolean;
  bodyNonEmpty: boolean;
};

export type ExpectedTheme =
  | { status: 'unknown' }
  | { status: 'known'; theme: Theme; chosen: boolean };
