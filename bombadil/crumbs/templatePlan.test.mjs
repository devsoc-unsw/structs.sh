// templatePlan.ts (3b): pure target-arrangement plans, swap pathfinding,
// click/keyboard swap balancing, and segment planning for all six array and
// tree Crumbs templates. Inputs are frozen.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { triedOf } from './crumbScores.ts';
import { ARRAY_NAMES, LOCKED_OF, START_OF, deepFreeze, show } from './crumbsTestKit.mjs';

const {
  TEMPLATE_REPLIES,
  nextSwapToward,
  swapMethodFor,
  targetArrangementFor,
  templateSegmentActs,
} = await import('./templatePlan.ts');

describe('targetArrangementFor: covers all six templates with valid permutations and rich outcomes', () => {
  it('lists all six array and tree templates', () => {
    assert.deepEqual(TEMPLATE_REPLIES, ['quicksort', 'bubble', 'insertion', 'avl', 'forced-order', 'upset']);
  });

  it('every target arrangement preserves locked slots and keeps the exact same multiset', () => {
    for (const reply of TEMPLATE_REPLIES) {
      const start = START_OF[reply];
      const locked = LOCKED_OF[reply];
      const sortedStart = [...start].sort((a, b) => a - b);
      const kinds = new Set();
      for (let k = 0; k < 3; k += 1) {
        const target = targetArrangementFor(reply, k);
        assert.deepEqual([...target].sort((a, b) => a - b), sortedStart, `${reply} try ${k} multiset mismatch`);
        for (const i of locked) {
          assert.equal(target[i], start[i], `${reply} try ${k} moved locked slot ${i}`);
        }
        const tried = triedOf(reply, target);
        kinds.add(tried.kind === 'solved' ? (tried.goal ? 'goal' : 'solved') : 'missed');
      }
      assert.ok(kinds.has('goal'), `${reply} should include a goal-reaching try; got ${show([...kinds])}`);
      if (!['quicksort', 'avl'].includes(reply)) {
        assert.ok(kinds.has('missed'), `${reply} should include a missed try; got ${show([...kinds])}`);
      }
    }
    assert.ok(ARRAY_NAMES.includes('quicksort'));
  });
});

describe('nextSwapToward', () => {
  it('converges from start to every planned target in <= n swaps without touching locked slots', () => {
    for (const reply of TEMPLATE_REPLIES) {
      const locked = LOCKED_OF[reply];
      for (let k = 0; k < 3; k += 1) {
        const cur = [...START_OF[reply]];
        const target = targetArrangementFor(reply, k);
        let steps = 0;
        while (steps < cur.length) {
          const pair = nextSwapToward(deepFreeze([...cur]), deepFreeze(target), deepFreeze(locked));
          if (pair === null) break;
          const [a, b] = pair;
          assert.ok(!locked.includes(a) && !locked.includes(b), `${reply}: touched locked slot in ${show(pair)}`);
          assert.notEqual(a, b);
          [cur[a], cur[b]] = [cur[b], cur[a]];
          steps += 1;
        }
        assert.deepEqual(cur, target, `${reply} try ${k} failed to converge`);
      }
    }
  });

  it('returns null when already equal or when a difference lies in a locked slot', () => {
    assert.equal(nextSwapToward(deepFreeze([1, 2, 3]), deepFreeze([1, 2, 3]), deepFreeze([0])), null);
    assert.equal(nextSwapToward(deepFreeze([1, 2, 3]), deepFreeze([2, 1, 3]), deepFreeze([0])), null);
  });
});

describe('swapMethodFor', () => {
  it('prefers whichever swap method (click or key) is owed, then alternates by try index', () => {
    assert.equal(swapMethodFor(0, (w) => (w === 'swap:key' ? 0 : 1)), 'key');
    assert.equal(swapMethodFor(1, (w) => (w === 'swap:click' ? 0 : 1)), 'click');
    assert.equal(swapMethodFor(0, () => 2), 'click');
    assert.equal(swapMethodFor(1, () => 2), 'key');
  });
});

describe('templateSegmentActs', () => {
  const allSeen = () => 2;
  const noneSeen = () => 0;

  it('before: plans swaps toward target using chosen method, sets 5x speed, and runs', () => {
    const acts = templateSegmentActs(deepFreeze({ kind: 'before', k: 1 }), {
      reply: 'bubble', values: [...START_OF.bubble], dual: false, over: false, times: allSeen,
    });
    assert.equal(acts.some((a) => a.type === 'swap' && a.method === 'key'), true, `expected key swap on try 1, got ${show(acts)}`);
    assert.equal(acts.at(-2)?.type, 'speed');
    assert.equal(acts.at(-1)?.type, 'run');
  });

  it('try: holds mid-run on single stage, and exercises dual-stage pause/rewind/scrub on dual stage when owed', () => {
    const single = templateSegmentActs(deepFreeze({ kind: 'try', k: 0 }), {
      reply: 'quicksort', values: [...START_OF.quicksort], dual: false, over: false, times: noneSeen,
    });
    assert.equal(single.some((a) => a.type === 'hold'), true);
    assert.equal(single.at(-1)?.type, 'finish');

    const dual = templateSegmentActs(deepFreeze({ kind: 'try', k: 0 }), {
      reply: 'upset', values: [...START_OF.upset], dual: true, over: false, times: noneSeen,
    });
    assert.equal(dual.some((a) => a.type === 'rewind'), true, `expected rewind on dual stage, got ${show(dual)}`);
    assert.equal(dual.some((a) => a.type === 'scrubMid'), true, `expected scrubMid on dual stage, got ${show(dual)}`);
    assert.equal(dual.at(-1)?.type, 'finish');
  });

  it('replay: ends with next when over, else swaps toward next try and runs', () => {
    const over = templateSegmentActs(deepFreeze({ kind: 'replay', k: 2 }), {
      reply: 'forced-order', values: [...START_OF['forced-order']], dual: false, over: true, times: allSeen,
    });
    assert.deepEqual(over, [{ type: 'next' }]);

    const more = templateSegmentActs(deepFreeze({ kind: 'replay', k: 0 }), {
      reply: 'forced-order', values: [...START_OF['forced-order']], dual: false, over: false, times: allSeen,
    });
    assert.equal(more.some((a) => a.type === 'swap'), true);
    assert.equal(more.at(-1)?.type, 'run');
  });
});
