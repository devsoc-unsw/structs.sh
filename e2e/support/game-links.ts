import type { Page } from '@playwright/test';

/** Include icon-only and CSS-hidden links in the landing and visualiser headers. */
export const gameLinks = (page: Page) =>
  page.locator('a[href^="/crumbs"]').or(page.getByRole('link', { name: /\bcrumbs?\b/i, includeHidden: true }));
