import { describe, expect, test } from 'vitest';
import { initialWasmLoadState, wasmLoadReducer, type WasmLoadState } from './wasmLoadState';

describe('wasmLoadState', () => {
  test('starts ready when WASM is not needed or already loaded', () => {
    expect(initialWasmLoadState(false, false)).toEqual({ status: 'ready' });
    expect(initialWasmLoadState(false, true)).toEqual({ status: 'ready' });
    expect(initialWasmLoadState(true, true)).toEqual({ status: 'ready' });
    expect(initialWasmLoadState(true, false)).toEqual({ status: 'loading', attempt: 1 });
  });

  test('transitions loading -> ready and loading -> error -> loading -> ready', () => {
    const start = initialWasmLoadState(true, false);
    expect(wasmLoadReducer(start, { type: 'loaded', attempt: 1 })).toEqual({ status: 'ready' });

    const errored = wasmLoadReducer(start, { type: 'failed', attempt: 1 });
    expect(errored).toEqual({ status: 'error', attempt: 1 });

    const retrying = wasmLoadReducer(errored, { type: 'retry' });
    expect(retrying).toEqual({ status: 'loading', attempt: 2 });

    expect(wasmLoadReducer(retrying, { type: 'loaded', attempt: 2 })).toEqual({ status: 'ready' });
  });

  test('ignores stale attempt outcomes and invalid retries', () => {
    const retryState: WasmLoadState = { status: 'loading', attempt: 2 };
    expect(wasmLoadReducer(retryState, { type: 'loaded', attempt: 1 })).toBe(retryState);
    expect(wasmLoadReducer(retryState, { type: 'failed', attempt: 1 })).toBe(retryState);
    expect(wasmLoadReducer(retryState, { type: 'retry' })).toBe(retryState);

    const ready: WasmLoadState = { status: 'ready' };
    expect(wasmLoadReducer(ready, { type: 'failed', attempt: 1 })).toBe(ready);
    expect(wasmLoadReducer(ready, { type: 'retry' })).toBe(ready);
  });
});
