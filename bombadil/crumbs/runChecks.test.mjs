// runChecks.ts: what the page must show while the player swaps, runs and skips
// (3a.3). editorDifference checks the slots and the live line, stagesDifference
// the drawings, readouts and step caption, scoreDifference the chips, Tries
// left, the buttons, Score, badge, reason and message. Each is null for the
// right page and says something for a page with one thing wrong; the words are
// not pinned. The right page is written out here by hand from the contract's
// table, with the counts after a run from the separate reference in
// crumbsScoreKit.mjs. Every input is deep-frozen, so a mutation throws.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ARRAY_NAMES, LOCKED_OF, START_OF, copy, deepFreeze, expectCall, show } from './crumbsTestKit.mjs';
import { chipOf, longestIncreasingRun, outOfOrderPairs, scoredByHand } from './crumbsScoreKit.mjs';

const { editorDifference, stagesDifference, scoreDifference, stepOf } = await import('./runChecks.ts');

// The right page, by hand ----------------------------------------------------------
const plain = (reply) => reply.replace(/^slow-/, '');
const NAMES = [...ARRAY_NAMES, ...ARRAY_NAMES.map((name) => `slow-${name}`)];
const DRAWING_IDS = {
  quicksort: ['visualiser-canvas'],
  bubble: ['visualiser-canvas'],
  insertion: ['crumbs-insertion-canvas', 'crumbs-merge-canvas'],
  avl: ['visualiser-canvas'],
  'forced-order': ['visualiser-canvas'],
  upset: ['crumbs-bst-canvas', 'crumbs-avl-canvas'],
};
DRAWING_IDS.undated = DRAWING_IDS.quicksort;
const TREES = ['avl', 'forced-order', 'upset'];
const zero = (label) => ({ label, value: '0' });
const READOUTS_BEFORE = {
  quicksort: () => [zero('Comparisons')],
  bubble: () => [zero('Swaps'), zero('Passes'), { label: 'Target passes', value: '4' }],
  insertion: (v) => [{ label: 'Out-of-order pairs', value: String(outOfOrderPairs(v)) }, zero('Insertion comparisons'), zero('Merge comparisons')],
  avl: () => [zero('Rotations')],
  'forced-order': (v) => [{ label: 'Increasing run', value: String(longestIncreasingRun(v)) }],
  upset: () => [zero('Margin'), zero('BST nodes passed'), zero('AVL nodes passed')],
};
READOUTS_BEFORE.undated = READOUTS_BEFORE.quicksort;
/** Readouts that the arrangement or the crumb fix, so a run never changes them. */
const FIXED = ['Out-of-order pairs', 'Increasing run', 'Target passes'];
const MESSAGE = 'Goal reached! Swap and run again to go higher.';
const BADGE = 'Goal reached ⭐';

const after = (reply, values) => scoredByHand(reply, values).readouts;
/** Readouts part way through a run: fixed ones final, Margin negative, the rest half way. */
const midRun = (reply, values) => after(reply, values).map(({ label, value }) =>
  ({ label, value: FIXED.includes(label) ? value : label === 'Margin' ? '-2' : String(Math.floor(Number(value) / 2)) }));
const sortedLabels = (values) => [...values].sort((a, b) => a - b).map(String);

