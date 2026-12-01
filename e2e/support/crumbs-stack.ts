import { expect, type Locator, type Page } from '@playwright/test';

/** What the test-only clock control answers: the server's instant and its Sydney date. */
export type ClockReading = { now: string; sydneyDate: string };

/** What GET /api/crumbs answered, unparsed beyond JSON, so a leaked key shows up in the failure message. */
export type CrumbsReply = { status: number; cacheControl: string | undefined; body: Record<string, unknown> };

/**
 * Drives /crumbs against the live stack: the real crumbs-server, Postgres seeded by
 * `crumbs_db::seed`, and the server's test-only clock control. Nothing is mocked:
 * GET /api/crumbs goes to the real server, and the day is moved with PUT on E2E_CLOCK_URL.
 *
 * E2E_CLOCK_URL is the full URL of the clock endpoint, for example http://127.0.0.1:8081/clock.
 */
export class CrumbsStackPage {
  constructor(readonly page: Page) {}

  /** Moves the server's clock to `rfc3339` and returns what the clock control reports. */
  async setClock(rfc3339: string): Promise<ClockReading> {
    const url = clockUrl();
    const response = await this.page.request.put(url, { data: { now: rfc3339 } });
    const text = await response.text();
    expect(response.status(), `PUT ${url} {"now":"${rfc3339}"} should answer 200 OK, got ${response.status()} with body ${text}`).toBe(200);
    const body = JSON.parse(text) as Partial<ClockReading>;
    expect(typeof body.now, `PUT ${url} {"now":"${rfc3339}"} should answer a string "now", got ${text}`).toBe('string');
    expect(typeof body.sydneyDate, `PUT ${url} {"now":"${rfc3339}"} should answer a string "sydneyDate", got ${text}`).toBe('string');
    return { now: body.now as string, sydneyDate: body.sydneyDate as string };
  }

  /** GET /api/crumbs straight from the live stack, with its status, Cache-Control header and JSON body. */
  async fetchCrumbsRaw(): Promise<CrumbsReply> {
    const response = await this.page.request.get('/api/crumbs');
    const text = await response.text();
    let body: Record<string, unknown>;
    try {
      body = JSON.parse(text) as Record<string, unknown>;
    } catch {
      throw new Error(`GET /api/crumbs answered ${response.status()} with a body that is not JSON: ${text}`);
    }
    return { status: response.status(), cacheControl: response.headers()['cache-control'], body };
  }

  /** Opens /crumbs and waits for Crumb rules, which every template shows (the linked list has no Crumb array). */
  async openCrumbs(context: string): Promise<void> {
    await this.page.goto('/crumbs');
    await expect(this.rules, `${context}: /crumbs should load today's crumb from the server and show a Crumb rules region`).toBeVisible();
  }

  /** Reloads /crumbs and waits for Crumb rules again. */
  async reloadCrumbs(context: string): Promise<void> {
    await this.page.reload();
    await expect(this.rules, `${context}: after reloading /crumbs, the Crumb rules region should be shown again`).toBeVisible();
  }

  /** Crumb rules is visible and its text matches `pattern`. */
  async expectRulesContain(pattern: RegExp, context: string): Promise<void> {
    await expect(this.rules, `${context}: /crumbs should show a Crumb rules region`).toBeVisible();
    await expect(this.rules, `${context}: Crumb rules should describe today's template (text matching ${pattern})`).toContainText(pattern);
  }

  /**
   * Clicks `Try again` and waits for the page's next GET /api/crumbs to be answered 200 by the live server.
   * (`CrumbsHistoryPage.tryAgain` counts only requests it mocks, so it can't see a live request.)
   */
  async tryAgain(context: string): Promise<void> {
    const answered = this.page.waitForResponse((response) => new URL(response.url()).pathname === '/api/crumbs');
    const button = this.page.getByRole('button', { name: 'Try again', exact: true });
    await expect(button, `${context}: a "Try again" button should be visible`).toBeVisible();
    await button.click();
    const response = await answered;
    expect(response.status(), `${context}: Try again should fetch GET /api/crumbs from the live server and get 200, got ${response.status()}`).toBe(200);
  }

  private get rules(): Locator {
    return this.page.getByRole('region', { name: 'Crumb rules' });
  }
}

function clockUrl(): string {
  const url = process.env.E2E_CLOCK_URL;
  if (!url) {
    throw new Error(
      'E2E_CLOCK_URL is not set. The live-stack tests need the full URL of the server\'s test-only clock control (for example http://127.0.0.1:8081/clock), served when crumbs-server runs with CRUMBS_TEST_CLOCK_BIND and CRUMBS_NOW.',
    );
  }
  return url;
}
