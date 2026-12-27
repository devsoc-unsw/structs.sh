// endDays.ts: the days finished in this browser, as the spec knows them (3a.4).
// finishDay keeps a dated reply's finished game and never an undated one;
// streakOf counts the finished days in a row up to this crumb's date (or up to
// the day before while it is not finished), by the calendar and not by the order
// they were finished in; daysFrom reads them back from text. The fixture crumbs'
// dates run 2026-10-03 (quicksort) to 2026-10-08 (upset), by hand. Every input
// is deep-frozen, so a function that mutates one throws.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deepFreeze, expectCall, expectSame, show } from './crumbsTestKit.mjs';
import { DATED_ARRAY, GAMES, daysWith, finished, solved, streakByHand } from './endTestKit.mjs';

const { daysFrom, finishDay, streakOf } = await import('./endDays.ts');

const UNDATED = ['undated', 'slow-undated'];
const streak = (days, reply, expected, why) => expectCall('streakOf', streakOf, [days, reply], expected, why);

describe('finishDay', () => {
  it('keeps a dated reply\'s game under its name, in a new object', () => {
    for (const reply of DATED_ARRAY) {
      expectCall('finishDay', finishDay, [{}, reply, finished(reply)], { [reply]: finished(reply) }, `${reply} has a date`);
    }
  });
  it('adds to the days already finished and keeps them', () => {
    const days = daysWith('quicksort', 'avl');
    expectCall('finishDay', finishDay, [days, 'bubble', finished('bubble')], { ...daysWith('quicksort', 'avl'), bubble: finished('bubble') }, 'the other days stay');
  });
  it('a reply finished again keeps its newest game', () => {
    const newer = { values: [1, 2, 3, 4, 5, 6, 7, 8], tries: [solved(1, false), solved(2, false), solved(3, false)] };
    expectCall('finishDay', finishDay, [daysWith('bubble', 'insertion'), 'bubble', newer], { bubble: newer, insertion: finished('insertion') }, 'the days hold this reply\'s game as just finished');
  });
  it('never keeps an undated reply: the same object', () => {
    for (const reply of UNDATED) {
      expectSame('finishDay', finishDay, [{}, reply, finished(reply)], `${reply} has no date`);
      expectSame('finishDay', finishDay, [daysWith('quicksort', 'bubble'), reply, finished(reply)], `${reply} has no date, so the days stay as they were`);
    }
  });
  it('does not change the days it was given', () => {
    const days = deepFreeze(daysWith('quicksort'));
    const before = JSON.stringify(days);
    const after = finishDay(days, 'bubble', deepFreeze(finished('bubble')));
    assert.equal(JSON.stringify(days), before, 'the days given are the same as before');
    assert.notEqual(after, days, 'a new day is a new object');
  });
});

