// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { canvasTheme, setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { withFrameClock } from '@/test/hashTableVisualiser';
import { SEVEN, THEMES, setUpHeapEnvironment } from '@/test/heapScene';
import {
  litLook,
  looksAt,
  restLook,
  runnerDurations,
  sceneNames,
  timelineOf,
} from '@/test/heapTimeline';
import { drawHeap } from '../data-structure/heapScene';
import HeapAnimationProducer from './HeapAnimationProducer';

setUpHeapEnvironment();

const TONES = ['accent', 'compare', 'pointer', 'danger'] as const;
type Tone = (typeof TONES)[number];
const lit = (tone: Tone) => litLook(canvasTheme[tone], canvasTheme.onAccent);

describe('highlightKey colours', () => {
  it.each(THEMES.flatMap((theme) => TONES.map((tone) => ({ theme, tone }))))(
    "in $theme, highlightKey(1, '$tone') lights node 1 and bar 1 and nothing else",
    ({ theme, tone }) => {
      withFrameClock(() => {
        setCanvasTheme(canvasThemes[theme]);
        const scene = drawHeap(SEVEN);
        const producer = new HeapAnimationProducer();
        producer.highlightKey(scene, 1, tone);
        producer.finishSequence();
        const timeline = timelineOf(producer);
        timeline.seek(timeline.controller.duration);
        const label = `${theme}: drawHeap(SEVEN), highlightKey(1, '${tone}'), played`;
        expect(
          looksAt(scene, 1),
          `${label}: index 1 (key ${SEVEN[1]}) circle and bar in canvasTheme.${tone}, node label onAccent`
        ).toEqual(lit(tone));
        SEVEN.forEach((key, i) => {
          if (i !== 1)
            expect(looksAt(scene, i), `${label}: index ${i} (key ${key}) stays at rest`).toEqual(
              restLook(canvasTheme)
            );
        });
      });
    }
  );

  it.each(THEMES)('in %s, highlightKey(2, null) puts node 2 and bar 2 back to rest', (theme) => {
    withFrameClock(() => {
      setCanvasTheme(canvasThemes[theme]);
      const scene = drawHeap(SEVEN);
      const producer = new HeapAnimationProducer();
      producer.highlightKey(scene, 2, 'danger');
      producer.finishSequence();
      producer.highlightKey(scene, 2, null);
      producer.finishSequence();
      const timeline = timelineOf(producer);
      const story = `${theme}: drawHeap(SEVEN), highlightKey(2, 'danger'), then highlightKey(2, null)`;
      timeline.seek(timeline.ends[0]);
      expect(looksAt(scene, 2), `${story}, after step 1: index 2 lit danger`).toEqual(
        lit('danger')
      );
      timeline.seek(timeline.controller.duration);
      expect(looksAt(scene, 2), `${story}, after step 2: index 2 at rest`).toEqual(
        restLook(canvasTheme)
      );
      timeline.back();
      expect(looksAt(scene, 2), `${story}, stepBackwards() to after step 1: lit danger`).toEqual(
        lit('danger')
      );
      timeline.back();
      expect(looksAt(scene, 2), `${story}, stepBackwards() to time 0: at rest`).toEqual(
        restLook(canvasTheme)
      );
    });
  });

  it('a highlight stays with its key through swapKeys, and stepping back returns it', () => {
    withFrameClock(() => {
      const scene = drawHeap(SEVEN);
      const producer = new HeapAnimationProducer();
      producer.highlightKey(scene, 1, 'accent');
      producer.highlightKey(scene, 3, 'compare');
      producer.finishSequence();
      producer.swapKeys(scene, 1, 3);
      producer.finishSequence();
      const timeline = timelineOf(producer);
      const story = `drawHeap(SEVEN), highlightKey(1, 'accent') and (3, 'compare') in one step, then swapKeys(1, 3)`;
      [0.5, 1].forEach((f) => {
        timeline.seek(timeline.during(1, f));
        expect(
          { at3: looksAt(scene, 3), at1: looksAt(scene, 1) },
          `${story}, ${f * 100}% through the swap: key ${SEVEN[1]} (now scene index 3) stays accent, key ${SEVEN[3]} (now index 1) stays compare`
        ).toEqual({ at3: lit('accent'), at1: lit('compare') });
      });
      timeline.back();
      expect(
        { at3: looksAt(scene, 3), at1: looksAt(scene, 1) },
        `${story}, stepBackwards() to before the swap: colours unchanged on the same keys`
      ).toEqual({ at3: lit('accent'), at1: lit('compare') });
    });
  });

  it('the bar switches colour at once while the node is still fading', () => {
    withFrameClock(() => {
      const scene = drawHeap(SEVEN);
      const producer = new HeapAnimationProducer();
      producer.highlightKey(scene, 1, 'pointer');
      producer.finishSequence();
      const timeline = timelineOf(producer);
      timeline.seek(timeline.during(0, 0.02));
      const look = looksAt(scene, 1);
      const pointer = canvasTheme.pointer.toLowerCase();
      const label = `drawHeap(SEVEN), highlightKey(1, 'pointer'), ${0.02 * 500} ms into the step`;
      expect(
        { rectFill: look.rectFill, rectStroke: look.rectStroke, number: look.number },
        `${label}: bar 1 should already be canvasTheme.pointer (sorting's 1 ms colour runners)`
      ).toEqual({ rectFill: pointer, rectStroke: pointer, number: pointer });
      expect(
        look.circleFill !== pointer,
        `${label}: node 1's circle fill ${look.circleFill} should still be fading (BST's 500 ms fade), not already ${pointer}`
      ).toBe(true);
    });
  });
});

describe('highlightKey runner durations', () => {
  it.each([
    { what: "highlightKey(1, 'accent')", tone: 'accent' as Tone | null },
    { what: 'highlightKey(1, null)', tone: null },
  ])('$what: 500 ms node fades, 1 ms bar colours and a 400 ms hold', ({ what, tone }) => {
    const scene = drawHeap(SEVEN);
    const producer = new HeapAnimationProducer();
    producer.highlightKey(scene, 1, tone);
    const got = runnerDurations(producer.currentSequence, sceneNames(scene));
    const label = `drawHeap(SEVEN), ${what}`;
    const by = (target: string) => got.filter((r) => r.target === target).map((r) => r.ms);
    const others = got.filter(
      (r) =>
        !['node 1 circle', 'node 1 label', 'bar 1 rect', 'bar 1 value number'].includes(r.target)
    );
    expect(
      others.map((r) => `${r.target}: ${r.ms} ms`),
      `${label}: runners on anything but node 1 and bar 1`
    ).toEqual([]);
    ['node 1 circle', 'node 1 label'].forEach((target) => {
      const ms = by(target);
      expect(
        ms.length > 0 && ms.every((d) => d === 500),
        `${label}: ${target} runner durations ${JSON.stringify(ms)}, want BST's 500 ms colour fade`
      ).toBe(true);
    });
    const number = by('bar 1 value number');
    expect(
      number.length > 0 && number.every((d) => d === 1),
      `${label}: bar 1 value number runner durations ${JSON.stringify(number)}, want sorting's 1 ms colour change`
    ).toBe(true);
    const rect = by('bar 1 rect');
    expect(
      rect.includes(1) && rect.includes(400) && rect.every((d) => d === 1 || d === 400),
      `${label}: bar 1 rect runner durations ${JSON.stringify(rect)}, want 1 ms colour changes plus sorting's 400 ms hold`
    ).toBe(true);
  });
});
