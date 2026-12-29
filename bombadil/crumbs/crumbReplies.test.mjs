// crumbReplies.ts: the replies the fixture API can give /crumbs (3a.1). Each
// named reply has a status, a body and the view the page must show for it. The
// bodies are checked on their own here: parsed, and held to the one fault each
// is named for, so a view can not hide a body that is wrong in another way.
// The client's own parseCrumb (client/src/crumbs/crumb.ts) then has to agree:
// every crumb parses and every reply that logs makes it throw. crumb.ts imports
// './i32' and './playMachine' without extensions, which plain node can not
// resolve, so the resolve hook below adds `.ts` for files in that folder.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { ALL_NAMES, BROKEN, CRUMB_NAMES, DATED, FAILED, FIXTURE_OF, hasKeyDeep, show } from './crumbsTestKit.mjs';

registerHooks({
  resolve(specifier, context, next) {
    const inCrumbs = context.parentURL?.includes('/client/src/crumbs/');
    if (inCrumbs && specifier.startsWith('.') && !/\.[cm]?[jt]sx?$/.test(specifier)) {
      const url = new URL(`${specifier}.ts`, context.parentURL);
      if (existsSync(fileURLToPath(url))) return next(url.href, context);
    }
    return next(specifier, context);
  },
});
const { parseCrumb } = await import('../../client/src/crumbs/crumb.ts');
const {
  ANSWER_COOKIE, answerCookieValue, answerNoteOf, BODY_MS, REPLY_COOKIE, SERVER_TIMING_NAME, DEFAULT_REPLY, REPLIES, SLOW_PREFIX, SLOW_MS, replyNamed, replyNameOf,
} = await import('./crumbReplies.ts');

const TEMPLATES = [
  'quicksort-most-comparisons', 'bubble-exact-passes', 'insertion-beats-merge', 'avl-most-rotations',
  'bst-forced-order', 'upset-bst-beats-avl', 'linked-list-index-drift',
];
const parsed = (name) => JSON.parse(REPLIES[name].body);
const withoutKey = (object, key) => Object.fromEntries(Object.entries(object).filter(([k]) => k !== key));
/** The crumb views of the crumb replies: the valid crumbs a broken body may differ from. */
const validCrumbs = () => CRUMB_NAMES.map((name) => REPLIES[name].view.crumb);

/**
 * The valid crumb `body` equals in every key but `key` (which it may lack or
 * add), or undefined. This is how a body is held to having only its one fault.
 */
const baseBesides = (body, key) =>
  validCrumbs().find((crumb) => {
    try { assert.deepEqual(withoutKey(body, key), withoutKey(crumb, key)); return true; } catch { return false; }
  });
function expectOnlyFault(name, key, fault, why) {
  const body = parsed(name);
  const base = baseBesides(body, key);
  assert.ok(base, `${name}'s body ${show(body)} should equal one of the valid crumbs in every key but ${key}, because its only fault is ${why}`);
  assert.ok(fault(body[key], body, base), `${name}'s ${key} ${show(body[key])} should be ${why} (base crumb ${show(base)})`);
}
/** Whether `keys` is the preorder of some binary search tree with distinct keys. */
const isBstPreorder = (keys) => {
  const check = (lo, hi, from) => {
    let i = from;
    if (i >= keys.length || keys[i] <= lo || keys[i] >= hi) return i;
    const root = keys[i];
    i = check(lo, root, i + 1);
    return check(root, hi, i);
  };
  return check(-Infinity, Infinity, 0) === keys.length;
};
const sortedNumbers = (list) => [...list].sort((a, b) => a - b);
const isIsoDate = (date) => typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) && new Date(`${date}T00:00:00Z`).toISOString().startsWith(date);

describe('the constants', () => {
  it('names the cookie, the Server-Timing metric, the default and the slow prefix as the contract does', () => {
    assert.equal(REPLY_COOKIE, 'bombadil-crumbs', 'the spec sets this cookie, so both sides must spell it the same');
    assert.equal(SERVER_TIMING_NAME, 'reply', 'the spec reads the reply name from this Server-Timing metric');
    assert.equal(DEFAULT_REPLY, 'quicksort', 'a request with no cookie gets quicksort');
    assert.equal(SLOW_PREFIX, 'slow-', '`slow-<name>` asks for <name> after a delay');
    assert.equal(SLOW_MS, 1500, 'a slow reply\'s headers come after 1.5s');
    assert.equal(BODY_MS, 600, 'a slow reply\'s body ends 0.6s after its headers, 2.1s in all, under the 4s the properties allow');
  });
  it('REPLIES has exactly the named replies, each with no delay before its headers or its body', () => {
    assert.deepEqual(Object.keys(REPLIES).sort(), [...ALL_NAMES].sort(), 'the contract lists every reply; slow ones come from replyNamed, not REPLIES');
    for (const name of ALL_NAMES) {
      assert.equal(REPLIES[name].delayMs, 0, `${name} is a quick reply; only slow-${name} waits for its headers`);
      assert.equal(REPLIES[name].bodyDelayMs, 0, `${name} is a quick reply, sent in one go; only slow-${name} waits between its two parts`);
    }
  });
});

