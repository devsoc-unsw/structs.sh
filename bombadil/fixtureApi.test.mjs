// fixtureApi.mjs: the crumbs fixture API (3a.1), checked over real HTTP on a
// free port. Requests go through node:http with no agent (unless a test keeps a
// connection alive on purpose), so no client pool or timer of the test's own
// is left behind to blur the checks on the server's timers. Those checks count
// the process's timers, so the server tests run one at a time (about 10s); the
// slow requests within a test run side by side.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { request, Agent } from 'node:http';
import { createServer } from 'node:net';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { ALL_NAMES, show } from './crumbs/crumbsTestKit.mjs';
import { startFixtureApi } from './fixtureApi.mjs';

const { answerNoteOf, REPLIES } = await import('./crumbs/crumbReplies.ts');

/** How long a slow reply waits for its headers, and then for the rest of its body (SLOW_MS, BODY_MS). */
const HEADERS_MS = 1500;
const BODY_MS = 600;

/** One HTTP request; resolves with status, headers and body text. */
function get(url, { cookie, method = 'GET', agent = false, signal } = {}) {
  return new Promise((resolve, reject) => {
    const req = request(url, { method, agent, signal, headers: cookie === undefined ? {} : { cookie } }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
      res.on('error', reject);
      res.on('close', () => { if (!res.complete) reject(new Error('the answer was cut off')); });
    });
    req.on('error', reject);
    req.end();
  });
}
/**
 * One request, watched as it arrives: when its headers came (`headersMs`), each
 * part of its body (`chunks`, each with `ms`) and its end (`endMs`), all in ms
 * from the request.
 */
