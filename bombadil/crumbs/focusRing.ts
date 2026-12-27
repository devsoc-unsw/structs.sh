// Whether an element's computed style draws a focus ring a player can see,
// for keyPage.ts (3a.7a). A button's ring is a solid outline around it. A
// drawing's is an inset shadow (Stage.module.css): its frame clips whatever
// is outside it, so the outline it has too is never seen. Unit tested in Node.

/** The parts of a computed style a ring is drawn by. */
export type RingStyle = Pick<CSSStyleDeclaration, 'outlineStyle' | 'outlineWidth' | 'outlineColor' | 'boxShadow'>;
export type RingKind = 'outline' | 'inset';

/** The least width of a ring, in px. */
const RING_PX = 3;
const isClear = (colour: string): boolean => colour === 'transparent' || /^rgba\(.*,\s*0\)$/.test(colour) || /\/\s*0\)$/.test(colour);

/** Whether one shadow, as Chromium writes it (`<colour> <x> <y> <blur> <spread> inset`), is an inset ring: not moved or blurred, so it is as wide on every side. */
function isInsetRing(shadow: string): boolean {
  const match = /^(.+?) 0px 0px 0px ([\d.]+)px inset$/.exec(shadow);
  return match !== null && !isClear(match[1]) && parseFloat(match[2]) >= RING_PX;
}

export function drawsRing(style: RingStyle, kind: RingKind): boolean {
  switch (kind) {
    case 'outline':
      return style.outlineStyle === 'solid' && parseFloat(style.outlineWidth) >= RING_PX && !isClear(style.outlineColor);
    case 'inset':
      // A comma inside a colour's brackets does not part two shadows.
      return style.boxShadow.split(/,\s*(?![^()]*\))/).some(isInsetRing);
    default:
      return kind satisfies never;
  }
}
