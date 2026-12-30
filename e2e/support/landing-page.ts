import { expect, type Locator, type Page } from '@playwright/test';
import { expectNoHorizontalOverflow, showBox, sidewaysOutside, type Box } from './page-fit';
import { topicTitles, type TopicSlug } from './topics';

const PICKER_TITLE = 'Pick a structure';
const EMPTY_PICKER_PROMPT = 'Select a structure above to see what it does.';
const CRUMBS_CTA = 'Play today’s crumb';

/** One picker card as drawn. */
export type PickerCard = {
  /** The card's accessible name. */
  name: string;
  box: Box;
  /** The card's visible label text, whitespace-normalised. */
  label: string;
  /** One sentence per way the card's label is clipped, spills out of the card, or differs from its name. */
  problems: string[];
};

/** Cards whose top edges sit within 4px of each other, left to right. */
export type PickerRow = { top: number; cards: PickerCard[] };

/** Where the picker's cards and detail panel are drawn, in viewport coordinates. */
export type PickerLayout = {
  viewport: { width: number; height: number };
  /** The radiogroup holding the cards. */
  grid: Box;
  /** The cards in page order. */
  cards: PickerCard[];
  /** The cards grouped into rows, top to bottom. */
  rows: PickerRow[];
  /** The detail panel under the cards, or null when no heading shows there. */
  panel: Box | null;
};

/** Picker cards and the detail panel reaching past the left or right edge of the viewport, one sentence each. */
export const pickerOutsideViewport = (layout: PickerLayout) => [
  ...layout.cards.flatMap((c) => sidewaysOutside(`card "${c.name}"`, c.box, layout.viewport.width)),
  ...(layout.panel ? sidewaysOutside('the detail panel', layout.panel, layout.viewport.width) : []),
];

/** Rows holding one card that doesn't span the card grid's width (a lone card), one sentence each. */
export const loneCardRows = (layout: PickerLayout) => {
  const gridWidth = layout.grid.right - layout.grid.left;
  return layout.rows
    .filter((row) => row.cards.length === 1 && row.cards[0].box.right - row.cards[0].box.left < gridWidth - 2)
    .map((row) => `"${row.cards[0].name}" ${showBox(row.cards[0].box)} sits alone in its row without spanning the ${Math.round(gridWidth)}px card grid`);
};

