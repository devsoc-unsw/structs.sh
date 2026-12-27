// swapChecks.ts: what the page must show while the player swaps numbers (3a.2).
// slotsDifference checks the editor (slots and the live line), stagesDifference
// the drawings and readouts that follow the arrangement, triesDifference that a
// swap uses no try. Each is null for the right page and says something for a
// wrong one; the words are not pinned. What the page must show is written out
// here by hand, with the two formulas (out-of-order pairs, increasing run) as a
// separate simple reference. Every input is deep-frozen, so a mutation throws.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ARRAY_NAMES, LOCKED_OF, START_OF, copy, deepFreeze, expectCall, seededRandom, show, shuffledFree } from './crumbsTestKit.mjs';

const { slotsDifference, stagesDifference, triesDifference, readoutsBefore, drawingsBefore, inReadingOrder, valuesInPlace } = await import('./swapChecks.ts');

// What the page must show, by hand -------------------------------------------------
const plain = (reply) => reply.replace(/^slow-/, '');
/** Pairs i < j with a larger value first, counted the slow way. */
const pairsByHand = (values) => {
  let count = 0;
  for (let i = 0; i < values.length; i += 1) for (let j = i + 1; j < values.length; j += 1) if (values[i] > values[j]) count += 1;
  return count;
};
/** The longest run of neighbours that increase: cut the list where it falls, take the longest piece. */
const runByHand = (values) => {
  const pieces = [[]];
  values.forEach((v, i) => { if (i > 0 && values[i - 1] >= v) pieces.push([]); pieces.at(-1).push(v); });
  return Math.max(...pieces.map((piece) => piece.length));
};
const zero = (label) => ({ label, value: '0' });
const READOUTS = {
  quicksort: () => [zero('Comparisons')],
  bubble: () => [zero('Swaps'), zero('Passes'), { label: 'Target passes', value: '4' }],
  insertion: (v) => [{ label: 'Out-of-order pairs', value: String(pairsByHand(v)) }, zero('Insertion comparisons'), zero('Merge comparisons')],
  avl: () => [zero('Rotations')],
  'forced-order': (v) => [{ label: 'Increasing run', value: String(runByHand(v)) }],
  upset: () => [zero('Margin'), zero('BST nodes passed'), zero('AVL nodes passed')],
};
READOUTS.undated = READOUTS.quicksort;
const bars = (id) => (v) => ({ id, labels: v.map(String) });
const empty = (id) => () => ({ id, labels: [] });
const DRAWINGS = {
  quicksort: [bars('visualiser-canvas')],
  bubble: [bars('visualiser-canvas')],
  insertion: [bars('crumbs-insertion-canvas'), bars('crumbs-merge-canvas')],
  avl: [empty('visualiser-canvas')],
  'forced-order': [empty('visualiser-canvas')],
  upset: [empty('crumbs-bst-canvas'), empty('crumbs-avl-canvas')],
};
DRAWINGS.undated = DRAWINGS.quicksort;
const readoutsFor = (reply, values) => READOUTS[plain(reply)](values);
const drawingsFor = (reply, values) => DRAWINGS[plain(reply)].map((draw) => draw(values));

/** The right page for a playing watch. */
const seenOf = (watch) => ({
  slots: watch.values.map((value, i) => {
    const locked = LOCKED_OF[plain(watch.reply)].includes(i);
    return { value: String(value), locked, pressed: locked ? null : String(watch.status === 'picked' && watch.slot === i) };
  }),
  announced: watch.announced,
  drawings: drawingsFor(watch.reply, watch.values),
  readouts: readoutsFor(watch.reply, watch.values),
  triesLeft: '3',
  chips: ['–', '–', '–'],
  run: 'on',
  skip: 'off',
  share: 'missing',
  score: null,
});

