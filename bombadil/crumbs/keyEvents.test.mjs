// keyEvents.ts (3a.7a): what a key press does, from the run watch, the focus
// watch and the stops of the state before. Tab tabs; Enter or Space acts on a
// slot while ready (pick, unpick, swap), on Run (then focus goes to Skip), on
// Skip while running and on the help summary; Right or Left on the picked slot
// moves it (focus goes with it), at an end only says so, and on another slot
// is dead; Escape on a slot clears a pick, elsewhere is dead. Other keys, and
// any key while away or loading, do nothing. Wanted effects are written out by
// hand from the fixtures' crumbs; the order of words is not pinned. The last
// part plays a quicksort game by keys through runWatch, focusWatch and stopsOf
// together: Skip pressed by a key sends the focus back to Run, or to Share
// after the third try (B57). Inputs are frozen.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { START_OF, deepFreeze, show } from './crumbsTestKit.mjs';
import {
  AFTER_Q, AWAY_RUN, CODE, CLEARED, F_AWAY, FREE_OF, LOADING_RUN, NONE, OVER_Q, Q, RAN, READY_Q, RUNNING_Q, SKIPPED, T30, WRAPPED,
  clickedValue, free, moved, nowhere, on, over, picked, ready, running, said, sent, shape, sortedWords, tabbed,
} from './keyTestKit.mjs';

const { KEYS, keyEffectOf } = await import('./keyEvents.ts');
const { runTransition } = await import('./runWatch.ts');
const { focusTransition, stopsOf } = await import('./focusWatch.ts');

/** keyEffectOf on frozen inputs. */
const effectOf = (code, run, focus, stops) => keyEffectOf(code, deepFreeze(run), deepFreeze(focus), deepFreeze(stops));
const effect = (run, focus, help, words) => ({ run, focus, help, words });
const expectEffect = (code, run, focus, stops, expected, why) => {
  const got = effectOf(code, run, focus, stops);
  assert.deepEqual(sortedWords(got), sortedWords(expected),
    `keyEffectOf(${code}, ${show(run)}, ${show(focus)}, stops) should be ${show(expected)} because ${why}; got ${show(got)}`);
};
const S = said(6, 8);
const READY_FREE = ready(free('quicksort', Q, S));
const readyPicked = (slot) => ready(picked('quicksort', Q, slot, S));
const RUNNING = running(free('quicksort', Q, S), [], true);
const OVER = over(free('quicksort', Q, S), [T30, T30, T30]);

describe('KEYS', () => {
  it('are the key codes Bombadil presses', () => {
    assert.deepEqual({ ...KEYS }, CODE, `the codes of Tab, Enter, Escape, Space, Left and Right; got ${show(KEYS)}`);
  });
});

describe('keyEffectOf: keys that do nothing', () => {
  it('any key while away or loading', () => {
    for (const run of [AWAY_RUN, LOADING_RUN]) {
      for (const code of Object.values(CODE)) {
        expectEffect(code, run, run === AWAY_RUN ? F_AWAY : nowhere(null), READY_Q, NONE, `the run watch is ${run.status}`);
      }
    }
  });
  it('a key this step does not press, wherever the focus is', () => {
    for (const code of [0, 8, 16, 38, 40, 65, 48]) {
      for (const focus of [on('slot:0', true), on('run', true), on('help', true), nowhere(null)]) {
        expectEffect(code, readyPicked(0), focus, READY_Q, NONE, `key ${code} is not one of this step's`);
      }
    }
  });
});

describe('keyEffectOf: Tab', () => {
  it('tabs with the stops of the state before and says in which part of the game', () => {
    const cases = [
      [READY_FREE, nowhere(null), READY_Q, 'tab:ready'],
      [readyPicked(3), on('slot:3', true), READY_Q, 'tab:ready'],
      [ready(free('quicksort', Q, S), [T30], 'after'), on('help', true), AFTER_Q, 'tab:ready'],
      [RUNNING, on('skip', true), RUNNING_Q, 'tab:running'],
      [RUNNING, WRAPPED, RUNNING_Q, 'tab:running'],
      [OVER, nowhere('skip'), OVER_Q, 'tab:over'],
    ];
    for (const [run, focus, stops, word] of cases) {
      expectEffect(CODE.tab, run, focus, stops, effect(null, tabbed(stops), false, [word]), `Tab in ${run.status} from ${show(focus)}`);
    }
  });
});