function arrival(url, { cookie, method = 'GET' } = {}) {
  const start = performance.now();
  const since = () => performance.now() - start;
  return new Promise((resolve, reject) => {
    const req = request(url, { method, agent: false, headers: cookie === undefined ? {} : { cookie } }, (res) => {
      const got = { status: res.statusCode, headers: res.headers, headersMs: since(), chunks: [], body: '' };
      res.setEncoding('utf8');
      res.on('data', (text) => { got.chunks.push({ ms: since(), text }); got.body += text; });
      res.on('end', () => resolve({ ...got, endMs: since() }));
      res.on('error', reject);
    });
    req.on('error', reject);
    req.end();
  });
}
const timed = async (promise) => {
  const start = performance.now();
  const value = await promise;
  return { value, ms: performance.now() - start };
};
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** `promise`'s value, or `late` if it takes over `ms`; its timer is cleared either way. */
function within(promise, ms, late) {
  let timer;
  const timeout = new Promise((resolve) => { timer = setTimeout(() => resolve(late), ms); });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
/** The ref'd timers this process holds now. */
const timers = () => process.getActiveResourcesInfo().filter((kind) => kind === 'Timeout').length;
const refused = async (url) => {
  try { await get(url); return false; } catch (error) { return error.code === 'ECONNREFUSED'; }
};
/** Runs `fn(api)` with a fresh server, closing it afterwards. */
async function withApi(fn) {
  const api = await startFixtureApi();
  try { return await fn(api); } finally { await api.close(); }
}
/** The note in an answer's Set-Cookie header, or null. */
const noteSet = (headers) => answerNoteOf((headers['set-cookie'] ?? []).map((line) => line.split(';')[0]).join('; '));
/**
 * A browser of the fixture API: it keeps the cookies it is given and sends
 * them back. `ask` returns the note on a whole answer. `leave` goes away
 * before the headers; `leaveMidBody` 100ms after the headers and the first
 * part of the body came, returning the note those headers carried and whether
 * the body had ended by then.
 */
function browser(url) {
  const jar = new Map();
  const cookies = (name) => [...jar, ['bombadil-crumbs', name]].map((pair) => pair.join('=')).join('; ');
  const keep = (headers) => { for (const line of headers['set-cookie'] ?? []) jar.set(...line.split(';')[0].split('=')); };
  const ask = async (name) => {
    const got = await get(`${url}/api/crumbs`, { cookie: cookies(name) });
    keep(got.headers);
    return answerNoteOf(cookies(name));
  };
  const leave = async (name, afterMs = 100) => {
    const controller = new AbortController();
    const gone = get(`${url}/api/crumbs`, { cookie: cookies(name), signal: controller.signal }).catch(() => {});
    await pause(afterMs);
    controller.abort();
    await gone;
    await pause(50);
  };
  const leaveMidBody = async (name) => {
    const controller = new AbortController();
    const note = await new Promise((resolve, reject) => {
      const req = request(`${url}/api/crumbs`, { agent: false, signal: controller.signal, headers: { cookie: cookies(name) } }, (res) => {
        res.on('error', () => {});
        keep(res.headers);
        res.once('data', async () => {
          await pause(100);
          const complete = res.complete;
          controller.abort();
          resolve({ note: noteSet(res.headers), complete });
        });
      });
      req.on('error', (error) => { if (error.name !== 'AbortError') reject(error); });
      req.end();
    });
    await pause(50);
    return note;
  };
  return { ask, leave, leaveMidBody };
}
const counts = ({ seq, logged, abandoned, name }) => ({ seq, logged, abandoned, name });

function expectReply(got, name, why) {
  const reply = REPLIES[name.replace(/^slow-/, '')];
  assert.equal(got.status, reply.status, `${why}: ${name} is a ${reply.status}`);
  assert.equal(got.body, reply.body, `${why}: the body is ${name}'s, byte for byte`);
  assert.equal(got.headers['content-type'], reply.contentType, `${why}: the content type is ${name}'s`);
  assert.equal(got.headers['server-timing'], `reply;desc="${name}"`, `${why}: Server-Timing names the reply sent`);
  assert.equal(got.headers['cache-control'], 'no-store', `${why}: the browser must ask again each time, never reuse an answer`);
}

describe('startFixtureApi', () => {
  it('listens on a free 127.0.0.1 port and answers every named reply by cookie', async () => {
    await withApi(async ({ url }) => {
      assert.match(url, /^http:\/\/127\.0\.0\.1:\d+$/, `the URL is the loopback origin, with no trailing slash; got ${url}`);
      assert.notEqual(new URL(url).port, '0', 'port 0 asks for a free port; the URL names the one given');
      for (const name of ALL_NAMES) expectReply(await get(`${url}/api/crumbs`, { cookie: `bombadil-crumbs=${name}` }), name, 'the cookie names it');
    });
  });

  it('serves quicksort with no cookie, a lookalike cookie or an unknown name, and allows a query string', async () => {
    await withApi(async ({ url }) => {
      expectReply(await get(`${url}/api/crumbs`), 'quicksort', 'no cookie');
      expectReply(await get(`${url}/api/crumbs`, { cookie: 'x-bombadil-crumbs=bubble; theme=dark' }), 'quicksort', 'a lookalike cookie is not the cookie');
      expectReply(await get(`${url}/api/crumbs`, { cookie: 'bombadil-crumbs=nope' }), 'quicksort', 'an unknown name');
      expectReply(await get(`${url}/api/crumbs?day=2026-12-23`, { cookie: 'theme=dark; bombadil-crumbs=status-503' }), 'status-503', 'a query string is allowed');
    });
  });

  it('answers 404 with an {"error"} body on other paths, and 405 to other methods', async () => {
    await withApi(async ({ url }) => {
      for (const path of ['/', '/api', '/api/crumb', '/api/crumbsx', '/api/crumbs/today', '/crumbs']) {
        const got = await get(`${url}${path}`, { cookie: 'bombadil-crumbs=bubble' });
        assert.equal(got.status, 404, `${path} is no API path`);
        const body = JSON.parse(got.body);
        assert.ok(typeof body.error === 'string' && body.error.length > 0, `${path}: a 404 says why, as {"error": "..."}; got ${show(got.body)}`);
      }
      for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) {
        assert.equal((await get(`${url}/api/crumbs`, { method })).status, 405, `${method} /api/crumbs is not allowed; only GET reads the crumb`);
      }
    });
  });

  it('sends a slow reply\'s headers and first half after SLOW_MS, the rest BODY_MS later, and a quick one in one go', async () => {
    await withApi(async ({ url }) => {
      const split = ['slow-quicksort', 'slow-html', 'slow-status-404', 'slow-null-body', 'slow-list-body'];
      const ask = (name, method) => arrival(`${url}/api/crumbs`, { cookie: `bombadil-crumbs=${name}`, method });
      const fullBrowser = browser(url);
      const [parts, empty, head, quick, full] = await Promise.all([
        Promise.all(split.map((name) => ask(name))),
        ask('slow-empty'),
        ask('slow-avl', 'HEAD'),
        ask('bubble'),
        (async () => {
          await fullBrowser.ask('quicksort');
          const note = await fullBrowser.ask('slow-html');
          return { note, next: await fullBrowser.ask('bubble') };
        })(),
      ]);
      for (const [i, name] of split.entries()) {
        const got = parts[i];
        const { body } = REPLIES[name.slice('slow-'.length)];
        const at = `${name} (${body.length} characters; headers at ${Math.round(got.headersMs)}ms, parts at ${show(got.chunks.map(({ ms, text }) => [Math.round(ms), text.length]))}, end at ${Math.round(got.endMs)}ms)`;
        expectReply(got, name, `${name} received in full`);
        assert.ok(got.headersMs >= HEADERS_MS - 50 && got.headersMs < HEADERS_MS + 400, `${at}: the headers come after SLOW_MS (1.5s)`);
        assert.equal(noteSet(got.headers)?.name, name, `${at}: the answer cookie comes with the headers and names the reply`);
        const first = got.chunks.filter(({ ms }) => ms < got.headersMs + 300).map(({ text }) => text).join('');
        assert.ok(first.length > 0 && first.length < body.length && Math.abs(first.length - body.length / 2) <= 1 && body.startsWith(first),
          `${at}: the first half of the body comes with the headers, the rest only later; came with the headers: ${show(first)}`);
        assert.ok(got.endMs - got.headersMs >= BODY_MS - 50, `${at}: the rest of the body comes BODY_MS (0.6s) after the headers`);
        assert.ok(got.endMs >= HEADERS_MS + BODY_MS - 50 && got.endMs < HEADERS_MS + BODY_MS + 900, `${at}: a slow reply takes about 2.1s in all`);
      }
      for (const [got, name, why] of [[empty, 'slow-empty', 'an empty body has no halves'], [head, 'slow-avl', 'HEAD has no body']]) {
        const at = `${name} (${why}; headers at ${Math.round(got.headersMs)}ms, end at ${Math.round(got.endMs)}ms)`;
        assert.equal(got.body, '', `${at}: no body`);
        assert.ok(got.headersMs >= HEADERS_MS - 50 && got.headersMs < HEADERS_MS + 400, `${at}: the headers come after SLOW_MS (1.5s)`);
        assert.ok(got.endMs - got.headersMs < 300, `${at}: it ends at once with its headers, with no BODY_MS wait`);
      }
      expectReply(quick, 'bubble', 'a quick reply');
      assert.ok(quick.endMs < 500, `a quick reply must not wait behind a slow one; took ${Math.round(quick.endMs)}ms`);
      assert.ok(quick.endMs - quick.headersMs < 100, `a quick reply is sent in one go; its body ended ${Math.round(quick.endMs - quick.headersMs)}ms after its headers`);
      assert.deepEqual(counts(full.note), { seq: 2, logged: 1, abandoned: 0, name: 'slow-html' }, 'slow-html received in full: its note counts it in logged');
      assert.deepEqual(counts(full.next), { seq: 3, logged: 1, abandoned: 0, name: 'bubble' }, 'after slow-html was received in full, the next note still counts it in logged');
    });
  });

  it('survives a client that goes away during the delay, and drops its timer', async () => {
    await withApi(async ({ url }) => {
      const before = timers();
      const controller = new AbortController();
      const abandoned = get(`${url}/api/crumbs`, { cookie: 'bombadil-crumbs=slow-avl', signal: controller.signal }).catch((error) => error);
      await pause(200);
      controller.abort();
      assert.equal((await abandoned).name, 'AbortError', 'the client gave up on the request');
      await pause(100);
      assert.equal(timers(), before, 'the server must clear the delay of a request whose client left, not leave a timer behind');
      await pause(1500);
      expectReply(await get(`${url}/api/crumbs`, { cookie: 'bombadil-crumbs=upset' }), 'upset', 'after the abandoned delay would have ended, the server still answers');
    });
  });

  it('notes every answer in a cookie, with counts kept apart for each browser', async () => {
    await withApi(async ({ url }) => {
      const [first, second] = [browser(url), browser(url)];
      const start = Date.now();
      const note = await first.ask('quicksort');
      assert.deepEqual(counts(note), { seq: 1, logged: 0, abandoned: 0, name: 'quicksort' }, 'the first request; a crumb makes the client log nothing');
      assert.ok(note.receivedAt >= start && note.receivedAt <= Date.now(), `receivedAt is when the request came; got ${note.receivedAt}`);
      assert.deepEqual(counts(await first.ask('html')), { seq: 2, logged: 1, abandoned: 0, name: 'html' }, 'a body that is no crumb makes the client log one error');
      assert.deepEqual(counts(await second.ask('empty')), { seq: 1, logged: 1, abandoned: 0, name: 'empty' }, 'another browser has counts of its own');
      assert.deepEqual(counts(await first.ask('status-500')), { seq: 3, logged: 1, abandoned: 0, name: 'status-500' }, 'a failed status logs nothing');
      await first.leave('slow-html');
      assert.deepEqual(counts(await first.ask('bubble')), { seq: 5, logged: 1, abandoned: 1, name: 'bubble' }, 'the abandoned request was received, but its reply never sent, so it logs nothing');
      const asked = Date.now();
      const slow = await first.ask('slow-avl');
      assert.ok(Math.abs(slow.receivedAt - asked) < 1000 && Date.now() - asked >= 1400, `a slow answer's receivedAt is when its request came, not when it was sent; got ${slow.receivedAt - asked}ms after`);
      assert.deepEqual(counts(await second.ask('avl')), { seq: 2, logged: 1, abandoned: 0, name: 'avl' }, 'none of that touches the other browser');
    });
  });

  it('counts a client that leaves before the headers or between the two parts once as abandoned, and drops its timer', async () => {
    await withApi(async ({ url }) => {
      const before = timers();
      const [early, html, avl] = [browser(url), browser(url), browser(url)];
      const [, htmlMid, avlMid] = await Promise.all([
        (async () => { await early.ask('quicksort'); await early.leave('slow-html', 200); })(),
        (async () => { await html.ask('quicksort'); return html.leaveMidBody('slow-html'); })(),
        (async () => { await avl.ask('html'); return avl.leaveMidBody('slow-avl'); })(),
      ]);
      assert.equal(htmlMid.complete, false, 'slow-html: 100ms after its headers, when the client left, the rest of the body had not come');
      assert.deepEqual(counts(htmlMid.note), { seq: 2, logged: 1, abandoned: 0, name: 'slow-html' },
        'slow-html\'s headers carry the answer cookie, counting slow-html itself in logged');
      assert.equal(avlMid.complete, false, 'slow-avl: 100ms after its headers, when the client left, the rest of the body had not come');
      assert.deepEqual(counts(avlMid.note), { seq: 2, logged: 1, abandoned: 0, name: 'slow-avl' }, 'slow-avl\'s headers carry the answer cookie; a crumb logs nothing');
      await pause(100);
      assert.equal(timers(), before, 'the server must drop the pending timer of every client that left, before the headers or between the parts');
      assert.deepEqual(counts(await early.ask('bubble')), { seq: 3, logged: 0, abandoned: 1, name: 'bubble' },
        'left slow-html before its headers: abandoned once, and it never counted in logged');
      assert.deepEqual(counts(await html.ask('bubble')), { seq: 3, logged: 0, abandoned: 1, name: 'bubble' },
        'left slow-html between its parts: abandoned once, and the next note no longer counts it in logged (the client could not have read it)');
      assert.deepEqual(counts(await avl.ask('bubble')), { seq: 3, logged: 1, abandoned: 1, name: 'bubble' },
        'left slow-avl between its parts after html logged: abandoned once, and logged keeps html\'s count only');
    });
  });

  it('close() resolves promptly with a slow reply pending, and leaves no timer', async () => {
    const before = timers();
    const { url, close } = await startFixtureApi();
    const pending = get(`${url}/api/crumbs`, { cookie: 'bombadil-crumbs=slow-bubble' }).then(() => 'answered', () => 'failed');
    await pause(200);
    const { ms } = await timed(close());
    assert.ok(ms < 500, `close() must not wait out the 1.5s delay; took ${Math.round(ms)}ms`);
    assert.notEqual(await within(pending, 300, 'hanging'), 'hanging', 'the pending client is let go (cut off or answered) by close(), not left hanging');
    assert.equal(timers(), before, 'no delay timer outlives close()');
    assert.ok(await refused(`${url}/api/crumbs`), 'after close() the port takes no new connections');
  });

  it('close() resolves promptly with a slow reply between its two parts, and leaves no timer', async () => {
    const before = timers();
    const { url, close } = await startFixtureApi();
    let midway;
    const headers = new Promise((resolve) => { midway = resolve; });
    const pending = new Promise((resolve) => {
      const req = request(`${url}/api/crumbs`, { agent: false, headers: { cookie: 'bombadil-crumbs=slow-bubble' } }, (res) => {
        res.on('data', () => {});
        res.on('end', () => resolve('answered'));
        res.on('error', () => resolve('cut off'));
        res.on('close', () => resolve(res.complete ? 'answered' : 'cut off'));
        midway(res);
      });
      req.on('error', () => resolve('failed'));
      req.end();
    });
    const res = await headers;
    await pause(100);
    const midBody = !res.complete;
    const { ms } = await timed(close());
    assert.ok(midBody, 'slow-bubble: 100ms after its headers came, when close() was called, the rest of its body should still have been to come');
    assert.ok(ms < 500, `close() must not wait out the 0.6s before the rest of the body; took ${Math.round(ms)}ms`);
    assert.notEqual(await within(pending, 300, 'hanging'), 'hanging', 'the client mid-body is let go (cut off or answered) by close(), not left hanging');
    assert.equal(timers(), before, 'no body timer outlives close()');
    assert.ok(await refused(`${url}/api/crumbs`), 'after close() the port takes no new connections');
  });

  it('close() resolves promptly with a kept-alive connection open', async () => {
    const { url, close } = await startFixtureApi();
    const agent = new Agent({ keepAlive: true });
    try {
      expectReply(await get(`${url}/api/crumbs`, { agent }), 'quicksort', 'a kept-alive request');
      const { ms } = await timed(close());
      assert.ok(ms < 500, `close() must not wait for an idle kept-alive connection to time out; took ${Math.round(ms)}ms`);
      assert.ok(await refused(`${url}/api/crumbs`), 'after close() the port takes no new connections');
    } finally {
      agent.destroy();
    }
  });

  it('serves two servers side by side on different ports', async () => {
    await withApi(({ url: first }) => withApi(async ({ url: second }) => {
      assert.notEqual(first, second, 'port 0 gives each server its own port');
      expectReply(await get(`${second}/api/crumbs`, { cookie: 'bombadil-crumbs=html' }), 'html', 'the second server');
    }));
  });
});

