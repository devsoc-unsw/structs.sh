// Managed process-group helpers for bombadil/run.mjs.
// Each spawned command runs in its own process group (`detached: true`) so
// cancellation stops descendants too. Native Bombadil cleans up its separately
// grouped Chromium process on SIGINT, so callers choose the graceful signal
// per group (`stopSignal`) and escalate to SIGKILL only after the grace window.
import { spawn } from 'node:child_process';

export const STOP_GRACE_MS = 3_000;

/** Spawns a command in its own process group with a configurable graceful stop signal; `env` replaces the child's environment when given. */
export function spawnGroup(command, args, { stdio = 'inherit', stopSignal = 'SIGTERM', env } = {}) {
  const child = spawn(command, args, { stdio, detached: true, env });
  const exited = new Promise((resolve) => {
    child.on('exit', (code, signal) => resolve({ code, signal }));
    child.on('error', (error) => resolve({ code: null, signal: null, error }));
  });
  return { child, exited, stopSignal, signalled: false };
}

/** Sends `signal` to the process group; returns whether the group accepted it. */
export function sendGroupSignal(proc, signal) {
  if (!proc?.child.pid) return false;
  try {
    process.kill(-proc.child.pid, signal);
    return true;
  } catch {
    return false;
  }
}

/** Sends the group's graceful stop signal at most once (avoiding double-SIGINT force exit). */
export function sendStopSignal(proc) {
  if (!proc || proc.signalled) return;
  proc.signalled = true;
  sendGroupSignal(proc, proc.stopSignal ?? 'SIGTERM');
}

/** Stops a process group gracefully, escalating to SIGKILL if it outlives `graceMs`. */
export async function stopGroup(proc, graceMs = STOP_GRACE_MS) {
  const pending = () =>
    sendGroupSignal(proc, 0) || (proc.child.exitCode === null && proc.child.signalCode === null);
  if (!proc?.child.pid || !pending()) return;
  sendStopSignal(proc);
  const deadline = Date.now() + graceMs;
  while (pending() && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  if (pending()) {
    sendGroupSignal(proc, 'SIGKILL');
    await proc.exited;
  }
}

/** Resolves with `{ cancelled: true }` immediately when `signal` aborts. */
export function awaitOrCancel(promise, signal) {
  if (signal.aborted) return Promise.resolve({ cancelled: true });
  return new Promise((resolve) => {
    const onAbort = () => resolve({ cancelled: true });
    signal.addEventListener('abort', onAbort, { once: true });
    void promise.then((value) => {
      signal.removeEventListener('abort', onAbort);
      resolve({ cancelled: false, value });
    });
  });
}
