import { test, expect } from '../support/test';
import { CRUMBS_12 } from '../support/crumbs-fixtures';
import type { AboutTooltipPlacement } from '../support/crumbs-about';
import type { HeaderLayout } from '../support/crumbs-header';
import { showBox, sidewaysOutside, type Box } from '../support/page-fit';

// The /crumbs header (Go back, the structs.sh home link, CRUMBS, the About Structs CRUMBS button
// and the theme toggle) and the button's tooltip. The rest of the page is in crumbs.spec.ts.

const DESKTOP = { width: 1280, height: 800 };
const DESKTOP_SIZE = '1280x800';
const PHONE_SIZE = '390x844';
const ABOUT_NAME = 'About Structs CRUMBS';
const CRUMB_12_TITLE = 'Make quicksort sweat';
/** The tooltip should open about 150ms after the pointer enters the button (timed in the page); ui-sdk's default is 600ms. */
const HOVER_OPEN_LIMIT_MS = 450;

/** Matches an accessible description that is exactly the tooltip's two paragraphs, in order, whatever the whitespace. */
const ABOUT_DESCRIPTION = (() => {
  const loose = (text: string) => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&').replace(/ /g, '\\s+');
  return new RegExp(
    `^\\s*${loose('Coding Riddles Using/Manipulating Basic Structures')}\\s*` +
      `${loose('A new algorithm puzzle every day. Tweak the input and aim for the best score.')}\\s*$`,
  );
})();

/** The open tooltip sits below the info button, fully inside the viewport, and is at most about 20rem wide (up to 22rem with padding and border). */
function expectTooltipPlacement(at: AboutTooltipPlacement, context: string): void {
  expect(
    at.tooltip.top,
    `${context}: the tooltip ${showBox(at.tooltip)} should sit below the info button ${showBox(at.button)}, so its top >= the button's bottom ${Math.round(at.button.bottom)}`,
  ).toBeGreaterThanOrEqual(at.button.bottom - 1);
  const outside = [...sidewaysOutside('the tooltip', at.tooltip, at.viewportWidth)];
  if (at.tooltip.top < -1) outside.push(`the tooltip at ${showBox(at.tooltip)} starts above the viewport (y < 0)`);
  if (at.tooltip.bottom > at.viewportHeight + 1) {
    outside.push(`the tooltip at ${showBox(at.tooltip)} ends below the ${at.viewportHeight}px viewport's bottom edge`);
  }
  expect(outside, `${context}: parts of the tooltip outside the ${at.viewportWidth}x${at.viewportHeight} viewport; expected none`).toEqual([]);
  const width = at.tooltip.right - at.tooltip.left;
  const limit = 22 * at.rem;
  expect(
    width,
    `${context}: the tooltip ${showBox(at.tooltip)} should be narrow enough to read, about 20rem (${20 * at.rem}px) at most; ` +
      `got ${width.toFixed(1)}px wide including padding and border, allowed up to 22rem (${limit}px)`,
  ).toBeLessThanOrEqual(limit);
}

/** What the tooltip's background luminance should be in each theme: light surface or dark surface. */
const THEME_SURFACE = {
  light: { rule: '> 0.6', ok: (lum: number) => lum > 0.6 },
  dark: { rule: '< 0.2', ok: (lum: number) => lum < 0.2 },
} as const;

/** One sentence per pair of labelled boxes drawn on top of each other (allowing 1px), or []. */
function overlapping(parts: [string, Box][]): string[] {
  const overlaps: string[] = [];
  parts.forEach(([a, boxA], i) => {
    for (const [b, boxB] of parts.slice(i + 1)) {
      const apart =
        boxA.right <= boxB.left + 1 || boxB.right <= boxA.left + 1 || boxA.bottom <= boxB.top + 1 || boxB.bottom <= boxA.top + 1;
      if (!apart) overlaps.push(`${a} ${showBox(boxA)} overlaps ${b} ${showBox(boxB)}`);
    }
  });
  return overlaps;
}

