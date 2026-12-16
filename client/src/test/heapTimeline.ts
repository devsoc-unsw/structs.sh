import type { Runner } from '@svgdotjs/svg.js';
import { vi } from 'vitest';
import type AnimationProducer from '@/visualiser-src/common/AnimationProducer';
import VisualiserController from '@/visualiser-src/controller/VisualiserController';
import { barsGroups, domOf, paint, type SceneLike } from '@/test/heapScene';

const CONTROLLER_LEAD_MS = 25;

/** svg.js applies transforms on the next animation frame. Call inside withFrameClock. */
export const settle = () => vi.advanceTimersByTime(50);

export const seekTo = (controller: VisualiserController, time: number) => {
  controller.seekTime(time);
  settle();
};

export const playPaused = (producer: AnimationProducer) => {
  const controller = new VisualiserController();
  controller.constructTimeline(producer, () => {});
  controller.pause();
  controller.seekTime(0);
  return controller;
};

/**
 * A paused controller over the producer's finished steps, with where each step ends. `during(k, f)`
 * is a linear fraction f of the way through step k's longest runner. Call inside withFrameClock.
 */
export const timelineOf = (producer: AnimationProducer) => {
  const controller = playPaused(producer);
  const steps = producer.allRunners.filter((info) => info.runners.length > 0);
  const durations = steps.map((info) => Math.max(...info.runners.map((r) => r.duration())));
  const ends = durations.reduce<number[]>(
    (acc, d) => [...acc, (acc[acc.length - 1] ?? 0) + CONTROLLER_LEAD_MS + d],
    []
  );
  const seek = (time: number) => seekTo(controller, time);
  const startOf = (k: number) => (k === 0 ? 0 : ends[k - 1]);
  const during = (k: number, f: number) => startOf(k) + CONTROLLER_LEAD_MS + f * durations[k];
  const back = () => {
    controller.stepBackwards();
    settle();
  };
  seek(0);
  return { controller, ends, seek, during, back };
};

export const runnerDurations = (runners: Runner[], names: Map<Element, string>) =>
  runners.map((r) => {
    const el = (r.element() as unknown as { node?: Element } | null)?.node;
    return {
      target: (el && names.get(el)) ?? `<${el?.tagName ?? 'no element'}>`,
      ms: r.duration(),
    };
  });

/** A readable name for every element of a scene, for failure messages. */
export const sceneNames = (scene: SceneLike, extra: Map<Element, string> = new Map()) => {
  const names = new Map(extra);
  scene.nodes.forEach((node, i) => {
    names.set(domOf(node.nodeTarget), `node ${i} circle`);
    names.set(domOf(node.textTarget), `node ${i} label`);
    names.set(domOf(node.leftLineTarget), `node ${i} left edge`);
    names.set(domOf(node.rightLineTarget), `node ${i} right edge`);
    names.set(domOf(node.leftArrowTarget), `node ${i} left arrowhead`);
    names.set(domOf(node.rightArrowTarget), `node ${i} right arrowhead`);
  });
  scene.bars.forEach((bar, i) => {
    names.set(domOf(bar.boxTarget), `bar ${i} rect`);
    names.set(domOf(bar.numberTarget), `bar ${i} value number`);
  });
  scene.indexLabels.forEach((label, i) => names.set(domOf(label), `index label ${i}`));
  barsGroups().forEach((g) => names.set(g, '[data-heap-bars] group'));
  return names;
};

export const looksAt = (scene: SceneLike, i: number) => ({
  circleFill: paint(domOf(scene.nodes[i].nodeTarget), 'fill'),
  circleStroke: paint(domOf(scene.nodes[i].nodeTarget), 'stroke'),
  nodeLabel: paint(domOf(scene.nodes[i].textTarget), 'fill'),
  rectFill: paint(domOf(scene.bars[i].boxTarget), 'fill'),
  rectStroke: paint(domOf(scene.bars[i].boxTarget), 'stroke'),
  number: paint(domOf(scene.bars[i].numberTarget), 'fill'),
});

export const litLook = (tone: string, onAccent: string) => ({
  circleFill: tone.toLowerCase(),
  circleStroke: tone.toLowerCase(),
  nodeLabel: onAccent.toLowerCase(),
  rectFill: tone.toLowerCase(),
  rectStroke: tone.toLowerCase(),
  number: tone.toLowerCase(),
});

export const restLook = (theme: { ink: string; nodeFill: string }) => ({
  circleFill: theme.nodeFill.toLowerCase(),
  circleStroke: theme.ink.toLowerCase(),
  nodeLabel: theme.ink.toLowerCase(),
  rectFill: theme.ink.toLowerCase(),
  rectStroke: theme.ink.toLowerCase(),
  number: theme.ink.toLowerCase(),
});
