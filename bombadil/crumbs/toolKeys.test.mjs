// toolKeys.ts (3a.7b): what a key does on the playback toolbar, the slider
// and the Speed menu. Null when the focus is on none of the three, and for Tab
// there (but with the Speed list open: Tab closes it). On the toolbar the
// arrows, Home and End move the stop, Enter and Space press the button (dead
// with no run), Escape hides the name. On the slider the eight slide keys
// slide it from the value shown: exactly while still, open above by the drift
// while it plays. On Speed the keys open, light, type, choose and close as the
// client does. Every wanted effect, range and path is written out by hand from
// the contract; the order of words is not pinned, nor float noise below 1e-6.
// The last part walks the three stops by keys through toolFocus.ts and
// speedKeys.ts. Inputs are frozen.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze, show } from './crumbsTestKit.mjs';
import { F_AWAY, WRAPPED, nowhere, on } from './keyTestKit.mjs';
import { IDLE, complete, landing, paused, place, playing } from './playbackTestKit.mjs';
import {
  BUTTON_ORDER, CHOSE, DROPPED, K, LETTER, MOVES, PRESSED, atOf, closed, deadSlide, deadSpeed, deadTool, digitCode, effect, expectSettled,
  inside, movedBy, movedWay, open, opened, slideTo, typed,
} from './toolKeyTestKit.mjs';

const { TOOL_KEYS, digitKey, driftOf, offGridRange, onTenth, middleWord, slideRange, toolKeyEffectOf, wordsByKey } = await import('./toolKeys.ts');
const { toolFocusTransition } = await import('./toolFocus.ts');
const { speedKeyTransition } = await import('./speedKeys.ts');

const expectEffect = (code, at, wanted, why) => expectSettled('toolKeyEffectOf', toolKeyEffectOf, [code, at], wanted, why);
const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
const EVERY_CODE = [...Object.values(K), ...DIGITS.map(digitCode), LETTER];
const ON_TOOLBAR = on('toolbar', true);
const ON_SLIDER = on('slider', true);
const ON_SPEED = on('speed', true);
const LANDING = landing('paused', { min: 4, max: 4 }, { min: 30, max: 100 }, true, 'Next step');
/** The playback watches a run can be in, by name. */
const RUNS = { paused: paused(3, 25, true), playing: playing(place(3, 25)), complete: complete(), landing: LANDING };
const ACTION = { start: { type: 'start' }, back: { type: 'back' }, play: { type: 'toggle' }, next: { type: 'next' }, end: { type: 'end' } };
const SLIDE_KEYS = ['left', 'right', 'up', 'down', 'pageUp', 'pageDown', 'home', 'end'];

describe('wordsByKey', () => {
  it('a typed digit and a dead key are also said by name, other words as they are', () => {
    const cases = [
      [['typed'], digitCode(4), false, ['typed', 'typed:4']], [['deadTool'], K.up, false, ['deadTool', 'deadTool:up']], [['deadSlide'], K.enter, false, ['deadSlide', 'deadSlide:enter']],
      [['deadSpeed'], K.pageUp, false, ['deadSpeed', 'deadSpeed:pageUp']], [['deadSpeed'], K.left, true, ['deadSpeed', 'deadList:left']],
      [['tool:right', 'toolWrap'], K.right, false, ['tool:right', 'toolWrap']], [['deadTool'], LETTER, false, ['deadTool']],
    ];
    for (const [words, code, listOpen, wanted] of cases) {
      const got = wordsByKey(effect(null, null, null, words), code, listOpen);
      assert.deepEqual(got, wanted, `the words ${show(words)} of key ${code} (list open: ${listOpen}) should be ${show(wanted)}; got ${show(got)}`);
    }
  });
});