/** The right page for a watch that is ready, running or over. */
function seenOf(watch) {
  const { board, tries, status } = watch;
  const name = plain(board.reply);
  const slots = board.values.map((v, i) => {
    const value = String(v);
    if (LOCKED_OF[name].includes(i)) return { value, lockIcon: true, disabled: true, pressed: null };
    if (status !== 'ready') return { value, lockIcon: false, disabled: true, pressed: 'false' };
    return { value, lockIcon: false, disabled: false, pressed: String(board.status === 'picked' && board.slot === i) };
  });
  const ids = DRAWING_IDS[name];
  const page = { slots, announced: board.announced };
  if (status === 'ready' && watch.stages === 'before') {
    const labels = TREES.includes(name) ? [] : board.values.map(String);
    Object.assign(page, { drawings: ids.map((id) => ({ id, labels })), readouts: READOUTS_BEFORE[name](board.values), caption: 'No steps yet' });
  } else if (status === 'running') {
    const labels = TREES.includes(name) ? board.values.slice(0, 3).map(String) : board.values.map(String).reverse();
    Object.assign(page, { drawings: ids.map((id) => ({ id, labels })), readouts: midRun(name, board.values), caption: 'Step 17 of 58' });
  } else {
    Object.assign(page, { drawings: ids.map((id) => ({ id, labels: sortedLabels(board.values) })), readouts: after(name, board.values), caption: 'Step 58 of 58' });
  }
  const chips = tries.map(chipOf);
  if (status === 'running') chips.push(page.readouts[0].value);
  while (chips.length < 3) chips.push('–');
  const last = tries.at(-1);
  const reached = last?.kind === 'solved' && last.goal;
  return {
    ...page, chips,
    triesLeft: status === 'over' ? '0' : String(3 - tries.length),
    run: status === 'ready' ? 'on' : 'off',
    skip: status === 'running' ? 'on' : 'off',
    share: status === 'over' ? 'on' : 'missing',
    // While over the last three are 3a.4's; these are what the client shows then.
    score: status === 'over' ? '36' : last?.kind === 'solved' ? String(last.score) : null,
    badge: status === 'over' || reached ? BADGE : null,
    miss: status === 'ready' && last?.kind === 'missed' ? last.reason : null,
    messages: status === 'over' ? ['', 'You reached the goal! Your highest score was 36.'] : [status === 'ready' && reached ? MESSAGE : ''],
  };
}

// Watches ----------------------------------------------------------------------------
const free = (reply, values, announced = '') => ({ status: 'free', reply, values, announced });
const picked = (reply, values, slot, announced = '') => ({ status: 'picked', reply, values, announced, slot });
const ready = (board, tries, stages) => ({ status: 'ready', board, tries, stages });
const running = (board, tries, begun) => ({ status: 'running', board, tries, begun });
const over = (board, tries) => ({ status: 'over', board, tries });
const BELOW = { kind: 'solved', score: 30, goal: false };
const GOAL = { kind: 'solved', score: 36, goal: true };
const MISS = { kind: 'missed', reason: 'Took 5 passes — needed 4' };
const freeSlotsOf = (name) => START_OF[name].map((_, i) => i).filter((i) => !LOCKED_OF[name].includes(i));
const swapped = (values, i, j) => values.map((v, k) => (k === i ? values[j] : k === j ? values[i] : v));

/** Each reply's watches in every state, named, with the arrangement after a swap of its first and last free slots. */
function watchesOf(reply) {
  const name = plain(reply);
  const start = START_OF[name];
  const slots = freeSlotsOf(name);
  const [a, b] = [slots[0], slots.at(-1)];
  const words = `Swapped ${start[a]} and ${start[b]}`;
  const moved = swapped(start, a, b);
  return {
    fresh: ready(free(reply, start), [], 'before'),
    freshPicked: ready(picked(reply, start, a), [], 'before'),
    afterBelow: ready(free(reply, moved, words), [BELOW], 'after'),
    afterGoalPicked: ready(picked(reply, moved, b, words), [BELOW, GOAL], 'after'),
    afterMiss: ready(free(reply, start), [GOAL, MISS], 'after'),
    beforeAfterMiss: ready(free(reply, moved, words), [MISS], 'before'),
    beforeAfterGoal: ready(free(reply, moved, words), [GOAL], 'before'),
    runningFirst: running(free(reply, start), [], false),
    runningAfterMiss: running(free(reply, moved, words), [MISS], true),
    runningAfterGoal: running(free(reply, moved, words), [BELOW, GOAL], true),
    over: over(free(reply, moved, words), [BELOW, MISS, GOAL]),
    overMissLast: over(free(reply, start), [GOAL, BELOW, MISS]),
  };
}
const CHECKS = { editorDifference, stagesDifference, scoreDifference };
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
const forEachWatch = (names, fn) => { for (const name of names) for (const [kind, watch] of Object.entries(watchesOf(name))) fn(watch, `${name} ${kind}`, plain(name)); };

describe('stepOf', () => {
  it('reads Step n of m', () => {
    for (const [caption, step, of] of [['Step 0 of 58', 0, 58], ['Step 3 of 58', 3, 58], ['Step 290 of 290', 290, 290], ['Step 7 of 5', 7, 5]]) {
      expectCall('stepOf', stepOf, [caption], { step, of }, `"${caption}" names step ${step} of ${of}`);
    }
  });
  it('is null for any other text', () => {
    for (const caption of ['No steps yet', '', 'Step', 'Step 3 of', 'Step of 58', 'step 3 of 58', 'Step 3 / 58', 'Steps 3 of 58', 'Step three of 58', 'Step 3 of 58 more', 'Go to Step 3 of 58', 'Step  of 58', 'Step 3 of ']) {
      expectCall('stepOf', stepOf, [caption], null, `"${caption}" is not a step caption`);
    }
  });
});

