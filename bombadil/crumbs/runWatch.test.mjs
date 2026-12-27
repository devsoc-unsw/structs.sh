// runWatch.ts: today's crumb as the player swaps, runs and skips (3a.3). The
// watch is away, loading, ready (swapping; the stages show the arrangement,
// 'before', or the last run, 'after'), running (begun once a step caption
// before the last one was seen) or over (three tries). A try ends on Skip or on
// the last step caption of a begun run, and adds what the arrangement comes to.
// Expected states are written out by hand, with tries from the e2e fixtures and
// the evaluator's numbers, or come from a small model below whose tries use the
// separate reference in crumbsScoreKit.mjs, never the code under test. Every
// input is deep-frozen, so a function that mutates one throws.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ARRAY_NAMES, LOCKED_OF, NOT_ARRAY_NAMES, START_OF, deepFreeze, expectCall, expectSame, seededRandom, show,
} from './crumbsTestKit.mjs';
import { scoredByHand } from './crumbsScoreKit.mjs';

const { AWAY, MOST_TRIES, runTransition } = await import('./runWatch.ts');

// States, events and tries -------------------------------------------------------
const AWAY_STATE = { status: 'away' };
const LOADING = { status: 'loading' };
const free = (reply, values, announced = '') => ({ status: 'free', reply, values, announced });
const picked = (reply, values, slot, announced = '') => ({ status: 'picked', reply, values, announced, slot });
const ready = (board, tries, stages) => ({ status: 'ready', board, tries, stages });
const running = (board, tries, begun) => ({ status: 'running', board, tries, begun });
const over = (board, tries) => ({ status: 'over', board, tries });
const LEFT = { type: 'left' };
const ARRIVED = { type: 'arrived' };
const RAN = { type: 'ran' };
const SKIPPED = { type: 'skipped' };
const shown = (reply) => ({ type: 'shown', reply });
const clicked = (value) => ({ type: 'clicked', value });
const stepped = (step, of) => ({ type: 'stepped', step, of });
const solved = (score, goal) => ({ kind: 'solved', score, goal });
const missed = (reason) => ({ kind: 'missed', reason });

const next = (state, event, expected, why) => expectCall('runTransition', runTransition, [state, event], expected, why);
const same = (state, event, why) => expectSame('runTransition', runTransition, [state, event], why);
/** runTransition on frozen inputs, for walking through a game. */
const step = (state, event) => runTransition(deepFreeze(state), deepFreeze(event));
const throwsOn = (state, event, why) =>
  assert.throws(() => runTransition(deepFreeze(state), deepFreeze(event)), Error, `runTransition(${show(state)}, ${show(event)}) should throw: ${why}`);

const plain = (reply) => reply.replace(/^slow-/, '');
const NAMES = [...ARRAY_NAMES, ...ARRAY_NAMES.map((name) => `slow-${name}`)];
const swapped = (values, i, j) => values.map((v, k) => (k === i ? values[j] : k === j ? values[i] : v));
const said = (a, b) => `Swapped ${a} and ${b}`;
const Q = START_OF.quicksort; // [8, 1, 6, 3, 2, 7, 4, 5], slots 1, 4 and 6 (values 1, 2, 4) locked: 30 comparisons
const T30 = solved(30, false);
const T34 = solved(34, true);
const T36 = solved(36, true);

describe('AWAY and MOST_TRIES', () => {
  it('AWAY is away and nothing else', () => assert.deepEqual(AWAY, AWAY_STATE, 'the watch starts off /crumbs'));
  it('MOST_TRIES is 3', () => assert.equal(MOST_TRIES, 3, 'a game has three tries'));
});

