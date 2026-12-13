import { test as base, expect } from './test';
import { watchPageErrors } from './page-errors';

/**
 * `test` from `test.ts`, plus a check that runs around every test that uses it: nothing is logged as a
 * console error, and no exception goes uncaught, from the moment the page opens until the test ends.
 * The visualiser shell's specs (playback, theme, editing data, code panel, sharing, phone) use it, so
 * every step of them is checked, not just the steps a test asserts on.
 *
 * The fresh pages a theme test opens in a browser context of its own to compare against are watched by
 * `viewVisualiserInFreshPage` in `stage-playback.ts`.
 */
export const test = base.extend<{ noPageErrors: void }>({
  noPageErrors: [
    async ({ page }, use, testInfo) => {
      const logged = watchPageErrors(page);
      await use();
      expect(
        logged(),
        `${testInfo.titlePath.slice(1).join(' › ')}: no console error or uncaught exception should be logged at any step of this test; received everything logged`,
      ).toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
