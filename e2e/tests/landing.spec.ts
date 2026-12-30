import { CRUMBS_12 } from '../support/crumbs-fixtures';
import { describeRows, loneCardRows, pickerOutsideViewport, type LandingPage } from '../support/landing-page';
import { test, expect } from '../support/test';
import { topicTitles, type TopicSlug } from '../support/topics';

const FEEDBACK_FORM = 'docs.google.com/forms/d/e/1FAIpQLScg9AuvsDcrgjzNX3D10l2r09UhQS0WaGiyX3OvyRn4BlwBSQ';

const CRUMBS_TITLE = 'Structs CRUMBS';
const CRUMBS_TEXT = 'Test your understanding of algorithms each day with a small visualiser puzzle.';
const CRUMBS_CTA = 'Play today’s crumb';
const EMPTY_PROMPT = 'Select a structure above to see what it does.';
const ACRONYM = /Coding\s*Riddles|Riddles\s*Using|Manipulating\s*Basic\s*Structures/i;
const PICKER_CARDS = ['Crumbs', ...Object.values(topicTitles), 'Debugger'];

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

  test('the picker opens on Crumbs: its panel shows Structs CRUMBS and plays today’s crumb, then Go back returns', { tag: '@cross-browser' }, async ({
    landingPage,
    crumbsPage,
    page,
  }) => {
    await crumbsPage.serve(CRUMBS_12.crumb);
    await page.setViewportSize({ width: 1280, height: 800 });
    await landingPage.open();
    const ctx = '/ at 1280x800, on load with no click';
    const cards = await landingPage.pickerCardNames();
    expect(cards, `${ctx}: the "Pick a structure" cards (radios), in order; expected ${JSON.stringify(PICKER_CARDS)}, got ${JSON.stringify(cards)}`).toEqual(
      PICKER_CARDS,
    );
    const checked = await landingPage.checkedPickerCards();
    expect(checked, `${ctx}: the checked picker cards; expected only "Crumbs", got ${JSON.stringify(checked)}`).toEqual(['Crumbs']);
    const shown = await landingPage.describePicker();
    await expect(
      landingPage.pickerDetailHeading(CRUMBS_TITLE),
      `${ctx}: the detail panel under the cards should show a heading named exactly "${CRUMBS_TITLE}"; the picker shows ${shown}`,
    ).toBeVisible();
    await expect(
      landingPage.pickerDetailText(CRUMBS_TEXT),
      `${ctx}: the detail panel should show text reading exactly "${CRUMBS_TEXT}"; the picker shows ${shown}`,
    ).toBeVisible();
    await expect(
      landingPage.pickerDetailLink(CRUMBS_CTA),
      `${ctx}: the detail panel should show a link named exactly "${CRUMBS_CTA}" (to /crumbs); the picker shows ${shown}`,
    ).toBeVisible();
    await expect(
      landingPage.emptyPickerPrompt(),
      `${ctx}: the empty prompt "${EMPTY_PROMPT}" should not be on the page (Crumbs is selected on load); the picker shows ${shown}`,
    ).toHaveCount(0);

    await landingPage.openCrumbsFromPicker();
    await expect(page, `${ctx}: clicking "${CRUMBS_CTA}" in the picker's Crumbs panel should go to /crumbs`).toHaveURL(/\/crumbs$/);
    await crumbsPage.goBack();
    await expect(page, '/crumbs (opened from the landing picker): clicking "Go back" should return to /').toHaveURL(/\/$/);
  });

  test('selecting another picker card swaps the panel, and selecting Crumbs brings its panel back', async ({ landingPage, page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await landingPage.open();
    const cards = await landingPage.pickerCardNames();
    expect(cards, `/ at 1280x800, on load: the "Pick a structure" cards (radios), in order; expected ${JSON.stringify(PICKER_CARDS)}, got ${JSON.stringify(cards)}`).toEqual(
      PICKER_CARDS,
    );
    for (const other of ['Linked Lists', 'Debugger']) {
      const ctx = `/ at 1280x800, after clicking the "${other}" card`;
      await landingPage.selectPickerCard(other);
      await expect(
        landingPage.pickerDetailHeading(other),
        `${ctx}: the detail panel should show a heading named exactly "${other}"; the picker shows ${await landingPage.describePicker()}`,
      ).toBeVisible();
      await expect(
        landingPage.pickerDetailLink(`Open ${other}`),
        `${ctx}: the detail panel should show a link named exactly "Open ${other}"; the picker shows ${await landingPage.describePicker()}`,
      ).toBeVisible();
      await expect(
        landingPage.pickerDetailHeading(CRUMBS_TITLE),
        `${ctx}: the "${CRUMBS_TITLE}" heading should leave the panel; the picker shows ${await landingPage.describePicker()}`,
      ).toHaveCount(0);
      await expect(landingPage.pickerCard('Crumbs'), `${ctx}: the "Crumbs" card should no longer be checked`).not.toBeChecked();
      await expect(landingPage.pickerCard(other), `${ctx}: the "${other}" card should be checked`).toBeChecked();

      const backCtx = `/ at 1280x800, after clicking "${other}" then the "Crumbs" card`;
      await landingPage.selectPickerCard('Crumbs');
      await expect(landingPage.pickerCard('Crumbs'), `${backCtx}: the "Crumbs" card should be checked`).toBeChecked();
      await expect(
        landingPage.pickerDetailHeading(CRUMBS_TITLE),
        `${backCtx}: the panel should show the "${CRUMBS_TITLE}" heading again; the picker shows ${await landingPage.describePicker()}`,
      ).toBeVisible();
      await expect(
        landingPage.pickerDetailText(CRUMBS_TEXT),
        `${backCtx}: the panel should show "${CRUMBS_TEXT}" again; the picker shows ${await landingPage.describePicker()}`,
      ).toBeVisible();
      await expect(
        landingPage.pickerDetailLink(CRUMBS_CTA),
        `${backCtx}: the panel should show the "${CRUMBS_CTA}" link again; the picker shows ${await landingPage.describePicker()}`,
      ).toBeVisible();
      await expect(
        landingPage.pickerDetailHeading(other),
        `${backCtx}: the "${other}" heading should leave the panel; the picker shows ${await landingPage.describePicker()}`,
      ).toHaveCount(0);
      await expect(
        landingPage.emptyPickerPrompt(),
        `${backCtx}: the empty prompt "${EMPTY_PROMPT}" should never show`,
      ).toHaveCount(0);
    }
  });

  test('the landing page has no Structs CRUMBS band and never spells out the acronym', async ({ landingPage, page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await landingPage.open();
    const ctx = '/ at 1280x800, on load';
    expect(
      await landingPage.landmarksNamed(CRUMBS_TITLE),
      `${ctx}: landmarks (region, complementary, navigation, ...) named exactly "${CRUMBS_TITLE}"; the band is removed, so expected none`,
    ).toEqual([]);
    expect(
      await landingPage.textMatching(ACRONYM),
      `${ctx}: places in the page text (shown or hidden) or in aria-label/title/alt that spell out the acronym (${ACRONYM}); expected none`,
    ).toEqual([]);
    for (const card of ['Linked Lists', 'Crumbs']) {
      await landingPage.selectPickerCard(card);
      expect(
        await landingPage.textMatching(ACRONYM),
        `/ at 1280x800, after clicking the "${card}" card: places that spell out the acronym (${ACRONYM}); expected none`,
      ).toEqual([]);
    }
  });

  test('on a 1280x800 desktop all picker cards sit in one row with their labels inside them', async ({ landingPage, page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await landingPage.open();
    const ctx = '/ at 1280x800, on load';
    const cards = await landingPage.pickerCardNames();
    expect(cards, `${ctx}: the "Pick a structure" cards (radios), in order; expected ${JSON.stringify(PICKER_CARDS)}, got ${JSON.stringify(cards)}`).toEqual(
      PICKER_CARDS,
    );
    const layout = await landingPage.pickerLayout();
    expect(
      layout.rows.map((row) => row.cards.map((c) => c.name)),
      `${ctx}: the picker cards grouped into rows by their top edge; expected all ${PICKER_CARDS.length} in one row, got ${describeRows(layout)}`,
    ).toEqual([PICKER_CARDS]);
    expect(
      layout.cards.flatMap((c) => c.problems),
      `${ctx}: card labels that are clipped, spill outside their card, or don't read as the card's name; expected none`,
    ).toEqual([]);
  });

  for (const viewport of [
    { width: 960, height: 800 },
    { width: 900, height: 800 },
    { width: 390, height: 844 },
  ]) {
    const size = `${viewport.width}x${viewport.height}`;

    test(`at ${size} no picker row holds a lone card, and the cards and panel fit the viewport`, async ({ landingPage, page }) => {
      await page.setViewportSize(viewport);
      await landingPage.open();
      const ctx = `/ at ${size}, on load (Crumbs selected)`;
      const cards = await landingPage.pickerCardNames();
      expect(cards, `${ctx}: the "Pick a structure" cards (radios), in order; expected ${JSON.stringify(PICKER_CARDS)}, got ${JSON.stringify(cards)}`).toEqual(
        PICKER_CARDS,
      );
      const layout = await landingPage.pickerLayout();
      const lone = loneCardRows(layout);
      expect(
        lone,
        `${ctx}: rows holding one card that doesn't span the full width of the cards (a lone card); expected none. Rows: ${describeRows(layout)}`,
      ).toEqual([]);
      expect(
        layout.cards.flatMap((c) => c.problems),
        `${ctx}: card labels that are clipped, spill outside their card, or don't read as the card's name; expected none`,
      ).toEqual([]);
      expect(layout.panel, `${ctx}: the detail panel under the cards (around its heading) should be drawn; the picker shows ${await landingPage.describePicker()}`).not.toBeNull();
      const outside = pickerOutsideViewport(layout);
      expect(outside, `${ctx}: picker cards and the detail panel reaching past the left or right edge of the viewport; expected none`).toEqual([]);
      await landingPage.expectNoHorizontalOverflow(`${ctx}`);
    });
  }

  test('returns from /crumbs to the previous visualiser page or home on desktop and phone without overflow', { tag: '@cross-browser' }, async ({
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