describe('the crumb replies', () => {
  it('serve each e2e fixture crumb with a date, as 200 JSON whose body is the view\'s crumb', () => {
    for (const name of DATED) {
      const reply = REPLIES[name];
      assert.equal(reply.status, 200, `${name} is a crumb, so 200`);
      assert.match(reply.contentType, /^application\/json/, `${name} is JSON, as the real server sends`);
      assert.equal(reply.view.kind, 'crumb', `${name} shows the game`);
      assert.deepEqual(parsed(name), reply.view.crumb, `${name}'s body must be exactly the crumb the page is checked against`);
      const { date, ...rest } = parsed(name);
      assert.deepEqual(rest, { ...FIXTURE_OF[name] }, `${name} serves its e2e fixture crumb unchanged but for the date`);
      assert.ok(isIsoDate(date), `${name}'s date ${show(date)} should be a real ISO date (YYYY-MM-DD)`);
    }
  });
  it('give every dated crumb its own date, and cover all seven templates', () => {
    const dates = DATED.map((name) => parsed(name).date);
    assert.equal(new Set(dates).size, dates.length, `each crumb has its own date, so a page showing the wrong crumb's date is caught; got ${show(dates)}`);
    assert.deepEqual(DATED.map((name) => parsed(name).template).sort(), [...TEMPLATES].sort(), 'one crumb per template');
  });
  it('undated is quicksort\'s crumb with no date key at all', () => {
    const body = parsed('undated');
    assert.ok(!Object.hasOwn(body, 'date'), `undated must have no date key (not null, not empty); got ${show(body)}`);
    assert.deepEqual(body, withoutKey(parsed('quicksort'), 'date'), 'undated is quicksort without its date');
    assert.deepEqual(REPLIES.undated.view, { kind: 'crumb', crumb: body }, 'its view is that crumb');
    assert.equal(REPLIES.undated.status, 200, 'undated is a crumb, so 200');
  });
});

describe('the failed statuses', () => {
  for (const [name, [status, notice]] of Object.entries(FAILED)) {
    it(`${name} is ${status} with an {"error"} body and the ${notice} notice, logging nothing`, () => {
      const reply = REPLIES[name];
      assert.equal(reply.status, status, `${name} names its status`);
      assert.match(reply.contentType, /^application\/json/, 'the real server answers errors as JSON');
      const body = JSON.parse(reply.body);
      assert.deepEqual(Object.keys(body), ['error'], `the real server's error body has only "error"; got ${show(body)}`);
      assert.ok(typeof body.error === 'string' && body.error.length > 0, 'the error is a non-empty message');
      assert.deepEqual(reply.view, { kind: 'notice', notice, logsError: false }, `the client maps ${status} to ${notice} and logs nothing for a failed status`);
    });
  }
});

