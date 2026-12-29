#!/usr/bin/env node
// The crumbs fixture API (3a.1): `GET /api/crumbs` answers the reply the
// request's `bombadil-crumbs` cookie names (bombadil/crumbs/crumbReplies.ts),
// after its delay, and names it in `Server-Timing: reply;desc="<name>"`.
// run.mjs --crumbs-api starts it and points `vite preview`'s /api proxy at it.
//
//   node bombadil/fixtureApi.mjs --port 6409
//
// serves until SIGINT or SIGTERM. Each answer also sets the answer cookie
// (crumbReplies.ts, ANSWER_COOKIE), so the page learns of answers whose body
// it never reads. A slow reply sends its headers and the first half of its
// body after its delay, and the rest bodyDelayMs later, so a client can leave
// between the two. A client that leaves during a delay drops its timer, and
// close() cuts off pending and kept-alive connections.
import { createServer } from 'node:http';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  ANSWER_COOKIE, answerCookieValue, CLIENT_COOKIE, cookieValue, replyNamed, replyNameOf, SERVER_TIMING_NAME,
} from './crumbs/crumbReplies.ts';

const API_PATH = '/api/crumbs';

/** Sends a JSON error with `status`. */
function sendError(res, status, error) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify({ error }));
}

/** The counts the answer cookie carries for the browser this request names, and its name; a new one for a browser without one. */
function clientOf(req, run) {
  const known = cookieValue(req.headers.cookie, CLIENT_COOKIE);
  const name = known !== null && /^[\w-]{1,40}$/.test(known) ? known : `b${run.clients.size + 1}-${Date.now()}`;
  if (!run.clients.has(name)) run.clients.set(name, { received: 0, logged: 0, abandoned: 0 });
  return { name, counts: run.clients.get(name), isNew: name !== known };
}

/**
 * Answers one request; slow replies wait unless the client leaves first.
 * `run` holds the delay timers and each browser's counts.
 */
function handle(req, res, run) {
  const path = (req.url ?? '/').split('?')[0];
  if (path !== API_PATH) { sendError(res, 404, `No such path: ${path}`); return; }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    sendError(res, 405, `${req.method} is not allowed on ${API_PATH}`);
    return;
  }
  const name = replyNameOf(req.headers.cookie);
  const reply = replyNamed(name);
  const client = clientOf(req, run);
  const { counts } = client;
  counts.received += 1;
  const note = { seq: counts.received, receivedAt: Date.now() };
  const logsError = reply.view.kind === 'notice' && reply.view.logsError;
  let timer = null;
  // Between the two parts of a slow reply's body.
  let midBody = false;
  const later = (then, ms) => {
    timer = setTimeout(() => { run.timers.delete(timer); timer = null; then(); }, ms);
    run.timers.add(timer);
  };
  const send = () => {
    if (logsError) counts.logged += 1;
    const answer = answerCookieValue({ ...note, logged: counts.logged, abandoned: counts.abandoned, name });
    const cookies = [`${ANSWER_COOKIE}=${answer}; Path=/; SameSite=Lax`];
    if (client.isNew) cookies.push(`${CLIENT_COOKIE}=${client.name}; Path=/; SameSite=Lax`);
    res.writeHead(reply.status, {
      'Content-Type': reply.contentType,
      'Cache-Control': 'no-store',
      'Server-Timing': `${SERVER_TIMING_NAME};desc="${name}"`,
      'Set-Cookie': cookies,
    });
    if (req.method === 'HEAD') { res.end(); return; }
    const body = Buffer.from(reply.body);
    if (reply.bodyDelayMs === 0 || reply.body.length < 2) { res.end(body); return; }
    // The first half goes with the headers: vite's proxy holds them back until body bytes come.
    const half = Math.floor(body.length / 2);
    res.write(body.subarray(0, half));
    midBody = true;
    later(() => { midBody = false; res.end(body.subarray(half)); }, reply.bodyDelayMs);
  };
  if (reply.delayMs === 0) { send(); return; }
  later(send, reply.delayMs);
  // The client went away before the answer ended: drop the timer. One that
  // left mid-body never read the reply, so it no longer counts as logged.
  res.on('close', () => {
    if (res.writableEnded) return;
    clearTimeout(timer);
    run.timers.delete(timer);
    timer = null;
    counts.abandoned += 1;
    if (midBody && logsError) counts.logged -= 1;
  });
}

/** Starts the fixture API on 127.0.0.1. port 0 picks a free one. */
export async function startFixtureApi({ port = 0 } = {}) {
  const run = { timers: new Set(), clients: new Map() };
  const server = createServer((req, res) => handle(req, res, run));
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => { server.off('error', reject); resolve(); });
  });
  const { port: given } = server.address();
  let closing;
  const close = () => {
    closing ??= new Promise((resolve) => {
      for (const timer of run.timers) clearTimeout(timer);
      run.timers.clear();
      server.close(() => resolve());
      server.closeAllConnections();
    });
    return closing;
  };
  return { url: `http://127.0.0.1:${given}`, close };
}

/** Reads `--port <n>` (default 0) from the command line. */
function portOf(argv) {
  const at = argv.indexOf('--port');
  if (at < 0) return 0;
  const port = Number(argv[at + 1]);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error(`Invalid --port "${argv[at + 1]}"`);
  return port;
}

function invokedDirectly() {
  try {
    return Boolean(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (invokedDirectly()) {
  const api = await startFixtureApi({ port: portOf(process.argv.slice(2)) });
  console.log(`crumbs fixture API: ${api.url}`);
  const stop = () => { void api.close().then(() => process.exit(0)); };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}
