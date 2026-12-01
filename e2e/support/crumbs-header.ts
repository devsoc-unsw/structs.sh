import { expect, type Locator, type Page } from '@playwright/test';
import { CrumbsAboutPage } from './crumbs-about';
import { CrumbsLocators } from './crumbs-locators';
import { boxOf, type Box } from './page-fit';

const HOME_LINK = 'structs.sh home';
const HEADER_LABEL = 'CRUMBS';

/** Where the /crumbs header's parts are drawn, in viewport coordinates. */
export type HeaderLayout = {
  viewportWidth: number;
  /** The whole header (the `banner` landmark). */
  header: Box;
  /** The `Go back` button. */
  back: Box;
  /** The `structs.sh home` link (logo, and the `structs.sh` word when it shows). */
  link: Box;
  /** The plain-text `CRUMBS` label after the link. */
  label: Box;
  /** The `About Structs CRUMBS` info button, wherever it is on the page. */
  about: Box;
  /** The `Dark mode` theme toggle. */
  toggle: Box;
};

/** The `CRUMBS` label's font next to the home link's. */
export type HeaderLabelLook = {
  labelFontSize: number;
  labelFontWeight: number;
  linkFontSize: number;
};

/**
 * Drives the /crumbs header (`Go back`, the `structs.sh home` link, the `CRUMBS` label, the
 * `About Structs CRUMBS` button and the theme toggle) using ARIA roles and accessible names.
 * The button's tooltip is in `crumbs-about.ts`.
 */
export class CrumbsHeaderPage {
  private readonly ui: CrumbsLocators;
  private readonly about: CrumbsAboutPage;

  constructor(readonly page: Page) {
    this.ui = new CrumbsLocators(page);
    this.about = new CrumbsAboutPage(page);
  }

  /**
   * Presses Tab from the top of the page until `Go back` has focus, then Tab `count - 1` more
   * times, and returns the accessible name of each control focused, starting with `Go back`.
   */
  async headerTabOrder(context: string, count = 4, maxTabs = 10): Promise<string[]> {
    const focusedName = () =>
      this.page.evaluate(() => {
        const el = document.activeElement;
        if (!el || el === document.body) return '(page body)';
        return (el.getAttribute('aria-label') ?? (el.textContent ?? '').replace(/\s+/g, ' ').trim()) || `<${el.tagName.toLowerCase()}>`;
      });
    let tabs = 0;
    while ((await focusedName()) !== 'Go back' && tabs < maxTabs) {
      await this.page.keyboard.press('Tab');
      tabs += 1;
    }
    const first = await focusedName();
    expect(
      first,
      `${context}: pressing Tab up to ${maxTabs} times from the top of the page should reach the header's "Go back" button; focus is on ${await this.ui.describeActiveElement()}`,
    ).toBe('Go back');
    const order = [first];
    for (let i = 1; i < count; i += 1) {
      await this.page.keyboard.press('Tab');
      order.push(await focusedName());
    }
    return order;
  }

  /** The header's home link (the logo, and the `structs.sh` word on wider screens). */
  homeLink(): Locator {
    return this.page.getByRole('link', { name: HOME_LINK, exact: true });
  }

  /** The `structs.sh` word inside the home link. */
  brandWord(): Locator {
    return this.homeLink().getByText('structs.sh', { exact: true });
  }

  /** The plain-text `CRUMBS` label in the header, found by its exact text inside the `banner` landmark. */
  headerCrumbsLabel(): Locator {
    return this.page.getByRole('banner').getByText(HEADER_LABEL, { exact: true });
  }

  /** Asserts the header shows the `CRUMBS` label, failing with the header's text when it doesn't. */
  async expectHeaderCrumbsLabel(context: string): Promise<void> {
    const banner = this.page.getByRole('banner');
    const headerText = (await banner.count()) ? ((await banner.first().innerText()) ?? '').replace(/\s+/g, ' ').trim() : '(no banner landmark)';
    await expect(
      this.headerCrumbsLabel(),
      `${context}: the /crumbs header (banner landmark) should show one element whose text is exactly "${HEADER_LABEL}"; the header reads ${JSON.stringify(headerText)}`,
    ).toBeVisible();
  }

  /** Where the header and its parts are drawn, in viewport coordinates. */
  async headerLayout(context: string): Promise<HeaderLayout> {
    await this.expectHeaderCrumbsLabel(context);
    const back = this.page.getByRole('button', { name: 'Go back', exact: true });
    const toggle = this.page.getByRole('button', { name: 'Dark mode', exact: true });
    await expect(back, `${context}: the header should show a "Go back" button`).toBeVisible();
    await expect(this.homeLink(), `${context}: the header should show a link named exactly "${HOME_LINK}"`).toBeVisible();
    await expect(toggle, `${context}: the header should show a "Dark mode" theme toggle`).toBeVisible();
    await this.about.expectAboutButton(context);
    return {
      viewportWidth: await this.page.evaluate(() => document.documentElement.clientWidth),
      header: await boxOf(this.page.getByRole('banner'), context),
      back: await boxOf(back, context),
      link: await boxOf(this.homeLink(), context),
      label: await boxOf(this.headerCrumbsLabel(), context),
      about: await boxOf(this.about.aboutButton(), context),
      toggle: await boxOf(toggle, context),
    };
  }

  /**
   * The link, button or other control the `CRUMBS` label sits inside (itself included), described
   * as `<tag role=… aria-label=…>`, or null when it is plain text.
   */
  async headerCrumbsLabelControl(context: string): Promise<string | null> {
    await this.expectHeaderCrumbsLabel(context);
    return this.headerCrumbsLabel().evaluate((el) => {
      const control = el.closest('a, button, summary, label, [role="link"], [role="button"], [tabindex]');
      if (!control) return null;
      const role = control.getAttribute('role');
      const name = control.getAttribute('aria-label');
      return `<${control.tagName.toLowerCase()}${role ? ` role="${role}"` : ''}${name ? ` aria-label="${name}"` : ''}>`;
    });
  }

  /** The `CRUMBS` label's computed font size and weight, and the home link's font size. */
  async headerCrumbsLabelLook(context: string): Promise<HeaderLabelLook> {
    await this.expectHeaderCrumbsLabel(context);
    const label = await this.headerCrumbsLabel().evaluate((el) => {
      const style = getComputedStyle(el);
      return { size: parseFloat(style.fontSize), weight: parseInt(style.fontWeight, 10) };
    });
    const linkFontSize = await this.homeLink().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    return { labelFontSize: label.size, labelFontWeight: label.weight, linkFontSize };
  }

  /** Clicks the header's `CRUMBS` label. */
  async clickHeaderCrumbsLabel(context: string): Promise<void> {
    await this.expectHeaderCrumbsLabel(context);
    await this.headerCrumbsLabel().click();
  }

  /** The path of the page's current URL, like `/crumbs`. */
  currentPath(): string {
    return new URL(this.page.url()).pathname;
  }

  /** The text of every level-1 heading on the page, in document order. */
  async levelOneHeadings(): Promise<string[]> {
    return (await this.page.getByRole('heading', { level: 1 }).allTextContents()).map((t) => t.replace(/\s+/g, ' ').trim());
  }

  /** The text of every heading (any level) inside the header. */
  async headerHeadings(): Promise<string[]> {
    return (await this.page.getByRole('banner').getByRole('heading').allTextContents()).map((t) => t.replace(/\s+/g, ' ').trim());
  }
}