describe('middleWord', () => {
  const paged = (key, slider, playing, drift) =>
    middleWord(toolKeyEffectOf(K[key], atOf(ON_SLIDER, { playback: playing ? RUNS.playing : RUNS.paused, slider, drift })), slider, playing);
  it('from the middle, and only when a key that did nothing could not land there too', () => {
    const cases = [
      ['pageDown', 50, false, 0, 'slide:pageDown:paused'], ['pageDown', 50, true, 4, 'slide:pageDown:playing'], ['pageUp', 50, true, 4, 'slide:pageUp:playing'], ['pageUp', 50, false, 0, 'slide:pageUp:paused'],
      // Paused where it had played on to, it would show 50 to 60.5: PageDown may land there as well.
      ['pageDown', 50, true, 10.5, null], ['pageDown', 50, true, 10, null], ['pageUp', 50, true, 10.5, null], ['pageUp', 84, true, 20, null],
      ['pageDown', 5, false, 0, null], ['pageDown', 100, false, 0, null], ['right', 50, false, 0, null], ['right', 50, true, 4, 'slide:right:playing'], ['right', 5, true, 1, null], ['home', 50, true, 1, null],
    ];
    // At a drift of ten the two ranges just touch, whatever the tenth (35.3 - 10 is less than 25.3 in floating point).
    for (let tenth = 150; tenth <= 790; tenth++) for (const key of ['pageUp', 'pageDown']) cases.push([key, tenth / 10, true, 10, null]);
    for (const [key, slider, playing, drift, wanted] of cases) {
      assert.equal(paged(key, slider, playing, drift), wanted, `${key} from ${slider}, ${playing ? `playing, drift ${drift}` : 'paused'}`);
    }
  });
});

describe('a slider that shows 0 or 100 but may lie just short of it (B58)', () => {
  const PAST = { 0: ['left', 'down', 'pageDown', 'home'], 100: ['right', 'up', 'pageUp', 'end'] };
  it('a key past that end goes the rest of the way, and is dead when the slider rests on it', () => {
    for (const slider of [0, 100]) {
      const playback = paused(slider === 0 ? 0 : 11, slider, false);
      for (const key of PAST[slider]) {
        expectEffect(K[key], atOf(ON_SLIDER, { playback, slider, between: true }), effect(null, null, slideTo(slider, slider), [`edge:${key}`]), `${key} at a shown ${slider}, maybe just short of it`);
        expectEffect(K[key], atOf(ON_SLIDER, { playback, slider, between: false }), deadSlide(), `${key} at ${slider} itself`);
      }
    }
  });
  it('any other key goes as from the value shown', () => {
    for (const key of SLIDE_KEYS) {
      const at = { playback: RUNS.paused, slider: 50 };
      const wanted = toolKeyEffectOf(K[key], atOf(ON_SLIDER, at));
      expectEffect(K[key], atOf(ON_SLIDER, { ...at, between: true }), wanted, `${key} at 50`);
    }
  });
  it('End while playing goes to the end, and is dead once the run is over', () => {
    expectEffect(K.end, atOf(ON_SLIDER, { playback: RUNS.playing, slider: 100, between: true }), effect(null, null, slideTo(100, 100), ['slide:end']), 'it still plays');
    expectEffect(K.end, atOf(ON_SLIDER, { playback: RUNS.complete, slider: 100 }), deadSlide(), 'the run is over');
  });
});