describe('no check looks while away or loading', () => {
  it('all three are null whatever is seen', () => {
    const anyPage = seenOf(watchesOf('bubble').afterBelow);
    const wrong = { ...copy(anyPage), slots: [], triesLeft: '0', run: 'missing', drawings: [], caption: '', messages: [] };
    for (const watch of [{ status: 'away' }, { status: 'loading' }]) {
      for (const seen of [null, anyPage, wrong]) for (const fnName of Object.keys(CHECKS)) expectNull(fnName, watch, seen, `the watch is ${watch.status}`);
    }
  });
});

describe('the right page', () => {
  for (const name of NAMES) {
    it(`passes all three checks for ${name} in every state`, () => {
      forEachWatch([name], (watch, what) => { for (const fnName of Object.keys(CHECKS)) expectNull(fnName, watch, seenOf(watch), `the page shows exactly what ${what} says`); });
    });
  }
  it('passes with any texts in the drawings while running, as they move step by step', () => {
    forEachWatch(ARRAY_NAMES, (watch, what) => {
      if (watch.status !== 'running') return;
      for (const labels of [[], ['1'], ['x', 'y'], watch.board.values.map(String), sortedLabels(watch.board.values)]) {
        expectNull('stagesDifference', watch, wrongPage(watch, (s) => { s.drawings.forEach((d) => { d.labels = labels; }); }), `${what}: the drawings show ${show(labels)} part way`);
      }
    });
  });
  it('passes with any count a run can reach, and any step caption of the run, while running', () => {
    forEachWatch(ARRAY_NAMES, (watch, what) => {
      if (watch.status !== 'running') return;
      const finals = after(watch.board.reply, watch.board.values);
      for (const at of ['start', 'end']) {
        const readouts = finals.map(({ label, value }) => ({ label, value: FIXED.includes(label) ? value : at === 'start' ? '0' : value }));
        expectNull('stagesDifference', watch, { ...seenOf(watch), readouts }, `${what}: the readouts at the run's ${at}`);
      }
      if (finals[0].label === 'Margin') {
        for (const margin of ['-9', '0', '7']) expectNull('stagesDifference', watch, wrongPage(watch, (s) => { s.readouts[0].value = margin; }), `${what}: Margin may be any whole number part way`);
      }
      for (const caption of ['Step 0 of 58', 'Step 58 of 58', 'Step 1 of 1', 'Step 3 of 290']) {
        expectNull('stagesDifference', watch, { ...seenOf(watch), caption }, `${what}: "${caption}" is a step of the run`);
      }
    });
  });
  it('passes with any step count once a run ended', () => {
    forEachWatch(ARRAY_NAMES, (watch, what) => {
      if (watch.status === 'running' || watch.stages === 'before') return;
      for (const caption of ['Step 1 of 1', 'Step 290 of 290']) expectNull('stagesDifference', watch, { ...seenOf(watch), caption }, `${what}: "${caption}" is the last step`);
    });
  });
  it('passes while running when the live chip and the first readout agree on another number', () => {
    forEachWatch(ARRAY_NAMES, (watch, what) => {
      if (watch.status !== 'running') return;
      expectNull('scoreDifference', watch, wrongPage(watch, (s) => { s.readouts[0].value = '1'; s.chips[watch.tries.length] = '1'; }), `${what}: the live chip follows the readout the page shows`);
    });
  });
  it('passes while over whatever Score, badge, reason and messages show (3a.4)', () => {
    forEachWatch(ARRAY_NAMES, (watch, what) => {
      if (watch.status !== 'over') return;
      for (const change of [{ score: null }, { score: '2' }, { badge: null }, { badge: 'x' }, { miss: 'Took 5 passes — needed 4' }, { messages: [] }, { messages: ['', 'Out of tries.'] }, { messages: [MESSAGE] }]) {
        expectNull('scoreDifference', watch, { ...seenOf(watch), ...change }, `${what}: ${show(change)} is not checked until 3a.4`);
      }
    });
  });
});

describe('no game shown while ready, running or over', () => {
  it('is a difference for all three checks', () => {
    forEachWatch(ARRAY_NAMES, (watch, what) => { for (const fnName of Object.keys(CHECKS)) expectDiff(fnName, watch, null, `${what}: the page shows no game`); });
  });
});