describe('the 200 replies with no crumb', () => {
  it('are 200 with the error notice and one logged error', () => {
    for (const name of BROKEN) {
      assert.equal(REPLIES[name].status, 200, `${name} is a 200 whose body is wrong`);
      assert.deepEqual(REPLIES[name].view, { kind: 'notice', notice: 'error', logsError: true }, `${name}'s body is not a crumb, so the client logs it and shows the error notice`);
    }
  });
  it('html is an HTML page served as text/html', () => {
    assert.match(REPLIES.html.contentType, /^text\/html/, 'it imitates a page answered in place of the API');
    assert.match(REPLIES.html.body, /<html[\s>]/i, 'its body is an HTML page');
    assert.throws(() => JSON.parse(REPLIES.html.body), SyntaxError, 'an HTML page is not JSON');
  });
  it('the other bodies are served as JSON', () => {
    for (const name of BROKEN.filter((n) => n !== 'html')) assert.match(REPLIES[name].contentType, /^application\/json/, `${name} claims to be JSON; only its body is wrong`);
  });
  it('empty is an empty body', () => assert.equal(REPLIES.empty.body, '', 'nothing at all to parse'));
  it('cut-off is the first half of a valid crumb\'s JSON', () => {
    const { body } = REPLIES['cut-off'];
    assert.throws(() => JSON.parse(body), SyntaxError, 'half a crumb is not JSON');
    const whole = CRUMB_NAMES.map((name) => REPLIES[name].body).find((full) => full.startsWith(body) && body.length < full.length);
    assert.ok(whole, `cut-off ${show(body)} should start one of the crumb bodies`);
    assert.ok(Math.abs(body.length - whole.length / 2) <= 1, `cut-off is cut in half: ${body.length} of ${whole.length} characters`);
  });
  it('null-body and list-body are JSON null and an empty list', () => {
    assert.equal(parsed('null-body'), null, 'valid JSON, but null');
    assert.deepEqual(parsed('list-body'), [], 'valid JSON, but an empty list');
  });
  it('each crumb-shaped body has only its one fault', () => {
    expectOnlyFault('unknown-template', 'template', (t) => typeof t === 'string' && !TEMPLATES.includes(t), 'a template the client does not know');
    expectOnlyFault('no-values', 'values', (v, body) => !Object.hasOwn(body, 'values'), 'missing');
    expectOnlyFault('empty-values', 'values', (v) => Array.isArray(v) && v.length === 0, 'an empty list');
    expectOnlyFault('text-value', 'values', (v, body, base) =>
      Array.isArray(v) && v.filter((x) => typeof x === 'string').length === 1 && v.every((x) => typeof x === 'string' || Number.isInteger(x)) &&
      (v.length === base.values.length ? v.filter((x, i) => x !== base.values[i]).length === 1 : v.length === base.values.length + 1 && show(v.filter((x) => typeof x !== 'string')) === show(base.values)),
    'the base values with one string among them');
    expectOnlyFault('fixed-outside', 'fixed', (f, body) =>
      Array.isArray(f) && f.includes(body.values.length) && f.filter((i) => i !== body.values.length).every((i) => Number.isInteger(i) && i >= 0 && i < body.values.length),
    'a list with values.length in it, every other index in range');
    expectOnlyFault('no-goal', 'goal', (g, body) => !Object.hasOwn(body, 'goal'), 'missing');
    expectOnlyFault('bubble-no-passes', 'targetPasses', (p, body) => body.template === 'bubble-exact-passes' && !Object.hasOwn(body, 'targetPasses'), 'missing from a bubble crumb');
    expectOnlyFault('not-a-tree', 'targetTree', (tree, body) =>
      body.template === 'bst-forced-order' && Array.isArray(tree) && !isBstPreorder(tree) && show(sortedNumbers(tree)) === show(sortedNumbers(body.values)),
    'the same keys as the values, in an order that is no BST\'s preorder');
    expectOnlyFault('other-tree-keys', 'targetTree', (tree, body) =>
      body.template === 'bst-forced-order' && Array.isArray(tree) && tree.every(Number.isInteger) && isBstPreorder(tree) && show(sortedNumbers(tree)) !== show(sortedNumbers(body.values)),
    'a real BST preorder, but of keys other than the values');
    expectOnlyFault('drift-with-values', 'values', (v, body) =>
      body.template === 'linked-list-index-drift' && Array.isArray(v) && v.length > 0 && v.every(Number.isInteger),
    'a list of numbers added to an index drift crumb, which has none');
    expectOnlyFault('blank-date', 'date', (d) => d === ' ', 'a single space');
    expectOnlyFault('number-date', 'date', (d) => d === 20261003, 'the number 20261003');
  });
});

describe('no reply holds the solver\'s best', () => {
  it('in any body or view', () => {
    for (const name of ALL_NAMES) {
      const reply = REPLIES[name];
      assert.ok(!/"best"/.test(reply.body), `${name}'s body must never carry "best": the page must not learn the answer`);
      assert.ok(!hasKeyDeep(reply.view, 'best'), `${name}'s view must not hold best either`);
    }
  });
});

describe('replyNamed', () => {
  it('gives each reply by name, and slow-<name> as the same reply with its headers after SLOW_MS and its body BODY_MS later', () => {
    for (const name of ALL_NAMES) {
      assert.deepEqual(replyNamed(name), REPLIES[name], `${name} is a known reply`);
      assert.deepEqual(replyNamed(`slow-${name}`), { ...REPLIES[name], delayMs: 1500, bodyDelayMs: 600 },
        `slow-${name} is ${name} with delayMs 1500 (headers after 1.5s) and bodyDelayMs 600 (the rest of the body 0.6s later)`);
    }
  });
  it('gives null for names it does not know', () => {
    for (const name of ['', 'nope', 'Quicksort', ' quicksort', 'quicksort ', 'slow-', 'slow-nope', 'SLOW-bubble', 'status-401', '__proto__', 'constructor', 'toString', 'hasOwnProperty', 'slow-__proto__']) {
      assert.equal(replyNamed(name), null, `${show(name)} is no reply, so the server and the spec must not invent one`);
    }
  });
});