describe('between two tenths (B58)', () => {
  it('onTenth: slider keys, Back to the start and the end rest on a tenth; Next, Previous, Pause and playing do not', () => {
    const cases = [
      [false, { type: 'slide', to: { min: 5, max: 5 } }, 'landing', true], [false, ACTION.start, 'landing', true], [false, ACTION.end, 'landing', true],
      [true, ACTION.next, 'landing', false], [true, ACTION.back, 'paused', false], [true, ACTION.play, 'landing', false],
      [true, null, 'paused', true], [false, null, 'paused', false], [true, null, 'landing', true], [true, null, 'playing', false], [true, null, 'idle', false],
      [false, null, 'complete', true],
      // Previous back to the very start; a slide to 0 is step 0 too, but part way into it is not.
      [false, ACTION.back, { status: 'paused', place: { step: 0, of: 9, slider: 0 }, exact: true }, true],
      [false, null, { status: 'paused', place: { step: 0, of: 9, slider: 0.4 }, exact: false }, false], [false, ACTION.next, 'complete', true],
    ];
    for (const [was, action, status, wanted] of cases) {
      const watch = typeof status === 'string' ? { status, place: { step: 3, of: 9, slider: 30.1 }, exact: true } : status;
      assert.equal(onTenth(was, action, watch), wanted, `onTenth(${was}, ${show(action)}, ${show(watch)}) should be ${wanted}`);
    }
  });
  it('offGridRange: a tenth less on the way by an arrow, never by a page key, never further, never past 0 or 100', () => {
    const cases = [
      ['right', 1.2, 1.2, 1.1, 1.2], ['up', 50.1, 50.1, 50, 50.1], ['pageUp', 11.1, 11.1, 11.1, 11.1], ['left', 1, 1, 1, 1.1], ['down', 0, 0, 0, 0.1],
      ['pageDown', 40, 40, 40, 40], ['left', 99.9, 100, 99.9, 100], ['right', 30.1, 37.7, 30, 37.7], ['home', 0, 0, 0, 0], ['end', 100, 100, 100, 100],
    ];
    for (const [key, min, max, low, high] of cases) {
      const got = offGridRange(key, { min, max }, 50);
      assert.deepEqual(got, { min: low, max: high }, `offGridRange(${key}, ${min} to ${max}) should be ${low} to ${high}; got ${show(got)}`);
    }
    for (const [key, end] of [['down', 0], ['left', 0], ['up', 100], ['right', 100]]) {
      assert.deepEqual(offGridRange(key, { min: end, max: end }, end), { min: end, max: end }, `${key} at a shown ${end} may only go on to ${end}`);
    }
  });
});

describe('TOOL_KEYS, digitKey and driftOf', () => {
  it('the key codes Bombadil presses', () => {
    assert.deepEqual({ ...TOOL_KEYS }, K, `TOOL_KEYS should be ${show(K)}; got ${show(TOOL_KEYS)}`);
    for (const digit of DIGITS) assert.equal(digitKey(digit), 48 + digit, `digitKey(${digit}) should be ${48 + digit}; got ${digitKey(digit)}`);
  });
  it('6 of the slider a second per unit of speed', () => {
    for (const [speed, ms, wanted] of [[1, 1000, 6], [5, 1300, 39], [0.25, 300, 0.45], [2, 0, 0], [1, 1300, 7.8]]) {
      const got = driftOf(speed, ms);
      assert.ok(Math.abs(got - wanted) < 1e-9, `driftOf(${speed}, ${ms}) should be ${wanted}; got ${show(got)}`);
    }
  });
});