describe('runTransition: every event in every state', () => {
  const s = said(3, 7);
  const STATES = {
    away: AWAY_STATE,
    loading: LOADING,
    readyFree: ready(free('quicksort', Q, s), [], 'before'),
    readyPicked: ready(picked('quicksort', Q, 0, s), [], 'before'),
    afterFree: ready(free('quicksort', Q, s), [T30], 'after'),
    afterPicked: ready(picked('quicksort', Q, 0, s), [T30], 'after'),
    runningNew: running(free('quicksort', Q, s), [T30], false),
    runningBegun: running(free('quicksort', Q, s), [T30], true),
    runningThird: running(free('quicksort', Q, s), [T34, T36], true),
    over: over(free('quicksort', Q, s), [T30, T34, T36]),
  };
  const EVENTS = {
    left: LEFT, arrived: ARRIVED, shown: shown('bubble'),
    clickedSix: clicked(6), clickedEight: clicked(8), clickedLocked: clicked(1),
    ran: RAN, skipped: SKIPPED, steppedMid: stepped(3, 58), steppedLast: stepped(58, 58), steppedPast: stepped(59, 58),
  };
  const moved = free('quicksort', swapped(Q, 0, 2), said(8, 6));
  const ended = ready(free('quicksort', Q, s), [T30, T30], 'after');
  const third = over(free('quicksort', Q, s), [T34, T36, T30]);
  const TABLE = {
    away: { arrived: LOADING },
    loading: { left: AWAY_STATE, shown: ready(free('bubble', START_OF.bubble), [], 'before') },
    readyFree: {
      clickedSix: ready(picked('quicksort', Q, 2, s), [], 'before'),
      clickedEight: ready(picked('quicksort', Q, 0, s), [], 'before'),
      ran: running(free('quicksort', Q, s), [], false),
    },
    readyPicked: {
      clickedSix: ready(moved, [], 'before'),
      clickedEight: ready(free('quicksort', Q, s), [], 'before'),
      ran: running(free('quicksort', Q, s), [], false),
    },
    afterFree: {
      clickedSix: ready(picked('quicksort', Q, 2, s), [T30], 'after'),
      clickedEight: ready(picked('quicksort', Q, 0, s), [T30], 'after'),
      ran: running(free('quicksort', Q, s), [T30], false),
    },
    afterPicked: {
      clickedSix: ready(moved, [T30], 'before'),
      clickedEight: ready(free('quicksort', Q, s), [T30], 'after'),
      ran: running(free('quicksort', Q, s), [T30], false),
    },
    runningNew: { skipped: ended, steppedMid: running(free('quicksort', Q, s), [T30], true) },
    runningBegun: { skipped: ended, steppedLast: ended, steppedPast: ended },
    runningThird: { skipped: third, steppedLast: third, steppedPast: third },
    over: {},
  };
  for (const [name, state] of Object.entries(STATES)) {
    if (!['away', 'loading'].includes(name)) Object.assign(TABLE[name], { left: AWAY_STATE, arrived: LOADING });
    it(`in ${name}`, () => {
      for (const [eventName, event] of Object.entries(EVENTS)) {
        const expected = TABLE[name][eventName];
        if (expected === undefined) same(state, event, `${eventName} changes nothing in ${name}`);
        else next(state, event, expected, `${eventName} in ${name} is in the contract`);
      }
    });
  }
});

describe('runTransition: arriving, showing and clicking', () => {
  it('shown gives each array reply its own values, no tries and the stages before, slow- names too', () => {
    for (const name of NAMES) next(LOADING, shown(name), ready(free(name, START_OF[plain(name)]), [], 'before'), `${name}'s crumb starts from its own arrangement`);
  });
  it('shown throws for a reply that serves no array crumb', () => {
    for (const name of NOT_ARRAY_NAMES) throwsOn(LOADING, shown(name), `${show(name)} serves no array crumb`);
  });
  it('a click on a locked slot changes nothing in ready, before or after', () => {
    for (const name of ARRAY_NAMES) {
      const values = START_OF[name];
      const freeSlot = values.findIndex((_, i) => !LOCKED_OF[name].includes(i));
      for (const slot of LOCKED_OF[name]) {
        for (const stages of ['before', 'after']) {
          same(ready(free(name, values), [T30], stages), clicked(values[slot]), `${name}: slot ${slot} is locked`);
          same(ready(picked(name, values, freeSlot), [T30], stages), clicked(values[slot]), `${name}: slot ${slot} is locked, so slot ${freeSlot} stays picked`);
        }
      }
    }
  });
  it('a click on a value no slot holds throws in ready, but changes nothing while running or over', () => {
    for (const value of [0, 9, -1, 1.5, 80]) {
      throwsOn(ready(free('quicksort', Q), [], 'before'), clicked(value), `no slot holds ${value}`);
      throwsOn(ready(picked('quicksort', Q, 0), [T30], 'after'), clicked(value), `no slot holds ${value}, even with a slot picked`);
      same(running(free('quicksort', Q), [], true), clicked(value), 'the slots are frozen while running');
      same(over(free('quicksort', Q), [T30, T30, T30]), clicked(value), 'the slots are frozen once over');
    }
  });
  it('every free slot is frozen while running or over', () => {
    for (const name of ARRAY_NAMES) {
      for (const value of START_OF[name]) {
        same(running(free(name, START_OF[name], said(1, 2)), [], false), clicked(value), `${name}: ${value} is frozen while running`);
        same(over(free(name, START_OF[name]), [T30, T34, T36]), clicked(value), `${name}: ${value} is frozen once over`);
      }
    }
  });
});

