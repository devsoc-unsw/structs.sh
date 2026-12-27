// Run Vite in its own process group and wait for the address it actually bound.
import { spawnGroup } from './processGroup.mjs';

const PREVIEW_TIMEOUT_MS = 30_000;
const PROBE_TIMEOUT_MS = 2_000;
const ANSI_ESCAPE = /\u001b\[[0-9;]*m/g;

/** Port zero lets the OS allocate the port when Vite binds, leaving no reservation gap. */
export function startPreview(port = 0, env) {
  const args = ['--dir', 'client', 'run', 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'];
  const proc = spawnGroup('pnpm', args, { stdio: ['ignore', 'pipe', 'pipe'], env });
  let output = '';
  let isReady = false;
  let markReady;
  const ready = new Promise((resolve) => { markReady = resolve; });
  proc.child.stdout?.on('data', (chunk) => {
    process.stdout.write(chunk);
    if (isReady) return;
    // A chunk may split an ANSI escape or a port number. Require the trailing slash.
    output += chunk.toString('utf8');
    const local = /\bLocal:[ \t]+http:\/\/127\.0\.0\.1:(\d{1,5})\//.exec(output.replace(ANSI_ESCAPE, ''));
    if (!local) return;
    const bound = Number(local[1]);
    if (!bound || bound > 65535 || (port !== 0 && port !== bound)) return;
    isReady = true;
    markReady(`http://127.0.0.1:${bound}`);
  });
  proc.child.stderr?.on('data', (chunk) => process.stderr.write(chunk));
  return { ...proc, ready };
}

function sleep(ms, signal) {
  return new Promise((resolve) => {
    if (signal.aborted) { resolve(); return; }
    const onAbort = () => { clearTimeout(timer); resolve(); };
    const timer = setTimeout(() => { signal.removeEventListener('abort', onAbort); resolve(); }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export async function waitForPreview(preview, signal) {
  const deadline = Date.now() + PREVIEW_TIMEOUT_MS;
  let previewExit;
  void preview.exited.then((exit) => { previewExit = exit; });

  const readyWait = new AbortController();
  let outcome;
  try {
    outcome = await Promise.race([
      preview.ready.then((origin) => ({ kind: 'ready', origin })),
      preview.exited.then((exit) => ({ kind: 'exited', exit })),
      sleep(PREVIEW_TIMEOUT_MS, AbortSignal.any([signal, readyWait.signal])).then(() => ({
        kind: signal.aborted ? 'aborted' : 'timeout',
      })),
    ]);
  } finally {
    readyWait.abort();
  }
  if (outcome.kind === 'aborted') throw new Error('Aborted');
  if (outcome.kind === 'exited') throw new Error(`The preview server exited early (code ${outcome.exit.code ?? 'none'})`);
  if (outcome.kind === 'timeout') throw new Error(`The preview server did not announce its local address within ${PREVIEW_TIMEOUT_MS / 1000}s`);

  const url = `${outcome.origin}/`;
  while (!signal.aborted && Date.now() < deadline) {
    if (previewExit) throw new Error(`The preview server exited early (code ${previewExit.code ?? 'none'})`);
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    try {
      const probeSignal = AbortSignal.any([signal, AbortSignal.timeout(Math.min(PROBE_TIMEOUT_MS, remaining))]);
      const response = await fetch(url, { signal: probeSignal });
      if (response.status === 200) return outcome.origin;
    } catch {
      // Not accepting HTTP yet.
    }
    await sleep(Math.min(250, Math.max(0, deadline - Date.now())), signal);
  }
  if (signal.aborted) throw new Error('Aborted');
  throw new Error(`The preview server did not answer ${url} within ${PREVIEW_TIMEOUT_MS / 1000}s`);
}
