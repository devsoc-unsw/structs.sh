import { commands } from '@yowasp/clang';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const CLANG_TIMEOUT = 60_000;
const SOURCE = 'int main(void) { return 0; }\n';

/** A new copy of the compiler module, which hasn't compiled its input helper yet. */
const freshCompileC = async () => (await import('./clang')).compileC;

/** Makes the next compile of the helper end in `outcome`; everything else goes to the real clang. */
const breakHelperOnce = (outcome: () => Promise<Record<string, never>>) => {
  const realClang = commands.clang;
  let broken = false;
  vi.spyOn(commands, 'clang').mockImplementation((args, files, options) => {
    if (broken || !args?.includes('-c')) return realClang(args, files, options);
    broken = true;
    return outcome();
  });
};

describe('compileC and its input helper', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it.each([
    ['fails', () => Promise.reject(new Error('out of memory'))],
    ['leaves no file', () => Promise.resolve({})],
  ])(
    'tries the helper again after a compile of it that %s',
    async (how, outcome) => {
      const compileC = await freshCompileC();
      breakHelperOnce(outcome);

      const first = await compileC('main.c', SOURCE).then(
        ({ ok }) => `compiled, ok: ${ok}`,
        (error: Error) => error.message
      );
      expect(
        first,
        `main.c, when the compile of the helper ${how}: the error names the helper`
      ).toContain('The input helper could not be compiled');

      const { ok } = await compileC('main.c', SOURCE);
      expect(ok, `main.c again, after the compile of the helper ${how} once: compiled`).toBe(true);
    },
    CLANG_TIMEOUT
  );

  it(
    'compiles a C file named like the helper’s own object file',
    async () => {
      const compileC = await freshCompileC();
      const name = 'flush-before-read.o';

      const { ok } = await compileC(name, SOURCE);

      expect(ok, `a C file named ${name}: compiled`).toBe(true);
    },
    CLANG_TIMEOUT
  );
});