describe('runTransition: running and ending a try', () => {
  it('Run with a slot picked unpicks it and keeps the values and the live line', () => {
    for (const name of ARRAY_NAMES) {
      const values = START_OF[name];
      const slot = values.findIndex((_, i) => !LOCKED_OF[name].includes(i));
      next(ready(picked(name, values, slot, said(5, 6)), [], 'before'), RAN, running(free(name, values, said(5, 6)), [], false), `${name}: Run unpicks slot ${slot}`);
    }
  });
  it('a last-step caption before the run has begun is stale and changes nothing', () => {
    const start = running(free('quicksort', Q), [T30], false);
    for (const [at, of] of [[58, 58], [59, 58], [0, 0], [7, 7]]) same(start, stepped(at, of), `Step ${at} of ${of} may be the last run's caption`);
    const begun = next(start, stepped(0, 58), running(free('quicksort', Q), [T30], true), 'Step 0 of 58 is before the last step, so this run has begun');
    same(begun, stepped(12, 58), 'already begun');
    next(begun, stepped(58, 58), ready(free('quicksort', Q), [T30, T30], 'after'), 'the last caption of a begun run ends it');
  });
  it('Skip and the last caption in the same state end the try once', () => {
    const begun = running(free('bubble', START_OF.bubble), [], true);
    const miss = missed('Took 5 passes — needed 4');
    const afterSkip = step(begun, SKIPPED);
    assert.deepEqual(afterSkip, ready(free('bubble', START_OF.bubble), [miss], 'after'), 'Skip ends the try');
    same(afterSkip, stepped(48, 48), 'the run has already ended, so its last caption adds nothing');
    const afterLast = step(begun, stepped(48, 48));
    assert.deepEqual(afterLast, ready(free('bubble', START_OF.bubble), [miss], 'after'), 'the last caption ends the try');
    same(afterLast, SKIPPED, 'the run has already ended, so a late Skip adds nothing');
  });
  it('a swap after a try puts the stages back to before and keeps the tries; picking and unpicking do not', () => {
    const after = ready(free('quicksort', Q, said(6, 8)), [T30], 'after');
    const pickedOne = next(after, clicked(8), ready(picked('quicksort', Q, 0, said(6, 8)), [T30], 'after'), 'picking changes nothing on the stages');
    next(pickedOne, clicked(8), after, 'unpicking changes nothing on the stages');
    const moved = next(pickedOne, clicked(6), ready(free('quicksort', swapped(Q, 0, 2), said(8, 6)), [T30], 'before'), 'a swap shows the new arrangement');
    const run = next(moved, RAN, running(free('quicksort', swapped(Q, 0, 2), said(8, 6)), [T30], false), 'Run on the new arrangement');
    next(run, SKIPPED, ready(free('quicksort', [6, 1, 8, 3, 2, 7, 4, 5], said(8, 6)), [T30, solved(31, false)], 'after'), '[6, 1, 8, 3, 2, 7, 4, 5] makes 31 comparisons');
  });
  it('Run again without swapping uses another try with the same result', () => {
    let state = ready(free('avl', [5, 1, 2, 8, 6, 7, 3, 4]), [], 'before');
    for (const tries of [[solved(7, true)], [solved(7, true), solved(7, true)]]) {
      state = step(step(state, RAN), SKIPPED);
      assert.deepEqual(state, ready(free('avl', [5, 1, 2, 8, 6, 7, 3, 4]), tries, 'after'), `the same arrangement makes 7 rotations again: ${show(tries)}`);
    }
    assert.deepEqual(step(step(state, RAN), SKIPPED), over(free('avl', [5, 1, 2, 8, 6, 7, 3, 4]), [solved(7, true), solved(7, true), solved(7, true)]), 'the third try ends the game');
  });
});

