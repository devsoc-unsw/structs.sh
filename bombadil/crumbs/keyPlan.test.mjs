// keyPlan.ts (3a.7a), only what the contract fixes: slotTurnOptions weighs
// each way to use the slots 1, and 8 more while a word it brings was never
// seen in this run; tabsTo counts the Tabs from the focus to a stop, through
// the wrap when it lies behind (the rest of the stops, one for the wrap, and
// up to it), and is null when the stop is not there now. Weights and counts
// are written out by hand from quicksort's stops; the order of the options is
// not pinned. A last check walks the counted Tabs through focusTransition.
// Inputs are frozen.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze, show } from './crumbsTestKit.mjs';
import { AFTER_Q, OVER_Q, READY_Q, RUNNING_Q, WRAPPED, nowhere, on, tabbed } from './keyTestKit.mjs';

const { slotTurnOptions, tabsTo } = await import('./keyPlan.ts');
const { focusTransition } = await import('./focusWatch.ts');

/** The words each turn brings, by hand from the contract. */
const WORDS_OF = {
  arrows: ['move:left', 'move:right'],
  tabSwap: ['swap:enter', 'swap:space'],
  unpick: ['unpick:enter', 'unpick:space'],
  clearOther: ['clear:other'],
  deadEscape: ['deadEscape'],
  edge: ['edge:left', 'edge:right'],
  deadArrow: ['deadArrow'],
  mouseArrows: ['pick:mouse'],
};
const TURNS = Object.keys(WORDS_OF);
/** A count of each word: those listed were seen (twice), the rest never. */
const seenOnly = (...words) => (word) => (words.includes(word) ? 2 : 0);
const ALL_WORDS = TURNS.flatMap((turn) => WORDS_OF[turn]);

/** slotTurnOptions as {turn: weight}, each turn offered once with a whole-number weight. */
function weightsOf(times, why) {
  const options = slotTurnOptions(times);
  assert.ok(Array.isArray(options), `slotTurnOptions gives a list (${why}); got ${show(options)}`);
  const turns = options.map(([, turn]) => turn);
  assert.deepEqual([...turns].sort(), [...TURNS].sort(), `slotTurnOptions offers each turn once (${why}); got ${show(turns)}`);
  for (const [weight, turn] of options) assert.ok(Number.isInteger(weight) && weight > 0, `${turn}'s weight is a whole number (${why}); got ${show(weight)}`);
  return Object.fromEntries(options.map(([weight, turn]) => [turn, weight]));
}
const expectWeights = (times, expected, why) => {
  const got = weightsOf(times, why);
  assert.deepEqual(got, expected, `slotTurnOptions should weigh ${show(expected)} because ${why}; got ${show(got)}`);
};
const each = (weight, changes = {}) => ({ ...Object.fromEntries(TURNS.map((turn) => [turn, weight])), ...changes });

describe('slotTurnOptions', () => {
  it('every turn weighs 9 while nothing was seen', () => expectWeights(seenOnly(), each(9), 'every word is owed'));
  it('every turn weighs 1 once every word was seen', () => expectWeights(seenOnly(...ALL_WORDS), each(1), 'nothing is owed'));
  it('a turn with one word: 1 once it was seen', () => {
    for (const turn of ['clearOther', 'deadEscape', 'deadArrow', 'mouseArrows']) {
      expectWeights(seenOnly(...WORDS_OF[turn]), each(9, { [turn]: 1 }), `${WORDS_OF[turn][0]} was seen`);
    }
  });
  it('a turn with two words weighs 9 until both were seen', () => {
    for (const turn of ['arrows', 'tabSwap', 'unpick', 'edge']) {
      const [one, other] = WORDS_OF[turn];
      expectWeights(seenOnly(one), each(9), `only ${one} was seen, ${other} is still owed`);
      expectWeights(seenOnly(other), each(9), `only ${other} was seen, ${one} is still owed`);
      expectWeights(seenOnly(one, other), each(9, { [turn]: 1 }), `${one} and ${other} were both seen`);
    }
  });
  it('words no turn brings change nothing', () => {
    expectWeights(seenOnly('pick:enter', 'run:enter', 'tab:ready', 'moveOver', 'clear:same', 'help'), each(9), 'none of these is a turn\'s word');
  });
  it('all seen but one word: only its turn weighs 9', () => {
    for (const word of ALL_WORDS) {
      const turn = TURNS.find((name) => WORDS_OF[name].includes(word));
      expectWeights(seenOnly(...ALL_WORDS.filter((other) => other !== word)), each(1, { [turn]: 9 }), `only ${word} is owed`);
    }
  });
});

