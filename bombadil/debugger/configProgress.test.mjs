// configProgress.ts: a time-limited check (none, open since a time, or met for
// a subject) with the words it leaves in the trace, and a session (annotate.c
// before line 37, annotate.c from there on, or another program).
import { describe, it } from 'node:test';
import { expectCall, expectSameFirst, load } from './configTestKit.mjs';

const { NEW_SESSION, NO_CHECK, checkTransition, checkWords, sessionTransition, workOf } = await load('./configProgress.ts');

const none = { status: 'none' };
const open = (subject, since) => ({ status: 'open', subject, since });
const met = (subject) => ({ status: 'met', subject });
const GONE = { type: 'gone' };
const differed = (subject, now) => ({ type: 'differed', subject, now });
const matched = (subject) => ({ type: 'matched', subject });

const building = (earlyChanges = 0) => ({ status: 'building', earlyChanges });
const settled = (earlyChanges = 0, work = 0) => ({ status: 'settled', earlyChanges, work });
const aside = (work = 0) => ({ status: 'aside', work });
const COMPILED = { type: 'compiled' };
const OTHER = { type: 'otherStarted' };
const REACHED = { type: 'settledReached' };
const TYPE_CHANGED = { type: 'typeChanged' };
const COMPARED = { type: 'drawingCompared' };
const worked = (count) => ({ type: 'worked', count });

describe('checkTransition', () => {
  const next = (state, event, expected, why) => expectCall('checkTransition', checkTransition, [state, event], expected, why);
  const same = (state, event, why) => expectSameFirst('checkTransition', checkTransition, [state, event], why);

  it('a difference opens the check at that time', () => {
    next(NO_CHECK, differed('a', 5), open('a', 5), 'the wait starts when the difference is first seen');
    next(met('a'), differed('a', 7), open('a', 7), 'a new difference of a met check starts a new wait');
  });
  it('the wait of an open check runs on while the same subject differs', () => {
    same(open('a', 5), differed('a', 9), 'the time limit counts from the first difference');
  });
  it('another subject starts a new wait', () => {
    next(open('a', 5), differed('b', 9), open('b', 9), 'the model changed, so the page gets its full time again');
  });
  it('a match meets the check, and stays met', () => {
    next(none, matched('a'), met('a'), 'nothing to wait for');
    next(open('a', 5), matched('a'), met('a'), 'the page caught up');
    next(met('a'), matched('b'), met('b'), 'the new subject matches');
    same(met('a'), matched('a'), 'nothing changed');
  });
  it('with nothing to compare there is no check', () => {
    for (const state of [none, open('a', 5), met('a')]) next(state, GONE, none, 'there is no subject');
  });
});

describe('checkWords', () => {
  const words = (before, after, expected, why) => expectCall('checkWords', checkWords, ['drawing', before, after], expected, why);

  it('counts a check met at once and one met after a wait apart', () => {
    words(none, met('a'), ['drawingMet'], 'it matched in its first state');
    words(met('a'), met('b'), ['drawingMet'], 'a new subject matched in its first state');
    words(open('a', 5), met('a'), ['drawingSettled'], 'it matched after a wait');
  });
  it('says so when an open check loses its subject', () => {
    words(open('a', 5), none, ['drawingCancelled'], 'it was never compared');
    words(open('a', 5), open('b', 9), ['drawingCancelled'], 'only the new subject is waited for');
    words(open('a', 5), met('b'), ['drawingCancelled', 'drawingMet'], 'the old one was cancelled and the new one matched');
  });
  it('says nothing while nothing is decided', () => {
    words(none, none, [], 'no check');
    words(none, open('a', 5), [], 'the wait has only started');
    words(met('a'), open('a', 5), [], 'the wait has only started');
    words(open('a', 5), open('a', 5), [], 'still waiting');
    words(met('a'), met('a'), [], 'it was counted already');
    words(met('a'), none, [], 'a met check was compared');
  });
});

describe('sessionTransition and workOf', () => {
  const next = (state, event, expected, why) => expectCall('sessionTransition', sessionTransition, [state, event], expected, why);
  const same = (state, event, why) => expectSameFirst('sessionTransition', sessionTransition, [state, event], why);

  it('Compile starts a new session from any stage', () => {
    for (const state of [building(2), settled(1, 5), aside(4)]) next(state, COMPILED, NEW_SESSION, 'the page clears its session on Compile');
    expectCall('sessionTransition', sessionTransition, [NEW_SESSION, TYPE_CHANGED], building(1), 'a new session has counted nothing');
  });
  it('before line 37 type changes are counted, and kept on reaching it', () => {
    next(building(1), TYPE_CHANGED, building(2), 'made before line 37');
    next(building(2), REACHED, settled(2, 0), 'the first drawing compared must show them');
    same(building(1), worked(3), 'work counts from line 37 on');
    same(building(1), COMPARED, 'no drawing is compared before line 37');
  });
  it('from line 37 on work is counted, and a comparison clears the early changes', () => {
    next(settled(2, 1), worked(3), settled(2, 4), 'choices and comparisons add up');
    next(settled(2, 4), COMPARED, settled(0, 4), 'the early changes were compared now');
    for (const event of [TYPE_CHANGED, REACHED, OTHER]) same(settled(2, 4), event, 'it no longer counts early changes, and line 37 is reached once');
  });
  it('another program only counts work', () => {
    next(building(1), OTHER, aside(0), 'its drawing is not compared');
    next(aside(1), worked(2), aside(3), 'work counts from its start');
    for (const event of [TYPE_CHANGED, REACHED, COMPARED, OTHER]) same(aside(3), event, 'nothing else matters there');
  });
  it('workOf is 0 before line 37', () => {
    expectCall('workOf', workOf, [building(3)], 0, 'nothing counts yet');
    expectCall('workOf', workOf, [settled(0, 4)], 4, 'its work');
    expectCall('workOf', workOf, [aside(2)], 2, 'its work');
  });
});