describe('editorDifference: one thing wrong', () => {
  for (const name of ARRAY_NAMES) {
    it(`catches each wrong slot and live line of ${name}`, () => {
      forEachWatch([name], (watch, what) => {
        const wrong = (how, change) => expectDiff('editorDifference', watch, wrongPage(watch, change), `${what}: ${how}`);
        const isReady = watch.status === 'ready';
        watch.board.values.forEach((value, i) => {
          wrong(`slot ${i} shows ${value + 100}`, (s) => { s.slots[i].value = String(value + 100); });
          if (LOCKED_OF[name].includes(i)) {
            wrong(`locked slot ${i} has no lock icon`, (s) => { s.slots[i].lockIcon = false; });
            wrong(`locked slot ${i} is enabled`, (s) => { s.slots[i].disabled = false; });
            wrong(`locked slot ${i} has aria-pressed false`, (s) => { s.slots[i].pressed = 'false'; });
          } else {
            wrong(`free slot ${i} has a lock icon`, (s) => { s.slots[i].lockIcon = true; });
            wrong(`free slot ${i} has no aria-pressed`, (s) => { s.slots[i].pressed = null; });
            if (isReady) {
              const isPicked = watch.board.status === 'picked' && watch.board.slot === i;
              wrong(`free slot ${i} is disabled while ready`, (s) => { s.slots[i].disabled = true; });
              wrong(`slot ${i} has aria-pressed ${!isPicked}`, (s) => { s.slots[i].pressed = String(!isPicked); });
            } else {
              wrong(`frozen slot ${i} is left enabled`, (s) => { s.slots[i].disabled = false; });
              wrong(`frozen slot ${i} is still pressed`, (s) => { s.slots[i].pressed = 'true'; });
            }
          }
        });
        wrong('the last slot is missing', (s) => { s.slots.pop(); });
        wrong('there is an extra slot', (s) => { s.slots.push({ value: '99', lockIcon: false, disabled: false, pressed: 'false' }); });
        wrong('the first two values are the other way round', (s) => { [s.slots[0].value, s.slots[1].value] = [s.slots[1].value, s.slots[0].value]; });
        wrong('the live line says another swap', (s) => { s.announced = 'Swapped 98 and 99'; });
        if (watch.board.announced !== '') wrong('the live line is empty', (s) => { s.announced = ''; });
      });
    });
  }
  it('catches a picked slot still pressed once running', () => {
    for (const name of ARRAY_NAMES) {
      const [a] = freeSlotsOf(name);
      const watch = running(free(name, START_OF[name]), [], false);
      expectDiff('editorDifference', watch, seenOf(ready(picked(name, START_OF[name], a), [], 'before')), `${name}: the slots still look ready, slot ${a} pressed`);
    }
  });
});

