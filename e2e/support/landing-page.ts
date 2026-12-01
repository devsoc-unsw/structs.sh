import { expect, type Locator, type Page } from '@playwright/test';
import { topicTitles, type TopicSlug } from './topics';

const CRUMBS_TITLE = 'Structs CRUMBS';
const CRUMBS_ACRONYM = 'Coding Riddles Using/Manipulating Basic Structures';
const CRUMBS_LEDE = 'Test your understanding of algorithms each day.';
const CRUMBS_CTA = 'Play today’s crumb';

type Box = { left: number; top: number; right: number; bottom: number };

const showBox = (b: Box) =>
  `(x ${Math.round(b.left)}..${Math.round(b.right)}, y ${Math.round(b.top)}..${Math.round(b.bottom)})`;

/** How the Structs CRUMBS heading is drawn. */
export type CrumbsHeadingLook = {
  /** The heading's visible text (innerText), whitespace-normalised. */
  text: string;
  /** The heading's accessible name, read from its ARIA snapshot. */
  name: string;
  /** How many lines the heading's text is laid out on. */
  lines: number;
  /** One description per element inside the h2 that has a border, a background or a box-shadow. */
  tiled: string[];
};

/** How the acronym line under the Structs CRUMBS heading is drawn. */
export type CrumbsAcronymLook = {
  /** The line's visible text (innerText), whitespace-normalised. */
  text: string;
  /** The characters drawn at font-weight 700 or more, in reading order. */
  bold: string;
  /** Every non-space character with its computed font-weight, for failure messages. */
  weights: string;
};

/**
 * Drives the landing page, the 404 page and the feedback form.
 *
 * Like visualiser-page.ts, this is the only place that knows their markup.
 */
export class LandingPage {
  constructor(readonly page: Page) {}

  async open(): Promise<void> {
    await this.page.goto('/');
    await expect(
      this.page.getByText(/interactive learning platform/),
      'Landing page /: the hero should describe structs.sh as an interactive learning platform',
    ).toBeVisible();
  }

  async openTopic(topic: TopicSlug): Promise<void> {
    await this.page.getByRole('radio', { name: topicTitles[topic] }).click();
    await this.page.getByRole('link', { name: `Open ${topicTitles[topic]}` }).click();
  }

  async openDebugger(): Promise<void> {
    await this.page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Debugger' }).click();
  }

  /** Clicks the `Crumbs` link in the landing page's Main navigation. */
  async openCrumbsFromNav(): Promise<void> {
    const link = this.page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Crumbs', exact: true });
    await expect(
      link,
      'Landing page <nav aria-label="Main"> should contain a link named "Crumbs" (to /crumbs) beside Visualiser, Debugger and GitHub',
    ).toBeVisible();
    await link.click();
  }

  /** Clicks the "Play today’s crumb" action in the hero (the section labelled by the structs.sh heading). */
  async openCrumbsFromHero(): Promise<void> {
    const hero = this.page.getByRole('region', { name: 'structs.sh', exact: true });
    await expect(hero, 'Landing page should show the hero <section aria-labelledby="hero-title"> named "structs.sh"').toBeVisible();
    const link = hero.getByRole('link', { name: CRUMBS_CTA, exact: true });
    await expect(
      link,
      `Hero actions should include a link named exactly "${CRUMBS_CTA}" (curly apostrophe, to /crumbs) beside "Pick a structure" and "Open the debugger"`,
    ).toBeVisible();
    await link.click();
  }

  /** The landing page band between the structure picker and About that introduces Structs CRUMBS. */
  crumbsPromoRegion(): Locator {
    return this.page.getByRole('region', { name: CRUMBS_TITLE, exact: true });
  }

  /** The band's level-2 heading, named exactly `Structs CRUMBS`. */
  private crumbsHeading(): Locator {
    return this.crumbsPromoRegion().getByRole('heading', { level: 2, name: CRUMBS_TITLE, exact: true });
  }

  /** Asserts the Structs CRUMBS band is shown: its heading, the acronym line, the lede and the call to action. */
  async expectCrumbsPromoInfo(): Promise<void> {
    const region = this.crumbsPromoRegion();
    await expect(
      region,
      `Landing page should have a <section> whose accessible name is exactly "${CRUMBS_TITLE}" (aria-labelledby its h2); ` +
        `regions on the page: ${JSON.stringify(await this.ariaNames(this.page.getByRole('region')))}`,
    ).toBeVisible();
    await expect(
      this.crumbsHeading(),
      `The ${CRUMBS_TITLE} section should have a level-2 heading whose accessible name is exactly "${CRUMBS_TITLE}" ` +
        `(whitespace-normalised); headings in it: ${JSON.stringify(await this.ariaNames(region.getByRole('heading')))}`,
    ).toBeVisible();
    await expect(
      region.getByText(CRUMBS_ACRONYM, { exact: true }),
      `The ${CRUMBS_TITLE} section should show a line reading exactly "${CRUMBS_ACRONYM}" under the heading`,
    ).toBeVisible();
    await expect(
      region.getByText(CRUMBS_LEDE, { exact: true }),
      `The ${CRUMBS_TITLE} section should keep the lede "${CRUMBS_LEDE}"`,
    ).toBeVisible();
    await expect(
      region.getByRole('link', { name: CRUMBS_CTA, exact: true }),
      `The ${CRUMBS_TITLE} section should contain a link named exactly "${CRUMBS_CTA}" (to /crumbs)`,
    ).toBeVisible();
  }

