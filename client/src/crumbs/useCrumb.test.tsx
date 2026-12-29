// @vitest-environment jsdom
import '@/test/setup';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseCrumb } from './crumb';
import { useCrumb } from './useCrumb';

const CRUMB_12 = {
  number: 12,
  template: 'quicksort-most-comparisons',
  values: [8, 1, 6, 3, 2, 7, 4, 5],
  fixed: [1, 4, 6],
  goal: 34,
  date: '2026-10-03',
};

/** One macrotask turn, so every promise reaction queued so far has run. */
const turn = () =>
  new Promise<void>((resolve) => {
    setImmediate(resolve);
  });

/**
 * A stubbed fetch for one request. `headers()` answers with a 200 whose body
 * the test writes with `write`/`end`/`fail`; before that, and while the body
 * is pending, aborting the request's signal rejects (or errors the body) with
 * the signal's reason, as the browser's fetch does. `settled()` waits until
 * every promise the client took from it (the fetch and any body read) has
 * settled and a turn has passed, so the client has handled the outcome.
 */
function stubFetch() {
  let signal: AbortSignal | undefined;
  let resolveFetch: (response: Response) => void = () => {};
  let rejectFetch: (reason: unknown) => void = () => {};
  let body: ReadableStreamDefaultController<Uint8Array> | undefined;
  const taken: Promise<unknown>[] = [];
  const fetch = vi.fn((_url: RequestInfo | URL, init?: RequestInit) => {
    signal = init?.signal ?? undefined;
    const answer = new Promise<Response>((resolve, reject) => {
      resolveFetch = resolve;
      rejectFetch = reject;
    });
    signal?.addEventListener('abort', () => {
      if (body) body.error(signal?.reason);
      else rejectFetch(signal?.reason);
    });
    taken.push(answer);
    return answer;
  });
  vi.stubGlobal('fetch', fetch);

  const headers = () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        body = controller;
      },
    });
    const response = new Response(stream, {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
    (['json', 'text', 'arrayBuffer', 'blob'] as const).forEach((read) => {
      const original = response[read].bind(response);
      Object.assign(response, {
        [read]: () => {
          const promise = original();
          taken.push(promise);
          return promise;
        },
      });
    });
    resolveFetch(response);
  };
  /** Waits for every promise handed out, again when one led to another, as the fetch does to the body's read. */
  const settled = async (): Promise<void> => {
    const seen = taken.length;
    await Promise.allSettled(taken);
    await turn();
    if (taken.length > seen) await settled();
  };
  const encoder = new TextEncoder();
  return {
    fetch,
    headers,
    write: (text: string) => body?.enqueue(encoder.encode(text)),
    end: () => body?.close(),
    fail: (error: unknown) => body?.error(error),
    aborted: () => signal?.aborted ?? false,
    settled,
  };
}

describe('useCrumb', () => {
  let logged: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    logged = vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    logged.mockRestore();
    vi.unstubAllGlobals();
  });

  it('logs nothing when unmounted after the headers of a 200 but before its body', async () => {
    const api = stubFetch();
    const { result, unmount } = renderHook(() => useCrumb());
    await act(async () => {
      api.headers();
      api.write(JSON.stringify(CRUMB_12).slice(0, 20));
      await turn();
    });
    expect(api.fetch, 'useCrumb() on mount: fetches the crumb once').toHaveBeenCalledTimes(1);
    unmount();
    expect(api.aborted(), 'unmounting useCrumb() must abort its request').toBe(true);
    await api.settled();
    expect(
      logged.mock.calls,
      'unmounted between the headers and the body of a 200 (the body read rejects with an AbortError): console.error must not be called'
    ).toEqual([]);
    expect(result.current.state, 'unmounted mid-body: no state is set after unmount').toEqual({
      status: 'loading',
    });
  });

  it('logs nothing when unmounted before the headers', async () => {
    const api = stubFetch();
    const { result, unmount } = renderHook(() => useCrumb());
    unmount();
    expect(api.aborted(), 'unmounting useCrumb() must abort its request').toBe(true);
    await api.settled();
    expect(
      logged.mock.calls,
      'unmounted before the headers (fetch rejects with an AbortError): console.error must not be called'
    ).toEqual([]);
    expect(
      result.current.state,
      'unmounted before the headers: no state is set after unmount'
    ).toEqual({ status: 'loading' });
  });

  it.each([
    { label: 'a body that is not JSON', body: '<!doctype html><html></html>' },
    { label: 'JSON that is no crumb', body: 'null' },
    { label: 'a crumb missing its goal', body: JSON.stringify({ ...CRUMB_12, goal: undefined }) },
  ])('while mounted, $label logs one error and shows the error state', async ({ label, body }) => {
    const api = stubFetch();
    const { result } = renderHook(() => useCrumb());
    await act(async () => {
      api.headers();
      api.write(body);
      api.end();
      await api.settled();
    });
    expect(result.current.state, `200 with ${label} (${body}): state should be error`).toEqual({
      status: 'error',
    });
    expect(logged, `200 with ${label}: console.error is called exactly once`).toHaveBeenCalledTimes(
      1
    );
    expect(
      logged.mock.calls[0][0],
      `200 with ${label}: console.error is given the error`
    ).toBeInstanceOf(Error);
  });

  it('while mounted, a body that fails partway logs that failure once and shows the error state', async () => {
    const api = stubFetch();
    const { result } = renderHook(() => useCrumb());
    const failure = new TypeError('network error');
    await act(async () => {
      api.headers();
      api.write(JSON.stringify(CRUMB_12).slice(0, 20));
      await turn();
      api.fail(failure);
      await api.settled();
    });
    expect(api.aborted(), 'still mounted: the request is not aborted').toBe(false);
    expect(
      result.current.state,
      'the body errors with TypeError("network error") while mounted: state should be error'
    ).toEqual({
      status: 'error',
    });
    expect(
      logged.mock.calls,
      'the body errors while mounted: console.error is called once, with that error'
    ).toEqual([[failure]]);
  });

  it('shows a whole valid crumb as ready and logs nothing', async () => {
    const api = stubFetch();
    const { result } = renderHook(() => useCrumb());
    const text = JSON.stringify(CRUMB_12);
    await act(async () => {
      api.headers();
      api.write(text.slice(0, 20));
      await turn();
      api.write(text.slice(20));
      api.end();
      await api.settled();
    });
    expect(
      result.current.state,
      `200 with the crumb ${text} in two parts: state should be ready with that crumb`
    ).toEqual({
      status: 'ready',
      crumb: parseCrumb(CRUMB_12),
    });
    expect(logged.mock.calls, 'a valid crumb: console.error must not be called').toEqual([]);
  });
});
