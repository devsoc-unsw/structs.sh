import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import { EventEmitter } from 'node:events';
import { syncBuiltinESMExports } from 'node:module';
import { Server } from 'node:net';
import { describe, it } from 'node:test';
import { main } from './run.mjs';

// Exercise the runner without binding any sockets. Exit the fake preview on the
// next turn so a rejected announcement never incurs the real readiness timeout.
async function runPreview(t, flags, chunks) {
  const calls = [];
  t.mock.method(Server.prototype, 'listen', () => assert.fail('Only Vite should bind the preview port'));
  t.mock.method(globalThis, 'fetch', async (url) => {
    calls.push(['probe', String(url)]);
    return { status: 200 };
  });
  t.mock.method(childProcess, 'spawn', (command, args) => {
    const child = new EventEmitter();
    if (command === 'pnpm') {
      calls.push([command, ...args]);
      child.stdout = new EventEmitter();
      queueMicrotask(() => {
        for (const chunk of chunks) child.stdout.emit('data', Buffer.from(chunk));
      });
    } else {
      calls.push([command, args.at(-2)]);
    }
    setImmediate(() => child.emit('exit', 0));
    return child;
  });
  syncBuiltinESMExports();
  try {
    const code = await main(['--skip-build', '--path', '/debugger', ...flags], { resolveBinary: () => 'bombadil' });
    return { code, calls };
  } finally {
    t.mock.restoreAll();
    syncBuiltinESMExports();
  }
}

const preview = (port) => ['pnpm', '--dir', 'client', 'run', 'preview', '--host', '127.0.0.1', '--port', port, '--strictPort'];

describe('main preview port', () => {
  it('lets Vite bind port zero and uses the complete Local URL for the probe and Bombadil', async (t) => {
    const result = await runPreview(t, [], [
      'Network: http://127.0.0.1:4000/\n',
      '  ➜  Local:   http://127.0.0.1:\x1b[',
      '1m417',
      '33\x1b[22m/\n',
    ]);
    assert.deepEqual(result, {
      code: 0,
      calls: [preview('0'), ['probe', 'http://127.0.0.1:41733/'], ['bombadil', 'http://127.0.0.1:41733/debugger']],
    }, 'a split ANSI escape and a split port must resolve to the actual Local port 41733');
  });

  it('uses the requested --port when Vite confirms it', async (t) => {
    const result = await runPreview(t, ['--port', '4173'], ['  Local:   http://127.0.0.1:4173/\n']);
    assert.deepEqual(result, {
      code: 0,
      calls: [preview('4173'), ['probe', 'http://127.0.0.1:4173/'], ['bombadil', 'http://127.0.0.1:4173/debugger']],
    }, 'an explicit port must reach Vite, the readiness probe and Bombadil unchanged');
  });

  it('rejects another port even if it starts with the requested digits', async (t) => {
    const result = await runPreview(t, ['--port', '4173'], ['  Local:   http://127.0.0.1:41733/\n']);
    assert.deepEqual(result, { code: 1, calls: [preview('4173')] }, '41733 must never trigger a probe or run for --port 4173');
  });

  it('uses --base-url directly without starting or probing a preview', async (t) => {
    const result = await runPreview(t, ['--base-url', 'http://localhost:5173'], []);
    assert.deepEqual(result, { code: 0, calls: [['bombadil', 'http://localhost:5173/debugger']] }, 'only Bombadil should run with --base-url');
  });
});
