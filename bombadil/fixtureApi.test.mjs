// fixtureApi.mjs: the crumbs fixture API (3a.1), checked over real HTTP on a
// free port. Requests go through node:http with no agent (unless a test keeps a
// connection alive on purpose), so no client pool or timer of the test's own
// is left behind to blur the checks on the server's timers. Those checks count
// the process's timers, so the server tests run one at a time (about 4s).
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { request, Agent } from 'node:http';
import { createServer } from 'node:net';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { ALL_NAMES, show } from './crumbs/crumbsTestKit.mjs';
import { startFixtureApi } from './fixtureApi.mjs';

const { answerNoteOf, REPLIES } = await import('./crumbs/crumbReplies.ts');

/** One HTTP request; resolves with status, headers and body text. */
function get(url, { cookie, method = 'GET', agent = false, signal } = {}) {
  return new Promise((resolve, reject) => {
    const req = request(url, { method, agent, signal, headers: cookie === undefined ? {} : { cookie } }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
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

  it('waits SLOW_MS before a slow reply, and only for the slow one', async () => {
    await withApi(async ({ url }) => {
      const [slow, quick] = await Promise.all([
        timed(get(`${url}/api/crumbs`, { cookie: 'bombadil-crumbs=slow-status-404' })),
        timed(get(`${url}/api/crumbs`, { cookie: 'bombadil-crumbs=bubble' })),
      ]);
      expectReply(slow.value, 'slow-status-404', 'a slow reply');
      assert.ok(slow.ms >= 1450 && slow.ms < 2500, `slow-status-404 should take about 1.5s; took ${Math.round(slow.ms)}ms`);
      assert.ok(quick.ms < 500, `a quick reply must not wait behind a slow one; took ${Math.round(quick.ms)}ms`);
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
      /** A browser: sends the cookies it was given, and returns the note on its answer. */
      const browser = () => {
        const jar = new Map();
        const cookies = (name) => [...jar, ['bombadil-crumbs', name]].map((pair) => pair.join('=')).join('; ');
        const ask = async (name) => {
          const got = await get(`${url}/api/crumbs`, { cookie: cookies(name) });
          for (const line of got.headers['set-cookie']) jar.set(...line.split(';')[0].split('='));
          return answerNoteOf(cookies(name));
        };
        const leave = async (name) => {
          const controller = new AbortController();
          const gone = get(`${url}/api/crumbs`, { cookie: cookies(name), signal: controller.signal }).catch(() => {});
          await pause(100);
          controller.abort();
          await gone;
          await pause(50);
        };
        return { ask, leave };
      };
      const counts = ({ seq, logged, abandoned, name }) => ({ seq, logged, abandoned, name });
      const [first, second] = [browser(), browser()];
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
