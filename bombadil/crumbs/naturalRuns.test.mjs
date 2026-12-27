// naturalRuns.ts: which runs the running spec (3a.3) lets end by themselves
// at 5×, and when. The kinds and times are written out by hand.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

const { naturalRun, runLengthOf, wantsTelling } = await import('./naturalRuns.ts');
const { ARRAY_REPLIES } = await import('./crumbsChoice.ts');

const LENGTHS = {
  quicksort: 'telling', undated: 'telling', avl: 'telling', 'forced-order': 'telling',
  bubble: 'quick', insertion: 'quick', upset: 'long',
};
const at = (now, telling = null, quick = null) => ({ now, telling, quick });

describe('runLengthOf', () => {
  it('knows every array reply, and no other', () => assert.deepEqual([...ARRAY_REPLIES].sort(), Object.keys(LENGTHS).sort()));
  for (const [reply, length] of Object.entries(LENGTHS)) it(`${reply}: ${length}`, () => assert.equal(runLengthOf(reply), length));
});

describe('wantsTelling', () => {
  const table = [
    [at(0), false], [at(4999), false], [at(5000), true], [at(40000), true],
    [at(5000, 5000), false], [at(200000, 5000), false], [at(5000, null, 4000), true],
  ];
  for (const [times, wanted] of table) it(`${JSON.stringify(times)}: ${wanted}`, () => assert.equal(wantsTelling(times), wanted));
});

describe('naturalRun', () => {
  const table = [
    // The first telling run: not before 5s, sure from 15s.
    ['telling', at(0), 'never'], ['telling', at(4999), 'never'], ['telling', at(5000), 'perhaps'],
    ['telling', at(14999), 'perhaps'], ['telling', at(15000), 'surely'], ['telling', at(55000), 'surely'],
    // The next ones 50s apart, whatever the quick ones did.
    ['telling', at(20000, 6000), 'never'], ['telling', at(55999, 6000), 'never'], ['telling', at(56000, 6000), 'surely'],
    ['telling', at(56000, 6000, 55000), 'surely'],
    // A quick one only after a telling one, then 50s apart.
    ['quick', at(10000), 'never'], ['quick', at(55000), 'never'], ['quick', at(20000, 6000), 'surely'],
    ['quick', at(69999, 6000, 20000), 'never'], ['quick', at(70000, 6000, 20000), 'surely'],
    ['long', at(10000), 'never'], ['long', at(20000), 'never'], ['long', at(200000, 6000, 20000), 'never'],
  ];
  for (const [length, times, choice] of table) {
    it(`${length}, ${JSON.stringify(times)}: ${choice}`, () => {
      for (const reply of ARRAY_REPLIES.filter((name) => LENGTHS[name] === length)) assert.equal(naturalRun(reply, times), choice, reply);
    });
  }
});