/** A port free right now. */
const freePort = () => new Promise((resolve, reject) => {
  const server = createServer();
  server.on('error', reject);
  server.listen(0, '127.0.0.1', () => {
    const { port } = server.address();
    server.close(() => resolve(port));
  });
});

describe('node bombadil/fixtureApi.mjs --port', { concurrency: true }, () => {
  for (const signal of ['SIGINT', 'SIGTERM']) {
    it(`prints its URL, serves, and stops on ${signal}`, async () => {
      const port = await freePort();
      const url = `http://127.0.0.1:${port}`;
      const child = spawn(process.execPath, [fileURLToPath(new URL('./fixtureApi.mjs', import.meta.url)), '--port', String(port)], { stdio: ['ignore', 'pipe', 'inherit'] });
      const exited = new Promise((resolve) => child.on('exit', (code, sig) => resolve({ code, sig })));
      try {
        let output = '';
        const printed = new Promise((resolve) => child.stdout.on('data', (chunk) => { output += chunk; if (output.includes(url)) resolve(true); }));
        assert.ok(await within(Promise.race([printed, exited.then(() => false)]), 3000, false), `it should print ${url}; printed ${show(output)}`);
        expectReply(await get(`${url}/api/crumbs`, { cookie: 'bombadil-crumbs=forced-order' }), 'forced-order', 'run directly on the port asked for');
        child.kill(signal);
        const end = await within(exited, 2000, 'still running');
        assert.notEqual(end, 'still running', `${signal} must stop it within 2s`);
        assert.ok(await refused(`${url}/api/crumbs`), `after ${signal} the port is closed`);
      } finally {
        if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
      }
    });
  }
});