describe('stagesDifference: one thing wrong', () => {
  for (const name of ARRAY_NAMES) {
    it(`catches each wrong drawing, readout and caption of ${name}`, () => {
      forEachWatch([name], (watch, what) => {
        const wrong = (how, change) => expectDiff('stagesDifference', watch, wrongPage(watch, change), `${what}: ${how}`);
        const right = seenOf(watch);
        const isRunning = watch.status === 'running';
        const isBefore = watch.status === 'ready' && watch.stages === 'before';
        right.drawings.forEach((drawing, i) => {
          wrong(`drawing ${drawing.id} is missing`, (s) => { s.drawings.splice(i, 1); });
          wrong(`drawing ${i} has id ${drawing.id}-x`, (s) => { s.drawings[i].id = `${drawing.id}-x`; });
          if (!isRunning) {
            wrong(`drawing ${drawing.id} shows a stray text`, (s) => { s.drawings[i].labels.push('0'); });
            if (drawing.labels.length > 0) {
              wrong(`drawing ${drawing.id} lacks its last text`, (s) => { s.drawings[i].labels.pop(); });
              wrong(`drawing ${drawing.id} reads right to left`, (s) => { s.drawings[i].labels.reverse(); });
              wrong(`drawing ${drawing.id} shows one number wrong`, (s) => { s.drawings[i].labels[1] = '99'; });
            }
          }
        });
        if (!isRunning && !isBefore) {
          wrong('the drawings show the arrangement, not the numbers in rising order', (s) => { s.drawings.forEach((d) => { d.labels = watch.board.values.map(String); }); });
          wrong('the drawings show nothing', (s) => { s.drawings.forEach((d) => { d.labels = []; }); });
        }
        wrong('there is an extra drawing', (s) => { s.drawings.push({ id: 'crumbs-extra-canvas', labels: [] }); });
        wrong('there are no drawings', (s) => { s.drawings = []; });
        if (right.drawings.length > 1) wrong('the drawings are in the other order', (s) => { s.drawings.reverse(); });
        right.readouts.forEach((readout, i) => {
          wrong(`readout ${readout.label} is missing`, (s) => { s.readouts.splice(i, 1); });
          wrong(`readout ${readout.label} is labelled ${readout.label}s`, (s) => { s.readouts[i].label = `${readout.label}s`; });
          wrong(`readout ${readout.label} is empty`, (s) => { s.readouts[i].value = ''; });
          wrong(`readout ${readout.label} is not a whole number`, (s) => { s.readouts[i].value = '1.5'; });
          if (!isRunning || FIXED.includes(readout.label)) wrong(`readout ${readout.label} is one more`, (s) => { s.readouts[i].value = String(Number(readout.value) + 1); });
        });
        if (isRunning) {
          after(name, watch.board.values).forEach(({ label, value }, i) => {
            if (FIXED.includes(label)) wrong(`${label} is one less, though a run never changes it`, (s) => { s.readouts[i].value = String(Number(value) - 1); });
            if (FIXED.includes(label) || label === 'Margin') return;
            wrong(`${label} is past its final ${value}`, (s) => { s.readouts[i].value = String(Number(value) + 1); });
            wrong(`${label} is below 0`, (s) => { s.readouts[i].value = '-1'; });
          });
        }
        wrong('there is an extra readout', (s) => { s.readouts.push(zero('Goal')); });
        wrong('there are no readouts', (s) => { s.readouts = []; });
        if (right.readouts.length > 1) wrong('the readout labels are in the other order', (s) => { const labels = s.readouts.map((r) => r.label).reverse(); s.readouts.forEach((r, k) => { r.label = labels[k]; }); });
        const captions = isBefore ? ['Step 0 of 58', 'Step 58 of 58', '']
          : isRunning ? ['No steps yet', 'Step 59 of 58', 'Step 0 of 0', '']
            : ['No steps yet', 'Step 57 of 58', 'Step 0 of 58', 'Step 0 of 0', ''];
        for (const caption of captions) wrong(`the caption is "${caption}"`, (s) => { s.caption = caption; });
      });
    });
  }
  it('catches the stages of the wrong moment', () => {
    for (const name of ARRAY_NAMES) {
      const all = watchesOf(name);
      const { readouts, drawings, caption } = seenOf(all.afterBelow);
      expectDiff('stagesDifference', all.beforeAfterMiss, { ...seenOf(all.beforeAfterMiss), readouts, drawings, caption }, `${name}: a swap after a try still shows the run`);
      const before = seenOf(ready(free(name, all.afterBelow.board.values, all.afterBelow.board.announced), [], 'before'));
      expectDiff('stagesDifference', all.afterBelow, { ...seenOf(all.afterBelow), caption: before.caption, readouts: before.readouts, drawings: before.drawings }, `${name}: the run ended but the stages show the arrangement`);
      const old = after(name, START_OF[name]);
      if (show(old) !== show(seenOf(all.afterBelow).readouts)) expectDiff('stagesDifference', all.afterBelow, { ...seenOf(all.afterBelow), readouts: old }, `${name}: the readouts count the start, not the arrangement run`);
    }
  });
});

