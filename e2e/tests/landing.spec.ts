import { CRUMBS_12 } from '../support/crumbs-fixtures';
import type { LandingPage } from '../support/landing-page';
import { test, expect } from '../support/test';
import { topicTitles, type TopicSlug } from '../support/topics';

const FEEDBACK_FORM = 'docs.google.com/forms/d/e/1FAIpQLScg9AuvsDcrgjzNX3D10l2r09UhQS0WaGiyX3OvyRn4BlwBSQ';

const sponsors = [
  'https://www.hudsonrivertrading.com/',
  'https://www.janestreet.com/',
  'https://www.lyratechnologies.com.au/',
  'https://careers.thetradedesk.com/',
  'https://www.airwallex.com/au',
  'https://www.arista.com/en/',
  'https://www.atlassian.com/',
  'https://www.qube-rt.com/',
];

test.describe('landing page', () => {
  for (const topic of Object.keys(topicTitles) as TopicSlug[]) {
    test(`opens the ${topicTitles[topic]} visualiser`, async ({ landingPage, page }) => {
      await landingPage.open();
      await landingPage.openTopic(topic);
      await expect(page, `Opening ${topicTitles[topic]} from the landing page should go to /visualiser/${topic}`).toHaveURL(
        new RegExp(`/visualiser/${topic}$`),
      );
    });
  }

  const entryPoints = [
    {
      name: 'opens the debugger',
      open: (landingPage: LandingPage) => landingPage.openDebugger(),
      url: /\/debugger$/,
      message: 'Clicking Debugger in the landing Main navbar should go to /debugger',
    },
    {
      name: 'opens crumbs from the navbar',
      open: (landingPage: LandingPage) => landingPage.openCrumbsFromNav(),
      url: /\/crumbs$/,
      message: 'Clicking "Crumbs" in the landing Main navbar should go to /crumbs',
    },
    {
      name: 'opens crumbs from the hero',
      open: (landingPage: LandingPage) => landingPage.openCrumbsFromHero(),
      url: /\/crumbs$/,
      message: 'Clicking "Play today’s crumb" in the landing hero should go to /crumbs',
    },
  ];
  for (const { name, open, url, message } of entryPoints) {
    test(name, async ({ landingPage, page }) => {
      await landingPage.open();
      await open(landingPage);
      await expect(page, message).toHaveURL(url);
    });
  }

  test('introduces Structs CRUMBS, opens it, and returns with Go back', async ({ landingPage, crumbsPage, page }) => {
    await crumbsPage.serve(CRUMBS_12.crumb);
    await landingPage.open();
    await landingPage.expectCrumbsPromoInfo();
    await landingPage.openCrumbsFromPromo();
    await expect(
      page,
      'Clicking "Play today’s crumb" in the landing Structs CRUMBS section should go to /crumbs',
    ).toHaveURL(/\/crumbs$/);
    await crumbsPage.goBack();
    await expect(page, '/crumbs (opened from /): clicking "Go back" should return to /').toHaveURL(/\/$/);
  });

  test('on desktop the Structs CRUMBS heading is plain text "Structs CRUMBS" on one line, with no letter tiles', async ({
    landingPage,
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await landingPage.open();
    await landingPage.expectCrumbsPromoInfo();
    const heading = await landingPage.crumbsHeadingLook();
    const ctx = '/ at 1280x800, the "Structs CRUMBS" h2';
    expect(
      heading.tiled,
      `${ctx}: no element inside the heading should be drawn as a tile (border, background or box-shadow); expected none, got`,
    ).toEqual([]);
    expect(heading.text, `${ctx}: visible text should be exactly "Structs CRUMBS", got ${JSON.stringify(heading.text)}`).toBe(
      'Structs CRUMBS',
    );
    expect(heading.name, `${ctx}: accessible name should be exactly "Structs CRUMBS", got ${JSON.stringify(heading.name)}`).toBe(
      'Structs CRUMBS',
    );
    expect(heading.lines, `${ctx}: text should be laid out on 1 line, got ${heading.lines}`).toBe(1);
  });

  test('the Structs CRUMBS acronym line reads as one sentence with the initials C R U M B S in bold', async ({
    landingPage,
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await landingPage.open();
    const acronym = await landingPage.crumbsAcronymLook();
    const ctx = '/ at 1280x800, the line under the "Structs CRUMBS" h2';
    expect(
      acronym.text,
      `${ctx}: visible text should be exactly "Coding Riddles Using/Manipulating Basic Structures", got ${JSON.stringify(acronym.text)}`,
    ).toBe('Coding Riddles Using/Manipulating Basic Structures');
    expect(
      acronym.bold,
      `${ctx}: the characters drawn at font-weight >= 700, in order, should be exactly "CRUMBS" (the six initials, nothing else); ` +
        `got ${JSON.stringify(acronym.bold)}. Computed weight per character: ${acronym.weights}`,
    ).toBe('CRUMBS');
  });

  test('on a phone the Structs CRUMBS band, heading, acronym line and button stay inside the viewport', async ({
    landingPage,
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await landingPage.open();
    await landingPage.expectCrumbsPromoInfo();
    expect(
      await landingPage.crumbsBandFitProblems(),
      '/ at 390x844: parts of the "Structs CRUMBS" section that don\'t fit the viewport (expected none)',
    ).toEqual([]);
    await landingPage.expectNoHorizontalOverflow('/ at 390x844, Structs CRUMBS band');
  });

  test('returns from /crumbs to the previous visualiser page or home on desktop and phone without overflow', async ({
    landingPage,
    visualiser,
    crumbsPage,
    page,
  }) => {
    await crumbsPage.serve(CRUMBS_12.crumb);
    await visualiser.open('avl-trees');
    await visualiser.openCrumbs();
    await crumbsPage.goBack();
    await expect(
      page,
      '/crumbs (opened from /visualiser/avl-trees): clicking "Go back" should return to /visualiser/avl-trees',
    ).toHaveURL(/\/visualiser\/avl-trees$/);

    await page.setViewportSize({ width: 390, height: 844 });
    await crumbsPage.open();
    await landingPage.expectNoHorizontalOverflow('/crumbs at 390x844');
    await crumbsPage.goHome();
    await expect(page, '/crumbs (390x844): clicking the structs.sh home logo should go to /').toHaveURL(/\/$/);
    await landingPage.expectNoHorizontalOverflow('/ at 390x844');
  });

  test('Go back on a direct /crumbs visit falls back to the landing page', async ({ crumbsPage, page }) => {
    await crumbsPage.serve(CRUMBS_12.crumb);
    await crumbsPage.open();
    await crumbsPage.goBack();
    await expect(page, '/crumbs (opened directly with no prior in-app page): clicking "Go back" should go to /').toHaveURL(
      /\/$/,
    );
  });

  test('links to the source code and the team', async ({ landingPage }) => {
    await landingPage.open();
    expect(await landingPage.externalLinks(), 'Landing page external links should include GitHub, the team email, DevSoc and Facebook').toEqual(
      expect.arrayContaining([
        'https://github.com/devsoc-unsw/structs.sh',
        'mailto:structs@devsoc.app',
        'https://devsoc.app/',
        'https://www.facebook.com/devsocUNSW',
      ]),
    );
  });

  test('credits every sponsor', async ({ landingPage }) => {
    await landingPage.open();
    expect(await landingPage.externalLinks(), 'Landing page external links should include every sponsor').toEqual(
      expect.arrayContaining(sponsors),
    );
  });

  test('leads to the feedback form', async ({ landingPage }) => {
    await landingPage.open();
    expect(await landingPage.feedbackFormUrl(), 'The footer Feedback link should point to the Google feedback form').toContain(
      FEEDBACK_FORM,
    );
  });

  test('the /feedback address leads to the feedback form', async ({ landingPage }) => {
    expect(await landingPage.feedbackAddressTarget(), 'Opening /feedback should load the Google feedback form').toContain(
      FEEDBACK_FORM,
    );
  });
});