/** tabsTo on frozen inputs. */
const tabs = (focus, to, stops, expected, why) => {
  const got = tabsTo(deepFreeze(focus), to, deepFreeze(stops));
  assert.equal(got, expected, `tabsTo(${show(focus)}, ${show(to)}, ${show(stops)}) should be ${show(expected)} because ${why}; got ${show(got)}`);
};

describe('tabsTo', () => {
  it('0 when the focus is on it already', () => {
    tabs(on('run', true), 'run', READY_Q, 0, 'on Run');
    tabs(on('slot:3', false), 'slot:3', READY_Q, 0, 'on slot 3 by a click');
    tabs(on('skip', true), 'skip', RUNNING_Q, 0, 'on Skip');
  });
  it('forward from a stop: the stops after it up to the one wanted', () => {
    tabs(on('goBack', true), 'theme', READY_Q, 3, 'home, About, the theme');
    tabs(on('slot:2', true), 'run', READY_Q, 7, 'slots 3, 5, 7, the drawing, the toolbar, Speed, Run');
    tabs(on('speed', true), 'skip', RUNNING_Q, 1, 'Skip follows Speed');
    tabs(on('run', true), 'help', READY_Q, 1, 'the summary follows Run');
  });
  it('from nothing focused on arrival: its place in the list plus 1', () => {
    tabs(nowhere(null), 'goBack', READY_Q, 1, 'Go back is first');
    tabs(nowhere(null), 'run', READY_Q, 13, 'Run is 13th of quicksort\'s 14 stops');
    tabs(nowhere(null), 'help', READY_Q, 14, 'the summary is last');
  });
  it('from nothing focused after a stop that went: the stops after its fixed place', () => {
    tabs(nowhere('skip'), 'share', OVER_Q, 1, 'Share follows Skip once over');
    tabs(nowhere('skip'), 'help', OVER_Q, 2, 'Share, then the summary');
    tabs(nowhere('skip'), 'help', AFTER_Q, 1, 'no Share before the third try');
    tabs(nowhere('slot:3'), 'skip', RUNNING_Q, 5, 'the drawing, the toolbar, the slider, Speed, Skip');
  });
  it('behind: the rest of the stops, one for the wrap, and up to it', () => {
    tabs(on('help', true), 'goBack', READY_Q, 2, 'past the summary, then Go back');
    tabs(on('help', true), 'run', READY_Q, 14, 'past the summary, then 13 stops to Run');
    tabs(on('run', true), 'slot:0', READY_Q, 7, 'the summary, past it, Go back, home, About, the theme, slot 0');
    tabs(nowhere('skip'), 'goBack', OVER_Q, 4, 'Share, the summary, past it, Go back');
    tabs(nowhere('skip'), 'toolbar', OVER_Q, 9, 'Share, the summary, past it, then the toolbar is 6th');
    tabs(nowhere('skip'), 'run', AFTER_Q, 16, 'the summary, past it, then Run is 14th of 15');
    tabs(nowhere('slot:3'), 'theme', RUNNING_Q, 11, '6 stops after slot 3, past them, then the theme is 4th');
  });
  it('from past the last stop: its place in the list plus 1', () => {
    tabs(WRAPPED, 'goBack', READY_Q, 1, 'Go back is first');
    tabs(WRAPPED, 'run', READY_Q, 13, 'Run is 13th');
    tabs(WRAPPED, 'share', OVER_Q, 9, 'Share is 9th once over');
  });
  it('null when the stop is not there now', () => {
    tabs(on('goBack', true), 'skip', READY_Q, null, 'no Skip while ready');
    tabs(nowhere(null), 'share', RUNNING_Q, null, 'no Share while running');
    tabs(WRAPPED, 'slot:1', READY_Q, null, 'slot 1 is locked');
    tabs(on('run', true), 'slider', READY_Q, null, 'no slider before a try');
    tabs(on('speed', true), 'slot:0', RUNNING_Q, null, 'no slots while running');
  });
  it('that many Tabs through focusTransition land on the stop, from anywhere', () => {
    for (const stops of [READY_Q, AFTER_Q, RUNNING_Q, OVER_Q]) {
      const starts = [nowhere(null), nowhere('skip'), nowhere('slot:3'), WRAPPED, ...stops.map((stop) => on(stop, true))];
      for (const start of starts) {
        for (const to of stops) {
          const count = tabsTo(deepFreeze(start), to, deepFreeze(stops));
          let focus = deepFreeze(start);
          for (let k = 0; k < count; k += 1) focus = deepFreeze(focusTransition(focus, deepFreeze(tabbed(stops))));
          const landed = focus.status === 'on' && focus.stop === to;
          assert.ok(landed, `tabsTo(${show(start)}, ${to}) is ${count}, but ${count} Tabs end ${show(focus)} in ${show(stops)}`);
        }
      }
    }
  });
});