/** The info button sits right after "CRUMBS" in the header, 0-12px to its right, vertically centred with it. */
function expectAboutAfterLabel(at: HeaderLayout, context: string): void {
  const gap = at.about.left - at.label.right;
  expect(
    gap >= -1 && gap <= 12,
    `${context}: the "${ABOUT_NAME}" button ${showBox(at.about)} should sit right after "CRUMBS" ${showBox(at.label)} in the header, ` +
      `0-12px to its right; the gap is ${gap.toFixed(1)}px`,
  ).toBe(true);
  const offCentre = Math.abs((at.about.top + at.about.bottom) / 2 - (at.label.top + at.label.bottom) / 2);
  expect(
    offCentre,
    `${context}: the "${ABOUT_NAME}" button ${showBox(at.about)} should be vertically centred with "CRUMBS" ${showBox(at.label)} on its row; ` +
      `their centres are ${offCentre.toFixed(1)}px apart, expected <= 3px`,
  ).toBeLessThanOrEqual(3);
}

/** The box around the header's brand group: the home link (logo and word), "CRUMBS" and the info button. */
const brandGroup = (at: HeaderLayout): Box => ({
  left: Math.min(at.link.left, at.label.left, at.about.left),
  top: Math.min(at.link.top, at.label.top, at.about.top),
  right: Math.max(at.link.right, at.label.right, at.about.right),
  bottom: Math.max(at.link.bottom, at.label.bottom, at.about.bottom),
});

/** "CRUMBS" sits right after the home link, on the same row. */
function expectLabelAfterLink(at: HeaderLayout, context: string): void {
  const gap = at.label.left - at.link.right;
  expect(
    gap >= -1 && gap <= 20,
    `${context}: "CRUMBS" ${showBox(at.label)} should start right after the structs.sh home link ${showBox(at.link)}, 0-20px to its right; the gap is ${gap.toFixed(1)}px`,
  ).toBe(true);
  const labelMiddle = (at.label.top + at.label.bottom) / 2;
  expect(
    labelMiddle >= at.link.top && labelMiddle <= at.link.bottom,
    `${context}: "CRUMBS" ${showBox(at.label)} should be on the same row as the structs.sh home link ${showBox(at.link)} (its vertical middle y ${Math.round(labelMiddle)} inside the link's height)`,
  ).toBe(true);
}