describe('slideRange', () => {
  const expectRange = (key, from, moving, drift, wanted, why) => expectSettled('slideRange', slideRange, [key, from, moving, drift], wanted, why);
  const R = (min, max = min) => ({ min, max });
  it('still: exactly the new value, clamped; null when it stays', () => {
    /** [from, { key: wanted, or null }] */
    const STILL = [
      [50, { left: R(49.9), right: R(50.1), up: R(50.1), down: R(49.9), pageUp: R(60), pageDown: R(40), home: R(0), end: R(100) }],
      [0, { left: null, down: null, pageDown: null, home: null, right: R(0.1), up: R(0.1), pageUp: R(10), end: R(100) }],
      [100, { right: null, up: null, pageUp: null, end: null, left: R(99.9), down: R(99.9), pageDown: R(90), home: R(0) }],
      [95, { pageUp: R(100), pageDown: R(85), right: R(95.1) }],
      [5, { pageDown: R(0), pageUp: R(15), down: R(4.9) }],
      [99.9, { right: R(100), up: R(100), left: R(99.8) }],
      [0.1, { left: R(0), down: R(0), right: R(0.2) }],
      [12.34, { right: R(12.4), left: R(12.2), pageUp: R(22.3) }],
    ];
    for (const [from, keys] of STILL) for (const [key, wanted] of Object.entries(keys)) expectRange(key, from, false, 7, wanted, `${key} from ${from}, paused: the drift does not count`);
  });
  it('moving: from the new value up to it plus the drift, clamped; Home and End exact; never null', () => {
    const MOVING = [
      [50, 3, { left: R(49.9, 52.9), right: R(50.1, 53.1), up: R(50.1, 53.1), down: R(49.9, 52.9), pageUp: R(60, 63), pageDown: R(40, 43), home: R(0), end: R(100) }],
      [20, 1.5, { left: R(19.9, 21.4), right: R(20.1, 21.6), pageUp: R(30, 31.5), pageDown: R(10, 11.5), home: R(0), end: R(100) }],
      [98, 5, { right: R(98.1, 100), pageUp: R(100), left: R(97.9, 99.9), pageDown: R(88, 90), end: R(100) }],
      [100, 4, { right: R(100), up: R(100), pageUp: R(100), end: R(100), home: R(0) }],
      [0, 0, { left: R(0), down: R(0), pageDown: R(0), home: R(0), right: R(0.1) }],
      [40, 0, { right: R(40.1), left: R(39.9) }],
    ];
    for (const [from, drift, keys] of MOVING) for (const [key, wanted] of Object.entries(keys)) expectRange(key, from, true, drift, wanted, `${key} from ${from} while it plays, drift ${drift}`);
  });
});

describe('toolKeyEffectOf: keys that are not this module’s', () => {
  it('any key with the focus on none of the three', () => {
    const ELSEWHERE = [F_AWAY, nowhere(null), nowhere('toolbar'), nowhere('speed'), WRAPPED, on('run', true), on('skip', true), on('share', true), on('help', true), on('slot:2', true), on('goBack', true), on('drawing:0', true)];
    for (const focus of ELSEWHERE) {
      for (const code of EVERY_CODE) expectEffect(code, atOf(focus, { playback: RUNS.playing, slider: 25, drift: 3 }), null, `the focus is ${show(focus)}`);
    }
  });
  it('Tab on the toolbar, on the slider and on Speed with its list closed', () => {
    for (const playback of [IDLE, RUNS.paused, RUNS.playing]) {
      expectEffect(K.tab, atOf(ON_TOOLBAR, { playback }), null, 'keyEvents.ts tabs from the toolbar');
      expectEffect(K.tab, atOf(ON_SLIDER, { playback, slider: 25 }), null, 'keyEvents.ts tabs from the slider');
      expectEffect(K.tab, atOf(ON_SPEED, { playback, speed: closed('2×') }), null, 'keyEvents.ts tabs from the closed menu');
    }
  });
});

