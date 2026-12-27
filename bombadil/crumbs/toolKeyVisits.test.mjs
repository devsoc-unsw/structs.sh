// toolKeyVisits.ts (3a.7b): speedTurn's visits to Speed, played out against
// the menu's own watch (speedKeys.ts) with every choice made at random from a
// fixed seed; stopOf; and nearEnd's fallback when the pace is not known, as
// right after a key. A visit always ends with the menu closed, and holds the
// open list for at most one digit's wait: a list open for over 2s counts as
// covering the controls.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { show } from './crumbsTestKit.mjs';

const { DIGIT_MS, nearEnd, speedTurn, stopOf } = await import('./toolKeyVisits.ts');
const { SPEED_CLOSED, speedKeyTransition } = await import('./speedKeys.ts');
const { TOOL_KEYS, digitKey, toolKeyEffectOf } = await import('./toolKeys.ts');

/** Choices from a seed, each option as likely as its weight. */
function weighBy(seed) {
  let s = seed;
  const random = () => {
    s = (s * 48271) % 2147483647;
    return s / 2147483647;
  };
  return (options) => {
    let at = random() * options.reduce((sum, [weight]) => sum + weight, 0);
    return options.find(([weight]) => (at -= weight) < 0)?.[1] ?? options.at(-1)?.[1] ?? null;
  };
}
const codeOf = (key) => (key.startsWith('digit:') ? digitKey(Number(key.slice(6))) : TOOL_KEYS[key]);
const ON_SPEED = { status: 'on', stop: 'speed', byKey: true };

/** Plays one visit out: the menu after it, the keys in the open list and the ms held while open. */
function visit(left, seed) {
  const weigh = weighBy(seed);
  let menu = SPEED_CLOSED;
  let acts = [{ type: 'speed', visit: { status: 'opening', left } }];
  let keys = 0;
  let heldOpen = 0;
  for (let i = 0; i < 100 && acts.length > 0; i++) {
    const [act, ...rest] = acts;
    if (act.type === 'hold') {
      if (menu.status === 'open') heldOpen += act.ms;
      acts = rest;
      continue;
    }
    const turn = speedTurn(menu, act.visit, () => 1, weigh);
    if (turn === null) {
      acts = rest;
      continue;
    }
    if (menu.status === 'open') keys += 1;
    const at = { focus: ON_SPEED, tools: { status: 'outside', stop: 'start' }, speed: menu, playback: { status: 'idle' }, slider: 0, drift: 0 };
    const event = toolKeyEffectOf(codeOf(turn.key), at)?.speed ?? null;
    if (event !== null) menu = speedKeyTransition(menu, event);
    acts = [...turn.acts, ...rest];
  }
  return { menu, acts, keys, heldOpen };
}

describe('speedTurn', () => {
  it('every visit ends, the menu closed, with one digit held in the open list at most', () => {
    let held = 0;
    for (const left of [0, 1, 2, 3, 4]) {
      for (let seed = 1; seed <= 400; seed++) {
        const got = visit(left, seed * 7919);
        assert.deepEqual(got.acts, [], `left ${left}, seed ${seed}: the visit should end`);
        assert.equal(got.menu.status, 'closed', `left ${left}, seed ${seed}: got ${show(got.menu)}`);
        assert.ok(got.heldOpen <= DIGIT_MS, `left ${left}, seed ${seed}: the list was held open for ${got.heldOpen}ms`);
        // The keys looked with, up to five to the speed chosen, and the one that closes it.
        assert.ok(got.keys <= left + 6, `left ${left}, seed ${seed}: ${got.keys} keys in the list`);
        if (got.heldOpen > 0) held += 1;
      }
    }
    assert.ok(held > 20, `a digit should be typed in the open list now and then; got ${held} visits`);
  });
  it('a visit whose list closed is over, whatever it was doing', () => {
    for (const done of [{ status: 'looking', left: 2 }, { status: 'choosing', by: 'enter', target: '2×' }]) {
      assert.equal(speedTurn(SPEED_CLOSED, done, () => 1, weighBy(5)), null, show(done));
    }
  });
});

describe('speedTurn, choosing', () => {
  it('goes the shortest way to the target, keeping it, and chooses it there', () => {
    for (const [from, target, ways] of [['1×', '2×', 4], ['0.25×', '4×', 2], ['3×', '3×', 0]]) {
      for (const by of ['enter', 'space']) {
        let menu = { status: 'open', speed: '1×', lit: from };
        let act = { type: 'speed', visit: { status: 'choosing', by, target } };
        for (let i = 0; i < ways; i++) {
          const turn = speedTurn(menu, act.visit, () => 1, weighBy(3));
          menu = speedKeyTransition(menu, { type: 'moved', by: turn.key });
          assert.equal(turn.acts.length, 1, `${from} to ${target}, key ${i + 1}: got ${show(turn)}`);
          [act] = turn.acts;
        }
        assert.equal(menu.lit, target, `${from} to ${target}: ${menu.lit} is lit after ${ways} keys`);
        assert.deepEqual(speedTurn(menu, act.visit, () => 1, weighBy(3)), { key: by, acts: [] });
      }
    }
  });
});

describe('stopOf', () => {
  it('the stop of each act', () => {
    const cases = [
      [{ type: 'key', stop: 'run', key: 'enter' }, 'run'], [{ type: 'tools', left: 1, target: null }, 'toolbar'], [{ type: 'idleTools', left: 1 }, 'toolbar'],
      [{ type: 'press', name: 'end' }, 'toolbar'], [{ type: 'untilEnd', by: 'next' }, 'toolbar'], [{ type: 'setPlaying', playing: true }, 'toolbar'],
      [{ type: 'slider', left: 1 }, 'slider'], [{ type: 'nearEnd' }, 'slider'], [{ type: 'speed', visit: { status: 'opening', left: 1 } }, 'speed'], [{ type: 'raise' }, 'speed'],
      [{ type: 'hold', ms: 5 }, null], [{ type: 'end' }, null], [{ type: 'then' }, null], [{ type: 'swap' }, null], [{ type: 'nextCrumb' }, null],
    ];
    for (const [act, wanted] of cases) assert.equal(stopOf(act), wanted, show(act));
  });
});

describe('nearEnd', () => {
  const view = (slider, speed, secondsToEnd, status = 'playing') => ({ playback: { status }, secondsToEnd, toolbar: { slider, speed } });
  it('by the pace when it is known', () => {
    assert.equal(nearEnd(view(50, '5×', 1.4)), true);
    assert.equal(nearEnd(view(95, '0.25×', 9)), false);
  });
  it('as the shortest run would play when it is not: by the speed', () => {
    const cases = [[92, '1×', true], [90, '1×', false], [56, '5×', true], [54, '5×', false], [97, '0.25×', false], [90, '5×', true]];
    for (const [slider, speed, wanted] of cases) assert.equal(nearEnd(view(slider, speed, null)), wanted, `${slider} at ${speed}`);
  });
  it('never while it does not play', () => assert.equal(nearEnd(view(99, '5×', null, 'paused')), false));
});