test.describe('crumbs game', () => {
  test.describe('the About Structs CRUMBS tooltip', () => {
    test.use({ viewport: DESKTOP });

    test('the About Structs CRUMBS button is a small round button in the header after CRUMBS, not in the eyebrow row or a panel toggle, and its tooltip is closed on load', async ({
      crumbsPage,
      crumbsAbout,
      crumbsHeader,
    }) => {
      await crumbsPage.serve(CRUMBS_12.crumb);
      await crumbsPage.open();
      const ctx = `/crumbs at ${DESKTOP_SIZE} serving ${CRUMBS_12.name}, on load`;
      await crumbsAbout.expectAboutButton(ctx);
      await expect(crumbsAbout.aboutButton(), `${ctx}: the info button's accessible name`).toHaveAccessibleName(ABOUT_NAME);
      await expect(
        crumbsAbout.aboutButton(),
        `${ctx}: the info button no longer opens a panel, so it should have no aria-expanded attribute`,
      ).not.toHaveAttribute('aria-expanded');
      await expect(
        crumbsAbout.aboutButton(),
        `${ctx}: the info button no longer opens a panel, so it should have no aria-controls attribute`,
      ).not.toHaveAttribute('aria-controls');

      const at = await crumbsAbout.aboutButtonPlacement(ctx);
      const width = at.button.right - at.button.left;
      const height = at.button.bottom - at.button.top;
      expect(
        width >= 14 && width <= 20 && height >= 14 && height <= 20,
        `${ctx}: the info button ${showBox(at.button)} should be drawn 14-20px wide and 14-20px tall (an 18x18 circle); got ${width.toFixed(1)}x${height.toFixed(1)}px`,
      ).toBe(true);
      expect(
        at.landmark,
        `${ctx}: the info button ${showBox(at.button)} explains the name, so it should be inside the /crumbs header (banner landmark) next to "CRUMBS", ` +
          `not in the eyebrow row in main (eyebrow line at ${showBox(at.eyebrow)}); the landmark holding it`,
      ).toBe('banner');
      expect(at.insideLink, `${ctx}: the info button should not be inside the structs.sh home link or any other link`).toBeNull();
      expectAboutAfterLabel(await crumbsHeader.headerLayout(ctx), ctx);

      await crumbsAbout.expectAboutTooltipClosed(ctx);
      await crumbsAbout.expectAboutTextNowhere(ctx);
      await crumbsAbout.expectOldAboutTextAbsent(ctx);
    });

    test('resting the pointer on About Structs CRUMBS opens a tooltip with the initials in bold, without moving the title, and moving away closes it', async ({
      crumbsPage,
      crumbsAbout,
    }) => {
      await crumbsPage.serve(CRUMBS_12.crumb);
      await crumbsPage.open();
      const ctx = `/crumbs at ${DESKTOP_SIZE} serving ${CRUMBS_12.name}`;
      const titleBefore = await crumbsAbout.crumbTitleBox(`${ctx}, before hovering "${ABOUT_NAME}"`);

      const openedAfter = await crumbsAbout.hoverAboutUntilOpen(ctx);
      const openCtx = `${ctx}, with the mouse pointer resting on "${ABOUT_NAME}"`;
      expect(
        openedAfter,
        `${openCtx}: the tooltip should open about 150ms after the pointer comes to rest (not ui-sdk's 600ms default); ` +
          `measured in the page from the pointer entering the button (pointerenter) to the tooltip first being visible, it took ${Math.round(openedAfter)}ms, expected < ${HOVER_OPEN_LIMIT_MS}ms`,
      ).toBeLessThan(HOVER_OPEN_LIMIT_MS);

      await crumbsAbout.expectAboutTooltipOpen(openCtx);
      await crumbsAbout.expectOldAboutTextAbsent(openCtx);
      const acronym = await crumbsAbout.aboutAcronymBold(openCtx);
      expect(
        acronym.bold,
        `${openCtx}: in "${crumbsAbout.aboutText.acronym}", the characters drawn at font-weight >= 700, in order, should be exactly ` +
          `"CRUMBS" (the initials of Coding Riddles Using/Manipulating Basic Structures, nothing else); got ${JSON.stringify(acronym.bold)}. ` +
          `Computed weight per character: ${acronym.weights}`,
      ).toBe('CRUMBS');
      await expect(
        crumbsAbout.aboutButton(),
        `${openCtx}: while the tooltip is open, the button's accessible description should be exactly its two paragraphs, "Coding Riddles Using/Manipulating Basic Structures" then "A new algorithm puzzle every day. Tweak the input and aim for the best score."`,
      ).toHaveAccessibleDescription(ABOUT_DESCRIPTION);
      await expect(crumbsAbout.aboutButton(), `${openCtx}: the button's accessible name should stay`).toHaveAccessibleName(ABOUT_NAME);

      const titleAfter = await crumbsAbout.crumbTitleBox(openCtx);
      expect(
        showBox(titleAfter),
        `${openCtx}: the tooltip floats over the page, so opening it must not move the crumb's level-1 title; it was at ${showBox(titleBefore)} before`,
      ).toBe(showBox(titleBefore));

      const at = await crumbsAbout.aboutTooltipPlacement(openCtx);
      expectTooltipPlacement(at, openCtx);
      await crumbsPage.expectNoHorizontalOverflow(openCtx);

      const visit = await crumbsAbout.moveMouseOntoAboutTooltip(openCtx);
      const onTooltipCtx = `${ctx}, after moving the mouse pointer ${visit.path} and resting it there for 20 animation frames`;
      expect(
        visit.hidAfterMs,
        `${onTooltipCtx}: the tooltip closes only once the pointer has left both the button and the tooltip, so it should stay visible ` +
          `while the pointer crosses the gap onto it; expected it never to hide (null), but the page saw it hidden this many ms after it opened`,
      ).toBeNull();
      expect(
        visit.pointerOnTooltip,
        `${onTooltipCtx}: the page should have seen the pointer over the tooltip (a pointerover inside the role="tooltip") for 20 animation frames; it didn't`,
      ).toBe(true);
      await expect(crumbsAbout.aboutTooltip(), `${onTooltipCtx}: the tooltip should still be visible`).toBeVisible();

      await crumbsAbout.moveMouseAwayFromAbout(onTooltipCtx);
      await crumbsAbout.expectAboutTooltipClosed(`${ctx}, after moving the mouse pointer off the tooltip and the button to the left edge of the page`);
    });

    test('keyboard focus on About Structs CRUMBS opens its tooltip, Escape closes it, and moving focus away closes it', async ({
      crumbsPage,
      crumbsAbout,
    }) => {
      await crumbsPage.serve(CRUMBS_12.crumb);
      await crumbsPage.open();
      const ctx = `/crumbs at ${DESKTOP_SIZE} serving ${CRUMBS_12.name}`;

      await crumbsAbout.tabToAbout(ctx);
      const focusCtx = `${ctx}, after pressing Tab until "${ABOUT_NAME}" has keyboard focus`;
      await crumbsAbout.expectAboutTooltipOpen(focusCtx);
      await expect(
        crumbsAbout.aboutButton(),
        `${focusCtx}: while the tooltip is open, the button's accessible description should be exactly its two paragraphs, "Coding Riddles Using/Manipulating Basic Structures" then "A new algorithm puzzle every day. Tweak the input and aim for the best score."`,
      ).toHaveAccessibleDescription(ABOUT_DESCRIPTION);
      await expect(crumbsAbout.aboutButton(), `${focusCtx}: the button's accessible name should stay`).toHaveAccessibleName(ABOUT_NAME);

      await crumbsPage.pressKey('Escape');
      const escapeCtx = `${focusCtx}, then pressing Escape`;
      await crumbsAbout.expectAboutTooltipClosed(escapeCtx);
      await crumbsAbout.expectAboutButtonFocused(`${escapeCtx}: Escape closes the tooltip but should leave focus on the button`);

      await crumbsPage.pressKey('Shift+Tab');
      await crumbsPage.pressKey('Tab');
      const backCtx = `${escapeCtx}, then Shift+Tab and Tab to focus the button again`;
      await crumbsAbout.expectAboutButtonFocused(backCtx);
      await crumbsAbout.expectAboutTooltipOpen(backCtx);

      await crumbsPage.pressKey('Tab');
      const awayCtx = `${backCtx}, then Tab to move focus past it`;
      await crumbsAbout.expectAboutButtonNotFocused(awayCtx);
      await crumbsAbout.expectAboutTooltipClosed(awayCtx);
    });
  });

  for (const scheme of ['light', 'dark'] as const) {
    test.describe(`the About Structs CRUMBS tooltip in ${scheme} mode`, () => {
      test.use({ viewport: DESKTOP, colorScheme: scheme });

      test(`the open About Structs CRUMBS tooltip is opaque, readable and drawn in the ${scheme} theme`, async ({
        crumbsPage,
        crumbsAbout,
      }) => {
        await crumbsPage.serve(CRUMBS_12.crumb);
        await crumbsPage.open();
        const ctx = `/crumbs at ${DESKTOP_SIZE} in ${scheme} mode (prefers-color-scheme: ${scheme}) serving ${CRUMBS_12.name}`;
        await crumbsAbout.hoverAboutUntilOpen(ctx);
        const openCtx = `${ctx}, with the mouse pointer resting on "${ABOUT_NAME}"`;
        const look = await crumbsAbout.aboutTooltipColours(openCtx);
        const seen = `background ${look.background}, text ${look.text}`;
        expect(
          look.backgroundAlpha,
          `${openCtx}: the tooltip floats over the crumb title, so its background (the page's surface colour) should be opaque; got ${seen}`,
        ).toBeGreaterThanOrEqual(0.95);
        expect(
          look.contrast,
          `${openCtx}: the tooltip's text (ink) should contrast with its background (surface) by at least 4.5:1; got ${look.contrast.toFixed(2)}:1 for ${seen}`,
        ).toBeGreaterThanOrEqual(4.5);
        const want = THEME_SURFACE[scheme];
        expect(
          want.ok(look.backgroundLuminance),
          `${openCtx}: in ${scheme} mode the tooltip should use the ${scheme} surface colour, so its background luminance should be ${want.rule}; got ${look.backgroundLuminance.toFixed(3)} for ${seen}`,
        ).toBe(true);
      });
    });
  }

  test.describe('the /crumbs header', () => {
    test.use({ viewport: DESKTOP });

    test('the /crumbs header shows CRUMBS in bold right after the structs.sh home link, as plain text, then the info button, with the group centred', async ({
      crumbsPage,
      crumbsHeader,
    }) => {
      await crumbsPage.serve(CRUMBS_12.crumb);
      await crumbsPage.open();
      const ctx = `/crumbs at ${DESKTOP_SIZE} serving ${CRUMBS_12.name}`;
      await crumbsHeader.expectHeaderCrumbsLabel(ctx);
      await expect(crumbsHeader.homeLink(), `${ctx}: the header's home link should keep the accessible name "structs.sh home"`).toHaveAccessibleName(
        'structs.sh home',
      );
      await expect(crumbsHeader.brandWord(), `${ctx}: the home link should still show the word "structs.sh" at this width`).toBeVisible();
      expect(
        await crumbsHeader.headerCrumbsLabelControl(ctx),
        `${ctx}: "CRUMBS" should be plain text, not inside a link, button or other focusable control; it sits inside the control shown`,
      ).toBeNull();

      const at = await crumbsHeader.headerLayout(ctx);
      expectLabelAfterLink(at, ctx);
      expectAboutAfterLabel(at, ctx);
      const group = brandGroup(at);
      const groupCentre = (group.left + group.right) / 2;
      const headerCentre = (at.header.left + at.header.right) / 2;
      expect(
        Math.abs(groupCentre - headerCentre),
        `${ctx}: the brand group (logo, "structs.sh", "CRUMBS" and the "${ABOUT_NAME}" button) ${showBox(group)} should be centred in the header ` +
          `${showBox(at.header)}; its centre x ${Math.round(groupCentre)} is ${Math.abs(groupCentre - headerCentre).toFixed(1)}px from the header's centre x ${Math.round(headerCentre)}, expected <= 12px`,
      ).toBeLessThanOrEqual(12);

      const look = await crumbsHeader.headerCrumbsLabelLook(ctx);
      expect(
        look.labelFontSize,
        `${ctx}: "CRUMBS" should be the same font size as the structs.sh home link (${look.linkFontSize}px); got ${look.labelFontSize}px`,
      ).toBeCloseTo(look.linkFontSize, 1);
      expect(look.labelFontWeight, `${ctx}: "CRUMBS" should be bold (computed font-weight >= 700); got ${look.labelFontWeight}`).toBeGreaterThanOrEqual(
        700,
      );

      expect(await crumbsHeader.headerHeadings(), `${ctx}: "CRUMBS" isn't a heading, so the header should hold no headings`).toEqual([]);
      expect(
        await crumbsHeader.levelOneHeadings(),
        `${ctx}: the crumb's title should be the page's only level-1 heading`,
      ).toEqual([CRUMB_12_TITLE]);
    });

    test('clicking CRUMBS in the /crumbs header stays on /crumbs', async ({ crumbsPage, crumbsHeader }) => {
      await crumbsPage.serve(CRUMBS_12.crumb);
      await crumbsPage.open();
      const ctx = `/crumbs at ${DESKTOP_SIZE} serving ${CRUMBS_12.name}, after clicking "CRUMBS" in the header`;
      await crumbsHeader.clickHeaderCrumbsLabel(ctx);
      expect(crumbsHeader.currentPath(), `${ctx}: "CRUMBS" is plain text, so clicking it should leave the URL's path at /crumbs`).toBe('/crumbs');
      await crumbsPage.expectStillOnCrumb(ctx);
    });

    test('Tab moves through the /crumbs header in reading order: Go back, structs.sh home, About Structs CRUMBS, the theme toggle', async ({
      crumbsPage,
      crumbsHeader,
    }) => {
      await crumbsPage.serve(CRUMBS_12.crumb);
      await crumbsPage.open();
      const ctx = `/crumbs at ${DESKTOP_SIZE} serving ${CRUMBS_12.name}, pressing Tab from the top of the page`;
      const expected = ['Go back', 'structs.sh home', ABOUT_NAME, 'Dark mode'];
      const order = await crumbsHeader.headerTabOrder(ctx);
      expect(
        order,
        `${ctx}: starting at "Go back", the controls Tab focuses in turn should be ${JSON.stringify(expected)}; got ${JSON.stringify(order)}`,
      ).toEqual(expected);
    });
  });

  for (const size of [
    { width: 390, height: 844 },
    { width: 320, height: 700 },
  ]) {
    const sizeName = `${size.width}x${size.height}`;

    test.describe(`the /crumbs header at ${sizeName}`, () => {
      test.use({ viewport: size, isMobile: true, hasTouch: true });

      test(`the /crumbs header at ${sizeName} shows the logo, CRUMBS and the info button without the structs.sh word, with nothing overlapping`, async ({
        crumbsPage,
        crumbsHeader,
      }) => {
        await crumbsPage.serve(CRUMBS_12.crumb);
        await crumbsPage.open();
        const ctx = `/crumbs at ${sizeName} touch serving ${CRUMBS_12.name}`;
        await crumbsHeader.expectHeaderCrumbsLabel(ctx);
        await expect(
          crumbsHeader.brandWord(),
          `${ctx}: at 520px wide and narrower the header hides the "structs.sh" word, showing only the logo, "CRUMBS" and the info button`,
        ).toBeHidden();
        await expect(crumbsHeader.homeLink(), `${ctx}: the home link should keep the accessible name "structs.sh home"`).toHaveAccessibleName(
          'structs.sh home',
        );

        const at = await crumbsHeader.headerLayout(ctx);
        expectLabelAfterLink(at, ctx);
        expectAboutAfterLabel(at, ctx);
        const parts: [string, Box][] = [
          ['"Go back"', at.back],
          [`the brand group (logo, "CRUMBS" and the "${ABOUT_NAME}" button)`, brandGroup(at)],
          ['the "Dark mode" toggle', at.toggle],
        ];
        expect(overlapping(parts), `${ctx}: header parts drawn on top of each other; expected none`).toEqual([]);
        expect(
          parts.flatMap(([label, box]) => sidewaysOutside(label, box, at.viewportWidth)),
          `${ctx}: header parts past the left or right edge of the viewport; expected none`,
        ).toEqual([]);
        await crumbsPage.expectNoHorizontalOverflow(ctx);
        expect(
          await crumbsHeader.levelOneHeadings(),
          `${ctx}: the crumb's title should be the page's only level-1 heading`,
        ).toEqual([CRUMB_12_TITLE]);
      });
    });
  }

  test.describe('on a phone', () => {
    test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

    test('tapping About Structs CRUMBS on a phone opens its tooltip inside the viewport, and tapping again closes it', async ({
      crumbsPage,
      crumbsAbout,
    }) => {
      await crumbsPage.serve(CRUMBS_12.crumb);
      await crumbsPage.open();
      const ctx = `/crumbs at ${PHONE_SIZE} touch serving ${CRUMBS_12.name}`;
      await crumbsAbout.expectAboutTooltipClosed(`${ctx}, on load`);

      await crumbsAbout.tapAbout(ctx);
      const openCtx = `${ctx}, after tapping "${ABOUT_NAME}" once`;
      await crumbsAbout.expectAboutTooltipOpen(openCtx);
      await crumbsAbout.expectOldAboutTextAbsent(openCtx);
      await expect(crumbsAbout.aboutButton(), `${openCtx}: the button's accessible name should stay`).toHaveAccessibleName(ABOUT_NAME);
      const at = await crumbsAbout.aboutTooltipPlacement(openCtx);
      expectTooltipPlacement(at, openCtx);
      await crumbsPage.expectNoHorizontalOverflow(openCtx);

      await crumbsAbout.tapAbout(openCtx);
      await crumbsAbout.expectAboutTooltipClosed(`${ctx}, after tapping "${ABOUT_NAME}" a second time`);
    });
  });
});
