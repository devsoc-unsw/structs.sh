// runScroll.ts (3a.8a): one run's scroll on a phone. It is begun with the page
// where it was before Run, scrolled once the page rests elsewhere with the
// runner in view, and wheeled after a wheel turn, until another run begins or
// none runs. runToShow names the run while it is begun or scrolled. An event
// that changes nothing returns the same object.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { transitionChecks } from './playbackTestKit.mjs';

const { NO_RUN, runScrollTransition, runToShow } = await import('./runScroll.ts');
const { same, after } = transitionChecks('runScrollTransition', runScrollTransition);

const running = (run, from = 0) => ({ type: 'running', run, from });
const seen = (y, shown = true) => ({ type: 'seen', y, shown });
const WHEELED = { type: 'wheeled' };
const begun = (run, from = 0) => ({ status: 'begun', run, from });
const scrolled = (run) => ({ status: 'scrolled', run });
const wheeled = (run) => ({ status: 'wheeled', run });

describe('runScrollTransition', () => {
  it('a new run begins from any status, where the page was', () => {
    for (const state of [NO_RUN, begun('a:1', 9), scrolled('a:1'), wheeled('a:1')]) after(state, [running('a:2', 120)], begun('a:2', 120), `from ${state.status}`);
  });
  it('the same run going on changes nothing', () => {
    for (const state of [begun('a:1', 9), scrolled('a:1'), wheeled('a:1')]) same(state, running('a:1', 300), `from ${state.status}`);
    same(NO_RUN, running(null), 'still no run');
  });
  it('no run running ends it', () => {
    for (const state of [begun('a:1', 9), scrolled('a:1'), wheeled('a:1')]) assert.equal(runScrollTransition(state, running(null)), NO_RUN, `from ${state.status}`);
  });
  it('a wheel turn ends what is asked of the run, and only a run is wheeled', () => {
    after(begun('a:1', 9), [WHEELED], wheeled('a:1'), 'before it scrolled');
    after(scrolled('a:1'), [WHEELED], wheeled('a:1'), 'after it scrolled');
    same(wheeled('a:1'), WHEELED, 'again');
    same(NO_RUN, WHEELED, 'no run');
  });
  it('scrolled only once the runner is shown away from where the page was', () => {
    after(begun('a:1', 100), [seen(333)], scrolled('a:1'), 'down');
    after(begun('a:1', 400), [seen(333)], scrolled('a:1'), 'up');
    same(begun('a:1', 100), seen(333, false), 'not shown, or still moving');
    same(begun('a:1', 100), seen(100), 'it never moved');
    same(begun('a:1', 100), seen(100.5), 'half a pixel is the same place');
    after(begun('a:1', 100), [seen(100.75)], scrolled('a:1'), 'more than half a pixel');
    for (const state of [NO_RUN, scrolled('a:1'), wheeled('a:1')]) same(state, seen(333), `from ${state.status}`);
  });
});

describe('runToShow', () => {
  it('names a run with no wheel turn since it began', () => {
    assert.equal(runToShow(begun('a:1')), 'a:1');
    assert.equal(runToShow(scrolled('a:1')), 'a:1');
    assert.equal(runToShow(wheeled('a:1')), null);
    assert.equal(runToShow(NO_RUN), null);
  });
});
