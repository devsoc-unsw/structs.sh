// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { resetCanvases, withFrameClock } from '@/test/hashTableVisualiser';
import { setUpParityEnvironment } from '@/test/sortingParity';
import { canvasThemes } from './canvasThemes';
import { VisualiserSession } from './session';

setUpParityEnvironment();
beforeEach(resetCanvases);

function openGraph(state: number[]) {
  const session = new VisualiserSession();
  session.attach('Graphs', canvasThemes.light, { kind: 'state', state }, undefined, true);
  return session;
}

describe('graph session', () => {
  it('keeps a paused edit and its final snapshot through rejected input and theme changes', () => {
    withFrameClock(() => {
      const session = openGraph([3, 0, 5, 123, 0, 5]);
      const edited = [3, 0, 5, 123, 0, 5, 5, 123];
      expect(session.run('addEdge', ['123', '5']), 'connect 123 to 5').toBe('');
      session.seekToPercent(45);
      const { lastRun, stepTimes, code } = session.getSnapshot();
      expect(session.run('addEdge', ['5', '123']), 'reject the reverse pair').toBe(
        '5 and 123 are already connected.'
      );
      expect(session.run('deleteEdge', ['0', '']), 'blank B must not become zero').not.toBe('');
      expect(session.state, 'Copy link while paused uses the finished graph').toEqual(edited);
      session.retheme(canvasThemes.dark);
      const restored = session.getSnapshot();
      expect(restored, 'theme restores the successful edit and its timeline').toMatchObject({
        lastRun,
        stepTimes,
        code,
        playback: 'paused',
      });
      expect(restored.progress, 'restore the paused position').toBeCloseTo(45);
      expect(session.state, 'retiming does not insert the same edge twice').toEqual(edited);
      session.finish();
      expect(session.run('deleteEdge', ['5', '123']), 'remove the added edge').toBe('');
      expect(session.state, 'keep isolated 123').toEqual([3, 0, 5, 123, 0, 5]);
      session.dispose();
    });
  });

  it('counts labels independently of saved edge pairs and enforces the limit on direct runs', () => {
    withFrameClock(() => {
      const labels = Array.from({ length: 19 }, (_, index) => index);
      const session = openGraph([19, ...labels, 0, 1]);
      expect(session.run('insert', ['123']), '19 labels plus one edge').toBe('');
      expect(session.run('insert', ['42']), '21st label even if submitted by Enter').not.toBe('');
      expect(session.state, 'rejected 42 leaves the edge intact').toEqual([
        20,
        ...labels,
        123,
        0,
        1,
      ]);
      expect(session.run('delete', ['123']), 'remove isolated 123 at capacity').toBe('');
      expect(session.run('insert', ['42']), 'now 42 fits').toBe('');
      expect(session.state, 'new 20th label alongside original edge').toEqual([
        20,
        ...labels,
        42,
        0,
        1,
      ]);
      session.dispose();
    });
  });
});