describe('keyEffectOf: Enter and Space', () => {
  const KEYED = [['enter', CODE.enter], ['space', CODE.space]];
  it('on a slot while ready: a click on the value it holds, as pick, unpick or swap', () => {
    for (const [key, code] of KEYED) {
      expectEffect(code, READY_FREE, on('slot:2', true), READY_Q, effect(clickedValue(6), null, false, [`pick:${key}`]), 'slot 2 holds 6, nothing picked');
      expectEffect(code, readyPicked(2), on('slot:2', true), READY_Q, effect(clickedValue(6), null, false, [`unpick:${key}`]), 'slot 2 is the picked one');
      expectEffect(code, readyPicked(0), on('slot:7', true), READY_Q, effect(clickedValue(5), null, false, [`swap:${key}`]), 'slot 0 is picked, slot 7 holds 5');
      expectEffect(code, ready(picked('avl', START_OF.avl, 7), [T30], 'after'), on('slot:1', false), READY_Q, effect(clickedValue(1), null, false, [`swap:${key}`]), 'avl slot 1 holds 1');
    }
  });
  it('on Run while ready: Run, and focus goes to Skip by a key', () => {
    for (const [key, code] of KEYED) {
      expectEffect(code, READY_FREE, on('run', true), READY_Q, effect(RAN, sent('skip', true), false, [`run:${key}`]), 'Run with nothing picked');
      expectEffect(code, readyPicked(3), on('run', true), READY_Q, effect(RAN, sent('skip', true), false, [`run:${key}`, 'runPicked']), 'Run with slot 3 picked unpicks it');
      expectEffect(code, ready(free('quicksort', Q, S), [T30], 'after'), on('run', false), AFTER_Q, effect(RAN, sent('skip', true), false, [`run:${key}`]), 'Run focused by a click, pressed by a key');
    }
  });
  it('on Skip while running: Skip', () => {
    for (const [key, code] of KEYED) {
      expectEffect(code, RUNNING, on('skip', true), RUNNING_Q, effect(SKIPPED, null, false, [`skip:${key}`]), 'Skip ends the try');
      expectEffect(code, running(free('quicksort', Q, S), [T30], false), on('skip', false), RUNNING_Q, effect(SKIPPED, null, false, [`skip:${key}`]), 'Skip before the run began');
    }
  });
  it('on the help summary: it opens or closes, in every part of the game', () => {
    for (const [, code] of KEYED) {
      for (const [run, stops] of [[READY_FREE, READY_Q], [readyPicked(0), READY_Q], [RUNNING, RUNNING_Q], [OVER, OVER_Q]]) {
        expectEffect(code, run, on('help', true), stops, effect(null, null, true, ['help']), `the summary in ${run.status}`);
      }
    }
  });
  it('anywhere else: nothing', () => {
    for (const [, code] of KEYED) {
      for (const stop of ['goBack', 'home', 'about', 'theme', 'drawing:0', 'toolbar', 'speed']) {
        expectEffect(code, readyPicked(0), on(stop, true), READY_Q, NONE, `${stop} is for 3a.7b`);
      }
      expectEffect(code, RUNNING, on('slider', true), RUNNING_Q, NONE, 'the slider is for 3a.7b');
      expectEffect(code, OVER, on('share', true), OVER_Q, NONE, 'Share is never pressed');
      for (const focus of [nowhere(null), nowhere('skip'), WRAPPED]) expectEffect(code, READY_FREE, focus, READY_Q, NONE, `nothing is focused: ${show(focus)}`);
      expectEffect(code, RUNNING, on('run', true), RUNNING_Q, NONE, 'Run is not there while running');
      expectEffect(code, READY_FREE, on('skip', true), READY_Q, NONE, 'Skip is not there while ready');
      expectEffect(code, RUNNING, on('slot:2', true), RUNNING_Q, NONE, 'the slots are disabled while running');
      expectEffect(code, OVER, on('slot:2', true), OVER_Q, NONE, 'the slots are disabled once over');
    }
  });
});

