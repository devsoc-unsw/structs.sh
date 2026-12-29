import { expect, type Locator, type Page } from '@playwright/test';
import { CrumbsLocators } from './crumbs-locators';

type ActionButton = 'Run' | 'Skip' | 'Share';

/**
 * Where the keyboard's focus is on /crumbs around the end of a try (B57): whether a focused button shows its
 * focus ring, the page's scroll, the header's theme toggle as a place for the focus outside the game, and a
 * held Enter key. `CrumbsPage` moves the focus to a button and presses keys; this reads what follows.
 */
export class CrumbsFocus {
  private readonly ui: CrumbsLocators;

  constructor(readonly page: Page) {
    this.ui = new CrumbsLocators(page);
  }

  /** The header's `Dark mode` theme toggle. */
  private get themeToggle(): Locator {
    return this.page.getByRole('button', { name: 'Dark mode', exact: true });
  }

  /** What has the focus, in words, for failure messages. */
  describeFocus(): Promise<string> {
    return this.ui.describeActiveElement();
  }

  /** Asserts the named button has the focus and shows its focus ring (`:focus-visible`), as after keyboard use. */
  async expectRingOn(name: ActionButton, context: string): Promise<void> {
    const target = this.ui.button(name);
    await expect
      .poll(
        async () => {
          const state = await target.evaluate((el) => ({ focused: el === document.activeElement, ring: el.matches(':focus-visible') }));
          if (!state.focused) return `focus is on ${await this.describeFocus()}`;
          return state.ring ? 'focused with its ring' : 'focused without its ring (:focus-visible does not match)';
        },
        { intervals: [50], timeout: 2_000, message: `${context}: the ${name} button should have the focus and show its focus ring (:focus-visible)` },
      )
      .toBe('focused with its ring');
  }

  /** The page's vertical scroll, in CSS pixels. */
  scrollY(): Promise<number> {
    return this.page.evaluate(() => window.scrollY);
  }

  /** Scrolls the page to its top, where the named button must be below the window. */
  async scrollAwayFrom(name: ActionButton, context: string): Promise<void> {
    await expect
      .poll(
        async () => {
          await this.page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
          return this.scrollY();
        },
        { message: `${context}: the page should scroll to its top` },
      )
      .toBe(0);
    await expect(this.ui.button(name), `${context}: with the page at its top, ${name} should be below the window, so focusing it could scroll`).not.toBeInViewport();
  }

  /** Moves the focus to the header's theme toggle without clicking it. */
  async focusThemeToggle(context: string): Promise<void> {
    await expect(this.themeToggle, `${context}: the header should show a "Dark mode" theme toggle`).toBeVisible();
    await this.themeToggle.focus();
    await expect(this.themeToggle, `${context}: the theme toggle should take the focus`).toBeFocused();
  }

  /** Whether the header's theme toggle has the focus. */
  themeToggleFocused(): Promise<boolean> {
    return this.themeToggle.evaluate((el) => el === document.activeElement);
  }

  /** The number shown by the `Tries left` readout. */
  triesLeft(context: string): Promise<number> {
    return this.ui.readNumber(this.ui.status('Tries left'), 'Tries left readout', context);
  }

  /** Whether the named button is shown and enabled. */
  isReady(name: ActionButton): Promise<boolean> {
    return this.ui.isReady(this.ui.button(name));
  }

  /**
   * Holds Enter down: one press, then repeats (`keyboard.down` again without `up` sends `repeat: true`) until
   * the focus has been back on an enabled Run for `afterRun` repeats, or for 5 seconds in all. The key stays
   * down; release it with `releaseEnter`. Returns how many repeats were sent and how many of them came while
   * Run had the focus.
   */
  async holdEnter(afterRun: number): Promise<{ repeats: number; onRun: number }> {
    const run = this.ui.button('Run');
    const deadline = Date.now() + 5_000;
    await this.page.keyboard.down('Enter');
    let repeats = 0;
    let onRun = 0;
    while (Date.now() < deadline && onRun < afterRun) {
      const ready = await run.evaluate((el) => el === document.activeElement && !(el as HTMLButtonElement).disabled).catch(() => false);
      await this.page.keyboard.down('Enter');
      repeats += 1;
      if (ready) onRun += 1;
    }
    return { repeats, onRun };
  }

  async releaseEnter(): Promise<void> {
    await this.page.keyboard.up('Enter');
  }
}
