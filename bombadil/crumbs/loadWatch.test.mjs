// loadWatch.ts: what /crumbs must show while it loads today's crumb (3a.1).
// The watch is away, asking (a request was made, `before` answers had come) or
// answered (by a named reply). loadDifference compares it with what the page
// shows; introOf and NOTICE_TEXTS are the client's texts, written out by hand.
// Every input is deep-frozen, so a function that mutates one throws.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ALL_NAMES, BROKEN, CRUMB_NAMES, FAILED, NOTICE_TEXT, copy, deepFreeze, expectCall, expectSame, show } from './crumbsTestKit.mjs';

const { AWAY, loadTransition, loadDifference, introOf, NOTICE_TEXTS } = await import('./loadWatch.ts');
const { REPLIES, replyNamed } = await import('./crumbReplies.ts');

// States, events, pages ----------------------------------------------------------
const away = (requests = 0) => ({ status: 'away', requests });
const asking = (request = 1, before = 0) => ({ status: 'asking', request, before });
const answered = (reply, request = 1) => ({ status: 'answered', request, reply });
const arrived = (answers = 0) => ({ type: 'arrived', answers });
const retried = (answers = 0) => ({ type: 'retried', answers });
const LEFT = { type: 'left' };
const answersOf = (...list) => ({ type: 'answers', answers: list });

const AWAY_PAGE = { kind: 'away' };
const LOADING = { kind: 'loading' };
const notice = (text, canRetry = true) => ({ kind: 'notice', text, canRetry });
const MIXED = { kind: 'mixed', what: 'loading, notice' };

const next = (state, event, expected, why) => expectCall('loadTransition', loadTransition, [state, event], expected, why);
const same = (state, event, why) => expectSame('loadTransition', loadTransition, [state, event], why);
const NOTICES = [...Object.keys(FAILED), ...BROKEN];

// The texts, by hand -------------------------------------------------------------
const passes = (n) => `${n} ${n === 1 ? 'pass' : 'passes'}`;
const INTROS = {
  'quicksort-most-comparisons': ['Quicksort', () => 'Keep quicksort comparing', () => 'Make as many comparisons as you can. Leftmost number is always the pivot.'],
  'bubble-exact-passes': ['Bubble sort', (c) => `Finish bubble sort in ${passes(c.targetPasses)}`, (c) => `Take exactly ${passes(c.targetPasses)}, then make as many swaps as you can.`],
  'insertion-beats-merge': ['Insertion beats merge', () => 'Let insertion sort win', () => 'Make fewer comparisons than merge sort, then score more out-of-order pairs.'],
  'avl-most-rotations': ['AVL tree', () => 'Keep the AVL tree spinning', () => 'Insert in order for as many rotations as you can. A double rotation counts as two.'],
  'bst-forced-order': ['Forced order', () => 'Build the target BST', () => 'Insert in order to match the target tree, then make the longest increasing run you can.'],
  'upset-bst-beats-avl': ['Upset', () => 'Let the BST win', () => "Pass fewer nodes than the AVL tree when inserting in order. Score the gap; rotations don't count."],
  'linked-list-index-drift': ['Index drift', () => 'Rebuild the linked list', () => 'Turn start into the target list with insert and delete. Cost is operations + nodes walked; lower wins.'],
};
const introFor = (crumb) => {
  const [name, title, rule] = INTROS[crumb.template];
  return { eyebrow: `Crumb #${crumb.number}${crumb.date ? ` · ${crumb.date}` : ''} · ${name}`, title: title(crumb), rule: rule(crumb) };
};
/** What /crumbs shows for `crumb` before any try; the target tree in drawing order, not preorder. */
const pageOf = (crumb) => {
  const drift = crumb.template === 'linked-list-index-drift';
  const forced = crumb.template === 'bst-forced-order';
  return {
    kind: 'crumb', ...introFor(crumb), goal: String(crumb.goal), triesLeft: '3',
    slots: drift ? null : crumb.values.map((value, i) => ({ value: String(value), locked: (crumb.fixed ?? []).includes(i) })),
    start: drift ? crumb.start.map(String) : null,
    target: drift ? crumb.target.map(String) : null,
    targetTree: forced ? [...crumb.targetTree].sort((a, b) => (a % 3) - (b % 3) || b - a).map(String) : null,
  };
};
const crumbOf = (name) => REPLIES[name].view.crumb;

