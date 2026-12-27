// mouseWords.ts (3a.7e): the words a drag or a wheel turn earns, by its kind,
// the stages, the time of the game, where it went, and what the other drawing
// does. Every word is one the generator owes (ALL_WORDS). Inputs are frozen.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze, show } from './crumbsTestKit.mjs';
import { FOLLOWING_W, movedTo, view } from './cameraTestKit.mjs';

const { ALL_WORDS, moveWords, timeOf } = await import('./mouseWords.ts');

const STAGE = { x: 60, y: 290, width: 400, height: 216 };
const STAGES = [STAGE, { ...STAGE, x: 480 }];
const MOVED = movedTo(view(10, 20, 1));
const drag = (over = {}) => ({ kind: 'drag', drawing: 0, dx: 5, dy: 0, outsideEnd: false, ontoOther: false, ...over });
const wheel = (deltaY, x, y, drawing = 0) => ({ kind: 'wheel', drawing, deltaY, point: { x, y } });

describe('timeOf: the time of a game', () => {
  for (const [status, time] of [['ready', 'idle'], ['running', 'run'], ['over', 'over'], ['away', null], ['loading', null]]) {
    it(`${status}: ${time}`, () => assert.equal(timeOf(status), time));
  }
});

describe('moveWords: what a move earns', () => {
  const cases = [
    ['a drag on one stage at rest', [drag(), [MOVED], [STAGE], true, 'ready', true], ['drag:one', 'drag:idle']],
    ['a drag on one of two stages at rest, the other one following', [drag(), [MOVED, FOLLOWING_W], STAGES, true, 'over', true], ['drag:two', 'drag:over', 'other']],
    ['the second of two, both moved', [drag({ drawing: 1 }), [MOVED, MOVED], STAGES, true, 'ready', true], ['second', 'drag:two', 'drag:idle']],
    ['a drag during a run says nothing of the other one', [drag(), [MOVED, FOLLOWING_W], STAGES, true, 'running', false], ['drag:two', 'drag:run']],
    ['a drag as the run ended has no time', [drag(), [MOVED], [STAGE], false, 'ready', true], ['drag:one']],
    ['a drag past the edge', [drag({ outsideEnd: true }), [MOVED], [STAGE], true, 'ready', true], ['drag:one', 'drag:idle', 'drag:outside']],
    ['a drag onto the other stage', [drag({ outsideEnd: true, ontoOther: true }), [MOVED, MOVED], STAGES, true, 'ready', true], ['drag:two', 'drag:idle', 'drag:outside', 'drag:across']],
    ['a wheel up at the centre', [wheel(-140, 200, 108), [MOVED], [STAGE], true, 'running', false], ['wheel:in:one', 'wheel:in:run']],
    ['a wheel down 59px off the centre', [wheel(160, 259, 108), [MOVED], [STAGE], true, 'over', true], ['wheel:out:one', 'wheel:out:over']],
    ['a wheel down 60px off the centre', [wheel(160, 260, 108), [MOVED], [STAGE], true, 'over', true], ['wheel:out:one', 'wheel:out:over', 'wheel:offCentre']],
  ];
  for (const [why, args, wanted] of cases) {
    it(why, () => {
      const got = moveWords(...args.map(deepFreeze));
      assert.deepEqual([...got].sort(), [...wanted].sort(), `${why} should earn ${show(wanted)}; got ${show(got)}`);
      for (const word of got) assert.ok(ALL_WORDS.includes(word), `${word} should be one the generator owes`);
    });
  }
});
