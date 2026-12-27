// endPlan.ts: the ending spec's (3a.4) plan, event by event, and the
// policies its generator chooses by: the days, each game's outcomes, the
// extras once over, the stand-in's mode, and the trace's words for a game.
// Days, titles and outcomes are written out here by hand; inputs are frozen.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze } from './crumbsTestKit.mjs';

const { DAYS, EXTRA_COUNTS, dayOptions, extraOptions, gameWords, gapBefore, isDated, modeOptions, owedMode, owesRest, planTransition, wantsOptions } = await import('./endPlan.ts');
const { ARRAY_REPLIES } = await import('./crumbsChoice.ts');

const asking = { status: 'asking', reply: 'bubble', set: 'choose', how: 'leave', from: 'a1', extras: null };
const swapping = { status: 'swapping', swapsLeft: 2, want: 'goal', partner: null, steps: 1, last: false };
const running = { status: 'running', steps: 1, last: false, ranAt: 100, progress: null };
const playing = (turn, wants = ['below', 'missed']) => ({ status: 'playing', arrival: 'a2', wants, turn });
const over = (extras = ['place', 'share', 'reload'], shared = false) => ({ status: 'over', arrival: 'a2', shared, extras });
const resting = (extras) => ({ status: 'resting', arrival: 'a2', since: 500, extras });
const shown = (arrival, isOver) => ({ type: 'shown', arrival, over: isOver, wants: ['goal', 'below', 'missed'], extras: ['leave'] });
const after = (plan, ...events) => events.reduce((now, event) => planTransition(deepFreeze(now), deepFreeze(event)), structuredClone(plan));

