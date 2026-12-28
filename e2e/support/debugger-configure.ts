import { expect, type Locator } from '@playwright/test';
import type { DebuggerPage } from './debugger-page';

export type SectionName = 'Types' | 'Stack Variable';
export type InspectorTab = 'Configure' | 'Inspect';

/** The debugger's Configure tab: its two sections, what they list, and the tabs it sits in. */
export class ConfigureTab {
  constructor(private readonly debuggerPage: DebuggerPage) {}

  private get page() {
    return this.debuggerPage.page;
  }

  tab(name: InspectorTab): Locator {
    return this.page.getByRole('tab', { name, exact: true });
  }

  /** A section's header, which opens and closes it. */
  header(name: SectionName): Locator {
    return this.debuggerPage.configurePanel.getByRole('button', { name, exact: true });
  }

  /** What a section lists: each type's name, or each variable as `type name`. None while it is closed. */
  listed(name: SectionName): Locator {
    // The panel prints both sections in `pre` elements, Types above the Stack Variable header.
    const side = name === 'Types' ? 'preceding' : 'following';
    return this.header('Stack Variable')
      .locator(`xpath=${side}::pre`)
      .and(this.debuggerPage.configurePanel.locator('pre'));
  }

  /** Opens a tab, and waits until its panel has replaced the other's. */
  async openTab(name: InspectorTab): Promise<void> {
    await this.tab(name).click();
    await expect(this.tab(name), `${name} clicked: that tab is selected`).toHaveAttribute('aria-selected', 'true');
    await expect(this.header('Types'), `${name} clicked: the Configure panel's sections on the page`).toHaveCount(
      name === 'Configure' ? 1 : 0,
    );
  }

  /** Presses a key with the focus on a section's header. */
  async pressOnHeader(name: SectionName, key: 'Enter' | 'Space'): Promise<void> {
    await this.header(name).focus();
    await this.page.keyboard.press(key);
  }

  /** Moves the timeline slider to its first or last step with Home or End. */
  async slideTo(end: 'first' | 'last'): Promise<void> {
    await this.page
      .getByRole('slider', { name: 'Debugger timeline', exact: true })
      .press(end === 'first' ? 'Home' : 'End');
  }

  /** Reloads the page and selects the program again, as nothing is selected after a reload. */
  async reload(program: string): Promise<void> {
    await this.page.reload();
    await this.page.getByRole('button', { name: 'root', exact: true, expanded: false }).click();
    await this.page.getByRole('button', { name: 'e2e', exact: true, expanded: false }).click();
    await this.debuggerPage.selectProgram(program);
  }
}
