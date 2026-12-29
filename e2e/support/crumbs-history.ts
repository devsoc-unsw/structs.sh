import { expect, type Locator, type Page, type Route } from '@playwright/test';
import type { CrumbResponse } from './crumbs-fixtures';

export const HISTORY_STORAGE_KEY = 'crumbs.history';

/** A served crumb with the calendar day it is for. */
export type DatedCrumb = CrumbResponse & { date: string };

/** One saved day as read back from localStorage, loosely typed so a wrong shape shows up in the failure message. */
type StoredResult = {
  date?: unknown;
  completed?: unknown;
  tries?: { input?: unknown; score?: unknown }[];
};

export type StoredHistory = { version?: unknown; results?: Record<string, StoredResult> };

const UNREACHABLE = /can['’]?t reach.*server|server.*unreachable/i;
const NOT_READY = /not ready|isn['’]?t ready|no crumb/i;

/**
 * Drives what /crumbs remembers between visits and what it shows when the crumb can't load:
 * - the GET /api/crumbs answer (a crumb, an HTTP error, or a network failure) and reloads;
 * - the saved history in localStorage: seeding it, reading it back, making writes fail, and the
 *   notices for a failed save or for tries synced from another tab;
 * - the `Streak` readout, and the alerts for an unreachable or unready server.
 * Playing a try is in `CrumbsPage`; try chips and `Goal reached` are in `CrumbsTemplatePage`.
 */
export class CrumbsHistoryPage {
  private requests = 0;

  constructor(readonly page: Page) {}

  /** How many times the page has asked GET /api/crumbs since the first `serveOnly`, `failWith` or `abort`. */
  get crumbsRequests(): number {
    return this.requests;
  }

  /** Replaces any earlier /api/crumbs route so the next GET /api/crumbs is answered with `crumb`. */
  async serveOnly(crumb: DatedCrumb | CrumbResponse): Promise<void> {
    await this.answer((route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(crumb) }),
    );
  }

  /** Replaces any earlier /api/crumbs route so GET /api/crumbs answers with `status` and no crumb. */
  async failWith(status: number): Promise<void> {
    await this.answer((route) => route.fulfill({ status, contentType: 'text/plain', body: `HTTP ${status}` }));
  }

  /** Replaces any earlier /api/crumbs route so GET /api/crumbs fails at the network layer. */
  async abort(): Promise<void> {
    await this.answer((route) => route.abort('failed'));
  }

  /** Opens /crumbs without waiting for a crumb, for the error states. */
  async goto(): Promise<void> {
    await this.page.goto('/crumbs');
  }

  /** Reloads /crumbs and waits for the restored crumb array. */
  async reload(context: string): Promise<void> {
    await this.page.reload();
    await expect(this.arrayGroup, `${context}: after reloading /crumbs the Crumb array should be shown again`).toBeVisible();
  }

  /** Presses the browser's Back button to return to /crumbs and waits for the restored crumb array. */
  async browserBackToCrumbs(context: string): Promise<void> {
    await this.page.goBack();
    await expect(this.page, `${context}: the browser's Back should return to /crumbs`).toHaveURL(/\/crumbs$/);
    await expect(this.arrayGroup, `${context}: back on /crumbs the Crumb array should be shown again`).toBeVisible();
  }

  /** Every slot in Crumb array is disabled, so a finished crumb can't be edited. */
  async expectArrayFrozen(count: number, context: string): Promise<void> {
    const slots = this.arrayGroup.getByRole('button');
    await expect(slots, `${context}: Crumb array should show ${count} slots`).toHaveCount(count);
    const enabled: number[] = [];
    for (let i = 0; i < count; i += 1) {
      if (await slots.nth(i).isEnabled()) enabled.push(i);
    }
    expect(enabled, `${context}: a finished crumb must lock every slot, but slots ${JSON.stringify(enabled)} are still enabled`).toEqual([]);
  }

  /** The `Streak` readout shows `days` and "day"/"days" (`null`: the readout is hidden). */
  async expectStreak(days: number | null, context: string): Promise<void> {
    if (days === null) {
      await expect(this.streak, `${context}: the "Streak" status must be hidden when the current streak is 0`).toBeHidden();
      return;
    }
    const unit = days === 1 ? 'day' : 'days';
    await expect(this.streak, `${context}: a "Streak" status should be visible for a ${days}-${unit} streak`).toBeVisible();
    await expect(
      this.streak,
      `${context}: the "Streak" status should read "${days} ${unit}" (for example "${days} ${unit} 🔥")`,
    ).toHaveText(new RegExp(`(?<!\\d)${days}\\s*${unit}(?!\\w)`));
  }

  /** The history saved under `crumbs.history`, or null when nothing is saved. */
  async savedHistory(): Promise<{ raw: string | null; parsed: StoredHistory | null }> {
    const raw = await this.page.evaluate((key) => window.localStorage.getItem(key), HISTORY_STORAGE_KEY);
    if (raw === null) return { raw, parsed: null };
    return { raw, parsed: JSON.parse(raw) as StoredHistory };
  }

  /** Writes a single saved arrangement try directly to localStorage, simulating another tab saving first. */
  async seedSavedTry(crumb: DatedCrumb, values: readonly number[], score: number): Promise<void> {
    await this.page.evaluate(
      ({ key, savedCrumb, arrangement, savedScore }) => {
        window.localStorage.setItem(
          key,
          JSON.stringify({
            version: 1,
            results: {
              [savedCrumb.date]: {
                date: savedCrumb.date,
                number: savedCrumb.number,
                template: savedCrumb.template,
                goal: savedCrumb.goal,
                tries: [{ input: { kind: 'arrangement', arrangement }, score: savedScore }],
                completed: false,
                bestScore: savedScore,
                goalReached: savedScore >= savedCrumb.goal,
              },
            },
          }),
        );
      },
      { key: HISTORY_STORAGE_KEY, savedCrumb: crumb, arrangement: [...values], savedScore: score },
    );
  }

  /**
   * Writes a whole saved history (version 1) under `localStorage[key]`, one entry per day, each try an
   * arrangement with its score. Used to check which storage key the page reads.
   */
  async writeSavedDays(
    key: string,
    days: readonly { crumb: DatedCrumb; tries: readonly { values: readonly number[]; score: number }[]; completed: boolean }[],
  ): Promise<void> {
    const results = Object.fromEntries(
      days.map(({ crumb, tries, completed }) => {
        const best = Math.max(...tries.map((t) => t.score));
        return [
          crumb.date,
          {
            date: crumb.date,
            number: crumb.number,
            template: crumb.template,
            goal: crumb.goal,
            tries: tries.map((t) => ({ input: { kind: 'arrangement', arrangement: [...t.values] }, score: t.score })),
            completed,
            bestScore: best,
            goalReached: best >= crumb.goal,
          },
        ];
      }),
    );
    await this.page.evaluate(
      ({ storageKey, history }) => window.localStorage.setItem(storageKey, JSON.stringify(history)),
      { storageKey: key, history: { version: 1, results } },
    );
  }

  /** The notice shown when the tab reconciled with progress saved by another tab. */
  async expectSyncedNotice(context: string): Promise<void> {
    await expect(
      this.page.getByText('Updated from another tab.'),
      `${context}: should show the "Updated from another tab." notice, since it took up tries another tab saved`,
    ).toBeVisible();
  }

  /** No "Updated from another tab." notice shows: this tab played the other tab's run, so it shows the result as that tab does. */
  async expectNoSyncedNotice(context: string): Promise<void> {
    await expect(
      this.page.getByText('Updated from another tab.'),
      `${context}: this tab played the other tab's run itself, so it should show the result as the tab that pressed Run does, without "Updated from another tab."`,
    ).toHaveCount(0);
  }

  /** `BroadcastChannel` doesn't exist in this tab (test setup for tabs that can't share a run). */
  async expectNoBroadcastChannel(context: string): Promise<void> {
    const kind = await this.page.evaluate(() => typeof (window as { BroadcastChannel?: unknown }).BroadcastChannel);
    expect(kind, `${context}: test setup: window.BroadcastChannel should be deleted in this tab, but typeof is "${kind}"`).toBe('undefined');
  }

  /** Makes subsequent localStorage.setItem calls in this tab throw QuotaExceededError. */
  async failStorageWrites(): Promise<void> {
    await this.page.evaluate(() => {
      const storage = window.localStorage;
      const proto = Object.getPrototypeOf(storage) as Storage;
      Object.defineProperty(proto, 'setItem', {
        configurable: true,
        value: () => {
          throw new DOMException('QuotaExceededError', 'QuotaExceededError');
        },
      });
    });
  }

  /** An alert warns that progress couldn't be saved to this browser. */
  async expectSaveFailedAlert(context: string): Promise<void> {
    await expect(
      this.page.getByRole('alert').filter({ hasText: /couldn['’]?t save progress/i }),
      `${context}: an alert should warn that progress couldn't be saved`,
    ).toBeVisible();
  }

  /** No alert warns about failed browser storage saves. */
  async expectNoSaveFailedAlert(context: string): Promise<void> {
    await expect(
      this.page.getByRole('alert').filter({ hasText: /couldn['’]?t save progress/i }),
      `${context}: the save-failed alert should clear once progress is saved`,
    ).toHaveCount(0);
  }

  /** An alert says the server can't be reached, with an enabled `Try again` button. */
  async expectUnreachable(context: string): Promise<void> {
    await this.expectAlert(UNREACHABLE, `${context}: an alert should say the server can't be reached`);
  }

  /** An alert says today's crumb isn't ready, not that the server is unreachable, with an enabled `Try again` button. */
  async expectNotReady(context: string): Promise<void> {
    await this.expectAlert(NOT_READY, `${context}: an alert should say today's crumb isn't ready yet`);
    await expect(
      this.page.getByRole('alert').filter({ hasText: UNREACHABLE }),
      `${context}: the server answered 404, so no alert should say it can't be reached (${UNREACHABLE})`,
    ).toHaveCount(0);
  }

  /** Clicks `Try again` and waits until the page asks GET /api/crumbs once more. */
  async tryAgain(context: string): Promise<void> {
    const before = this.requests;
    await this.tryAgainButton.click();
    await expect
      .poll(() => this.requests, { message: `${context}: Try again should fetch GET /api/crumbs again (requests before: ${before})` })
      .toBeGreaterThan(before);
  }

  /** No load-error alert or `Try again` button is left once the crumb shows. */
  async expectNoLoadError(context: string): Promise<void> {
    await expect(this.arrayGroup, `${context}: the Crumb array should be shown`).toBeVisible();
    await expect(
      this.page.getByRole('alert').filter({ hasText: UNREACHABLE }),
      `${context}: the "can't reach the server" alert should be gone once the crumb loads`,
    ).toHaveCount(0);
    await expect(this.tryAgainButton, `${context}: Try again should be gone once the crumb loads`).toBeHidden();
  }

  private get arrayGroup(): Locator {
    return this.page.getByRole('group', { name: 'Crumb array' });
  }

  private get streak(): Locator {
    return this.page.getByRole('status', { name: 'Streak', exact: true });
  }

  private get tryAgainButton(): Locator {
    return this.page.getByRole('button', { name: 'Try again', exact: true });
  }

  private async expectAlert(pattern: RegExp, message: string): Promise<void> {
    await expect(this.page.getByRole('alert').filter({ hasText: pattern }), `${message} (text matching ${pattern})`).toBeVisible();
    await expect(this.tryAgainButton, `${message}, and a "Try again" button should be visible`).toBeVisible();
    await expect(this.tryAgainButton, `${message}, and the "Try again" button should be enabled`).toBeEnabled();
  }

  private async answer(handler: (route: Route) => Promise<void>): Promise<void> {
    await this.page.unroute('**/api/crumbs');
    await this.page.route('**/api/crumbs', async (route) => {
      this.requests += 1;
      await handler(route);
    });
  }
}
