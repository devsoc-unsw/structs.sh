// runPlan.ts: the running spec's (3a.3) plan, event by event, and how it
// steers a try toward an outcome. Scores come from crumbsScoreKit.mjs's rules
// by way of crumbScores.ts, which has its own tests; inputs are frozen.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze } from './crumbsTestKit.mjs';

const { outcomeOf, outcomesOf, planTransition, steer } = await import('./runPlan.ts');
const { triedOf } = await import('./crumbScores.ts');
const { arrayCrumbOf, lockedSlots } = await import('./swapWatch.ts');
const { ARRAY_REPLIES } = await import('./crumbsChoice.ts');

const over = { kind: 'over' };
const swapping = { status: 'swapping', swapsLeft: 2, want: 'goal', partner: null, lockedClick: true, deadSkip: true, runPicked: false, frozen: 'slot', ending: { kind: 'skipAfter', steps: 2 } };
const running = { status: 'running', frozen: 'slot', ending: { kind: 'skipAfter', steps: 2 }, progress: null };
const asking = { status: 'asking', reply: 'avl', from: 'a1', startedOver: false, how: 'either' };
const playing = (turn) => ({ status: 'playing', arrival: 'a2', exit: over, turn });
const closing = { status: 'closing', arrival: 'a2', slotClicked: false, runClicked: false };
const after = (plan, ...events) => events.reduce((now, event) => planTransition(deepFreeze(now), deepFreeze(event)), structuredClone(plan));

describe('planTransition', () => {
  const moved = (progress) => ({ type: 'moved', progress });
  const odd = (what) => ({ type: 'clickedOdd', what });
  const table = [
    ['starts over, then takes the next crumb shown', asking, [{ type: 'startedOver' }, { type: 'shown', arrival: 'a2', exit: over }], playing(null)],
    ['does not take the crumb it is leaving', asking, [{ type: 'shown', arrival: 'a1', exit: over }], asking],
    ['asks again without forgetting which crumb it left', { ...asking, startedOver: true }, [{ type: 'chose', reply: 'bubble', how: 'leave' }], { ...asking, reply: 'bubble', how: 'leave' }],
    ['asks for the next from a game', playing(null), [{ type: 'chose', reply: 'bubble', how: 'reload' }], { ...asking, reply: 'bubble', from: 'a2', how: 'reload' }],
    ['plans a turn', playing(null), [{ type: 'planned', turn: swapping }], playing(swapping)],
    ['keeps the turn it has', playing(running), [{ type: 'planned', turn: swapping }], playing(running)],
    ['counts a swap and forgets its partner', playing(swapping), [{ type: 'aimed', partner: 3 }, { type: 'swapped' }], playing({ ...swapping, swapsLeft: 1 })],
    ['never owes less than no swaps', playing({ ...swapping, swapsLeft: 0 }), [{ type: 'swapped' }], playing({ ...swapping, swapsLeft: 0 })],
    ['does each odd click once', playing(swapping), [odd('locked'), odd('deadSkip'), odd('frozen')], playing({ ...swapping, lockedClick: false, deadSkip: false, frozen: null })],
    ['runs', playing(swapping), [{ type: 'ran' }], playing(running)],
    ['does not count the first caption seen', playing(running), [moved('1')], playing({ ...running, progress: '1' })],
    ['counts each new caption once', playing(running), [moved('1'), moved('2'), moved('2')], playing({ ...running, progress: '2', ending: { kind: 'skipAfter', steps: 1 } })],
    ['stops counting at none', playing(running), ['1', '2', '3', '4', '5'].map(moved), playing({ ...running, progress: '5', ending: { kind: 'skipAfter', steps: 0 } })],
    ['lets a natural run go on', playing({ ...running, ending: { kind: 'natural' } }), [moved('1'), moved('2')], playing({ ...running, progress: '2', ending: { kind: 'natural' } })],
    ['is ready for the next turn when the try ends', playing(running), [{ type: 'ended' }], playing(null)],
    ['does not end a turn that never ran', playing(swapping), [{ type: 'ended' }], playing(swapping)],
    ['closes a game that is over', playing(running), [{ type: 'over' }, odd('overSlot'), odd('overRun')], { ...closing, slotClicked: true, runClicked: true }],
    ['hears of the end once', { ...closing, slotClicked: true }, [{ type: 'over' }], { ...closing, slotClicked: true }],
  ];
  for (const [name, plan, events, next] of table) it(name, () => assert.deepEqual(after(plan, ...events), next));
});

describe('steer', () => {
  const first = (list) => list[0] ?? null;
  const last = (list) => list.at(-1) ?? null;
  const swap = (values, [a, b]) => values.map((v, i) => (i === a ? values[b] : i === b ? values[a] : v));
  const play = (reply, want, swaps, pick) => {
    let { values } = arrayCrumbOf(reply);
    for (let left = swaps; left > 0; left -= 1) {
      const pair = steer(reply, deepFreeze([...values]), want, left, pick);
      assert.ok(pair !== null && pair[0] !== pair[1], `${reply} has a swap to make`);
      for (const slot of pair) assert.ok(!lockedSlots(reply).includes(slot), `${reply}: slot ${slot} is free`);
      values = swap(values, pair);
    }
    return outcomeOf(triedOf(reply, values));
  };
  for (const reply of ARRAY_REPLIES) {
    for (const want of [null, ...outcomesOf(reply)]) {
      it(`${reply}: only swaps free slots toward ${want}`, () => {
        for (const swaps of [1, 2, 4]) for (const pick of [first, last]) play(reply, want, swaps, pick);
      });
    }
    it(`${reply}: with one or two swaps left, gets where it wants if any swaps can`, () => {
      const locked = lockedSlots(reply);
      const start = arrayCrumbOf(reply).values;
      const free = start.map((_, i) => i).filter((i) => !locked.includes(i));
      const nexts = (values) => free.flatMap((a) => free.filter((b) => b > a).map((b) => swap(values, [a, b])));
      const comesTo = (want) => (values) => outcomeOf(triedOf(reply, values)) === want;
      let reached = 0;
      // From the start and from one swap away from it.
      for (const want of outcomesOf(reply)) {
        for (const values of [start, ...nexts(start).slice(0, 8)]) {
          if (nexts(values).some(comesTo(want))) {
            reached += 1;
            assert.ok(comesTo(want)(swap(values, steer(reply, values, want, 1, last))), `one swap from ${values} to ${want}`);
          }
          if (nexts(values).some((next) => nexts(next).some(comesTo(want)))) {
            assert.ok(nexts(swap(values, steer(reply, values, want, 2, last))).some(comesTo(want)), `two swaps from ${values} to ${want}`);
          }
        }
      }
      assert.ok(reached > 0, 'some outcome is one swap away');
    });
    // Every solved arrangement is at most one swap per free slot away.
    it(`${reply}: reaches the goal given enough swaps`, () => {
      const free = arrayCrumbOf(reply).values.length - lockedSlots(reply).length;
      assert.ok([...Array(free).keys()].some((n) => play(reply, 'goal', n + 1, first) === 'goal'));
    });
  }
});