describe('planTransition', () => {
  const moved = (progress) => ({ type: 'moved', progress });
  const table = [
    ['takes no crumb before the day is set', asking, [shown('a2', false)], asking],
    ['sets the day, then plays the next fresh crumb', asking, [{ type: 'set', from: null }, shown('a2', false)], playing(null, ['goal', 'below', 'missed'])],
    ['does not take the crumb shown when the day was set', asking, [{ type: 'set', from: 'a5' }, shown('a5', false)], { ...asking, set: 'done', from: 'a5' }],
    ['keeps the crumb it is leaving off /', asking, [{ type: 'set', from: null }, shown('a1', true)], { ...asking, set: 'done' }],
    ['closes a crumb that comes back over, with new extras', asking, [{ type: 'set', from: null }, shown('a2', true)], over(['leave'])],
    ['sets once', { ...asking, set: 'done' }, [{ type: 'set', from: 'a9' }], { ...asking, set: 'done' }],
    ['chooses a day to forget the days for', over(), [{ type: 'chose', reply: 'quicksort', forget: true, how: 'reload' }],
      { status: 'asking', reply: 'quicksort', set: 'forget', how: 'reload', from: 'a2', extras: null }],
    ['chooses again without forgetting which crumb it left', asking, [{ type: 'chose', reply: 'avl', forget: false, how: 'reload' }], { ...asking, reply: 'avl', how: 'reload' }],
    ['plans a turn with the first outcome wanted', playing(null), [{ type: 'planned', turn: swapping }], playing(swapping, ['missed'])],
    ['keeps the turn it has', playing(running), [{ type: 'planned', turn: swapping }], playing(running)],
    ['counts a swap and forgets its partner', playing(swapping), [{ type: 'aimed', partner: 3 }, { type: 'swapped' }], playing({ ...swapping, swapsLeft: 1 })],
    ['never owes less than no swaps', playing({ ...swapping, swapsLeft: 0 }), [{ type: 'swapped' }], playing({ ...swapping, swapsLeft: 0 })],
    ['runs, noting when', playing(swapping), [{ type: 'ran', at: 100 }], playing(running)],
    ['does not count the first caption seen', playing(running), [moved('1')], playing({ ...running, progress: '1' })],
    ['counts each new caption once, down to none', playing(running), [moved('1'), moved('2'), moved('2'), moved('3')], playing({ ...running, progress: '3', steps: 0 })],
    ['is ready for the next turn when the try ends', playing(running), [{ type: 'ended' }], playing(null)],
    ['does not end a turn that never ran', playing(swapping), [{ type: 'ended' }], playing(swapping)],
    ['is over with the extras given', playing(running), [{ type: 'over', extras: ['frozenRun'] }], over(['frozenRun'])],
    ['shares before any extra', over(), [{ type: 'extraDone' }, { type: 'shared' }, { type: 'extraDone' }], over(['share', 'reload'], true)],
    ['shares once', over([], true), [{ type: 'shared' }], over([], true)],
    ['does no extra it does not have', over([], true), [{ type: 'extraDone' }], over([], true)],
    ['leaves for the same day, keeping the extras after', over(['reload', 'share'], true), [{ type: 'leaving', reply: 'avl', how: 'reload' }],
      { status: 'asking', reply: 'avl', set: 'done', how: 'reload', from: 'a2', extras: ['share'] }],
    ['comes back over to the extras it kept', over(['leave', 'frozenSlot'], true), [{ type: 'leaving', reply: 'avl', how: 'leave' }, shown('a3', true)],
      { status: 'over', arrival: 'a3', shared: false, extras: ['frozenSlot'] }],
    ['comes back to a fresh game when the crumb is undated', over(['reload'], true), [{ type: 'leaving', reply: 'undated', how: 'reload' }, shown('a3', false)],
      { status: 'playing', arrival: 'a3', wants: ['goal', 'below', 'missed'], turn: null }],
    ['shares with a stand-in owed before the extras', over(['reload'], true), [{ type: 'owed' }], over(['share', 'reload'], true)],
    ['owes nothing before the first Share', over(['reload']), [{ type: 'owed' }], over(['reload'])],
    ['rests once shared, keeping its extras', over(['share'], true), [{ type: 'rest', at: 500 }], resting(['share'])],
    ['does not rest before the first Share', over(['share']), [{ type: 'rest', at: 500 }], over(['share'])],
    ['goes on with the extras after resting', resting(['share', 'leave']), [{ type: 'rested' }, { type: 'extraDone' }], over(['leave'], true)],
    ['does no extra while resting', resting(['share']), [{ type: 'extraDone' }, { type: 'shared' }, { type: 'rest', at: 900 }], resting(['share'])],
    ['can choose the next day while resting', resting([]), [{ type: 'chose', reply: 'avl', forget: false, how: 'reload' }],
      { status: 'asking', reply: 'avl', set: 'choose', how: 'reload', from: 'a2', extras: null }],
    ['leaves only once over', playing(null), [{ type: 'leaving', reply: 'avl', how: 'leave' }], playing(null)],
  ];
  for (const [name, plan, events, next] of table) it(name, () => assert.deepEqual(after(plan, ...events), next));
});

const weightOf = (options, match) => options.filter(([, value]) => match(value)).reduce((sum, [weight]) => sum + weight, 0);
const wholeWeights = (options) => options.every(([weight]) => Number.isInteger(weight) && weight >= 0);