describe('the constants', () => {
  it('AWAY is away with no requests yet', () => {
    assert.deepEqual(AWAY, away(0), 'the page starts off /crumbs with nothing asked');
  });
  it('NOTICE_TEXTS are the client\'s three texts, exactly', () => {
    assert.deepEqual({ ...NOTICE_TEXTS }, NOTICE_TEXT, 'the texts the page shows, curly apostrophes included');
  });
});

describe('loadTransition: every event in every status', () => {
  const STATES = { away: away(2), asking: asking(3, 1), answeredCrumb: answered('bubble', 3), answeredNotice: answered('status-404', 3), answeredSlowNotice: answered('slow-empty', 4) };
  const EVENTS = { arrived: arrived(2), retried: retried(2), left: LEFT, answersNew: answersOf('avl', 'status-500'), answersOld: answersOf('avl') };
  const TABLE = {
    away: { arrived: asking(3, 2) },
    asking: { left: away(3), answersNew: answered('status-500', 3) },
    answeredCrumb: { left: away(3) },
    answeredNotice: { retried: asking(4, 2), left: away(3) },
    answeredSlowNotice: { retried: asking(5, 2), left: away(4) },
  };
  for (const [status, state] of Object.entries(STATES)) {
    it(`in ${status}`, () => {
      for (const [name, event] of Object.entries(EVENTS)) {
        const expected = TABLE[status][name];
        if (expected === undefined) same(state, event, `${name} changes nothing in ${status}`);
        else next(state, event, expected, `${name} in ${status} is in the contract`);
      }
    });
  }
});

describe('loadTransition: one event at a time', () => {
  it('arrived asks once more than was asked before, from away only', () => {
    next(AWAY, arrived(0), asking(1, 0), 'the first visit makes the first request');
    next(away(4), arrived(7), asking(5, 7), 'coming back makes request 5, after the 7 answers already in');
    for (const state of [asking(1, 0), answered('quicksort'), answered('status-404')]) same(state, arrived(3), 'the page is already on /crumbs; only leaving and coming back asks again');
  });
  it('retried asks again only after a notice', () => {
    for (const name of NOTICES) next(answered(name, 2), retried(5), asking(3, 5), `${name} shows a notice with Try again`);
    for (const name of NOTICES.map((n) => `slow-${n}`)) next(answered(name, 2), retried(5), asking(3, 5), `${name} is a notice too, only later`);
    for (const name of [...CRUMB_NAMES, 'slow-quicksort']) same(answered(name, 2), retried(5), `${name} shows the game, which has no Try again`);
    for (const state of [AWAY, away(3), asking(2, 1)]) same(state, retried(5), 'no notice is shown, so there is no Try again to click');
  });
  it('left keeps the count of requests made', () => {
    next(asking(6, 2), LEFT, away(6), 'leaving while asking abandons request 6, but it was made');
    next(answered('upset', 9), LEFT, away(9), 'leaving after an answer');
    for (const state of [AWAY, away(5)]) same(state, LEFT, 'already away');
  });
  it('answers settles an asking watch with the first answer at or after before', () => {
    next(asking(1, 0), answersOf('quicksort'), answered('quicksort', 1), 'the first answer');
    next(asking(2, 1), answersOf('status-404', 'quicksort'), answered('quicksort', 2), 'the answer before `before` belongs to an older request');
    next(asking(2, 0), answersOf('html', 'bubble'), answered('html', 2), 'the first one since wins, not the last');
    same(asking(2, 2), answersOf('status-404', 'quicksort'), 'nothing has come since the request');
    same(asking(4, 3), answersOf('avl'), 'fewer answers than `before`: still asking');
    same(asking(1, 0), answersOf(), 'no answers yet');
    for (const state of [AWAY, away(2), answered('bubble'), answered('status-500')]) same(state, answersOf('upset', 'avl', 'html'), 'only an asking watch waits for an answer');
  });
  it('throws on a reply name the replies do not know', () => {
    for (const name of ['nope', 'slow-nope', 'Quicksort', '__proto__']) {
      assert.throws(() => loadTransition(deepFreeze(asking(1, 0)), deepFreeze(answersOf(name))), `${show(name)} is no reply: the server and the spec no longer agree`);
      assert.throws(() => loadTransition(deepFreeze(answered(name)), deepFreeze(retried(1))), `retrying after ${show(name)} needs its view, which does not exist`);
      assert.throws(() => loadDifference(deepFreeze(answered(name)), deepFreeze(LOADING)), `there is nothing to compare a page with for ${show(name)}`);
    }
  });
});

