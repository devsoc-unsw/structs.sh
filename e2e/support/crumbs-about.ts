import { expect, type Locator, type Page } from '@playwright/test';
import { ABOUT_TOOLTIP_MARKER, ABOUT_WATCH_KEY, watchAboutTooltip, type AboutWatch } from './crumbs-about-watch';
import { CrumbsLocators } from './crumbs-locators';
import { boldLook, boxOf, showBox, type BoldLook, type Box } from './page-fit';

export const ABOUT_BUTTON = 'About Structs CRUMBS';
const ABOUT_ACRONYM = 'Coding Riddles Using/Manipulating Basic Structures';
const ABOUT_DAILY = 'A new algorithm puzzle every day. Tweak the input and aim for the best score.';
/** Earlier tooltip texts that must no longer appear anywhere on the page, and how each is matched. */
const ABOUT_OLD_TEXTS: { text: string; exact: boolean; was: string }[] = [
  { text: 'stands for', exact: false, was: 'the old lead-in "Structs CRUMBS stands for …"' },
  { text: 'A new crumb every day', exact: false, was: 'the old second line "A new crumb every day: set up an algorithm’s input… Three tries, best one counts."' },
  { text: 'A new algorithm puzzle every day.', exact: true, was: 'the old second line "A new algorithm puzzle every day." as a paragraph on its own' },
  { text: 'Set up its input', exact: false, was: 'the old second line "A new algorithm puzzle every day. Set up its input to get the best score."' },
  { text: 'try for the best score', exact: false, was: 'the old second line "A new algorithm puzzle every day. Tweak the input and try for the best score."' },
];

/** Where the info button and its open tooltip are drawn on /crumbs, in viewport coordinates. */
export type AboutTooltipPlacement = {
  viewportWidth: number;
  viewportHeight: number;
  /** One CSS rem in px (the root element's font size). */
  rem: number;
  /** The `About Structs CRUMBS` button. */
  button: Box;
  /** The open `role="tooltip"` element. */
  tooltip: Box;
};

/** The colours a reader sees in the open tooltip, read from computed styles. */
export type AboutTooltipColours = {
  /** The first background behind the acronym sentence that isn't fully transparent, inside the tooltip, as `rgb(…)`. */
  background: string;
  /** The acronym sentence's text colour, as `rgb(…)`. */
  text: string;
  /** The background's alpha, 0 (transparent) to 1 (opaque). */
  backgroundAlpha: number;
  /** The background's WCAG relative luminance, 0 (black) to 1 (white). */
  backgroundLuminance: number;
  /** The WCAG contrast ratio between the text and the background, 1 to 21. */
  contrast: number;
};

/** Where the info button is, in the page's landmarks and in viewport coordinates. */
export type AboutButtonPlacement = {
  /** The button's box. */
  button: Box;
  /** The `Crumb #… · …` line above the crumb title. */
  eyebrow: Box;
  /**
   * The landmark the button is inside: the header (`banner`), `main` (where the eyebrow row is),
   * or neither.
   */
  landmark: 'banner' | 'main' | 'neither';
  /** The link the button sits inside, as `<a aria-label=…>`, or null when it's in no link. */
  insideLink: string | null;
};

/** What happened when the pointer moved from the info button onto its open tooltip. */
export type AboutTooltipVisit = {
  /** The pointer's path, for failure messages. */
  path: string;
  /** Whether the page saw the pointer over the tooltip (and resting there for the frames asked for). */
  pointerOnTooltip: boolean;
  /** Milliseconds after opening that the tooltip was first seen hidden, or null if it stayed visible. */
  hidAfterMs: number | null;
};

/**
 * Drives the /crumbs `About Structs CRUMBS` info button and its tooltip using ARIA roles and
 * accessible names. The header around the button is in `crumbs-header.ts`. See "The crumbs game"
 * in e2e/README.md for the contract.
 */
export class CrumbsAboutPage {
  private readonly ui: CrumbsLocators;

  constructor(readonly page: Page) {
    this.ui = new CrumbsLocators(page);
  }

  /** The small round info button, named exactly `About Structs CRUMBS`, wherever it is on the page. */
  aboutButton(): Locator {
    return this.page.getByRole('button', { name: ABOUT_BUTTON, exact: true });
  }