/** Each row as `[name, name, ...]` with the card boxes, for failure messages. */
export const describeRows = (layout: PickerLayout) =>
  layout.rows
    .map((row, i) => `row ${i + 1}: ${row.cards.map((c) => `"${c.name}" ${showBox(c.box)}`).join(', ')}`)
    .join('; ');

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
    await this.selectPickerCard(topicTitles[topic]);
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

  // ------------------------------------------------------------- picker

  /** The "Pick a structure" section (`#structures`): the cards and the detail panel under them. */
  private pickerRegion(): Locator {
    return this.page.getByRole('region', { name: PICKER_TITLE, exact: true });
  }

  /** The picker's cards: the radios in the radiogroup named "Pick a structure". */
  private pickerCards(): Locator {
    return this.pickerRegion().getByRole('radiogroup', { name: PICKER_TITLE }).getByRole('radio');
  }

  /** The picker card whose accessible name is exactly `name` (e.g. `Crumbs`, `Linked Lists`, `Debugger`). */
  pickerCard(name: string): Locator {
    return this.pickerRegion().getByRole('radiogroup', { name: PICKER_TITLE }).getByRole('radio', { name, exact: true });
  }

  /** Every picker card's accessible name, in page order. Waits for at least one card to render. */
  async pickerCardNames(): Promise<string[]> {
    await expect(
      this.pickerCards().first(),
      `Landing page /: the "${PICKER_TITLE}" section should render a radiogroup named "${PICKER_TITLE}" with radio cards`,
    ).toBeVisible();
    return this.ariaNames(this.pickerCards(), 'radio');
  }

  /** The accessible names of the picker cards whose radio is checked. */
  async checkedPickerCards(): Promise<string[]> {
    return this.ariaNames(this.pickerRegion().getByRole('radio', { checked: true }), 'radio');
  }

  /** Clicks the picker card named exactly `name`. */
  async selectPickerCard(name: string): Promise<void> {
    const card = this.pickerCard(name);
    await expect(
      card,
      `Landing page /: the "${PICKER_TITLE}" radiogroup should have a card (radio) named exactly "${name}"; ` +
        `cards found: ${JSON.stringify(await this.ariaNames(this.pickerCards(), 'radio'))}`,
    ).toBeVisible();
    await card.click();
  }

  /** A heading in the detail panel under the cards, named exactly `name`. */
  pickerDetailHeading(name: string): Locator {
    return this.pickerRegion().getByRole('heading', { name, exact: true });
  }

  /** Text in the "Pick a structure" section (outside the cards' own labels) that reads exactly `text`. */
  pickerDetailText(text: string): Locator {
    return this.pickerRegion().getByText(text, { exact: true });
  }

  /** A link in the detail panel under the cards, named exactly `name`. */
  pickerDetailLink(name: string): Locator {
    return this.pickerRegion().getByRole('link', { name, exact: true });
  }

  /** The prompt shown when no card is selected. The spec removes it. */
  emptyPickerPrompt(): Locator {
    return this.page.getByText(EMPTY_PICKER_PROMPT);
  }

  /**
   * What the "Pick a structure" section shows apart from its title and cards, for failure messages:
   * the checked cards, the headings, the visible text and the links (with their href).
   */
  async describePicker(): Promise<string> {
    const region = this.pickerRegion();
    if (!(await region.count())) return `(no region named "${PICKER_TITLE}" on the page)`;
    const checked = await this.checkedPickerCards();
    const headings = (await this.ariaNames(region.getByRole('heading'), 'heading')).filter((h) => h !== PICKER_TITLE);
    const { links, text } = await region.evaluate((section) => {
      const links = Array.from(section.querySelectorAll('a[href]'), (a) =>
        `"${(a.textContent ?? '').replace(/\s+/g, ' ').trim()}" -> ${a.getAttribute('href')}`,
      );
      const group = section.querySelector('[role="radiogroup"]');
      const title = section.querySelector('h2');
      const parts: string[] = [];
      const walker = document.createTreeWalker(section, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const parent = node.parentElement;
        if (!parent || !parent.checkVisibility() || group?.contains(node) || title?.contains(node)) continue;
        const t = (node.textContent ?? '').trim();
        if (t) parts.push(t);
      }
      return { links, text: parts.join(' ').replace(/\s+/g, ' ') };
    });
    return `checked cards ${JSON.stringify(checked)}, headings under the cards ${JSON.stringify(headings)}, ` +
      `text under the cards ${JSON.stringify(text)}, links ${JSON.stringify(links)}`;
  }

  /** Clicks the `Play today’s crumb` link in the picker's detail panel. */
  async openCrumbsFromPicker(): Promise<void> {
    const link = this.pickerDetailLink(CRUMBS_CTA);
    await expect(
      link,
      `Landing page /: the picker's detail panel should contain a link named exactly "${CRUMBS_CTA}" (to /crumbs); ` +
        `the picker shows ${await this.describePicker()}`,
    ).toBeVisible();
    await link.click();
  }

  /**
   * Where the picker's cards and its detail panel are drawn. Cards are grouped into rows by their
   * top edge. The detail panel is the largest box around the detail panel's heading that doesn't
   * also hold the cards; it is null when no heading shows under the cards.
   */
  async pickerLayout(): Promise<PickerLayout> {
    const names = await this.pickerCardNames();
    await this.pickerRegion().scrollIntoViewIfNeeded();
    const group = this.pickerRegion().getByRole('radiogroup', { name: PICKER_TITLE });
    const drawn = await group.evaluate((groupEl, cardNames) => {
      const box = (r: DOMRect) => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
      const inside = (inner: DOMRect | { left: number; top: number; right: number; bottom: number }, outer: DOMRect) =>
        inner.left >= outer.left - 1 && inner.right <= outer.right + 1 && inner.top >= outer.top - 1 && inner.bottom <= outer.bottom + 1;
      const show = (b: { left: number; top: number; right: number; bottom: number }) =>
        `(x ${Math.round(b.left)}..${Math.round(b.right)}, y ${Math.round(b.top)}..${Math.round(b.bottom)})`;
      const tagOf = (el: Element) => `<${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? ` class="${el.className}"` : ''}>`;
      const cards = [...groupEl.querySelectorAll('[role="radio"]')].map((card, i) => {
        const name = cardNames[i] ?? `(card ${i})`;
        const cardRect = card.getBoundingClientRect();
        const problems: string[] = [];
        const rects: DOMRect[] = [];
        const texts: string[] = [];
        const holders = new Set<Element>();
        const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const parent = node.parentElement;
          const t = (node.textContent ?? '').trim();
          if (!t || !parent || !parent.checkVisibility()) continue;
          texts.push(t);
          holders.add(parent);
          const range = document.createRange();
          range.selectNodeContents(node);
          for (const r of range.getClientRects()) if (r.width > 0 && r.height > 0) rects.push(r);
        }
        const label = texts.join(' ').replace(/\s+/g, ' ');
        if (!rects.length) {
          problems.push(`card "${name}" draws no visible label text`);
          return { name, box: box(cardRect), label, problems };
        }
        const labelBox = {
          left: Math.min(...rects.map((r) => r.left)),
          top: Math.min(...rects.map((r) => r.top)),
          right: Math.max(...rects.map((r) => r.right)),
          bottom: Math.max(...rects.map((r) => r.bottom)),
        };
        if (label !== name) problems.push(`card "${name}" shows the label ${JSON.stringify(label)}, expected exactly ${JSON.stringify(name)}`);
        if (!inside(labelBox, cardRect)) {
          problems.push(`card "${name}": its label text at ${show(labelBox)} spills outside the card at ${show(cardRect)}`);
        }
        for (const holder of holders) {
          for (let el: Element | null = holder; el && el !== groupEl; el = el.parentElement) {
            const style = getComputedStyle(el);
            const clipsX = style.overflowX !== 'visible';
            const clipsY = style.overflowY !== 'visible';
            if (!clipsX && !clipsY) continue;
            const r = el.getBoundingClientRect();
            if (!inside(labelBox, r)) {
              problems.push(`card "${name}": its label text at ${show(labelBox)} is clipped by ${tagOf(el)} at ${show(r)} (overflow ${style.overflowX}/${style.overflowY})`);
            }
            if ((clipsX && el.scrollWidth > el.clientWidth + 1) || (clipsY && el.scrollHeight > el.clientHeight + 1)) {
              problems.push(`card "${name}": ${tagOf(el)} hides part of its content (scroll ${el.scrollWidth}x${el.scrollHeight} > client ${el.clientWidth}x${el.clientHeight}, text-overflow ${style.textOverflow})`);
            }
            if (el === card) break;
          }
        }
        return { name, box: box(cardRect), label, problems };
      });
      const section = groupEl.closest('section') ?? groupEl.parentElement ?? groupEl;
      const title = section.querySelector('h2');
      const heading = [...section.querySelectorAll('h1, h2, h3, h4, h5, h6, [role="heading"]')].find(
        (h) => h !== title && !groupEl.contains(h) && (h as HTMLElement).checkVisibility(),
      );
      let panel: Element | null = null;
      for (let el: Element | null = heading ?? null; el && el !== section && !el.contains(groupEl); el = el.parentElement) panel = el;
      return {
        viewport: { width: document.documentElement.clientWidth, height: window.innerHeight },
        grid: box(groupEl.getBoundingClientRect()),
        cards,
        panel: panel ? box(panel.getBoundingClientRect()) : null,
      };
    }, names);
    const rows: PickerRow[] = [];
    for (const card of [...drawn.cards].sort((a, b) => a.box.top - b.box.top || a.box.left - b.box.left)) {
      const row = rows.find((r) => Math.abs(r.top - card.box.top) <= 4);
      if (row) row.cards.push(card);
      else rows.push({ top: card.box.top, cards: [card] });
    }
    for (const row of rows) row.cards.sort((a, b) => a.box.left - b.box.left);
    return { ...drawn, rows };
  }

  /**
   * Each match's accessible name, read from the first line of its ARIA snapshot (`- radio "Crumbs"`).
   * A match with no name reads as that first line.
   */
  private async ariaNames(matches: Locator, role: string): Promise<string[]> {
    const names: string[] = [];
    for (let i = 0; i < (await matches.count()); i++) {
      const first = (await matches.nth(i).ariaSnapshot()).split('\n')[0].trim();
      names.push(new RegExp(`^- ${role} "(.*)"`).exec(first)?.[1] ?? first);
    }
    return names;
  }

  /** The text anywhere in the document (shown or hidden, plus aria-label, title and alt values) matching `pattern`. */
  async textMatching(pattern: RegExp): Promise<string[]> {
    return this.page.evaluate(
      ({ source, flags }) => {
        const re = new RegExp(source, flags);
        const found: string[] = [];
        const text = (document.body.textContent ?? '').replace(/\s+/g, ' ');
        const all = new RegExp(source, flags.includes('g') ? flags : `${flags}g`);
        for (const m of text.matchAll(all)) {
          const at = m.index ?? 0;
          found.push(`text: "${text.slice(Math.max(0, at - 30), at + m[0].length + 30)}"`);
        }
        for (const el of document.querySelectorAll('[aria-label], [title], [alt]')) {
          for (const attr of ['aria-label', 'title', 'alt']) {
            const value = el.getAttribute(attr);
            if (value && re.test(value)) found.push(`${attr} on <${el.tagName.toLowerCase()}>: "${value}"`);
          }
        }
        return found;
      },
      { source: pattern.source, flags: pattern.flags },
    );
  }

  /** The landmark roles on the page whose accessible name is exactly `name`. */
  async landmarksNamed(name: string): Promise<string[]> {
    const roles = ['banner', 'complementary', 'contentinfo', 'form', 'main', 'navigation', 'region', 'search'] as const;
    const found: string[] = [];
    for (const role of roles) {
      const count = await this.page.getByRole(role, { name, exact: true }).count();
      if (count) found.push(`${count} ${role}${count > 1 ? 's' : ''} named "${name}"`);
    }
    return found;
  }

  /** Asserts the current document has no horizontal overflow. */
  async expectNoHorizontalOverflow(context: string): Promise<void> {
    await expectNoHorizontalOverflow(this.page, context);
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