describe('streakOf: by hand', () => {
  it('is null for the undated crumb, whatever was finished', () => {
    for (const reply of UNDATED) {
      streak({}, reply, null, `${reply} has no date`);
      streak(daysWith(...DATED_ARRAY), reply, null, `${reply} has no date, even with every other day finished`);
    }
  });
  it('is 0 for every dated crumb when nothing is finished', () => {
    for (const reply of DATED_ARRAY) streak({}, reply, 0, `nothing is finished, so ${reply} has no streak`);
  });
  it('counts one finished day: that day, and the day after while it is not finished', () => {
    const days = daysWith('bubble');
    const table = { quicksort: 0, bubble: 1, insertion: 1, avl: 0, 'forced-order': 0, upset: 0 };
    for (const [reply, expected] of Object.entries(table)) {
      streak(days, reply, expected, `only bubble (10-04) is finished: ${reply} counts ${expected}`);
    }
  });
  it('goes by date, not by the order the days were finished in', () => {
    const outOfOrder = { avl: finished('avl'), quicksort: finished('quicksort'), insertion: finished('insertion'), bubble: finished('bubble') };
    const table = { quicksort: 1, bubble: 2, insertion: 3, avl: 4, 'forced-order': 4, upset: 0 };
    for (const [reply, expected] of Object.entries(table)) {
      streak(outOfOrder, reply, expected, `10-03 to 10-06 are finished, avl first: ${reply} counts ${expected}`);
    }
  });
  it('a gap breaks the streak', () => {
    const days = daysWith('quicksort', 'insertion', 'avl', 'upset');
    const table = { quicksort: 1, bubble: 1, insertion: 1, avl: 2, 'forced-order': 2, upset: 1 };
    for (const [reply, expected] of Object.entries(table)) {
      streak(days, reply, expected, `10-04 and 10-07 are not finished: ${reply} counts ${expected}`);
    }
  });
  it('finished days after this crumb\'s date do not count', () => {
    const days = daysWith('insertion', 'avl', 'forced-order', 'upset');
    streak(days, 'quicksort', 0, 'every finished day is after quicksort\'s 10-03');
    streak(days, 'bubble', 0, 'bubble is not finished and 10-03 is not either; the days after do not count');
    streak(days, 'insertion', 1, 'only insertion itself counts, not the days after it');
    streak(days, 'avl', 2, 'insertion and avl; forced-order and upset are after it');
  });
  it('a crumb not finished today counts up to the day before', () => {
    const days = daysWith('quicksort', 'bubble', 'insertion', 'avl', 'forced-order');
    streak(days, 'upset', 5, 'upset is not finished: the five days before it');
    streak(daysWith('quicksort', 'bubble', 'insertion', 'avl', 'upset'), 'forced-order', 4, 'forced-order is not finished: the four days before; upset is after');
  });
  it('every day finished makes a streak of six on the last', () => {
    const days = daysWith(...DATED_ARRAY);
    DATED_ARRAY.forEach((reply, k) => streak(days, reply, k + 1, `every day up to ${reply} is finished`));
  });
  it('a slow- reply has its crumb\'s date', () => {
    streak(daysWith('slow-quicksort', 'bubble'), 'insertion', 2, 'slow-quicksort is 10-03 too');
    streak(daysWith('quicksort', 'bubble'), 'slow-bubble', 2, 'slow-bubble is 10-04, and finished');
    streak(daysWith('quicksort'), 'slow-insertion', 0, 'slow-insertion is 10-05: 10-04 is not finished');
  });
  it('does not change the days it was given', () => {
    const days = deepFreeze(daysWith('quicksort', 'bubble'));
    const before = JSON.stringify(days);
    streakOf(days, 'insertion');
    assert.equal(JSON.stringify(days), before, 'the days given are the same as before');
  });
});

describe('streakOf: every set of finished days', () => {
  it('matches the count by hand for all 64 sets, in two orders, for every crumb', () => {
    let checked = 0;
    for (let mask = 0; mask < 1 << DATED_ARRAY.length; mask += 1) {
      const names = DATED_ARRAY.filter((_, k) => mask & (1 << k));
      for (const order of [names, [...names].reverse()]) {
        const days = deepFreeze(daysWith(...order));
        for (const reply of [...DATED_ARRAY, 'undated']) {
          const expected = streakByHand(days, reply);
          assert.equal(streakOf(days, reply), expected, `streakOf(${show(order)}, ${reply}) should be ${expected}`);
          checked += 1;
        }
      }
    }
    assert.equal(checked, 64 * 2 * 7, 'every set was checked');
  });
});

describe('daysFrom', () => {
  it('none for null', () => assert.deepEqual(daysFrom(null), {}, 'daysFrom(null) should be no days'));
  it('none for the text of no days', () => assert.deepEqual(daysFrom('{}'), {}, 'daysFrom("{}") should be no days'));
  it('reads back the days JSON.stringify wrote', () => {
    const sets = [daysWith('bubble'), daysWith('upset', 'quicksort', 'avl'), daysWith(...DATED_ARRAY)];
    for (const days of sets) {
      assert.deepEqual(daysFrom(JSON.stringify(days)), days, `daysFrom should read back ${show(days)}`);
    }
  });
  it('days read back count the same streak', () => {
    const days = daysFrom(JSON.stringify(daysWith('quicksort', 'bubble', 'insertion')));
    assert.equal(streakOf(days, 'insertion'), 3, 'three days in a row read back from text');
    assert.deepEqual(days.bubble.tries, GAMES.bubble, 'bubble\'s tries read back');
  });
});