  /** The tooltip the info button opens: a `role="tooltip"` element holding the acronym sentence. */
  aboutTooltip(): Locator {
    return this.page.getByRole('tooltip').filter({ hasText: ABOUT_TOOLTIP_MARKER });
  }

  /** A sentence of the open tooltip, found inside it by its exact text. */
  aboutTooltipSentence(which: 'acronym' | 'daily'): Locator {
    return this.aboutTooltip().getByText(this.aboutText[which], { exact: true });
  }

  /** The two sentences the tooltip must show, keyed as `aboutTooltipSentence` takes them. */
  readonly aboutText = { acronym: ABOUT_ACRONYM, daily: ABOUT_DAILY } as const;

  /** Asserts the info button is shown, failing with the page's buttons when it isn't. */
  async expectAboutButton(context: string): Promise<void> {
    await expect(
      this.aboutButton(),
      `${context}: /crumbs should show a button named exactly "${ABOUT_BUTTON}"; ` +
        `buttons on the page: ${JSON.stringify(await this.buttonNames())}`,
    ).toBeVisible();
  }

  /**
   * Where the info button is: its box and the eyebrow line's, whether it is inside the header
   * (`banner`) or the `main` landmark, and which link, if any, it sits inside.
   */
  async aboutButtonPlacement(context: string): Promise<AboutButtonPlacement> {
    await this.expectAboutButton(context);
    const eyebrow = this.ui.eyebrow;
    await expect(eyebrow, `${context}: the eyebrow line "Crumb #… · …" should be visible`).toBeVisible();
    return {
      button: await boxOf(this.aboutButton(), context),
      eyebrow: await boxOf(eyebrow, context),
      landmark: await this.aboutButtonLandmark(),
      insideLink: await this.aboutButton().evaluate((el) => {
        const link = el.parentElement?.closest('a, [role="link"]');
        return link ? `<${link.tagName.toLowerCase()} aria-label="${link.getAttribute('aria-label') ?? ''}">` : null;
      }),
    };
  }

  private async aboutButtonLandmark(): Promise<AboutButtonPlacement['landmark']> {
    const named = { name: ABOUT_BUTTON, exact: true };
    if ((await this.page.getByRole('banner').getByRole('button', named).count()) > 0) return 'banner';
    if ((await this.page.getByRole('main').getByRole('button', named).count()) > 0) return 'main';
    return 'neither';
  }

  /**
   * Rests the mouse pointer on the info button and waits until its tooltip shows. Returns the
   * milliseconds, measured inside the page, from the pointer entering the button (`pointerenter`)
   * to the tooltip first being visible, so Playwright's own waits and round trips don't count.
   * Also starts the page-side watch that `aboutTooltipHidAfterOpening` reads.
   */
  async hoverAboutUntilOpen(context: string): Promise<number> {
    await this.expectAboutButton(context);
    await this.aboutButton().evaluate(watchAboutTooltip, { key: ABOUT_WATCH_KEY, marker: ABOUT_TOOLTIP_MARKER });
    await this.aboutButton().hover();
    const openCtx = `${context}, after resting the mouse pointer on "${ABOUT_BUTTON}"`;
    await this.expectAboutTooltipOpen(openCtx);
    await this.waitForAboutWatch('shown');
    const watch = await this.readAboutWatch();
    expect(
      watch.buttonEnteredAt,
      `${openCtx}: the page should have seen the pointer enter the button (a pointerenter event) before the tooltip opened; none was recorded`,
    ).not.toBeNull();
    expect(
      watch.shownAt,
      `${openCtx}: the page should have seen a visible role="tooltip" holding "${ABOUT_ACRONYM}" on some animation frame; none was recorded`,
    ).not.toBeNull();
    return (watch.shownAt ?? 0) - (watch.buttonEnteredAt ?? 0);
  }