const free = (reply, values, announced = '') => ({ status: 'free', reply, values, announced });
const picked = (reply, values, slot, announced = '') => ({ status: 'picked', reply, values, announced, slot });
const freeSlotsOf = (reply) => START_OF[plain(reply)].map((_, i) => i).filter((i) => !LOCKED_OF[plain(reply)].includes(i));
const swapped = (values, i, j) => values.map((v, k) => (k === i ? values[j] : k === j ? values[i] : v));
/** Each reply's watches: at the start, picked, and after a swap of its first and last free slots. */
const watchesOf = (reply) => {
  const start = START_OF[plain(reply)];
  const slots = freeSlotsOf(reply);
  const [a, b] = [slots[0], slots.at(-1)];
  const moved = swapped(start, a, b);
  return {
    start, a, b, moved,
    list: [free(reply, start), picked(reply, start, a), picked(reply, start, b), free(reply, moved, `Swapped ${start[a]} and ${start[b]}`), picked(reply, moved, slots[1], `Swapped ${start[a]} and ${start[b]}`)],
  };
};
const CHECKS = { slotsDifference, stagesDifference, triesDifference };
const NAMES = [...ARRAY_NAMES, ...ARRAY_NAMES.map((name) => `slow-${name}`)];

/** `fn(watch, seen)` on frozen inputs is null (or not), with `why` saying what is shown. */
const expectNull = (fnName, watch, seen, why) => {
  const got = CHECKS[fnName](deepFreeze(watch), deepFreeze(seen));
  assert.equal(got, null, `${fnName} should be null for ${show(watch)} because ${why}; it said ${show(got)}`);
};
const expectDiff = (fnName, watch, seen, wrong) => {
  const got = CHECKS[fnName](deepFreeze(watch), deepFreeze(seen));
  assert.equal(typeof got, 'string', `${fnName} should name a difference for ${show(watch)}: ${wrong}; got ${show(got)}`);
  assert.ok(got.length > 0, `${fnName}'s difference for "${wrong}" should say something`);
};
/** The right page for `watch` with `change` made to a copy of it. */
const wrongPage = (watch, change) => { const seen = copy(seenOf(watch)); change(seen); return seen; };

