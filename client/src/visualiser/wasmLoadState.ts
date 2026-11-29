export type WasmLoadState =
  | { status: 'ready' }
  | { status: 'loading'; attempt: number }
  | { status: 'error'; attempt: number };

export type WasmLoadEvent =
  | { type: 'loaded'; attempt: number }
  | { type: 'failed'; attempt: number }
  | { type: 'retry' };

/** Initial loader state for a visualiser topic: non-WASM or preloaded topics start ready. */
export const initialWasmLoadState = (requiresWasm: boolean, loaded: boolean): WasmLoadState =>
  requiresWasm && !loaded ? { status: 'loading', attempt: 1 } : { status: 'ready' };

/** Advances the WASM preload state, ignoring stale async outcomes from earlier attempts. */
export const wasmLoadReducer = (state: WasmLoadState, event: WasmLoadEvent): WasmLoadState => {
  switch (event.type) {
    case 'loaded':
      return state.status === 'loading' && state.attempt === event.attempt
        ? { status: 'ready' }
        : state;
    case 'failed':
      return state.status === 'loading' && state.attempt === event.attempt
        ? { status: 'error', attempt: state.attempt }
        : state;
    case 'retry':
      return state.status === 'error' ? { status: 'loading', attempt: state.attempt + 1 } : state;
    default:
      return event satisfies never;
  }
};