describe('toolKeyEffectOf: the toolbar', () => {
  it('Left, Right, Home and End from every button: moved, round the ends; staying is toolStay', () => {
    for (const from of BUTTON_ORDER) {
      for (const named of from === 'play' ? [false] : [true, false]) {
        for (const way of ['left', 'right', 'home', 'end']) {
          const to = MOVES[from][way];
          const wrap = (from === 'start' && way === 'left') || (from === 'end' && way === 'right');
          const wanted = to === from ? effect(null, null, null, ['toolStay']) : effect(movedWay(way), null, null, [`tool:${way}`, ...(wrap ? ['toolWrap'] : [])]);
          for (const playback of [IDLE, RUNS.playing]) expectEffect(K[way], atOf(ON_TOOLBAR, { tools: inside(from, named), playback }), wanted, `${way} on ${from}, ${playback.status}`);
        }
      }
    }
  });
  it('Enter and Space press the button with a run on the stages; dead with none, the name hidden all the same', () => {
    for (const key of ['enter', 'space']) {
      for (const button of BUTTON_ORDER) {
        const tools = inside(button, button !== 'play');
        for (const [name, playback] of Object.entries(RUNS)) {
          expectEffect(K[key], atOf(ON_TOOLBAR, { tools, playback, slider: 25 }), effect(PRESSED, null, ACTION[button], [`press:${key}`]), `${key} on ${button}, ${name}`);
        }
        expectEffect(K[key], atOf(ON_TOOLBAR, { tools, playback: IDLE }), deadTool(), `${key} on ${button} with no run`);
      }
    }
  });
  it('Escape hides the name when it shows, else is dead; with or without a run', () => {
    for (const button of BUTTON_ORDER) {
      for (const playback of [IDLE, RUNS.playing, RUNS.complete]) {
        if (button !== 'play') expectEffect(K.escape, atOf(ON_TOOLBAR, { tools: inside(button, true), playback }), effect(PRESSED, null, null, ['hideName']), `Escape on ${button}, its name shown`);
        expectEffect(K.escape, atOf(ON_TOOLBAR, { tools: inside(button, false), playback }), effect(PRESSED, null, null, ['deadEscape']), `Escape on ${button}, no name shown`);
      }
    }
  });
  it('any other key is deadTool', () => {
    for (const code of [K.up, K.down, K.pageUp, K.pageDown, ...DIGITS.map(digitCode), LETTER]) {
      for (const playback of [IDLE, RUNS.paused, RUNS.playing]) expectEffect(code, atOf(ON_TOOLBAR, { tools: inside('next', true), playback }), deadTool(), `key ${code} moves nothing on the toolbar`);
    }
  });
});

describe('toolKeyEffectOf: the slider', () => {
  /** [the playback watch, the slider shown, drift, key, the range, or null for deadSlide] */
  const CASES = [
    ...SLIDE_KEYS.map((key) => [RUNS.paused, 50, 3, key, { left: [49.9, 49.9], right: [50.1, 50.1], up: [50.1, 50.1], down: [49.9, 49.9], pageUp: [60, 60], pageDown: [40, 40], home: [0, 0], end: [100, 100] }[key]]),
    ...SLIDE_KEYS.map((key) => [RUNS.playing, 50, 3, key, { left: [49.9, 52.9], right: [50.1, 53.1], up: [50.1, 53.1], down: [49.9, 52.9], pageUp: [60, 63], pageDown: [40, 43], home: [0, 0], end: [100, 100] }[key]]),
    ...SLIDE_KEYS.map((key) => [LANDING, 20, 1.5, key, { left: [19.9, 21.4], right: [20.1, 21.6], up: [20.1, 21.6], down: [19.9, 21.4], pageUp: [30, 31.5], pageDown: [10, 11.5], home: [0, 0], end: [100, 100] }[key]]),
    ...SLIDE_KEYS.map((key) => [RUNS.complete, 100, 3, key, { left: [99.9, 99.9], down: [99.9, 99.9], pageDown: [90, 90], home: [0, 0] }[key] ?? null]),
    ...SLIDE_KEYS.map((key) => [paused(0, 0, true), 0, 3, key, { right: [0.1, 0.1], up: [0.1, 0.1], pageUp: [10, 10], end: [100, 100] }[key] ?? null]),
  ];
  it('the eight slide keys, still or moving, and dead where the value would stay', () => {
    for (const [playback, slider, drift, key, range] of CASES) {
      const wanted = range === null ? deadSlide() : effect(null, null, slideTo(range[0], range[1]), [`slide:${key}`]);
      expectEffect(K[key], atOf(ON_SLIDER, { playback, slider, drift }), wanted, `${key} on the slider at ${slider}, ${playback.status}, drift ${drift}`);
    }
  });
  it('no slider shown, or no run: every key is deadSlide', () => {
    for (const key of SLIDE_KEYS) {
      expectEffect(K[key], atOf(ON_SLIDER, { playback: RUNS.paused, slider: null }), deadSlide(), `${key} with no slider seen`);
      expectEffect(K[key], atOf(ON_SLIDER, { playback: IDLE, slider: 50 }), deadSlide(), `${key} with the playback watch idle`);
    }
  });
  it('any other key is deadSlide', () => {
    for (const code of [K.enter, K.space, K.escape, ...DIGITS.map(digitCode), LETTER]) {
      for (const [name, playback] of Object.entries(RUNS)) expectEffect(code, atOf(ON_SLIDER, { playback, slider: 50, drift: 3 }), deadSlide(), `key ${code} on the slider, ${name}`);
    }
  });
});