  /**
   * Moves the mouse pointer from the info button straight down across the gap onto the open
   * tooltip, like a reader reaching for its text, then waits (up to 5 s) until the page has seen
   * the pointer over the tooltip for `frames` animation frames. Call after `hoverAboutUntilOpen`.
   */
  async moveMouseOntoAboutTooltip(context: string, frames = 20): Promise<AboutTooltipVisit> {
    await this.expectAboutTooltipOpen(context);
    const button = await boxOf(this.aboutButton(), context);
    const tooltip = await boxOf(this.aboutTooltip(), context);
    const x = Math.min(Math.max((button.left + button.right) / 2, tooltip.left + 8), tooltip.right - 8);
    const y = tooltip.top + Math.min(16, (tooltip.bottom - tooltip.top) / 2);
    await this.page.mouse.move(x, y, { steps: 12 });
    const pointerOnTooltip = await this.waitForAboutWatch('onTooltip', frames);
    return {
      path: `from the button ${showBox(button)} down to (${Math.round(x)}, ${Math.round(y)}) inside the tooltip ${showBox(tooltip)} in 12 steps`,
      pointerOnTooltip,
      hidAfterMs: await this.aboutTooltipHidAfterOpening(),
    };
  }

  /**
   * Milliseconds after first showing that the tooltip was first seen hidden on an animation frame
   * (the page-side watch `hoverAboutUntilOpen` starts), or null if it has stayed visible since.
   */
  async aboutTooltipHidAfterOpening(): Promise<number | null> {
    const watch = await this.readAboutWatch();
    return watch.hiddenAt === null || watch.shownAt === null ? null : watch.hiddenAt - watch.shownAt;
  }

  /**
   * Moves the mouse pointer to the page's left edge, level with the crumb title: off the info
   * button and off its tooltip.
   */
  async moveMouseAwayFromAbout(context: string): Promise<void> {
    const title = await boxOf(this.page.getByRole('heading', { level: 1 }), context);
    await this.page.mouse.move(2, (title.top + title.bottom) / 2, { steps: 12 });
  }

  /**
   * Waits (up to 5 s) until the page-side watch has seen the tooltip shown, or the pointer over the
   * tooltip for at least `frames` animation frames. Resolves false on timeout.
   */
  private async waitForAboutWatch(until: 'shown' | 'onTooltip', frames = 0): Promise<boolean> {
    return this.page
      .waitForFunction(
        ({ key, until, frames }) => {
          const watch = (window as unknown as Record<string, AboutWatch | undefined>)[key];
          if (!watch) return false;
          if (until === 'shown') return watch.shownAt !== null;
          return watch.tooltipEnteredAt !== null && watch.framesOnTooltip >= frames;
        },
        { key: ABOUT_WATCH_KEY, until, frames },
        { timeout: 5_000 },
      )
      .then(() => true, () => false);
  }

  private async readAboutWatch(): Promise<AboutWatch> {
    const watch = await this.page.evaluate(
      (key) => (window as unknown as Record<string, AboutWatch | undefined>)[key] ?? null,
      ABOUT_WATCH_KEY,
    );
    if (!watch) throw new Error('The page-side tooltip watch is missing: call hoverAboutUntilOpen first (or the page reloaded)');
    return watch;
  }

  /** Presses Tab from wherever focus is until the info button has keyboard focus. */
  async tabToAbout(context: string, maxTabs = 30): Promise<void> {
    await this.expectAboutButton(context);
    let tabs = 0;
    while (!(await this.aboutButtonFocused()) && tabs < maxTabs) {
      await this.page.keyboard.press('Tab');
      tabs += 1;
    }
    expect(
      await this.aboutButtonFocused(),
      `${context}: pressing Tab up to ${maxTabs} times should reach "${ABOUT_BUTTON}" (pressed ${tabs} time(s); focus is on ${await this.ui.describeActiveElement()})`,
    ).toBe(true);
  }

  /** Asserts the info button has keyboard focus, naming the focused element when it doesn't. */
  async expectAboutButtonFocused(context: string): Promise<void> {
    expect(
      await this.aboutButtonFocused(),
      `${context}: keyboard focus should be on "${ABOUT_BUTTON}"; focus is on ${await this.ui.describeActiveElement()}`,
    ).toBe(true);
  }

  /** Asserts the info button doesn't have keyboard focus. */
  async expectAboutButtonNotFocused(context: string): Promise<void> {
    expect(
      await this.aboutButtonFocused(),
      `${context}: keyboard focus should have left "${ABOUT_BUTTON}"; focus is on ${await this.ui.describeActiveElement()}`,
    ).toBe(false);
  }

