// crumbsChoice.ts: the next array reply is one of those offered, unseen
// templates first.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

const { ARRAY_REPLIES, chooseArrayReply } = await import('./crumbsChoice.ts');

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