describe('keyEffectOf: Right and Left', () => {
  const dir = { right: [CODE.right, 1], left: [CODE.left, -1] };
  /** [reply, picked slot, way, the slot it lands in or null at an end, whether it passes a locked slot] */
  const CASES = [
    ['quicksort', 0, 'right', 2, true], ['quicksort', 0, 'left', null, false], ['quicksort', 2, 'right', 3, false],
    ['quicksort', 3, 'left', 2, false], ['quicksort', 3, 'right', 5, true], ['quicksort', 5, 'right', 7, true],
    ['quicksort', 7, 'right', null, false], ['quicksort', 7, 'left', 5, true],
    ['avl', 1, 'left', null, false], ['avl', 1, 'right', 2, false], ['avl', 4, 'right', 6, true], ['avl', 6, 'left', 4, true], ['avl', 7, 'right', null, false],
    ['upset', 2, 'left', null, false], ['upset', 10, 'right', 13, true], ['upset', 13, 'left', 10, true], ['upset', 13, 'right', null, false], ['upset', 4, 'right', 6, true],
    ['forced-order', 0, 'left', null, false], ['forced-order', 9, 'right', null, false], ['forced-order', 4, 'right', 5, false],
  ];
  it('on the picked slot: it moves, focus goes with it by a key; at an end only the word', () => {
    for (const [reply, slot, way, to, passes] of CASES) {
      const [code, direction] = dir[way];
      const run = ready(picked(reply, START_OF[reply], slot, S));
      const stops = FREE_OF[reply].map((i) => `slot:${i}`);
      const expected = to === null
        ? effect(null, null, false, [`edge:${way}`])
        : effect(moved(direction), sent(`slot:${to}`, true), false, [`move:${way}`, ...(passes ? ['moveOver'] : [])]);
      expectEffect(code, run, on(`slot:${slot}`, true), stops, expected, `${reply}: slot ${slot} picked, ${way}`);
    }
  });
  it('a slot picked by the mouse moves just the same', () => {
    expectEffect(CODE.right, readyPicked(3), on('slot:3', false), READY_Q, effect(moved(1), sent('slot:5', true), false, ['move:right', 'moveOver']), 'clicked, then Right');
  });
  it('on a slot that is not the picked one: only deadArrow', () => {
    for (const [code] of Object.values(dir)) {
      expectEffect(code, READY_FREE, on('slot:3', true), READY_Q, effect(null, null, false, ['deadArrow']), 'nothing is picked');
      expectEffect(code, readyPicked(0), on('slot:3', true), READY_Q, effect(null, null, false, ['deadArrow']), 'slot 0 is picked, not slot 3');
    }
  });
  it('elsewhere: nothing, a slot still picked', () => {
    for (const [code] of Object.values(dir)) {
      for (const focus of [on('run', true), on('help', true), on('toolbar', true), on('goBack', true), nowhere(null), WRAPPED]) {
        expectEffect(code, readyPicked(0), focus, READY_Q, NONE, `${show(focus)} is no slot`);
      }
      expectEffect(code, RUNNING, on('skip', true), RUNNING_Q, NONE, 'Skip is no slot');
    }
  });
});

describe('keyEffectOf: Escape', () => {
  it('on the picked slot or another slot: cleared, said which', () => {
    expectEffect(CODE.escape, readyPicked(3), on('slot:3', true), READY_Q, effect(CLEARED, null, false, ['clear:same']), 'slot 3 is picked and focused');
    expectEffect(CODE.escape, readyPicked(3), on('slot:7', true), READY_Q, effect(CLEARED, null, false, ['clear:other']), 'slot 3 is picked, slot 7 focused');
    expectEffect(CODE.escape, ready(picked('upset', START_OF.upset, 13), [T30], 'after'), on('slot:2', false), FREE_OF.upset.map((i) => `slot:${i}`), effect(CLEARED, null, false, ['clear:other']), 'upset: 13 picked, 2 focused');
  });
  it('on a slot with none picked: only deadEscape', () => {
    expectEffect(CODE.escape, READY_FREE, on('slot:3', true), READY_Q, effect(null, null, false, ['deadEscape']), 'nothing to clear');
  });
  it('elsewhere: only deadEscape, and a picked slot stays picked', () => {
    for (const focus of [on('run', true), on('help', true), on('theme', true), on('speed', false), nowhere(null), WRAPPED]) {
      expectEffect(CODE.escape, readyPicked(0), focus, READY_Q, effect(null, null, false, ['deadEscape']), `${show(focus)} is no slot`);
    }
    expectEffect(CODE.escape, RUNNING, on('skip', true), RUNNING_Q, effect(null, null, false, ['deadEscape']), 'Escape on Skip');
    expectEffect(CODE.escape, OVER, on('share', true), OVER_Q, effect(null, null, false, ['deadEscape']), 'Escape on Share');
  });
});