describe('dayOptions', () => {
  const never = () => 0;
  const once = () => 1;
  const day = (reply) => (choice) => choice.reply === reply && !choice.forget;
  const forgets = (choice) => choice.forget;
  it('knows the dated array days, by date', () => {
    assert.deepEqual(DAYS, ['quicksort', 'bubble', 'insertion', 'avl', 'forced-order', 'upset']);
    assert.deepEqual(ARRAY_REPLIES.filter(isDated).sort(), [...DAYS].sort());
    assert.equal(isDated('undated'), false);
  });
  it('with nothing finished, mostly the earliest day, and never forgets', () => {
    const options = dayOptions([], once, true);
    assert.ok(wholeWeights(options));
    assert.ok(weightOf(options, day('quicksort')) > weightOf(options, (choice) => choice.reply !== 'quicksort') );
    assert.equal(weightOf(options, forgets), 0);
  });
  it('mostly the day after the latest finished one, whatever order they were finished in', () => {
    const options = dayOptions(deepFreeze(['insertion', 'quicksort', 'bubble']), once, true);
    assert.ok(weightOf(options, day('avl')) > weightOf(options, (choice) => choice.reply !== 'avl' || choice.forget));
  });
  it('now and then a gap, a finished day, the undated crumb, or forgetting', () => {
    const options = dayOptions(['quicksort', 'bubble', 'insertion'], once, true);
    for (const reply of ['forced-order', 'upset', 'quicksort', 'bubble', 'undated']) assert.ok(weightOf(options, day(reply)) > 0, reply);
    assert.ok(weightOf(options, forgets) > 0);
  });
  it('a gap is filled first, once there was one', () => {
    const options = dayOptions(['quicksort', 'insertion', 'avl'], once, true);
    assert.ok(weightOf(options, day('bubble')) > weightOf(options, (choice) => choice.reply !== 'bubble' || choice.forget));
  });
  it('until there was a gap, mostly leaves one', () => {
    const heaviest = (finished) => dayOptions(finished, once, false).reduce((most, option) => (option[0] > most[0] ? option : most))[1].reply;
    assert.equal(heaviest([]), 'quicksort', 'nothing to leave a gap after');
    assert.equal(heaviest(['quicksort']), 'insertion');
    assert.equal(heaviest(['quicksort', 'bubble']), 'avl');
    assert.equal(heaviest(['forced-order']), 'upset', 'no day left to skip to');
  });
  it('when the latest is the last day, no day is next', () => {
    const options = dayOptions(['upset'], once, true);
    assert.equal(new Set(options.filter(([, c]) => DAYS.includes(c.reply) && c.reply !== 'upset').map(([w]) => w)).size, 1);
  });
  it('never forgets before three days are finished, so a longer streak can come up', () => {
    for (const finished of [[], ['quicksort'], ['quicksort', 'insertion']]) assert.equal(weightOf(dayOptions(finished, once, true), forgets), 0);
  });
  it('forgets, and only forgets, when every day is finished', () => {
    assert.deepEqual(dayOptions([...DAYS], once, true), [[1, { reply: 'quicksort', forget: true }]]);
  });
  it('with two days finished, mostly the undated crumb until it was shown', () => {
    const isUndated = day('undated');
    const options = dayOptions(['quicksort', 'insertion'], (reply) => (reply === 'undated' ? 0 : 1), false);
    assert.ok(weightOf(options, isUndated) > 4 * weightOf(options, (choice) => !isUndated(choice)));
  });
  it('the undated crumb is not hurried before two days are finished, as only then it could show a streak of them', () => {
    assert.equal(weightOf(dayOptions(['quicksort'], never, false), day('undated')), weightOf(dayOptions(['quicksort'], once, false), day('undated')));
  });
  it('a template not shown yet weighs more', () => {
    const shown = (reply) => (reply === 'avl' ? 0 : 1);
    assert.ok(weightOf(dayOptions(['quicksort'], shown, true), day('avl')) > weightOf(dayOptions(['quicksort'], once, true), day('avl')));
  });
});

describe('gapBefore', () => {
  const table = [
    [['quicksort'], 'quicksort', false], [['quicksort', 'bubble'], 'bubble', false], [['quicksort', 'insertion'], 'insertion', true],
    [['quicksort', 'insertion', 'avl'], 'avl', true], [['quicksort', 'avl'], 'avl', false], [['bubble', 'quicksort', 'avl', 'forced-order'], 'forced-order', true],
    [['quicksort', 'insertion'], 'quicksort', false], [['undated'], 'undated', false],
  ];
  for (const [finished, reply, gap] of table) it(`${finished.join(', ')}: ${gap ? 'one' : 'none'} before ${reply}`, () => assert.equal(gapBefore(deepFreeze(finished), reply), gap));
});

