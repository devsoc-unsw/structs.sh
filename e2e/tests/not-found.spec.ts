import { test, expect } from '../support/test';

test.describe('not found page', () => {
  test('says which address was not found', async ({ landingPage, page }) => {
    await page.goto('/no-such-page');
    const message = await landingPage.notFoundMessage();
    expect(message, `/no-such-page: the 404 page's main text should say 404, got ${JSON.stringify(message)}`).toContain('404');
    expect(message, `/no-such-page: the 404 page should name the missing address, got ${JSON.stringify(message)}`).toContain(
      '/no-such-page',
    );
  });

  test('leads back to the landing page', async ({ landingPage, page }) => {
    await page.goto('/no-such-page');
    await landingPage.notFoundMessage();
    await landingPage.leaveNotFoundPage();
    await expect(page, '/no-such-page: the 404 page’s home link should go to /').toHaveURL(/\/$/);
  });

  test('the old /daily address is not found now that the game lives at /crumbs', async ({ landingPage, page }) => {
    await page.goto('/daily');
    const message = await landingPage.notFoundMessage();
    expect(
      message,
      `/daily after the rename to /crumbs: expected the normal 404 page (no redirect or alias), got main text ${JSON.stringify(message)}`,
    ).toContain('404');
    expect(message, `/daily: the 404 page should name the missing address /daily, got ${JSON.stringify(message)}`).toContain('/daily');
    await expect(page, '/daily: the 404 page should not redirect anywhere').toHaveURL(/\/daily$/);
  });
});