describe('loadTransition: every sequence of up to five events', () => {
  /** The contract's table as a small model. */
  const model = (state, event) => {
    if (event.type === 'arrived') return state.status === 'away' ? asking(state.requests + 1, event.answers) : state;
    if (event.type === 'left') return state.status === 'away' ? state : away(state.request);
    if (event.type === 'retried') return state.status === 'answered' && replyNamed(state.reply).view.kind === 'notice' ? asking(state.request + 1, event.answers) : state;
    if (state.status !== 'asking') return state;
    const found = event.answers[state.before];
    return found === undefined ? state : answered(found, state.request);
  };
  const ALPHABET = [arrived(0), arrived(2), retried(1), retried(3), LEFT, answersOf(), answersOf('status-404'), answersOf('quicksort', 'status-500'), answersOf('html', 'slow-bubble', 'avl')].map(deepFreeze);
  it('matches the model, returns the same object when nothing changes, and counts requests up by one per ask', () => {
    let walked = 0;
    const walk = (state, path) => {
      if (path.length === 5) return;
      for (const event of ALPHABET) {
        const actual = loadTransition(state, event);
        const expected = model(state, event);
        const trail = [...path, event];
        if (expected === state) assert.equal(actual, state, `after ${show(trail)} nothing changes, so the same object; got ${show(actual)}`);
        else assert.deepEqual(actual, expected, `after ${show(trail)} from AWAY`);
        const made = (s) => (s.status === 'away' ? s.requests : s.request);
        const askedNow = actual.status === 'asking' && state.status !== 'asking';
        assert.equal(made(actual), made(state) + (askedNow ? 1 : 0), `after ${show(trail)} the request count goes up by one exactly when a new request starts`);
        walked += 1;
        walk(deepFreeze(actual), trail);
      }
    };
    walk(AWAY, []);
    assert.equal(walked, 9 + 81 + 729 + 6561 + 59049, 'every sequence was walked');
  });
});

describe('introOf', () => {
  for (const name of CRUMB_NAMES) {
    it(`gives ${name}'s eyebrow, title and rule`, () => {
      const crumb = crumbOf(name);
      expectCall('introOf', introOf, [crumb], introFor(crumb), 'they are the client\'s texts for this template');
    });
  }
  it('drops the date part for a crumb with no date, for every template', () => {
    for (const name of CRUMB_NAMES) {
      const { date, ...crumb } = crumbOf(name);
      expectCall('introOf', introOf, [crumb], introFor(crumb), 'an undated crumb shows `Crumb #n · Title`');
      assert.ok(!introOf(deepFreeze(crumb)).eyebrow.includes(' ·  · '), 'no empty date part');
    }
  });
  it('says 1 pass but n passes', () => {
    for (const targetPasses of [0, 1, 2, 4, 11]) {
      const crumb = { ...copy(crumbOf('bubble')), targetPasses };
      const intro = expectCall('introOf', introOf, [crumb], introFor(crumb), `bubble sort with ${targetPasses} target passes`);
      assert.equal(intro.title.endsWith(targetPasses === 1 ? ' 1 pass' : ` ${targetPasses} passes`), true, 'singular only for one');
    }
  });
});