describe('wantsOptions', () => {
  const CAN_MISS = { quicksort: false, undated: false, avl: false, bubble: true, insertion: true, 'forced-order': true, upset: true };
  for (const reply of ARRAY_REPLIES) {
    it(`${reply}: three tries each, whole weights, ${CAN_MISS[reply] ? 'with' : 'without'} misses`, () => {
      const options = wantsOptions(reply, () => true);
      assert.ok(wholeWeights(options) && options.length > 0);
      for (const [, wants] of options) assert.equal(wants.length, 3);
      const misses = weightOf(options, (wants) => wants.includes('missed'));
      assert.equal(misses > 0, CAN_MISS[reply]);
      // The best is often not the last try.
      assert.ok(weightOf(options, (wants) => wants.indexOf('goal') >= 0 && wants.indexOf('goal') < 2) > 0);
    });
  }
  for (const reply of ['bubble', 'insertion', 'forced-order', 'upset']) {
    it(`${reply}: a miss after the goal, and all three missed, come up`, () => {
      const options = wantsOptions(reply, () => true);
      assert.ok(weightOf(options, (wants) => wants.some((want, i) => want === 'missed' && wants[i - 1] === 'goal')) > 0);
      assert.ok(weightOf(options, (wants) => wants.every((want) => want === 'missed')) > 0);
    });
  }
  it('all three missed, or the goal and then the last missed, weighs most until a game went so', () => {
    const games = { allMissed: (wants) => wants.every((want) => want === 'missed'), goalThenMissed: (wants) => wants.includes('goal') && wants[2] === 'missed' };
    for (const reply of ['bubble', 'insertion', 'forced-order', 'upset']) {
      for (const [word, game] of Object.entries(games)) {
        const options = wantsOptions(reply, (had) => had !== word);
        assert.ok(weightOf(options, game) > weightOf(options, (wants) => !game(wants)), `${reply}: ${word}`);
      }
    }
  });
  for (const reply of ['insertion', 'upset']) {
    it(`${reply}: never wants the goal at the first try, three swaps from its start`, () => {
      assert.equal(weightOf(wantsOptions(reply, () => true), (wants) => wants[0] === 'goal'), 0);
    });
  }
});

describe('extras', () => {
  it('1 to 4, by whole weights', () => {
    assert.ok(wholeWeights(EXTRA_COUNTS));
    assert.deepEqual(EXTRA_COUNTS.map(([, count]) => count).sort(), [1, 2, 3, 4]);
  });
  it('every kind comes up; another stand-in is shared with at once; Share twice in a row', () => {
    const options = extraOptions(true, () => true);
    assert.ok(wholeWeights(options));
    const kinds = new Set(options.flatMap(([, extras]) => extras));
    assert.deepEqual([...kinds].sort(), ['frozenRun', 'frozenSlot', 'leave', 'place', 'reload', 'share']);
    for (const [, extras] of options) if (extras.includes('place')) assert.deepEqual(extras, ['place', 'share']);
    assert.ok(options.some(([, extras]) => extras.join() === 'share,share'));
  });
  it('a way back not taken yet weighs most, until a finished game came back by it', () => {
    const weights = (cameBack, dated = true) => Object.fromEntries(extraOptions(dated, cameBack).map(([weight, extras]) => [extras.join(), weight]));
    const most = (byKind, way) => Object.entries(byKind).every(([kind, weight]) => kind === way || weight < byKind[way]);
    assert.ok(most(weights((way) => way === 'leave'), 'reload'));
    assert.ok(most(weights((way) => way === 'reload'), 'leave'));
    assert.ok(!most(weights(() => true), 'reload') && !most(weights(() => true), 'leave'));
    // An undated crumb never comes back over: weighing more there would only ask for it again and again.
    for (const cameBack of [true, false]) {
      const undated = weights(() => cameBack, false);
      assert.ok(undated.reload > 0 && undated.reload < weights(() => true).reload);
      assert.ok(undated.leave > 0 && undated.leave < weights(() => true).leave);
    }
  });
  it('rests on Copied! and on the failure once each, never on an empty note', () => {
    const owed = (...rested) => ['quiet', 'copied', 'failed'].filter((note) => owesRest(note, new Set(rested)));
    assert.deepEqual(owed(), ['copied', 'failed']);
    assert.deepEqual(owed('copied'), ['failed']);
    assert.deepEqual(owed('copied', 'failed'), []);
  });
});