describe('a quicksort game by keys: Run, Skip, the third try and the wrap', () => {
  /** The page's stops for the watch, from its facts; quicksort shows one drawing. */
  const stopsFor = (run) => stopsOf(deepFreeze({
    game: run.status, free: FREE_OF.quicksort, drawings: 1,
    loaded: run.status !== 'ready' || run.stages === 'after',
  }));
  it('plays three tries by keys and leaves focus where the page does', () => {
    let run = deepFreeze(runTransition(runTransition(LOADING_RUN, { type: 'arrived' }), { type: 'shown', reply: 'quicksort' }));
    let focus = deepFreeze(focusTransition(F_AWAY, { type: 'arrived' }));
    const words = [];
    /** Presses a key: the effect goes to both watches, then the stops of the new state. */
    const press = (code) => {
      const stops = stopsFor(run);
      const got = keyEffectOf(code, run, focus, deepFreeze(stops));
      words.push(...got.words);
      if (got.run !== null) run = deepFreeze(runTransition(run, deepFreeze(got.run)));
      if (got.focus !== null) focus = deepFreeze(focusTransition(focus, deepFreeze(got.focus)));
      focus = deepFreeze(focusTransition(focus, deepFreeze({ type: 'stops', stops: stopsFor(run) })));
      return got;
    };
    const tabTo = (stop, most = 30) => {
      for (let k = 0; k < most && !(focus.status === 'on' && focus.stop === stop); k += 1) press(CODE.tab);
      assert.deepEqual(focus, on(stop, true), `Tab reaches ${stop} by a key; got ${show(focus)}`);
    };
    const seenOrder = [];
    for (let k = 0; k < 14; k += 1) { press(CODE.tab); seenOrder.push(focus.stop); }
    assert.deepEqual(shape(seenOrder), shape(READY_Q), `Tab from an arrival visits quicksort's stops in order; got ${show(seenOrder)}`);
    tabTo('slot:0');
    press(CODE.enter);
    press(CODE.right);
    assert.deepEqual(run.board, picked('quicksort', [6, 1, 8, 3, 2, 7, 4, 5], 2, said(8, 6)), `Enter then Right carries 8 over locked slot 1; got ${show(run.board)}`);
    assert.deepEqual(focus, on('slot:2', true), `focus went with 8; got ${show(focus)}`);
    press(CODE.escape);
    assert.equal(run.board.status, 'free', 'Escape on the picked slot unpicks it');
    for (let tryNumber = 1; tryNumber <= 3; tryNumber += 1) {
      tabTo('run');
      press(tryNumber === 2 ? CODE.space : CODE.enter);
      assert.equal(run.status, 'running', `try ${tryNumber}: Run runs`);
      assert.deepEqual(focus, on('skip', true), `try ${tryNumber}: Run sends focus to Skip; got ${show(focus)}`);
      press(CODE.tab);
      assert.deepEqual(focus, on('help', true), `try ${tryNumber}: the summary is after Skip; got ${show(focus)}`);
      press(CODE.tab);
      assert.deepEqual(focus, WRAPPED, `try ${tryNumber}: past the last stop; got ${show(focus)}`);
      tabTo('skip');
      press(CODE.enter);
      assert.equal(run.tries.length, tryNumber, `try ${tryNumber} ended by Skip`);
      const back = tryNumber === 3 ? 'share' : 'run';
      assert.deepEqual(focus, on(back, true), `try ${tryNumber}: Skip is gone and the focus is on ${back} by a key (B57); got ${show(focus)}`);
      press(CODE.tab);
      assert.deepEqual(focus, on('help', true), `try ${tryNumber}: the next Tab goes from ${back} to the summary; got ${show(focus)}`);
    }
    assert.equal(run.status, 'over', 'three tries end the game');
    assert.deepEqual(run.tries, [{ kind: 'solved', score: 31, goal: false }, { kind: 'solved', score: 31, goal: false }, { kind: 'solved', score: 31, goal: false }], 'each try runs [6, 1, 8, 3, 2, 7, 4, 5]: 31 comparisons');
    press(CODE.tab);
    assert.deepEqual(focus, WRAPPED, `once over, Share, the summary, then past the last stop; got ${show(focus)}`);
    assert.deepEqual(focusTransition(focus, deepFreeze({ type: 'seen', stop: 'goBack' })), on('goBack', true), 'the page may show Go back at once');
    press(CODE.tab);
    assert.deepEqual(focus, on('goBack', true), `the Tab after goes to Go back; got ${show(focus)}`);
    for (const word of ['tab:ready', 'tab:running', 'tab:over', 'pick:enter', 'move:right', 'moveOver', 'clear:same', 'run:enter', 'run:space', 'skip:enter']) {
      assert.ok(words.includes(word), `the game said ${word}; got ${show([...new Set(words)])}`);
    }
  });
});