describe('runTransition: three tries of each crumb', () => {
  /** Three arrangements of each crumb and what each try comes to, from the e2e fixtures and the evaluator. */
  const GAMES = {
    quicksort: [[START_OF.quicksort, T30], [[8, 1, 5, 3, 2, 7, 4, 6], T34], [[8, 1, 5, 3, 2, 6, 4, 7], T36]],
    bubble: [[START_OF.bubble, missed('Took 5 passes — needed 4')], [[4, 2, 8, 1, 5, 3, 7, 6], solved(11, true)], [[1, 2, 3, 4, 5, 6, 7, 8], missed('Took 1 pass — needed 4')]],
    insertion: [[START_OF.insertion, missed('Insertion made 20 comparisons — merge made 17')], [[5, 3, 2, 6, 7, 1, 4, 8], solved(11, true)], [[5, 3, 1, 6, 7, 2, 8, 4], missed('Insertion made 16 comparisons — merge made 16')]],
    avl: [[START_OF.avl, solved(5, false)], [[5, 1, 2, 8, 6, 7, 3, 4], solved(7, true)], [[5, 1, 2, 3, 4, 7, 8, 6], solved(6, true)]],
    'forced-order': [[START_OF['forced-order'], missed('That order builds a different tree from the target.')], [[6, 3, 9, 5, 1, 2, 4, 7, 8, 10], solved(6, true)], [[6, 3, 9, 1, 5, 7, 10, 2, 4, 8], solved(4, false)]],
    upset: [[START_OF.upset, missed('BST passed 42 nodes — AVL passed 38')], [[3, 2, 8, 13, 14, 1, 10, 9, 6, 12, 11, 7, 4, 5], solved(4, true)], [[3, 2, 13, 8, 6, 1, 10, 11, 9, 12, 14, 7, 4, 5], solved(1, false)]],
  };
  GAMES.undated = GAMES.quicksort;
  /** The clicks that turn `from` into `to` by swapping free slots, and what the last swap says. */
  const swapsTo = (name, from, to) => {
    const now = [...from];
    const clicks = [];
    let words = null;
    now.forEach((_, i) => {
      if (now[i] === to[i]) return;
      const j = now.indexOf(to[i]);
      assert.ok(!LOCKED_OF[name].includes(i) && !LOCKED_OF[name].includes(j), `${name}: ${show(to)} keeps the locked slots`);
      clicks.push(clicked(now[i]), clicked(now[j]));
      words = said(now[i], now[j]);
      [now[i], now[j]] = [now[j], now[i]];
    });
    return { clicks, words };
  };
  /** Each try ends another way: Skip at once; the last caption after others; a stale last caption, then a step, then Skip. */
  const ENDINGS = [[SKIPPED], [stepped(0, 40), stepped(20, 40), stepped(40, 40)], [stepped(40, 40), stepped(1, 40), SKIPPED]];
  for (const name of NAMES) {
    it(`${name}: three tries, then over`, () => {
      let state = step(LOADING, shown(name));
      let values = START_OF[plain(name)];
      let announced = '';
      const tries = [];
      GAMES[plain(name)].forEach(([target, tried], k) => {
        const { clicks, words } = swapsTo(plain(name), values, target);
        for (const click of clicks) state = step(state, click);
        [values, announced] = [target, words ?? announced];
        const stages = k === 0 || clicks.length > 0 ? 'before' : 'after';
        assert.deepEqual(state, ready(free(name, values, announced), tries, stages), `${name}: before try ${k + 1} on ${show(values)}`);
        state = step(state, RAN);
        assert.deepEqual(state, running(free(name, values, announced), tries, false), `${name}: try ${k + 1} runs`);
        for (const event of ENDINGS[k]) state = step(state, event);
        tries.push(tried);
        const expected = k === 2 ? over(free(name, values, announced), tries) : ready(free(name, values, announced), tries, 'after');
        assert.deepEqual(state, expected, `${name}: try ${k + 1} on ${show(values)} comes to ${show(tried)}`);
      });
      for (const event of [RAN, SKIPPED, stepped(1, 40), stepped(40, 40), ...values.map(clicked), shown(name)]) same(state, event, `${name} is over: ${show(event)} does nothing`);
      next(state, ARRIVED, LOADING, 'a reload starts again');
      next(state, LEFT, AWAY_STATE, 'leaving forgets the game');
    });
  }
});