describe('modeOptions', () => {
  const none = () => 0;
  const modeWeight = (options, mode) => weightOf(options, (m) => m === mode);
  it('every mode can come up, by whole weights', () => {
    for (const note of ['quiet', 'copied', 'failed']) {
      const options = modeOptions(note, none);
      assert.ok(wholeWeights(options));
      for (const mode of ['copies', 'refuses', 'missing']) assert.ok(modeWeight(options, mode) > 0, `${note}: ${mode}`);
    }
  });
  it('turns away from the note', () => {
    const copied = modeOptions('copied', none);
    assert.ok(modeWeight(copied, 'refuses') + modeWeight(copied, 'missing') > 2 * modeWeight(copied, 'copies'));
    const failed = modeOptions('failed', none);
    assert.ok(modeWeight(failed, 'copies') > modeWeight(failed, 'refuses') + modeWeight(failed, 'missing'));
  });
  it('the mode shared least weighs more', () => {
    const options = modeOptions('quiet', (mode) => (mode === 'missing' ? 0 : 3));
    assert.ok(modeWeight(options, 'missing') > modeWeight(options, 'copies'));
  });
});

describe('owedMode', () => {
  const owed = (note, ...turned) => owedMode(note, (mode) => turned.includes(mode));
  it('turns each note every way that changes it, once', () => {
    assert.equal(owed('copied'), 'refuses');
    assert.equal(owed('copied', 'refuses'), 'missing');
    assert.equal(owed('copied', 'refuses', 'missing'), null);
    assert.equal(owed('failed'), 'copies');
    assert.equal(owed('failed', 'copies'), null);
    assert.equal(owed('quiet'), null, 'the first Share is not a turn');
  });
});

describe('gameWords', () => {
  const solved = (score, goal) => ({ kind: 'solved', score, goal });
  const missed = { kind: 'missed', reason: 'Took 5 passes — needed 4' };
  const table = [
    ['best last', [solved(9, false), solved(10, false), solved(11, true)], ['outcomes:below,below,goal']],
    ['a tie at the end is the best', [solved(11, true), solved(9, false), solved(11, true)], ['outcomes:goal,below,goal']],
    ['best not last', [solved(11, true), solved(9, false), solved(10, false)], ['outcomes:goal,below,below', 'bestNotLast']],
    ['a miss after the goal', [solved(9, false), solved(11, true), missed], ['outcomes:below,goal,missed', 'bestNotLast', 'missAfterSolved', 'missAfterGoal', 'goalThenMissed']],
    ['a miss after a solved try below the goal', [missed, solved(9, false), missed], ['outcomes:missed,below,missed', 'bestNotLast', 'missAfterSolved']],
    ['the goal, then two misses', [solved(11, true), missed, missed], ['outcomes:goal,missed,missed', 'bestNotLast', 'missAfterSolved', 'missAfterGoal', 'goalThenMissed']],
    ['all missed', [missed, missed, missed], ['outcomes:missed,missed,missed', 'allMissed']],
  ];
  for (const [name, tries, words] of table) it(name, () => assert.deepEqual(gameWords(deepFreeze(tries)), words));
});