describe('readoutsBefore and drawingsBefore', () => {
  it('give each reply its readouts and drawings at the start, slow- names too', () => {
    for (const name of NAMES) {
      const start = START_OF[plain(name)];
      expectCall('readoutsBefore', readoutsBefore, [name, start], readoutsFor(name, start), `${name}'s readouts before any run`);
      expectCall('drawingsBefore', drawingsBefore, [name, start], drawingsFor(name, start), `${name}'s drawings before any run`);
    }
  });
  it('count the out-of-order pairs and the increasing run of the fixtures\' arrangements', () => {
    const pairs = [[[5, 3, 8, 1, 7, 2, 6, 4], 15], [[5, 3, 1, 6, 7, 2, 8, 4], 11], [[5, 3, 2, 6, 7, 1, 4, 8], 11], [[1, 3, 2, 4, 7, 5, 6, 8], 3], [[8, 7, 6, 5, 4, 3, 2, 1], 28]];
    for (const [values, count] of pairs) {
      expectCall('readoutsBefore', readoutsBefore, ['insertion', values], [{ label: 'Out-of-order pairs', value: String(count) }, zero('Insertion comparisons'), zero('Merge comparisons')], `${show(values)} has ${count} pairs with a larger value first`);
    }
    const runs = [[[3, 6, 9, 1, 2, 5, 4, 7, 8, 10], 4], [[6, 3, 9, 5, 1, 2, 4, 7, 8, 10], 6], [[6, 9, 3, 1, 2, 4, 5, 7, 8, 10], 7], [[1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 10], [[10, 9, 8, 7, 6, 5, 4, 3, 2, 1], 1], [[2, 3, 1, 4, 5, 6, 7, 8, 10, 9], 7]];
    for (const [values, run] of runs) {
      expectCall('readoutsBefore', readoutsBefore, ['forced-order', values], [{ label: 'Increasing run', value: String(run) }], `${show(values)}'s longest increasing run is ${run}`);
    }
  });
  it('follow any arrangement, against the reference', () => {
    const random = seededRandom(3202);
    for (let round = 0; round < 40; round += 1) {
      for (const name of ARRAY_NAMES) {
        const values = shuffledFree(START_OF[name], LOCKED_OF[name], random);
        expectCall('readoutsBefore', readoutsBefore, [name, values], readoutsFor(name, values), `${name}'s readouts for ${show(values)}`);
        expectCall('drawingsBefore', drawingsBefore, [name, values], drawingsFor(name, values), `${name}'s drawings for ${show(values)}`);
      }
    }
  });
});

describe('no check looks while away or loading', () => {
  it('all three are null whatever is seen', () => {
    const anyPage = seenOf(free('bubble', START_OF.bubble));
    const wrong = { ...copy(anyPage), slots: [], triesLeft: '0', run: 'missing', drawings: [] };
    for (const watch of [{ status: 'away' }, { status: 'loading' }]) {
      for (const seen of [null, anyPage, wrong]) {
        for (const fnName of Object.keys(CHECKS)) expectNull(fnName, watch, seen, `the watch is ${watch.status}, so there is nothing to compare`);
      }
    }
  });
});

describe('the right page', () => {
  for (const name of NAMES) {
    it(`passes all three checks for ${name}, picked or not, before and after a swap`, () => {
      for (const watch of watchesOf(name).list) {
        for (const fnName of Object.keys(CHECKS)) expectNull(fnName, watch, seenOf(watch), 'the page shows exactly what the watch says');
      }
    });
  }
});

describe('no game shown while playing', () => {
  it('is a difference for all three checks', () => {
    for (const name of ARRAY_NAMES) {
      for (const watch of watchesOf(name).list) {
        for (const fnName of Object.keys(CHECKS)) expectDiff(fnName, watch, null, 'the watch is playing but the page shows no game');
      }
    }
  });
});

describe('slotsDifference: one thing wrong', () => {
  for (const name of ARRAY_NAMES) {
    it(`catches each wrong slot of ${name}`, () => {
      for (const watch of watchesOf(name).list) {
        const wrong = (what, change) => expectDiff('slotsDifference', watch, wrongPage(watch, change), what);
        watch.values.forEach((value, i) => {
          wrong(`slot ${i} shows ${value + 100}, not ${value}`, (s) => { s.slots[i].value = String(value + 100); });
          const isLocked = LOCKED_OF[name].includes(i);
          if (isLocked) {
            wrong(`locked slot ${i} is shown free`, (s) => { s.slots[i].locked = false; });
            wrong(`locked slot ${i} is shown free and unpressed`, (s) => { s.slots[i] = { ...s.slots[i], locked: false, pressed: 'false' }; });
            wrong(`locked slot ${i} has aria-pressed false`, (s) => { s.slots[i].pressed = 'false'; });
            wrong(`locked slot ${i} has aria-pressed true`, (s) => { s.slots[i].pressed = 'true'; });
          } else {
            const isPicked = watch.status === 'picked' && watch.slot === i;
            wrong(`free slot ${i} is shown locked`, (s) => { s.slots[i].locked = true; });
            wrong(`free slot ${i} is shown locked with no aria-pressed`, (s) => { s.slots[i] = { ...s.slots[i], locked: true, pressed: null }; });
            wrong(`free slot ${i} has no aria-pressed`, (s) => { s.slots[i].pressed = null; });
            wrong(`slot ${i} has aria-pressed ${isPicked ? 'false but is picked' : 'true but is not picked'}`, (s) => { s.slots[i].pressed = String(!isPicked); });
          }
        });
        wrong('the values of the first two slots are the other way round', (s) => { [s.slots[0].value, s.slots[1].value] = [s.slots[1].value, s.slots[0].value]; });
        wrong('the last slot is missing', (s) => { s.slots.pop(); });
        wrong('the first slot is missing', (s) => { s.slots.shift(); });
        wrong('there is an extra slot', (s) => { s.slots.push({ value: '99', locked: false, pressed: 'false' }); });
        wrong('there are no slots', (s) => { s.slots = []; });
        if (watch.announced === '') {
          wrong('the live line speaks before any swap', (s) => { s.announced = `Swapped ${watch.values[0]} and ${watch.values[2]}`; });
        } else {
          wrong('the live line is empty after a swap', (s) => { s.announced = ''; });
          wrong('the live line says an older swap', (s) => { s.announced = 'Swapped 1 and 2'; });
          const [, a, b] = /^Swapped (\d+) and (\d+)$/.exec(watch.announced);
          wrong('the live line has the two values the wrong way round', (s) => { s.announced = `Swapped ${b} and ${a}`; });
        }
      }
    });
  }
  it('catches two picked slots, and a pick while nothing is picked', () => {
    for (const name of ARRAY_NAMES) {
      const [a, b] = freeSlotsOf(name);
      const watch = picked(name, START_OF[name], a);
      expectDiff('slotsDifference', watch, wrongPage(watch, (s) => { s.slots[b].pressed = 'true'; }), `${name}: slots ${a} and ${b} are both pressed`);
      const none = free(name, START_OF[name]);
      expectDiff('slotsDifference', none, seenOf(watch), `${name}: nothing is picked, yet slot ${a} is pressed`);
      expectDiff('slotsDifference', watch, seenOf(none), `${name}: slot ${a} is picked, yet nothing is pressed`);
    }
  });
  it('catches the arrangement before the swap (a stale editor)', () => {
    for (const name of ARRAY_NAMES) {
      const { start, list } = watchesOf(name);
      const after = list[3];
      expectDiff('slotsDifference', after, { ...seenOf(after), slots: seenOf(free(name, start)).slots }, `${name}: the slots still show the start after a swap`);
    }
  });
});

describe('stagesDifference: one thing wrong', () => {
  for (const name of ARRAY_NAMES) {
    it(`catches each wrong drawing and readout of ${name}`, () => {
      for (const watch of watchesOf(name).list) {
        const wrong = (what, change) => expectDiff('stagesDifference', watch, wrongPage(watch, change), what);
        const right = seenOf(watch);
        right.drawings.forEach((drawing, i) => {
          wrong(`drawing ${drawing.id} is missing`, (s) => { s.drawings.splice(i, 1); });
          wrong(`drawing ${i} has id ${drawing.id}-x`, (s) => { s.drawings[i].id = `${drawing.id}-x`; });
          wrong(`drawing ${drawing.id} shows a stray text`, (s) => { s.drawings[i].labels.push('0'); });
          if (drawing.labels.length > 0) {
            wrong(`drawing ${drawing.id} lacks its last bar`, (s) => { s.drawings[i].labels.pop(); });
            wrong(`drawing ${drawing.id} shows the bars right to left`, (s) => { s.drawings[i].labels.reverse(); });
            wrong(`drawing ${drawing.id} shows the bars sorted`, (s) => { s.drawings[i].labels.sort((x, y) => Number(x) - Number(y)); });
            wrong(`drawing ${drawing.id} shows one bar's number wrong`, (s) => { s.drawings[i].labels[1] = '99'; });
          }
        });
        wrong('there is an extra drawing', (s) => { s.drawings.push({ id: 'crumbs-extra-canvas', labels: [] }); });
        wrong('the first drawing is there twice', (s) => { s.drawings.push(copy(right.drawings[0])); });
        wrong('there are no drawings', (s) => { s.drawings = []; });
        if (right.drawings.length > 1) wrong('the drawings are in the other order', (s) => { s.drawings.reverse(); });
        right.readouts.forEach((readout, i) => {
          wrong(`readout ${readout.label} is missing`, (s) => { s.readouts.splice(i, 1); });
          wrong(`readout ${readout.label} is labelled ${readout.label}s`, (s) => { s.readouts[i].label = `${readout.label}s`; });
          wrong(`readout ${readout.label} shows ${Number(readout.value) + 1}`, (s) => { s.readouts[i].value = String(Number(readout.value) + 1); });
          wrong(`readout ${readout.label} is empty`, (s) => { s.readouts[i].value = ''; });
        });
        wrong('there is an extra Goal readout', (s) => { s.readouts.push({ label: 'Goal', value: '5' }); });
        wrong('there is an extra readout', (s) => { s.readouts.push(zero('Nodes walked')); });
        wrong('there are no readouts', (s) => { s.readouts = []; });
        if (right.readouts.length > 1) {
          wrong('the readouts are in the other order', (s) => { s.readouts.reverse(); });
          wrong('the readout labels are in the other order', (s) => { const labels = s.readouts.map((r) => r.label).reverse(); s.readouts.forEach((r, k) => { r.label = labels[k]; }); });
        }
      }
    });
  }
  it('catches drawings and readouts that still show the start after a swap', () => {
    for (const name of ARRAY_NAMES) {
      const { start, list } = watchesOf(name);
      const after = list[3];
      const old = seenOf(free(name, start));
      if (DRAWINGS[name][0](start).labels.length > 0) {
        expectDiff('stagesDifference', after, { ...seenOf(after), drawings: old.drawings }, `${name}: the drawings were not redrawn after the swap`);
      }
    }
    const insertion = free('insertion', swapped(START_OF.insertion, 0, 2), 'Swapped 5 and 8');
    assert.notEqual(pairsByHand(insertion.values), 15, 'this swap changes the pair count');
    expectDiff('stagesDifference', insertion, { ...seenOf(insertion), readouts: readoutsFor('insertion', START_OF.insertion) }, 'insertion: Out-of-order pairs still counts the start');
    const forced = free('forced-order', swapped(START_OF['forced-order'], 5, 6), 'Swapped 5 and 4');
    assert.notEqual(runByHand(forced.values), 4, 'this swap changes the run');
    expectDiff('stagesDifference', forced, { ...seenOf(forced), readouts: readoutsFor('forced-order', START_OF['forced-order']) }, 'forced-order: Increasing run still measures the start');
  });
  it('catches tree drawings that draw before Run', () => {
    for (const name of ['avl', 'forced-order', 'upset']) {
      const watch = free(name, START_OF[name]);
      expectDiff('stagesDifference', watch, { ...seenOf(watch), drawings: seenOf(watch).drawings.map((d) => ({ ...d, labels: watch.values.map(String) })) }, `${name} draws nothing before Run, yet shows the values`);
    }
  });
});

describe('triesDifference: one thing wrong', () => {
  for (const name of ARRAY_NAMES) {
    it(`catches a try used, or the buttons and score changed, for ${name}`, () => {
      for (const watch of watchesOf(name).list) {
        const wrong = (what, change) => expectDiff('triesDifference', watch, wrongPage(watch, change), what);
        for (const left of ['2', '0', '', '4']) wrong(`Tries left is ${show(left)}, not 3`, (s) => { s.triesLeft = left; });
        [0, 1, 2].forEach((i) => {
          wrong(`chip ${i} shows a score`, (s) => { s.chips[i] = '30'; });
          wrong(`chip ${i} shows a miss`, (s) => { s.chips[i] = '✗'; });
          wrong(`chip ${i} shows a hyphen, not an en dash`, (s) => { s.chips[i] = '-'; });
        });
        wrong('a chip is missing', (s) => { s.chips.pop(); });
        wrong('there is a fourth chip', (s) => { s.chips.push('–'); });
        wrong('Run is disabled', (s) => { s.run = 'off'; });
        wrong('Run is missing', (s) => { s.run = 'missing'; });
        wrong('Skip is enabled', (s) => { s.skip = 'on'; });
        wrong('Skip is missing', (s) => { s.skip = 'missing'; });
        wrong('Share is shown and enabled', (s) => { s.share = 'on'; });
        wrong('Share is shown, disabled', (s) => { s.share = 'off'; });
        wrong('a score is shown', (s) => { s.score = '0'; });
        wrong('an empty score is shown', (s) => { s.score = ''; });
      }
    });
  }
});

describe('each check looks only at its own part', () => {
  it('a wrong part of one check is no difference for the others', () => {
    const watch = picked('insertion', START_OF.insertion, 0);
    const slotsWrong = wrongPage(watch, (s) => { s.slots[0].pressed = 'false'; s.slots.pop(); s.announced = 'Swapped 1 and 2'; });
    const stagesWrong = wrongPage(watch, (s) => { s.drawings = []; s.readouts = []; });
    const triesWrong = wrongPage(watch, (s) => { s.triesLeft = '2'; s.chips = ['20', '–', '–']; s.skip = 'on'; s.score = '20'; });
    expectNull('stagesDifference', watch, slotsWrong, 'only the editor is wrong');
    expectNull('triesDifference', watch, slotsWrong, 'only the editor is wrong');
    expectNull('slotsDifference', watch, stagesWrong, 'only the drawings and readouts are wrong');
    expectNull('triesDifference', watch, stagesWrong, 'only the drawings and readouts are wrong');
    expectNull('slotsDifference', watch, triesWrong, 'only the tries are wrong');
    expectNull('stagesDifference', watch, triesWrong, 'only the tries are wrong');
  });
});

describe('inReadingOrder', () => {
  const at = (label, x, y) => ({ label, x, y });
  const labels = (...texts) => inReadingOrder(deepFreeze(texts)).map((text) => text.label).join('');
  it('columns left to right, whatever their height', () => assert.equal(labels(at('c', 90, 10), at('a', 10, 50), at('b', 50, 5)), 'abc'));
  it('one column top to bottom, also when a redraw moved one of them a hair', () => {
    for (const hair of [0, 0.004, -0.004]) assert.equal(labels(at('4', 670.12 + hair, 484), at('8', 670.12, 402.4), at('5', 718, 484)), '845', `the lower one moved by ${hair}px`);
  });
  it('texts 1px apart are two columns', () => assert.equal(labels(at('a', 10, 50), at('b', 11, 5)), 'ab'));
});

describe('valuesInPlace', () => {
  const box = (cx, cy, w, h) => ({ left: cx - w / 2, top: cy - h / 2, right: cx + w / 2, bottom: cy + h / 2 });
  const slot = (cx, cy = 50) => box(cx, cy, 40, 40);
  const inPlace = (list, tolerance, expected, why) => {
    const got = valuesInPlace(deepFreeze(list), tolerance);
    assert.equal(got, expected, `valuesInPlace(${show(list)}, ${tolerance}) should be ${expected} because ${why}`);
  };
  it('is true when every value is centred in its slot, within the tolerance', () => {
    inPlace([{ slot: slot(20), value: box(20, 50, 10, 16) }], 1, true, 'the centres agree');
    inPlace([0, 1, 2, 3].map((k) => ({ slot: slot(20 + 50 * k), value: box(20 + 50 * k + 0.5, 50 - 0.5, 12, 16) })), 1, true, 'each value is half a pixel off on each axis');
    inPlace([{ slot: slot(20), value: box(21.9, 51.9, 10, 16) }], 2, true, 'within 2px on both axes');
  });
  it('is false when one value is off its slot on either axis', () => {
    const row = [0, 1, 2].map((k) => ({ slot: slot(20 + 50 * k), value: box(20 + 50 * k, 50, 12, 16) }));
    for (const k of [0, 1, 2]) {
      for (const [dx, dy, axis] of [[3, 0, 'right'], [-3, 0, 'left'], [0, 3, 'down'], [0, -3, 'up']]) {
        const list = copy(row);
        list[k].value = box(20 + 50 * k + dx, 50 + dy, 12, 16);
        inPlace(list, 2, false, `value ${k} is 3px ${axis} of its slot's centre`);
      }
    }
    inPlace([{ slot: slot(20), value: box(70, 50, 12, 16) }], 2, false, 'the value sits in the next slot over');
    inPlace([{ slot: slot(20), value: box(20, 50, 12, 16) }, { slot: slot(70), value: box(20, 50, 12, 16) }], 2, false, 'the second value is still in the first slot, mid-slide');
  });
  it('compares centres, not edges', () => {
    inPlace([{ slot: slot(20), value: { left: 0, top: 30, right: 10, bottom: 70 } }], 2, false, 'the value is flush left: its left edge meets the slot\'s but its centre is 15px off');
  });
  it('is false for a box with a non-finite or empty side', () => {
    const good = { slot: slot(20), value: box(20, 50, 10, 16) };
    for (const bad of [NaN, Infinity, -Infinity]) {
      for (const which of ['slot', 'value']) {
        for (const side of ['left', 'top', 'right', 'bottom']) {
          const item = copy(good);
          item[which][side] = bad;
          inPlace([good, item], 2, false, `the ${which}'s ${side} is ${bad}`);
        }
      }
    }
    for (const which of ['slot', 'value']) {
      inPlace([{ ...good, [which]: { left: 20, top: 40, right: 20, bottom: 60 } }], 2, false, `the ${which} has no width`);
      inPlace([{ ...good, [which]: { left: 10, top: 50, right: 30, bottom: 50 } }], 2, false, `the ${which} has no height`);
      inPlace([{ ...good, [which]: { left: 30, top: 40, right: 10, bottom: 60 } }], 2, false, `the ${which}'s right is left of its left`);
    }
  });
  it('is false for an empty list', () => inPlace([], 2, false, 'nothing was measured, so nothing can be said to be in place'));
});
