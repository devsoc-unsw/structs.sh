import { test, expect } from '../support/test';
import { CRUMBS_12 } from '../support/crumbs-fixtures';
import { CrumbsFocus } from '../support/crumbs-focus';
import type { CrumbsPage } from '../support/crumbs-page';

/**
 * Where the keyboard's focus goes when a try ends (B57). Skip is disabled once its try ends, and if it had the
 * focus the browser used to leave nothing focused, so the next Enter did nothing and the next Tab started from
 * the top of the page. Now, if Skip has the focus when the run ends (pressed, or the run ending by itself), the
 * focus goes to Run while tries remain and to Share once the game is over, with its focus ring, and without
 * scrolling the page. Focus anywhere else is left alone. Holding Enter on Run uses one try only: a repeated
 * keydown does not start a try, a fresh press does.
 */

const fmt = (values: readonly number[]) => `[${values.join(', ')}]`;
const CTX = `${CRUMBS_12.name} ${fmt(CRUMBS_12.start.values)}`;

const openCrumb = async (crumbsPage: CrumbsPage) => {
  await crumbsPage.serve(CRUMBS_12.crumb);
  await crumbsPage.open();
};

test.describe('crumbs game: the focus after a try', () => {
  // Short enough that the page scrolls, so a focus move that scrolled it would show.
  test.use({ viewport: { width: 1280, height: 560 } });

  test('Enter on Skip puts the focus on Run after tries 1 and 2 and on Share after try 3, with its ring', async ({ page, crumbsPage }) => {
    const focus = new CrumbsFocus(page);
    await openCrumb(crumbsPage);
    await crumbsPage.focusButton('Run');
    // Where the focus goes as each try ends: Run while tries remain, Share once the game is over.
    const nextAfter = ['Run', 'Run', 'Share'] as const;
    for (const [i, next] of nextAfter.entries()) {
      const tryNumber = i + 1;
      const ctx = `${CTX}, try ${tryNumber}: Enter on Run, then Enter on Skip`;
      await crumbsPage.pressKey('Enter');
      await crumbsPage.expectButtonFocused('Skip', `${ctx}: Enter on Run should send the focus to Skip`);
      await crumbsPage.pressKey('Enter');
      await crumbsPage.expectProgressAtEnd(`${ctx}: Enter on Skip`);
      await crumbsPage.expectButtonFocused(
        next,
        `${ctx}: Skip had the focus as the try ended, so the focus should go to ${next} (${3 - tryNumber} tries left), not be dropped to the page body (B57)`,
      );
      await focus.expectRingOn(next, `${ctx}: the focus came back by the keyboard, so ${next} should show its focus ring`);
      expect(await focus.triesLeft(ctx), `${ctx}: Tries left after try ${tryNumber}`).toBe(3 - tryNumber);
    }
  });

  test('the focus goes to Run, without scrolling, when Skip has it and the run ends by itself', async ({ page, crumbsPage }) => {
    const focus = new CrumbsFocus(page);
    await openCrumb(crumbsPage);
    await crumbsPage.transport.setSpeed(5);
    const ctx = `${CTX} at 5×, Enter on Run, then left to play to its end with Skip focused`;
    await crumbsPage.focusButton('Run');
    await crumbsPage.pressKey('Enter');
    await crumbsPage.expectButtonFocused('Skip', `${ctx}: Enter on Run should send the focus to Skip`);
    await focus.scrollAwayFrom('Run', ctx);
    await crumbsPage.waitForRunToFinish();
    await crumbsPage.expectButtonFocused('Run', `${ctx}: Skip had the focus as the run ended, so the focus should go to Run, not be dropped to the page body (B57)`);
    await focus.expectRingOn('Run', `${ctx}: the focus was last moved by the keyboard, so Run should show its focus ring`);
    expect(await focus.scrollY(), `${ctx}, the page scrolled to its top during the run: moving the focus to Run, below the window, must not scroll the page`).toBe(0);
    expect(await focus.triesLeft(ctx), `${ctx}: Tries left after the try`).toBe(2);
  });

  test('the focus stays on the theme toggle when it is there as the run ends', async ({ page, crumbsPage }) => {
    const focus = new CrumbsFocus(page);
    await openCrumb(crumbsPage);
    await crumbsPage.transport.setSpeed(5);
    const ctx = `${CTX} at 5×, Enter on Run, then the focus moved to the theme toggle while the run plays to its end`;
    await crumbsPage.focusButton('Run');
    await crumbsPage.pressKey('Enter');
    await crumbsPage.expectButtonFocused('Skip', `${ctx}: Enter on Run should send the focus to Skip`);
    await focus.focusThemeToggle(ctx);
    await crumbsPage.waitForRunToFinish();
    await expect
      .poll(() => focus.triesLeft(ctx), { message: `${ctx}: the try should be scored (Tries left 2)` })
      .toBe(2);
    await expect
      .poll(() => crumbsPage.canRun(), { message: `${ctx}: Run should be enabled again once the try is scored` })
      .toBe(true);
    expect(
      await focus.themeToggleFocused(),
      `${ctx}: the focus was not on Skip as the run ended, so it must stay on the theme toggle; it is on ${await focus.describeFocus()}`,
    ).toBe(true);
  });

  test('holding Enter on Run uses one try, and a fresh press starts the next', async ({ page, crumbsPage }) => {
    const focus = new CrumbsFocus(page);
    await openCrumb(crumbsPage);
    const ctx = `${CTX}, Enter held down on Run (repeated keydowns, no keyup)`;
    await crumbsPage.focusButton('Run');
    const held = await focus.holdEnter(10);
    const heldCtx = `${ctx}: ${held.repeats} repeats sent, ${held.onRun} of them with the focus back on an enabled Run`;
    try {
      expect(
        await focus.triesLeft(heldCtx),
        `${heldCtx}: the first press runs and a repeat on Skip skips; repeats on Run must not start another try, so exactly one try is used (Tries left 2)`,
      ).toBe(2);
      expect(await focus.isReady('Skip'), `${heldCtx}: no try should be running (Skip disabled), as repeats on Run start none`).toBe(false);
      expect(
        held.onRun,
        `${heldCtx}: after the skipped try the focus should come back to Run (B57), where 10 more repeats land; it is on ${await focus.describeFocus()}`,
      ).toBe(10);
    } finally {
      await focus.releaseEnter();
    }
    await crumbsPage.expectButtonFocused('Run', `${ctx}, then released: the focus should still be on Run`);
    await crumbsPage.pressKey('Enter');
    await crumbsPage.expectButtonFocused('Skip', `${ctx}, released, then Enter pressed afresh: the fresh press should start the next try and send the focus to Skip`);
    await crumbsPage.pressKey('Enter');
    await crumbsPage.expectProgressAtEnd(`${ctx}, then a fresh Enter on Run and Enter on Skip`);
    await expect
      .poll(() => focus.triesLeft(ctx), { message: `${ctx}, then a fresh try skipped: Tries left should be 1` })
      .toBe(1);
  });
});