describe('runTransition: a random walk against a model', () => {
  const end = (state) => {
    const tries = [...state.tries, scoredByHand(state.board.reply, state.board.values).tried];
    return tries.length === 3 ? over(state.board, tries) : ready(state.board, tries, 'after');
  };
  /** The contract as a small model, with the locked slots from LOCKED_OF and tries from the reference. */
  const model = (state, event) => {
    switch (event.type) {
      case 'left': return state.status === 'away' ? state : AWAY_STATE;
      case 'arrived': return state.status === 'loading' ? state : LOADING;
      case 'shown': return state.status === 'loading' ? ready(free(event.reply, START_OF[plain(event.reply)]), [], 'before') : state;
      case 'clicked': {
        if (state.status !== 'ready') return state;
        const { board, tries, stages } = state;
        const slot = board.values.indexOf(event.value);
        if (LOCKED_OF[plain(board.reply)].includes(slot)) return state;
        if (board.status === 'free') return ready(picked(board.reply, board.values, slot, board.announced), tries, stages);
        if (board.slot === slot) return ready(free(board.reply, board.values, board.announced), tries, stages);
        return ready(free(board.reply, swapped(board.values, board.slot, slot), said(board.values[board.slot], event.value)), tries, 'before');
      }
      case 'ran': return state.status === 'ready' ? running(free(state.board.reply, state.board.values, state.board.announced), state.tries, false) : state;
      case 'skipped': return state.status === 'running' ? end(state) : state;
      default: {
        if (state.status !== 'running') return state;
        if (event.step < event.of) return state.begun ? state : running(state.board, state.tries, true);
        return state.begun ? end(state) : state;
      }
    }
  };
  const random = seededRandom(20261224);
  const pick = (list) => list[Math.floor(random() * list.length)];
  const anyStep = () => { const of = 5 + Math.floor(random() * 60); return stepped(Math.floor(random() * (of + 3)), of); };
  /** Mostly what the player can do in the state; now and then anything. */
  const eventFor = (state) => {
    const roll = random();
    if (roll < 0.03) return LEFT;
    if (roll < 0.06) return ARRIVED;
    if (roll < 0.1) return pick([RAN, SKIPPED, anyStep(), clicked(8)]);
    switch (state.status) {
      case 'away': return ARRIVED;
      case 'loading': return shown(pick(NAMES));
      case 'ready': return roll < 0.75 ? clicked(pick(state.board.values)) : roll < 0.9 ? RAN : pick([SKIPPED, anyStep()]);
      case 'running': return roll < 0.6 ? anyStep() : roll < 0.8 ? SKIPPED : pick([RAN, clicked(pick(state.board.values)), clicked(99)]);
      default: return roll < 0.5 ? ARRIVED : pick([RAN, SKIPPED, anyStep(), clicked(pick(state.board.values))]);
    }
  };
  it('matches the model for 6000 events, and returns the same object when nothing changes', () => {
    let state = AWAY;
    const counts = { tries: 0, overs: 0, swaps: 0 };
    for (let at = 0; at < 6000; at += 1) {
      const event = deepFreeze(eventFor(state));
      const expected = model(state, event);
      const actual = runTransition(state, event);
      const where = `step ${at}: ${show(event)} from ${show(state)}`;
      if (expected === state) assert.equal(actual, state, `${where} changes nothing, so the same object; got ${show(actual)}`);
      else assert.deepEqual(actual, expected, where);
      if (expected.tries && state.tries && expected.tries.length > state.tries.length) counts.tries += 1;
      if (expected.status === 'over' && state.status !== 'over') counts.overs += 1;
      if (expected.board && state.board && expected.board.values !== state.board.values && expected.board.reply === state.board.reply) counts.swaps += 1;
      state = deepFreeze(actual);
    }
    assert.ok(counts.tries > 300 && counts.overs > 50 && counts.swaps > 300, `the walk should end tries, games and swaps often; got ${show(counts)}`);
  });
});