describe('toolKeyEffectOf: Speed', () => {
  const speedAt = (speed, playback = IDLE) => atOf(ON_SPEED, { speed, playback, slider: playback === IDLE ? null : 25 });
  it('closed: Enter, Space, Up, Down open at the speed chosen, Home at the first, End at the last', () => {
    const OPENS = [['enter', 'chosen'], ['space', 'chosen'], ['up', 'chosen'], ['down', 'chosen'], ['home', 'first'], ['end', 'last']];
    for (const [key, where] of OPENS) {
      for (const playback of [IDLE, RUNS.playing]) expectEffect(K[key], speedAt(closed('2×'), playback), effect(null, opened(where), null, [`open:${key}`]), `${key} on the closed menu`);
    }
  });
  it('closed: a digit types when it chooses another speed, else is dead', () => {
    /** [speed chosen, digit, whether it chooses another] */
    const DIGIT_CASES = [
      ...DIGITS.map((digit) => ['1×', digit, digit <= 5]),
      ['2×', 2, false], ['5×', 5, false], ['4×', 4, false], ['1.75×', 1, true], ['0.75×', 0, true], ['2×', 1, true],
    ];
    for (const [speed, digit, chooses] of DIGIT_CASES) {
      const wanted = chooses ? effect(null, typed(digit), null, ['typed']) : deadSpeed();
      expectEffect(digitCode(digit), speedAt(closed(speed)), wanted, `${digit} on the closed menu at ${speed}`);
    }
  });
  it('closed: Left, Right, PageUp, PageDown, Escape and any other key are dead', () => {
    for (const code of [K.left, K.right, K.pageUp, K.pageDown, K.escape, LETTER]) expectEffect(code, speedAt(closed('1×'), RUNS.paused), deadSpeed(), `key ${code} on the closed menu`);
  });
  it('open: Up, Down, PageUp, PageDown, Home, End light; litWrap when Up or Down went round', () => {
    const BY = { up: 'up', down: 'down', pageUp: 'pageUp', pageDown: 'pageDown', home: 'first', end: 'last' };
    /** [lit, key, wraps] */
    const LIGHTS = [
      ...Object.keys(BY).map((key) => ['1×', key, false]),
      ...Object.keys(BY).map((key) => ['0.25×', key, key === 'up']),
      ...Object.keys(BY).map((key) => ['5×', key, key === 'down']),
    ];
    for (const [lit, key, wraps] of LIGHTS) {
      expectEffect(K[key], speedAt(open('1×', lit)), effect(null, movedBy(BY[key]), null, [`lit:${key}`, ...(wraps ? ['litWrap'] : [])]), `${key} with ${lit} lit`);
    }
  });
  it('open: a digit lights the next speed that starts with it, else is dead', () => {
    const DIGIT_CASES = [['1×', 1, true], ['1×', 0, true], ['1.75×', 1, true], ['5×', 0, true], ['1×', 9, false], ['2×', 2, false], ['3×', 3, false], ['1×', 6, false]];
    for (const [lit, digit, lights] of DIGIT_CASES) {
      const wanted = lights ? effect(null, typed(digit), null, ['lit:typed']) : deadSpeed();
      expectEffect(digitCode(digit), speedAt(open('2×', lit)), wanted, `${digit} in the open list with ${lit} lit`);
    }
  });
  it('open: Enter and Space choose (newSpeed when the lit one is another), Escape and Tab close', () => {
    for (const key of ['enter', 'space']) {
      expectEffect(K[key], speedAt(open('1×', '1×')), effect(null, CHOSE, null, [`close:${key}`]), `${key} on the lit speed already chosen`);
      expectEffect(K[key], speedAt(open('1×', '2×')), effect(null, CHOSE, null, [`close:${key}`, 'newSpeed']), `${key} on 2× lit, 1× chosen`);
    }
    for (const key of ['escape', 'tab']) {
      for (const lit of ['1×', '2×']) expectEffect(K[key], speedAt(open('1×', lit), RUNS.playing), effect(null, DROPPED, null, [`close:${key}`]), `${key} with ${lit} lit keeps 1×`);
    }
  });
  it('open: Left, Right and any other key are dead', () => {
    for (const code of [K.left, K.right, LETTER]) expectEffect(code, speedAt(open('1×', '3×')), deadSpeed(), `key ${code} in the open list`);
  });
});

