import { test, expect } from '../support/visualiser-test';
import { addValue, SHELL_RUNS } from '../support/shell-topics';
import { StagePlayback, WIDE } from '../support/stage-playback';
import type { TopicSlug } from '../support/topics';
import type { DetailedVisualiserPage } from '../support/visualiser-details';

const shared: { topic: TopicSlug; data: number[]; drawn: number[] }[] = [
  { topic: 'linked-lists', data: [10, 20, 30], drawn: [10, 20, 30] },
  { topic: 'binary-search-trees', data: [20, 10, 30], drawn: [10, 20, 30] },
  { topic: 'avl-trees', data: [10, 20, 30], drawn: [10, 20, 30] },
  { topic: 'sorting-algorithms', data: [30, 10, 20], drawn: [30, 10, 20] },
  // 12, 23 and 34 all hash to bucket 1, so linear probing puts them in buckets 1, 2 and 3.
  { topic: 'hash-tables', data: [12, 23, 34], drawn: [12, 23, 34] },
];

/** The link Copy link gives after each shared run: values two digits each, a tree's in pre-order. */
const copied: Record<string, string> = {
  'linked-lists': '/visualiser/linked-lists/10203040',
  'binary-search-trees': '/visualiser/binary-search-trees/20103025',
  'avl-trees': '/visualiser/avl-trees/20103025',
  'sorting-algorithms': '/visualiser/sorting-algorithms/102030',
};

/** 40 values, 10 to 49: more than New ever draws (12). Today a link has no limit, and all 40 are drawn. */
const FORTY = Array.from({ length: 40 }, (_, i) => 10 + i);

/**
 * Links a person could type or mangle, with what today's build draws for each (the same on every topic; a
 * tree draws its values in order). The segment is read two characters at a time with parseInt, dropping
 * pairs that aren't numbers and a last odd character. A link with no number in it draws random data.
 */
const oddLinks: { what: string; segment: string; drawn: number[] }[] = [
  { what: 'an odd number of digits (the last one is dropped)', segment: '12345', drawn: [12, 34] },
  { what: 'letters after digits (each pair is read up to its letter)', segment: '1a2b', drawn: [1, 2] },
  { what: 'letters before digits (that pair is dropped)', segment: 'ab12', drawn: [12] },
  { what: 'more values than New ever draws (all of them are drawn)', segment: FORTY.map(String).join(''), drawn: FORTY },
  { what: 'a minus sign (a negative value is drawn, though the boxes refuse one)', segment: '-1020', drawn: [-1, 2] },
];