  /** Clicks the "Play today’s crumb" link inside the Structs CRUMBS band. */
  async openCrumbsFromPromo(): Promise<void> {
    const link = this.crumbsPromoRegion().getByRole('link', { name: CRUMBS_CTA, exact: true });
    await expect(
      link,
      `The ${CRUMBS_TITLE} section should contain a link named exactly "${CRUMBS_CTA}" (to /crumbs)`,
    ).toBeVisible();
    await link.click();
  }

  /** The line under the heading that spells out the acronym, found by its exact text. */
  private crumbsAcronym(): Locator {
    return this.crumbsPromoRegion().getByText(CRUMBS_ACRONYM, { exact: true });
  }

  /**
   * The Structs CRUMBS heading's visible text, accessible name, how many lines it takes, and every
   * element inside it drawn as a tile (any border, background colour or image, or box-shadow).
   */
  async crumbsHeadingLook(): Promise<CrumbsHeadingLook> {
    const heading = this.crumbsHeading();
    await expect(heading, `the "${CRUMBS_TITLE}" h2 should be visible before reading how it is drawn`).toBeVisible();
    await heading.scrollIntoViewIfNeeded();
    const snapshot = (await heading.ariaSnapshot()).split('\n')[0];
    const name = /heading "(.*)"/.exec(snapshot)?.[1] ?? `(no name in ARIA snapshot ${JSON.stringify(snapshot)})`;
    const drawn = await heading.evaluate((h2) => {
      const lineBoxes: { top: number; bottom: number }[] = [];
      const walker = document.createTreeWalker(h2, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.textContent?.trim()) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        for (const r of range.getClientRects()) {
          if (r.width === 0 || r.height === 0) continue;
          const line = lineBoxes.find((l) => r.top < l.bottom && l.top < r.bottom);
          if (line) {
            line.top = Math.min(line.top, r.top);
            line.bottom = Math.max(line.bottom, r.bottom);
          } else {
            lineBoxes.push({ top: r.top, bottom: r.bottom });
          }
        }
      }
      const tiled: string[] = [];
      for (const el of h2.querySelectorAll('*')) {
        const style = getComputedStyle(el);
        const marks: string[] = [];
        for (const side of ['top', 'right', 'bottom', 'left']) {
          const width = style.getPropertyValue(`border-${side}-width`);
          const kind = style.getPropertyValue(`border-${side}-style`);
          if (parseFloat(width) > 0 && kind !== 'none' && kind !== 'hidden') marks.push(`border-${side} ${width} ${kind}`);
        }
        const bg = style.backgroundColor;
        if (bg !== 'transparent' && !/^rgba\(.*,\s*0\)$/.test(bg)) marks.push(`background-color ${bg}`);
        if (style.backgroundImage !== 'none') marks.push(`background-image ${style.backgroundImage}`);
        if (style.boxShadow !== 'none') marks.push(`box-shadow ${style.boxShadow}`);
        if (marks.length) {
          tiled.push(`<${el.tagName.toLowerCase()}> "${(el.textContent ?? '').trim()}": ${marks.join(', ')}`);
        }
      }
      return { text: (h2 as HTMLElement).innerText.replace(/\s+/g, ' ').trim(), lines: lineBoxes.length, tiled };
    });
    return { ...drawn, name };
  }

  /**
   * The acronym line's visible text, and which of its characters are drawn bold. Reads the computed
   * font-weight of the element holding each character, so it doesn't depend on the markup used.
   */
  async crumbsAcronymLook(): Promise<CrumbsAcronymLook> {
    const line = this.crumbsAcronym();
    await expect(
      line,
      `the ${CRUMBS_TITLE} section should show a line reading exactly "${CRUMBS_ACRONYM}" under the heading; ` +
        `the section's text is ${JSON.stringify(await this.crumbsPromoRegion().innerText().catch(() => '(section not found)'))}`,
    ).toBeVisible();
    return line.evaluate((el) => {
      let bold = '';
      const weights: string[] = [];
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const parent = node.parentElement;
        if (!parent || !parent.checkVisibility()) continue;
        const weight = parseInt(getComputedStyle(parent).fontWeight, 10);
        for (const ch of node.textContent ?? '') {
          if (!ch.trim()) continue;
          weights.push(`${ch}:${weight}`);
          if (weight >= 700) bold += ch;
        }
      }
      return { text: (el as HTMLElement).innerText.replace(/\s+/g, ' ').trim(), bold, weights: weights.join(' ') };
    });
  }

  /**
   * Everything about the Structs CRUMBS band that doesn't fit the viewport, as one sentence each, or []
   * when it fits: the band overflowing sideways, or its heading, acronym line or button (the box or the
   * text inside it) reaching past the left or right edge of the viewport.
   */
  async crumbsBandFitProblems(): Promise<string[]> {
    const region = this.crumbsPromoRegion();
    await expect(region, `the "${CRUMBS_TITLE}" section should be visible before checking it fits`).toBeVisible();
    await region.scrollIntoViewIfNeeded();
    const parts: [string, Locator][] = [
      [`the "${CRUMBS_TITLE}" h2`, this.crumbsHeading()],
      [`the line "${CRUMBS_ACRONYM}"`, this.crumbsAcronym()],
      [`the "${CRUMBS_CTA}" link`, region.getByRole('link', { name: CRUMBS_CTA, exact: true })],
    ];
    const problems: string[] = [];
    const band = await region.evaluate((el) => ({ scrollWidth: el.scrollWidth, clientWidth: el.clientWidth }));
    if (band.scrollWidth > band.clientWidth) {
      problems.push(`the section overflows sideways (scrollWidth ${band.scrollWidth} > clientWidth ${band.clientWidth})`);
    }
    for (const [label, part] of parts) {
      if (!(await part.isVisible())) {
        problems.push(`${label} is not visible`);
        continue;
      }
      const boxes = await part.evaluate((el) => {
        const box = (r: DOMRect) => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
        const range = document.createRange();
        range.selectNodeContents(el);
        return { viewportWidth: document.documentElement.clientWidth, box: box(el.getBoundingClientRect()), text: box(range.getBoundingClientRect()) };
      });
      for (const [what, b] of [['box', boxes.box], ['text', boxes.text]] as const) {
        if (b.left < 0) problems.push(`${label}'s ${what} at ${showBox(b)} starts left of the viewport (x < 0)`);
        if (b.right > boxes.viewportWidth) {
          problems.push(`${label}'s ${what} at ${showBox(b)} ends past the ${boxes.viewportWidth}px viewport's right edge`);
        }
      }
    }
    return problems;
  }

  /** The first line of each match's ARIA snapshot (role and accessible name), for failure messages. */
  private async ariaNames(matches: Locator): Promise<string[]> {
    const names: string[] = [];
    for (let i = 0; i < (await matches.count()); i++) {
      names.push((await matches.nth(i).ariaSnapshot()).split('\n')[0].trim());
    }
    return names;
  }

  /** Asserts the current document has no horizontal overflow. */
  async expectNoHorizontalOverflow(context: string): Promise<void> {
    const { scrollWidth, clientWidth } = await this.page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(
      scrollWidth,
      `${context}: page should fit without horizontal overflow (scrollWidth ${scrollWidth} > clientWidth ${clientWidth})`,
    ).toBeLessThanOrEqual(clientWidth);
  }

  /** Every external link on the page. */
  async externalLinks(): Promise<string[]> {
    const hrefs = await this.page
      .locator('a[href^="http"], a[href^="mailto:"]')
      .evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? ''));
    return [...new Set(hrefs)];
  }

  /** The address of the feedback form that the footer's Feedback link opens. */
  async feedbackFormUrl(): Promise<string> {
    return (await this.page.getByRole('link', { name: 'Feedback' }).getAttribute('href')) ?? '';
  }

  /** Opens /feedback and returns the address of the feedback form it loads, without contacting Google. */
  async feedbackAddressTarget(): Promise<string> {
    await this.page.route(/docs\.google\.com/, (route) => route.fulfill({ contentType: 'text/html', body: '' }));
    const request = this.page.waitForRequest(/docs\.google\.com\/forms/);
    await this.page.goto('/feedback');
    return (await request).url();
  }

  /** The heading and message of the page shown for an unknown address. */
  async notFoundMessage(): Promise<string> {
    const heading = this.page.getByRole('heading', { level: 1 });
    await expect(heading, `${this.page.url()}: expected the 404 page's level-1 heading ("404") to be visible`).toBeVisible();
    return (await this.page.getByRole('main').innerText()).replace(/\s+/g, ' ');
  }

  async leaveNotFoundPage(): Promise<void> {
    await this.page.getByRole('main').getByRole('link', { name: /home|landing|structs\.sh/i }).first().click();
  }
}