describe('scoreDifference: one thing wrong', () => {
  for (const name of ARRAY_NAMES) {
    it(`catches each wrong chip, count, button and score of ${name}`, () => {
      forEachWatch([name], (watch, what) => {
        const wrong = (how, change) => expectDiff('scoreDifference', watch, wrongPage(watch, change), `${what}: ${how}`);
        const right = seenOf(watch);
        const isOver = watch.status === 'over';
        right.chips.forEach((chip, i) => {
          for (const other of ['–', '30', '30 ⭐', '36', '✗', '-']) if (other !== chip) wrong(`chip ${i} shows ${show(other)}, not ${show(chip)}`, (s) => { s.chips[i] = other; });
        });
        if (watch.status === 'running') wrong('the live chip is not the first readout', (s) => { s.chips[watch.tries.length] = String(Number(s.readouts[0].value) + 1); });
        wrong('a chip is missing', (s) => { s.chips.pop(); });
        wrong('there is a fourth chip', (s) => { s.chips.push('–'); });
        for (const left of ['0', '1', '2', '3', '']) if (left !== right.triesLeft) wrong(`Tries left is ${show(left)}`, (s) => { s.triesLeft = left; });
        for (const [button, shown] of [['run', 'on'], ['run', 'off'], ['run', 'missing'], ['skip', 'on'], ['skip', 'off'], ['skip', 'missing']]) {
          if (shown !== right[button]) wrong(`${button} is ${shown}`, (s) => { s[button] = shown; });
        }
        if (isOver) wrong('Share is missing', (s) => { s.share = 'missing'; });
        else for (const shown of ['on', 'off']) wrong(`Share is ${shown} before the game is over`, (s) => { s.share = shown; });
        if (isOver) return;
        if (right.score === null) wrong('a score is shown', (s) => { s.score = '30'; });
        else {
          wrong('no score is shown', (s) => { s.score = null; });
          wrong('the score is one more', (s) => { s.score = String(Number(right.score) + 1); });
        }
        if (right.badge === null) wrong('the badge is shown', (s) => { s.badge = BADGE; });
        else {
          wrong('the badge is not shown', (s) => { s.badge = null; });
          wrong('the badge has no star', (s) => { s.badge = 'Goal reached'; });
        }
        if (right.miss === null) wrong('a reason is shown', (s) => { s.miss = MISS.reason; });
        else {
          wrong('the reason is not shown', (s) => { s.miss = null; });
          wrong('the reason is another', (s) => { s.miss = 'Took 6 passes — needed 4'; });
        }
        const message = right.messages[0];
        wrong('there is no message', (s) => { s.messages = []; });
        wrong('there are two messages', (s) => { s.messages.push(''); });
        wrong(message === '' ? 'the message says the goal is reached' : 'the message is empty', (s) => { s.messages = [message === '' ? MESSAGE : '']; });
      });
    });
  }
  it('catches the score of the wrong moment', () => {
    for (const name of ARRAY_NAMES) {
      const all = watchesOf(name);
      expectDiff('scoreDifference', all.runningAfterMiss, { ...seenOf(all.runningAfterMiss), miss: MISS.reason }, `${name}: the reason stays while running`);
      expectDiff('scoreDifference', all.runningAfterGoal, { ...seenOf(all.runningAfterGoal), messages: [MESSAGE] }, `${name}: the message stays while running`);
      expectDiff('scoreDifference', all.runningFirst, { ...seenOf(all.runningFirst), chips: ['–', '–', '–'] }, `${name}: no live chip while running`);
      expectDiff('scoreDifference', all.over, { ...seenOf(all.over), chips: seenOf(all.runningAfterGoal).chips }, `${name}: the third try's chip is not shown`);
    }
  });
});

describe('each check looks only at its own part', () => {
  it('a wrong part of one check is no difference for the others', () => {
    forEachWatch(['insertion', 'upset'], (watch, what) => {
      const editorWrong = wrongPage(watch, (s) => { s.slots.pop(); s.slots[0].lockIcon = !s.slots[0].lockIcon; s.announced = 'Swapped 98 and 99'; });
      const stagesWrong = wrongPage(watch, (s) => { s.drawings = []; s.readouts[1].label = 'Nodes'; s.caption = 'Step 9 of 3'; });
      const scoreWrong = wrongPage(watch, (s) => { s.chips = ['1', '2', '3']; s.triesLeft = '7'; s.run = 'missing'; s.skip = 'missing'; s.share = 'off'; s.score = 'x'; s.badge = 'x'; s.miss = 'x'; s.messages = ['x', 'y']; });
      expectNull('stagesDifference', watch, editorWrong, `${what}: only the editor is wrong`);
      expectNull('scoreDifference', watch, editorWrong, `${what}: only the editor is wrong`);
      expectNull('editorDifference', watch, stagesWrong, `${what}: only the stages are wrong`);
      expectNull('scoreDifference', watch, stagesWrong, `${what}: only the stages are wrong, and the first readout is right`);
      expectNull('editorDifference', watch, scoreWrong, `${what}: only the score card and buttons are wrong`);
      expectNull('stagesDifference', watch, scoreWrong, `${what}: only the score card and buttons are wrong`);
    });
  });
});
