import { test, expect } from '../support/test';
import type { TopicSlug } from '../support/topics';

const operations: Record<TopicSlug, string[]> = {
  'linked-lists': ['append', 'prepend', 'insert', 'search', 'delete'],
  'binary-search-trees': [
    'insert',
    'delete',
    'rotateLeft',
    'rotateRight',
    'inorderTraversal',
    'preorderTraversal',
    'postorderTraversal',
  ],
  'avl-trees': ['insert', 'delete', 'inorderTraversal', 'preorderTraversal', 'postorderTraversal'],
  'sorting-algorithms': ['append', 'delete', 'bubble', 'insertion', 'selection', 'merge', 'quick'],
  'hash-tables': ['insert', 'search', 'delete'],
  heaps: ['insert', 'pop'],
  graphs: ['insert', 'delete', 'addEdge', 'deleteEdge'],
};

test.describe('visualiser navigation', () => {
  for (const [topic, commands] of Object.entries(operations) as [TopicSlug, string[]][]) {
    test(`${topic} offers its operations`, async ({ visualiser }) => {
      await visualiser.open(topic);
      expect((await visualiser.operations()).sort(), `/visualiser/${topic} should offer exactly its operations`).toEqual(
        [...commands].sort(),
      );
    });
  }

  test('switches to another structure', async ({ visualiser, page }) => {
    await visualiser.open('linked-lists');
    await visualiser.switchTopic('avl-trees');
    await expect(page, 'Switching from linked-lists to AVL trees should go to /visualiser/avl-trees').toHaveURL(
      /\/visualiser\/avl-trees$/,
    );
    await expect.poll(async () => (await visualiser.operations()).sort(), {
      message: 'After switching to avl-trees, the operations offered should be the AVL tree ones',
    }).toEqual(
      [...operations['avl-trees']].sort(),
    );
  });

  for (const width of [1920, 390]) {
    test(`opens Graphs from the header at ${width}px and leaves during playback`, async ({ visualiser, page }) => {
      await page.setViewportSize({ width, height: 844 });
      await visualiser.open('binary-search-trees');
      await visualiser.switchTopic('graphs');
      await expect(page, 'Graphs navigation opens the editor').toHaveURL(/\/visualiser\/graphs$/);
      await visualiser.clear();
      await visualiser.run('insert', 5);
      await visualiser.switchTopic('linked-lists');
      await expect.poll(async () => (await visualiser.operations()).sort(), {
        message: 'Switching away from Graphs restores list operations',
      }).toEqual([...operations['linked-lists']].sort());
      expect(await visualiser.narration(), 'The new topic has no graph operation').toBe('');
    });
  }

  test('goes back to the landing page', async ({ visualiser, page }) => {
    await visualiser.open('linked-lists');
    await visualiser.goHome();
    await expect(page, 'The structs.sh home link in /visualiser/linked-lists should go to /').toHaveURL(/\/$/);
  });

  test('opens the debugger', async ({ visualiser, page, debuggerPage }) => {
    await visualiser.open('linked-lists');
    await visualiser.openDebugger();
    await expect(page, 'Clicking Debugger in the /visualiser/linked-lists header should go to /debugger').toHaveURL(
      /\/debugger$/,
    );
    await expect(
      debuggerPage.compileButton,
      'Opening Debugger from the visualiser header should render the Compile button',
    ).toBeVisible();
  });

  test('opens crumbs', async ({ visualiser, page }) => {
    await visualiser.open('linked-lists');
    await visualiser.openCrumbs();
    await expect(page, 'Clicking "Crumbs" in the /visualiser/linked-lists header should go to /crumbs').toHaveURL(
      /\/crumbs$/,
    );
  });
});