  /** Taps the info button on a touch screen (the page must be opened with `hasTouch`). */
  async tapAbout(context: string): Promise<void> {
    await this.expectAboutButton(context);
    await this.aboutButton().tap();
  }

  /** Waits for the tooltip to show both sentences, describing what the page shows instead when it doesn't. */
  async expectAboutTooltipOpen(context: string): Promise<void> {
    const opened = await this.aboutTooltip()
      .waitFor({ state: 'visible', timeout: 5_000 })
      .then(() => true, () => false);
    expect(
      opened,
      `${context}: a role="tooltip" element holding "${ABOUT_ACRONYM}" should be visible within 5 s. ${await this.describeAbout()}`,
    ).toBe(true);
    for (const which of ['acronym', 'daily'] as const) {
      await expect(
        this.aboutTooltipSentence(which),
        `${context}: the open tooltip should hold one element whose text reads exactly "${this.aboutText[which]}". ${await this.describeAbout()}`,
      ).toBeVisible();
    }
  }

  /** Waits for the tooltip to close, describing what the page shows when it stays open. */
  async expectAboutTooltipClosed(context: string): Promise<void> {
    const closed = await this.aboutTooltip()
      .waitFor({ state: 'hidden', timeout: 5_000 })
      .then(() => true, () => false);
    expect(
      closed,
      `${context}: the "${ABOUT_BUTTON}" tooltip should be closed (no visible role="tooltip" holding "${ABOUT_ACRONYM}") within 5 s. ${await this.describeAbout()}`,
    ).toBe(true);
  }

  /**
   * Asserts neither sentence is visible anywhere on the page, in a tooltip or not. Only meaningful
   * before the tooltip has opened once: opening it by a press may leave its text in a screen-reader
   * announcement.
   */
  async expectAboutTextNowhere(context: string): Promise<void> {
    for (const which of ['acronym', 'daily'] as const) {
      await expect(
        this.page.getByText(this.aboutText[which], { exact: true }),
        `${context}: no element reading exactly "${this.aboutText[which]}" should be visible anywhere on the page until the tooltip opens. ${await this.describeAbout()}`,
      ).toBeHidden();
    }
  }

  /**
   * Asserts none of the tooltip's earlier texts is in the page, visible or hidden: no "stands for",
   * nothing containing "A new crumb every day", "Set up its input" or "try for the best score", and
   * no element reading exactly "A new algorithm puzzle every day.". Names the elements that hold one
   * when it fails.
   */
  async expectOldAboutTextAbsent(context: string): Promise<void> {
    for (const old of ABOUT_OLD_TEXTS) {
      const holders = await this.page
        .getByText(old.text, { exact: old.exact })
        .evaluateAll((els) =>
          els.map(
            (el) =>
              `<${el.tagName.toLowerCase()}> "${(el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 120)}" (${el.checkVisibility() ? 'visible' : 'hidden'})`,
          ),
        );
      expect(
        holders,
        `${context}: ${old.was} was replaced, so no element on the page should ${old.exact ? 'read exactly' : 'contain'} "${old.text}"; ` +
          `the tooltip should now read "${ABOUT_ACRONYM}" then "${ABOUT_DAILY}". Elements that do`,
      ).toEqual([]);
    }
  }

  /** Which characters of the tooltip's acronym sentence are drawn bold, read from each character's computed font-weight. */
  async aboutAcronymBold(context: string): Promise<BoldLook> {
    await this.expectAboutTooltipOpen(context);
    return boldLook(this.aboutTooltipSentence('acronym'));
  }

  /** Where the info button and the open tooltip are drawn, and the viewport's size. */
  async aboutTooltipPlacement(context: string): Promise<AboutTooltipPlacement> {
    await this.expectAboutTooltipOpen(context);
    await this.expectAboutButton(context);
    const button = await boxOf(this.aboutButton(), context);
    const viewport = await this.page.evaluate(() => ({
      viewportWidth: document.documentElement.clientWidth,
      viewportHeight: window.innerHeight,
      rem: parseFloat(getComputedStyle(document.documentElement).fontSize),
    }));
    return { ...viewport, button, tooltip: await boxOf(this.aboutTooltip(), context) };
  }

  /** Where the crumb's level-1 title is drawn, in viewport coordinates. */
  async crumbTitleBox(context: string): Promise<Box> {
    const title = this.page.getByRole('heading', { level: 1 });
    await expect(title, `${context}: the crumb's level-1 title should be visible`).toBeVisible();
    return boxOf(title, context);
  }