describe('loadDifference: every watch against every kind of page', () => {
  const PAGES = {
    away: AWAY_PAGE, loading: LOADING, mixed: MIXED,
    ...Object.fromEntries(Object.entries(NOTICE_TEXT).map(([n, text]) => [`notice-${n}`, notice(text)])),
    ...Object.fromEntries(Object.entries(NOTICE_TEXT).map(([n, text]) => [`stuck-${n}`, notice(text, false)])),
    ...Object.fromEntries(CRUMB_NAMES.map((name) => [`crumb-${name}`, pageOf(crumbOf(name))])),
  };
  /** The one page each watch accepts. */
  const fits = (watch) => {
    if (watch.status === 'away') return 'away';
    if (watch.status === 'asking') return 'loading';
    const { view } = replyNamed(watch.reply);
    return view.kind === 'notice' ? `notice-${view.notice}` : `crumb-${watch.reply.replace(/^slow-/, '')}`;
  };
  const WATCHES = [AWAY, away(3), asking(1, 0), asking(4, 2), ...ALL_NAMES.map((name) => answered(name, 2)), answered('slow-index-drift'), answered('slow-status-502')];
  for (const watch of WATCHES) {
    it(`${show(watch)}`, () => {
      for (const [kind, page] of Object.entries(PAGES)) {
        const got = loadDifference(deepFreeze(watch), deepFreeze(page));
        if (kind === fits(watch)) assert.equal(got, null, `the page shows what ${show(watch)} wants (${kind}); got ${show(got)}`);
        else assert.ok(typeof got === 'string' && got.length > 0, `${show(watch)} must not accept ${kind}; got ${show(got)}`);
      }
    });
  }
});

