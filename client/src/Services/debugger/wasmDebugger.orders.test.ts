import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runSession, type SessionEvent } from './__tests__/sessionDriver';
import type { Program } from './__tests__/sessionPrograms';

// Runs a WasmDebugger, with its real standby runner, through random orders of what the user, the
// compiler and the workers do. sessionHistory.ts has what must hold whatever the order.
// SESSION_ORDERS=200000 tries that many new orders, instead of the same ones each time.

const SAME_ORDERS = { numRuns: 3_000, seed: 306 };
const newOrders = Number(process.env.SESSION_ORDERS);
const ORDERS = newOrders > 0 ? { numRuns: newOrders } : SAME_ORDERS;
const TIMEOUT_MS = newOrders > 0 ? 0 : undefined;

const program: fc.Arbitrary<Program> = fc.record({
  compiles: fc.oneof({ weight: 5, arbitrary: fc.constant(true) }, fc.constant(false)),
  printsBeforeFirstStep: fc.constantFrom('', 'start\n'),
  statements: fc.array(
    fc.record({
      prints: fc.constantFrom('', 'a', 'b\n'),
      reads: fc.constantFrom(0, 0, 1, 2),
      afterCall: fc.boolean(),
    }),
    { minLength: 1, maxLength: 4 }
  ),
  end: fc.constantFrom({ exitCode: 0 }, { crashed: 'unreachable' }, { stepLimit: 100_000 }),
});

const which = fc.nat({ max: 3 });

const oneOfWhich = <T extends SessionEvent['do']>(name: T) =>
  fc.record({ do: fc.constant(name), which });

const userEvent: fc.Arbitrary<SessionEvent> = fc.oneof(
  { weight: 3, arbitrary: fc.record({ do: fc.constant('compile' as const), program }) },
  { weight: 6, arbitrary: fc.constant({ do: 'step' as const }) },
  { weight: 3, arbitrary: fc.constant({ do: 'type a line' as const }) },
  { weight: 1, arbitrary: fc.constant({ do: 'send end-of-file' as const }) },
  { weight: 1, arbitrary: fc.constant({ do: 'interrupt' as const }) }
);

const otherEvent: fc.Arbitrary<SessionEvent> = fc.oneof(
  { weight: 4, arbitrary: oneOfWhich('compiler answers') },
  { weight: 2, arbitrary: oneOfWhich('worker loads') },
  { weight: 5, arbitrary: oneOfWhich('worker answers') },
  { weight: 1, arbitrary: oneOfWhich('worker reports an error') },
  { weight: 1, arbitrary: oneOfWhich('worker fails') },
  { weight: 1, arbitrary: fc.constant({ do: 'time limit passes' as const }) }
);

/** Calls the page makes in one tick. Messages and timers each come in a tick of their own. */
const atOnce = (calls: SessionEvent[]) =>
  calls.map((call, i): SessionEvent => (i < calls.length - 1 ? { ...call, atOnce: true } : call));

const callsAtOnce = fc.array(userEvent, { minLength: 2, maxLength: 3 }).map(atOnce);

const sessionEvents: fc.Arbitrary<SessionEvent[]> = fc.oneof(
  { weight: 4, arbitrary: userEvent.map((event) => [event]) },
  { weight: 4, arbitrary: otherEvent.map((event) => [event]) },
  { weight: 1, arbitrary: callsAtOnce }
);

const CLOSE: SessionEvent = { do: 'close' };

/** Most orders start in a session, which random events seldom reach by themselves. */
const startOfOrder: fc.Arbitrary<SessionEvent[]> = fc.oneof(
  {
    weight: 4,
    arbitrary: program.map((compiled): SessionEvent[] => [
      { do: 'compile', program: { ...compiled, compiles: true } },
      { do: 'compiler answers', which: 0 },
    ]),
  },
  { weight: 1, arbitrary: fc.constant<SessionEvent[]>([]) }
);

const eventsOfLength = (maxLength: number) =>
  fc
    .tuple(startOfOrder, fc.array(sessionEvents, { maxLength, size: 'max' }))
    .map(([start, rest]) => [...start, ...rest.flat()]);

/** Nothing follows a close, but calls made just before it may still be waiting on promises. */
const eventsUpToClose = fc
  .tuple(eventsOfLength(20), fc.array(userEvent, { maxLength: 2 }))
  .map(([before, calls]) => [...before, ...atOnce([...calls, CLOSE])]);

describe('WasmDebugger, whatever order things happen in', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it(
    'shows each step of the newest program once, ends each session once, and leaves nothing waiting',
    async () => {
      await fc.assert(
        fc.asyncProperty(eventsOfLength(40), async (events) => {
          const problem = await runSession(events);
          expect(problem, problem ?? '').toBeNull();
        }),
        ORDERS
      );
    },
    TIMEOUT_MS
  );

  it(
    'sends nothing and leaves no worker running once closed',
    async () => {
      await fc.assert(
        fc.asyncProperty(eventsUpToClose, async (events) => {
          const problem = await runSession(events);
          expect(problem, problem ?? '').toBeNull();
        }),
        ORDERS
      );
    },
    TIMEOUT_MS
  );
});