  /** The open tooltip's background and text colours, and the contrast between them. */
  async aboutTooltipColours(context: string): Promise<AboutTooltipColours> {
    await this.expectAboutTooltipOpen(context);
    const look = await this.aboutTooltipSentence('acronym').evaluate((el) => {
      const tooltip = el.closest('[role="tooltip"]');
      let background = 'rgba(0, 0, 0, 0)';
      for (let node: Element | null = el; node; node = node.parentElement) {
        const colour = getComputedStyle(node).backgroundColor;
        if (colour !== 'transparent' && !/^rgba\(.*,\s*0\)$/.test(colour)) {
          background = colour;
          break;
        }
        if (node === tooltip) break;
      }
      return { background, text: getComputedStyle(el).color };
    });
    const bg = parseColour(look.background, `${context}: the tooltip's background`);
    const ink = parseColour(look.text, `${context}: the tooltip's text colour`);
    const bgLum = luminance(bg);
    const inkLum = luminance(ink);
    return {
      ...look,
      backgroundAlpha: bg.alpha,
      backgroundLuminance: bgLum,
      contrast: (Math.max(bgLum, inkLum) + 0.05) / (Math.min(bgLum, inkLum) + 0.05),
    };
  }

  private async aboutButtonFocused(): Promise<boolean> {
    if ((await this.aboutButton().count()) !== 1) return false;
    return this.aboutButton().evaluate((el) => el === document.activeElement);
  }

  /** What the page shows of the info button and its explanation, for failure messages. */
  private async describeAbout(): Promise<string> {
    const tooltips = await this.page
      .getByRole('tooltip')
      .evaluateAll((els) =>
        els.map(
          (el) =>
            `"${(el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 90)}" (${el.checkVisibility() ? 'visible' : 'hidden'})`,
        ),
      );
    const button =
      (await this.aboutButton().count()) === 1
        ? await this.aboutButton().evaluate((el) =>
            ['aria-expanded', 'aria-controls', 'aria-describedby']
              .map((name) => `${name}=${el.getAttribute(name) === null ? '(absent)' : JSON.stringify(el.getAttribute(name))}`)
              .join(', '),
          )
        : `(${await this.aboutButton().count()} buttons named "${ABOUT_BUTTON}")`;
    const sentences = await this.page.getByText(ABOUT_ACRONYM, { exact: true }).evaluateAll((els) =>
      els.map(
        (el) =>
          `<${el.tagName.toLowerCase()}> ${el.closest('[role="tooltip"]') ? 'inside a role="tooltip"' : 'not inside any role="tooltip"'}, ${el.checkVisibility() ? 'visible' : 'hidden'}`,
      ),
    );
    return (
      `Seen: role="tooltip" elements on the page: ${tooltips.length ? tooltips.join('; ') : 'none'}. ` +
      `The "${ABOUT_BUTTON}" button has ${button}. ` +
      `Elements reading exactly the acronym sentence: ${sentences.length ? sentences.join('; ') : 'none'}.`
    );
  }

  /** The accessible names of the buttons on the page, for failure messages. */
  private async buttonNames(): Promise<string[]> {
    return this.page.getByRole('button').evaluateAll((els) =>
      els.map((el) => el.getAttribute('aria-label') ?? (el.textContent ?? '').replace(/\s+/g, ' ').trim()),
    );
  }
}

type Rgba = { r: number; g: number; b: number; alpha: number };

/** Parses a computed `rgb(…)` or `rgba(…)` colour; throws, naming `what`, for any other form. */
function parseColour(colour: string, what: string): Rgba {
  const match = colour.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/);
  if (!match) throw new Error(`${what}: expected a computed rgb()/rgba() colour, got ${JSON.stringify(colour)}`);
  const alpha = match[4] === undefined ? 1 : match[4].endsWith('%') ? parseFloat(match[4]) / 100 : parseFloat(match[4]);
  return { r: Number(match[1]), g: Number(match[2]), b: Number(match[3]), alpha };
}

/** WCAG relative luminance of an sRGB colour, ignoring alpha. */
function luminance({ r, g, b }: Rgba): number {
  const channel = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}