describe('loadDifference: each part of a crumb page wrong, one at a time', () => {
  /** Ways to get one part wrong: [label, change(page, crumb)]. */
  const swap = (list, i, j) => list.map((x, k) => (k === i ? list[j] : k === j ? list[i] : x));
  const COMMON = [
    ['eyebrow upper case', (p) => ({ ...p, eyebrow: p.eyebrow.toUpperCase() })],
    ['eyebrow another number', (p, c) => ({ ...p, eyebrow: p.eyebrow.replace(`#${c.number}`, `#${c.number + 1}`) })],
    ['eyebrow another date', (p, c) => ({ ...p, eyebrow: c.date ? p.eyebrow.replace(c.date, '2020-01-01') : p.eyebrow.replace(' · ', ' · 2020-01-01 · ') })],
    ['eyebrow another title', (p) => ({ ...p, eyebrow: p.eyebrow.replace(/ · [^·]+$/, ' · Heaps') })],
    ['title', (p) => ({ ...p, title: `${p.title}!` })],
    ['rule', (p) => ({ ...p, rule: p.rule.slice(0, -1) })],
    ['goal', (p, c) => ({ ...p, goal: String(c.goal + 1) })],
    ['goal empty', (p) => ({ ...p, goal: '' })],
    ['tries left 2', (p) => ({ ...p, triesLeft: '2' })],
    ['tries left empty', (p) => ({ ...p, triesLeft: '' })],
  ];
  const ARRAY = [
    ['no slots', (p) => ({ ...p, slots: null })],
    ['a slot missing', (p) => ({ ...p, slots: p.slots.slice(0, -1) })],
    ['a slot too many', (p) => ({ ...p, slots: [...p.slots, { value: '99', locked: false }] })],
    ['two values swapped', (p) => ({ ...p, slots: swap(p.slots, 0, p.slots.length - 1).map((s, i) => ({ ...s, locked: p.slots[i].locked })) })],
    ['a value changed', (p) => ({ ...p, slots: p.slots.map((s, i) => (i === 2 ? { ...s, value: `${s.value}0` } : s)) })],
    ['the first lock flipped', (p) => ({ ...p, slots: p.slots.map((s, i) => (i === 0 ? { ...s, locked: !s.locked } : s)) })],
    ['the last lock flipped', (p) => ({ ...p, slots: p.slots.map((s, i, all) => (i === all.length - 1 ? { ...s, locked: !s.locked } : s)) })],
    ['start shown', (p) => ({ ...p, start: [] })],
    ['target shown', (p) => ({ ...p, target: [] })],
  ];
  const DRIFT = [
    ['slots shown', (p) => ({ ...p, slots: [] })],
    ['no start', (p) => ({ ...p, start: null })],
    ['start reversed', (p) => ({ ...p, start: [...p.start].reverse() })],
    ['start short', (p) => ({ ...p, start: p.start.slice(1) })],
    ['no target', (p) => ({ ...p, target: null })],
    ['target changed', (p) => ({ ...p, target: p.target.map((v, i) => (i === 1 ? '7' : v)) })],
    ['start and target swapped', (p) => ({ ...p, start: p.target, target: p.start })],
    ['target tree shown', (p) => ({ ...p, targetTree: [] })],
  ];
  const FORCED = [
    ['no target tree', (p) => ({ ...p, targetTree: null })],
    ['a tree key missing', (p) => ({ ...p, targetTree: p.targetTree.slice(1) })],
    ['a tree key twice', (p) => ({ ...p, targetTree: [...p.targetTree.slice(1), p.targetTree[2]] })],
    ['every key and one drawn twice', (p) => ({ ...p, targetTree: [...p.targetTree, p.targetTree[4]] })],
    ['a tree key changed', (p) => ({ ...p, targetTree: p.targetTree.map((k, i) => (i === 0 ? '11' : k)) })],
  ];
  const OTHERS = [['target tree shown', (p) => ({ ...p, targetTree: [] })]];
  for (const name of [...CRUMB_NAMES, 'slow-avl']) {
    it(`${name}`, () => {
      const crumb = replyNamed(name).view.crumb;
      const right = pageOf(crumb);
      const watch = deepFreeze(answered(name, 3));
      assert.equal(loadDifference(watch, deepFreeze(copy(right))), null, `the right page for ${name}, its target tree in drawing order`);
      const template = crumb.template;
      const wrongs = [...COMMON, ...(template === 'linked-list-index-drift' ? DRIFT : ARRAY), ...(template === 'bst-forced-order' ? FORCED : template === 'linked-list-index-drift' ? [] : OTHERS)];
      for (const [label, change] of wrongs) {
        const page = change(copy(right), crumb);
        assert.notDeepEqual(page, right, `test bug: ${label} changed nothing for ${name}`);
        const got = loadDifference(watch, deepFreeze(page));
        assert.ok(typeof got === 'string' && got.length > 0, `${name} with ${label} must be a difference; got ${show(got)}`);
      }
    });
  }
  it('forced order: the tree in preorder or any order is the same tree; no slot is locked', () => {
    const crumb = crumbOf('forced-order');
    const right = pageOf(crumb);
    const watch = deepFreeze(answered('forced-order'));
    for (const order of [crumb.targetTree, [...crumb.targetTree].reverse(), [...crumb.targetTree].sort((a, b) => a - b)]) {
      assert.equal(loadDifference(watch, deepFreeze({ ...right, targetTree: order.map(String) })), null, `the drawing's order is not the preorder, so keys compare as a sorted list: ${show(order)}`);
    }
    assert.ok(right.slots.every((slot) => !slot.locked), 'test bug: forced order should have no locked slot');
  });
});
