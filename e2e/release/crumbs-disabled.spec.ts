import { gameLinks } from '../support/game-links';
import { GraphPage } from '../support/graph-page';
import { table } from '../support/hash-table-checks';
import { describeSlots } from '../support/hash-table-page';
import { expectHeap, heapLink } from '../support/heap-checks';
import { expect, test } from '../support/test';
import { topicTitles } from '../support/topics';

test.describe('Release with CRUMBS disabled', () => {
  for (const width of [1280, 390]) {
    test(`a fresh visit opens the first structure without offering the game at ${width}px`, async ({
      page, landingPage, visualiser,
    }) => {
      await page.setViewportSize({ width, height: 844 });
      await landingPage.open();
      await expect(gameLinks(page), 'The navigation and hero must omit Crumbs and Play today’s crumb').toHaveCount(0);
      const cards = await landingPage.pickerCardNames();
      expect(cards, 'The picker should offer the visualisers and Debugger without Crumbs').toEqual([
        ...Object.values(topicTitles), 'Debugger',
      ]);
      expect(await landingPage.checkedPickerCards(), 'Only the first visible card should start selected').toEqual([cards[0]]);
      await expect(landingPage.pickerDetailHeading(cards[0]), 'Initial details should match the selection').toBeVisible();
      await landingPage.pickerDetailLink(`Open ${cards[0]}`).click();
      await expect(page, 'The initial action should open Linked Lists without selecting a card').toHaveURL(/\/visualiser\/linked-lists$/);
      await visualiser.waitForTopic('linked-lists');
      await expect(gameLinks(page), 'The Linked Lists header must omit Crumbs').toHaveCount(0);
    });
  }

  test('a direct visit to /crumbs shows the missing page', async ({ page, landingPage }) => {
    await page.goto('/crumbs');
    const message = await landingPage.notFoundMessage();
    expect(message, 'The release 404 page should identify /crumbs as the missing address').toMatch(/404.*\/crumbs/);
    await expect(page, 'A missing /crumbs route should preserve its address').toHaveURL(/\/crumbs$/);
  });

  test('open Graphs from the picker, share an edit and reach the debugger from the header', async ({
    page, landingPage, debuggerPage,
  }) => {
    await landingPage.open();
    await landingPage.openTopic('graphs');
    await expect(page, 'The Graphs picker action should open the editor').toHaveURL(/\/visualiser\/graphs$/);
    const graph = new GraphPage(page);
    await graph.shell.waitForTopic('graphs');
    await graph.clear();
    await graph.checkFrame('Clear should remove the generated graph', [], []);
    await graph.shell.runToEnd('insert', 2);
    await graph.shell.runToEnd('insert', 5);
    await graph.shell.runToEnd('addEdge', 2, 5);
    await graph.checkCircle('The finished graph should connect vertices 2 and 5', [2, 5], ['2-5']);
    await graph.checkShared([2, 5], ['2-5']);
    await expect(gameLinks(page), 'The Graphs header must omit Crumbs').toHaveCount(0);
    await graph.shell.openDebugger();
    await expect(page, 'Debugger in the Graphs header should open /debugger').toHaveURL(/\/debugger$/);
    await expect(debuggerPage.compileButton, 'The debugger should display Compile after leaving Graphs').toBeVisible();
  });

  test('the hash table still probes past a collision', async ({ visualiser, hashTable }) => {
    const context = 'Insert 21 with 10 in bucket 10 should wrap to bucket 0';
    await visualiser.open('hash-tables', [10]);
    await visualiser.runToEnd('insert', 21);
    const end = await hashTable.settled(context);
    expect(describeSlots(end.slots), context).toBe(table({ 0: 21, 10: 10 }));
  });

  test('the max-heap still sifts a new key up', async ({ visualiser, heap }) => {
    const context = 'Insert 45 into [50, 30, 40] should swap 45 with its parent 30';
    await visualiser.open('heaps', heapLink('max', [50, 30, 40]));
    await visualiser.runToEnd('insert', 45);
    expectHeap(await heap.settled(context), [50, 45, 40, 30], context);
  });
});