describe('replyNameOf', () => {
  const cases = [
    [undefined, 'quicksort', 'no Cookie header'],
    ['', 'quicksort', 'an empty header'],
    ['theme=dark', 'quicksort', 'only other cookies'],
    ['bombadil-crumbs=bubble', 'bubble', 'the cookie alone'],
    ['theme=dark; bombadil-crumbs=status-404; lang=en', 'status-404', 'the cookie among others'],
    ['bombadil-crumbs=avl; theme=dark', 'avl', 'the cookie first'],
    ['theme=dark; bombadil-crumbs=slow-index-drift', 'slow-index-drift', 'a slow name is a name'],
    ['x-bombadil-crumbs=bubble', 'quicksort', 'a cookie whose name only ends the same'],
    ['bombadil-crumbs-old=bubble', 'quicksort', 'a cookie whose name only starts the same'],
    ['xbombadil-crumbs=bubble; bombadil-crumbsx=avl', 'quicksort', 'two lookalikes, neither the cookie'],
    ['bombadil-crumbsx=avl; bombadil-crumbs=upset', 'upset', 'a lookalike before the real one'],
    ['theme=bombadil-crumbs=bubble', 'quicksort', 'the name inside another cookie\'s value'],
    ['bombadil-crumbs=nope', 'quicksort', 'an unknown name'],
    ['bombadil-crumbs=slow-nope', 'quicksort', 'an unknown slow name'],
    ['bombadil-crumbs=', 'quicksort', 'an empty value'],
    ['bombadil-crumbs=__proto__', 'quicksort', 'a name only an object prototype knows'],
  ];
  for (const [header, expected, why] of cases) {
    it(`${show(header)} asks for ${expected} (${why})`, () => {
      assert.equal(replyNameOf(header), expected, `replyNameOf(${show(header)}) should be ${show(expected)} because of ${why}`);
    });
  }
});

describe('the answer cookie', () => {
  const NOTE = { seq: 12, receivedAt: 1798017121172, logged: 3, abandoned: 2, name: 'slow-cut-off' };
  it('gives back the note it was made of, among other cookies', () => {
    for (const name of [...ALL_NAMES, 'slow-status-404']) {
      const note = { ...NOTE, name };
      assert.deepEqual(answerNoteOf(`theme=dark; ${ANSWER_COOKIE}=${answerCookieValue(note)}; x=1`), note, `the spec must read ${name}'s note as the server wrote it`);
    }
  });
  it('is no note when it is missing or does not parse', () => {
    for (const value of ['', '1.2.3.4', '1.2.3.4.nope', 'a.2.3.4.avl', '1.2.3.4.avl.5', '1..3.x.avl']) {
      assert.equal(answerNoteOf(`${ANSWER_COOKIE}=${value}`), null, `${show(value)} is no note`);
    }
    for (const header of [undefined, '', `x-${ANSWER_COOKIE}=${answerCookieValue(NOTE)}`]) assert.equal(answerNoteOf(header), null, `${show(header)} holds no answer cookie`);
  });
});

describe('the client\'s own parser agrees', () => {
  it('parses every crumb reply to the crumb the view holds', () => {
    for (const name of CRUMB_NAMES) {
      const crumb = parseCrumb(JSON.parse(REPLIES[name].body));
      const { view } = REPLIES[name];
      assert.equal(crumb.template, view.crumb.template, `${name}: the client reads the same template`);
      assert.equal(crumb.number, view.crumb.number, `${name}: the same number`);
      assert.equal(crumb.date, view.crumb.date, `${name}: the same date (or none)`);
    }
  });
  it('throws on every reply that logs, with the error its fault causes', () => {
    const FORMAT = 'Error: The crumb from the server is not in the expected format.';
    const DATE = 'Error: The crumb date is not in the expected format.';
    const expected = (name) => (['html', 'empty', 'cut-off'].includes(name) ? /^SyntaxError: / : ['blank-date', 'number-date'].includes(name) ? DATE : FORMAT);
    for (const name of BROKEN) {
      let error;
      try { parseCrumb(JSON.parse(REPLIES[name].body)); } catch (caught) { error = caught; }
      assert.ok(error, `${name} must make the client fail, or the page would show a game`);
      const want = expected(name);
      if (want instanceof RegExp) assert.match(String(error), want, `${name}'s body is not JSON`);
      else assert.equal(String(error), want, `${name} must fail for its own fault only`);
    }
  });
});