test.describe('sharing', () => {
  test.use({ viewport: WIDE });

  for (const { topic, data, drawn } of shared) {
    test(`a ${topic} link opens with its data`, async ({ visualiser }) => {
      await visualiser.open(topic, data);
      await expect
        .poll(() => visualiser.values(), { message: `/visualiser/${topic}/${data.map((v) => String(v).padStart(2, '0')).join('')}: the values drawn, left to right` })
        .toEqual(drawn);
    });
  }

  for (const op of SHELL_RUNS) {
    test(`${op.topic}: a copied link reopens the data as it was after the operation`, async ({ visualiser, page }) => {
      await visualiser.open(op.topic, op.data);
      await visualiser.runToEnd(op.command, ...op.args);
      const tree = await visualiser.tree();
      const link = await visualiser.copyLink();
      expect(new URL(link).origin, `${op.name}, then Copy link: the link should be on this site`).toBe(new URL(page.url()).origin);
      expect(new URL(link).pathname, `${op.name}, then Copy link: the link's path`).toBe(copied[op.topic]);

      await page.goto(link);
      await expect.poll(() => visualiser.values(), { message: `${op.name}, link copied and opened (${link}): the values drawn` }).toEqual(op.after);
      expect(await visualiser.tree(), `${op.name}, link copied and opened: the drawing should have the same shape as before`).toBe(tree);
    });
  }

  for (const op of SHELL_RUNS) {
    test(`${op.topic}: Copy link after going back to the start of a run copies the data from the end of the run`, async ({ visualiser, page }) => {
      const playback = new StagePlayback(page);
      const ctx = `${op.name}, played to its end, then Back to the start`;
      await visualiser.open(op.topic, op.data);
      await visualiser.runToEnd(op.command, ...op.args);
      await visualiser.transport.rewind();
      await playback.expectState({ button: 'Play', step: `Step 0 of ${op.steps}` }, `${ctx}: the readout should be at the start of the run`);
      await expect
        .poll(() => visualiser.values(), { message: `${ctx}: the drawing should show the values from before the run, not its result [${op.after.join(', ')}]` })
        .toEqual(op.before);
      const link = await visualiser.copyLink();
      expect(
        new URL(link).pathname,
        `${ctx} (drawing [${op.before.join(', ')}]), then Copy link: today the link holds the run's result [${op.after.join(', ')}], not what the drawing shows`,
      ).toBe(copied[op.topic]);
      await page.goto(link);
      await expect.poll(() => visualiser.values(), { message: `${ctx}, link copied and opened (${link}): the values drawn` }).toEqual(op.after);
    });
  }

  /** Adds the smallest value from 1 to 99 not already drawn, at 5×, and checks it is drawn and the count grows by one: the page still works. */
  const expectUsable = async (visualiser: DetailedVisualiserPage, topic: TopicSlug, link: string) => {
    const before = await visualiser.values();
    const fresh = Array.from({ length: 99 }, (_, i) => i + 1).find((value) => !before.includes(value)) ?? 0;
    const add = addValue(topic, fresh);
    const usable = `${link} (drawing [${before.join(', ')}]), then ${add.command}(${add.args.join(', ')}) at 5×`;
    await visualiser.transport.setSpeed(5);
    await visualiser.run(add.command, ...add.args);
    expect(await visualiser.operationError(add.command), `${usable}: should run without an error message`).toBe('');
    const playback = new StagePlayback(visualiser.page);
    // Ended and drawn together: while the add plays, Pause is offered, so a value drawn only mid-animation can't match.
    await expect
      .poll(
        async () => {
          const { button, step } = await playback.state(usable);
          const now = await visualiser.values();
          return { ended: button === 'Replay' || step === 'No steps yet', count: now.length, drawn: now.includes(fresh) };
        },
        {
          timeout: 30_000,
          message: `${usable}: the page should work: the run should end by itself (Replay offered, or "No steps yet" for an operation with no timeline) with ${fresh} drawn and ${before.length + 1} values, one more than before`,
        },
      )
      .toEqual({ ended: true, count: before.length + 1, drawn: true });
  };

  for (const op of SHELL_RUNS) {
    for (const { what, segment, drawn } of oddLinks) {
      test(`${op.topic}: a link with ${what} opens a usable page`, async ({ visualiser }) => {
        const link = `/visualiser/${op.topic}/${segment}`;
        await visualiser.open(op.topic, segment);
        expect(await visualiser.values(), `${link}: the values drawn, left to right (in order for a tree)`).toEqual(drawn);
        await expectUsable(visualiser, op.topic, link);
      });
    }

    test(`${op.topic}: a link with only letters opens a usable page with random data, as with no data`, async ({ visualiser }) => {
      const link = `/visualiser/${op.topic}/abcd`;
      await visualiser.open(op.topic, 'abcd');
      const values = await visualiser.values();
      expect(values.length, `${link}: random data should be drawn, 5 to 12 values (drew [${values.join(', ')}])`).toBeGreaterThanOrEqual(5);
      expect(values.length, `${link}: random data should be drawn, 5 to 12 values (drew [${values.join(', ')}])`).toBeLessThanOrEqual(12);
      await expectUsable(visualiser, op.topic, link);
    });
  }
});