describe('toolKeyEffectOf: the measured walks by keys', () => {
  /** Presses `code` in `at` and checks its words and playback; gives `at` after the tools and speed events. */
  function press(at, code, words, playback, why) {
    const got = toolKeyEffectOf(code, deepFreeze(structuredClone(at)));
    assert.ok(got !== null, `key ${code} in ${show(at)} should have an effect because ${why}; got null`);
    assert.deepEqual([...got.words].sort(), [...words].sort(), `key ${code} in ${show(at)}: the words should be ${show(words)} because ${why}; got ${show(got.words)}`);
    assert.deepEqual(got.playback, playback, `key ${code} in ${show(at)}: playback should be ${show(playback)} because ${why}; got ${show(got.playback)}`);
    const tools = got.tools === null ? at.tools : toolFocusTransition(deepFreeze(at.tools), deepFreeze(got.tools));
    const speed = got.speed === null ? at.speed : speedKeyTransition(deepFreeze(at.speed), deepFreeze(got.speed));
    return { ...at, tools, speed };
  }
  const expectAt = (at, part, wanted, why) => assert.deepEqual(at[part], wanted, `after ${why} the ${part} watch should be ${show(wanted)}; got ${show(at[part])}`);
  it('the toolbar, paused: round the ends, press, hide the name, press again', () => {
    let at = atOf(ON_TOOLBAR, { tools: inside('start', true), playback: RUNS.paused, slider: 25 });
    at = press(at, K.right, ['tool:right'], null, 'Right to back');
    at = press(at, K.right, ['tool:right'], null, 'Right to Play');
    expectAt(at, 'tools', inside('play', false), 'two Rights');
    at = press(at, K.enter, ['press:enter'], ACTION.play, 'Enter on Play toggles');
    at = press(at, K.escape, ['deadEscape'], null, 'Play has no name to hide');
    at = press(at, K.left, ['tool:left'], null, 'Left to back');
    at = press(at, K.escape, ['hideName'], null, 'Escape hides Previous step');
    expectAt(at, 'tools', inside('back', false), 'Escape');
    at = press(at, K.escape, ['deadEscape'], null, 'nothing left to hide');
    at = press(at, K.home, ['tool:home'], null, 'Home to start');
    at = press(at, K.home, ['toolStay'], null, 'Home on start');
    at = press(at, K.left, ['tool:left', 'toolWrap'], null, 'Left round to end');
    at = press(at, K.end, ['toolStay'], null, 'End on end');
    at = press(at, K.space, ['press:space'], ACTION.end, 'Space skips to the end');
    at = press(at, K.space, ['press:space'], ACTION.end, 'the focus stays: pressed again at once');
    at = press(at, K.up, ['deadTool'], null, 'Up does nothing');
    at = press(at, K.right, ['tool:right', 'toolWrap'], null, 'Right round to start');
    expectAt(at, 'tools', inside('start', true), 'the walk');
  });
  it('the toolbar with no run: moves work, presses are dead and leave the name shown, Escape hides it', () => {
    let at = atOf(ON_TOOLBAR, { tools: inside('start', true) });
    at = press(at, K.end, ['tool:end'], null, 'End to Skip to the end');
    at = press(at, K.enter, ['deadTool'], null, 'Enter with no run');
    expectAt(at, 'tools', inside('end', true), 'Enter with no run');
    at = press(at, K.escape, ['hideName'], null, 'Escape hides it with no run too');
    expectAt(at, 'tools', inside('end', false), 'Escape with no run');
  });
  it('the slider: to the end and back, paused and playing', () => {
    expectEffect(K.pageUp, atOf(ON_SLIDER, { playback: paused(11, 98.5, false), slider: 98.5 }), effect(null, null, slideTo(100, 100), ['slide:pageUp']), 'PageUp near the end reaches it');
    expectEffect(K.up, atOf(ON_SLIDER, { playback: complete(), slider: 100 }), deadSlide(), 'at 100 Up stays');
    expectEffect(K.pageDown, atOf(ON_SLIDER, { playback: complete(), slider: 100 }), effect(null, null, slideTo(90, 90), ['slide:pageDown']), 'PageDown from the end');
    expectEffect(K.home, atOf(ON_SLIDER, { playback: paused(9, 90, false), slider: 90 }), effect(null, null, slideTo(0, 0), ['slide:home']), 'Home to the start');
    expectEffect(K.down, atOf(ON_SLIDER, { playback: paused(0, 0, true), slider: 0 }), deadSlide(), 'Down at 0 stays');
    const drift = driftOf(1, 1300);
    expectEffect(K.left, atOf(ON_SLIDER, { playback: playing(place(4, 40)), slider: 40, drift }), effect(null, null, slideTo(39.9, 47.7), ['slide:left']), 'Left while playing at 1×, 1.3s since the state before');
  });
  it('Speed: open, light round the ends, type, choose, close', () => {
    let at = atOf(ON_SPEED, { speed: closed('1×'), playback: RUNS.paused, slider: 25 });
    at = press(at, K.down, ['open:down'], null, 'Down opens at 1×');
    at = press(at, K.end, ['lit:end'], null, 'End lights 5×');
    at = press(at, K.down, ['lit:down', 'litWrap'], null, 'Down goes round to 0.25×');
    expectAt(at, 'speed', open('1×', '0.25×'), 'Down round the end');
    at = press(at, K.pageDown, ['lit:pageDown'], null, 'PageDown to the last');
    at = press(at, K.pageDown, ['lit:pageDown'], null, 'PageDown on the last still has its word');
    at = press(at, digitCode(1), ['lit:typed'], null, '1 lights 1×');
    at = press(at, digitCode(1), ['lit:typed'], null, '1 lights 1.25×');
    at = press(at, K.enter, ['close:enter', 'newSpeed'], null, 'Enter chooses 1.25×');
    expectAt(at, 'speed', closed('1.25×'), 'Enter');
    at = press(at, digitCode(1), ['typed'], null, '1 chooses 1.5× without opening');
    at = press(at, K.left, ['deadSpeed'], null, 'Left on the closed menu');
    at = press(at, K.home, ['open:home'], null, 'Home opens at the first');
    at = press(at, K.up, ['lit:up', 'litWrap'], null, 'Up goes round to 5×');
    at = press(at, K.escape, ['close:escape'], null, 'Escape keeps 1.5×');
    at = press(at, K.space, ['open:space'], null, 'Space opens at 1.5×');
    at = press(at, digitCode(9), ['deadSpeed'], null, 'no speed starts with 9');
    at = press(at, K.tab, ['close:tab'], null, 'Tab closes the list');
    expectAt(at, 'speed', closed('1.5×'), 'the walk');
    expectEffect(K.tab, at, null, 'Tab on the closed menu is keyEvents.ts’s');
  });
});
