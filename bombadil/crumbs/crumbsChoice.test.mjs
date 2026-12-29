// crumbsChoice.ts: the next array reply is one of those offered, unseen
// templates first; a slow request is interrupted before its headers or
// between its headers and its body, at a whole ms.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

const { ARRAY_REPLIES, chooseArrayReply, interruptTime } = await import('./crumbsChoice.ts');
/** crumbReplies.ts's SLOW_MS and BODY_MS: a slow reply's headers come after 1.5s, the rest of its body 0.6s later. */
const SLOW_MS = 1500;
const BODY_MS = 600;

describe('chooseArrayReply', () => {
  const drawn = (...args) => new Set(Array.from({ length: 2000 }, () => chooseArrayReply(...args)));
  it('draws every reply when none was seen', () => assert.deepEqual(drawn(() => 0), new Set(ARRAY_REPLIES)));
  it('draws only from the replies offered', () => assert.deepEqual(drawn(() => 0, ['avl', 'bubble']), new Set(['avl', 'bubble'])));
  it('draws the only one offered, however often it was seen', () => assert.deepEqual(drawn(() => 9, ['upset']), new Set(['upset'])));
  it('prefers a template not seen yet', () => {
    const seen = (reply) => (reply === 'avl' ? 1 : 0);
    const draws = Array.from({ length: 2000 }, () => chooseArrayReply(seen, ['avl', 'bubble']));
    assert.ok(draws.filter((reply) => reply === 'bubble').length > 1500);
  });
});

describe('interruptTime', () => {
  /** A random() that gives `values` in turn, and fails if asked for more. */
  const rolls = (...values) => {
    const left = [...values];
    return () => {
      assert.ok(left.length > 0, `interruptTime should call random() twice only (part, then time); rolls were ${JSON.stringify(values)}`);
      return left.shift();
    };
  };
  const ALMOST_1 = 1 - Number.EPSILON;
  const cases = [
    [[0, 0], 150, 'the start of the time before the headers'],
    [[0.4999, 0], 150, 'the start of the time before the headers (part roll just under 0.5)'],
    [[0, ALMOST_1], SLOW_MS, 'the end of the time before the headers, when the headers come'],
    [[0.2, 0.5], (150 + SLOW_MS) / 2, 'halfway through the time before the headers'],
    [[0, 1 / 3], 150 + (SLOW_MS - 150) / 3, 'a third of the way through the time before the headers'],
    [[0.5, 0], SLOW_MS, 'the start of the time between the headers and the body'],
    [[ALMOST_1, 0], SLOW_MS, 'the start of the time between the headers and the body (part roll near 1)'],
    [[0.5, ALMOST_1], SLOW_MS + BODY_MS, 'the end of the time between the headers and the body, when the rest comes'],
    [[0.7, 0.5], SLOW_MS + BODY_MS / 2, 'halfway between the headers and the body'],
  ];
  for (const [values, expected, why] of cases) {
    it(`rolls ${JSON.stringify(values)} give about ${expected}ms: ${why}`, () => {
      const ms = interruptTime(rolls(...values));
      assert.ok(Number.isInteger(ms), `interruptTime with rolls ${JSON.stringify(values)} should be a whole ms; got ${ms}`);
      assert.ok(Math.abs(ms - expected) <= 1, `interruptTime with rolls ${JSON.stringify(values)} (${why}) should be ${expected}ms, within 1ms of rounding; got ${ms}`);
    });
  }
  it('keeps each part within its own times', () => {
    for (const second of [0, 0.25, 0.5, 0.75, ALMOST_1]) {
      const before = interruptTime(rolls(0.25, second));
      assert.ok(before >= 150 && before <= SLOW_MS, `rolls [0.25, ${second}] pick the time before the headers, 150..${SLOW_MS}ms; got ${before}`);
      const between = interruptTime(rolls(0.75, second));
      assert.ok(between >= SLOW_MS && between <= SLOW_MS + BODY_MS, `rolls [0.75, ${second}] pick the time between headers and body, ${SLOW_MS}..${SLOW_MS + BODY_MS}ms; got ${between}`);
    }
  });
  it('uses Math.random by default, landing in both parts', () => {
    const times = Array.from({ length: 400 }, () => interruptTime());
    const odd = times.filter((ms) => !Number.isInteger(ms) || ms < 150 || ms > SLOW_MS + BODY_MS);
    assert.deepEqual(odd, [], `interruptTime() should be whole ms from 150 to ${SLOW_MS + BODY_MS}`);
    assert.ok(times.some((ms) => ms < SLOW_MS) && times.some((ms) => ms > SLOW_MS),
      `400 draws of interruptTime() should land both before the headers (< ${SLOW_MS}ms) and between headers and body (> ${SLOW_MS}ms)`);
  });
});
