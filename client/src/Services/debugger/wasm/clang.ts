import { commands, Exit } from '@yowasp/clang';
import { CompileResult } from './compilerTypes';

const OUTPUT = 'program.wasm';

const inputPath = (fileName: string) => (fileName.startsWith('-') ? `./${fileName}` : fileName);

let clangLoad: Promise<void> | null = null;

/**
 * Downloads and prepares clang, once: later calls share the same load, so
 * a compile that starts while the compiler is still loading doesn't download
 * it again. onProgress (bytes done, bytes in total) only hears from the call
 * that started the load. A failed load can be tried again.
 */
export const loadClang = (onProgress: (done: number, total: number) => void = () => {}) => {
  clangLoad ??= Promise.resolve(
    commands.clang(undefined, undefined, {
      fetchProgress: ({ doneLength, totalLength }) => onProgress(doneLength, totalLength),
    })
  ).then(
    () => {},
    (error) => {
      clangLoad = null;
      throw error;
    }
  );
  return clangLoad;
};

/**
 * C says a line-buffered stream's pending text goes out when a read has to
 * fetch more input (C11 7.21.3p3), so a prompt without a newline shows before
 * its answer. This C library doesn't do that, so the linker sends its reads
 * through here. Doing it on every read, and not only when the program waits,
 * keeps each step's output the same when more input records the run again.
 */
const FLUSH_BEFORE_READ_SOURCE = `
#include <stdio.h>
#include <stdio_ext.h>
size_t __real___stdio_read(FILE *stream, unsigned char *buffer, size_t length);
size_t __wrap___stdio_read(FILE *stream, unsigned char *buffer, size_t length) {
  if (__flbf(stdout)) fflush(stdout);
  return __real___stdio_read(stream, buffer, length);
}
`;
const FLUSH_BEFORE_READ = 'flush-before-read.o';

let flushBeforeReadCompile: Promise<Uint8Array> | null = null;

/**
 * Compiled once, without -g, so the debugger doesn't take it for part of the
 * program. A failed compile can be tried again.
 */
const compileFlushBeforeRead = () => {
  flushBeforeReadCompile ??= Promise.resolve(
    commands.clang(['-O2', '-c', '-o', FLUSH_BEFORE_READ, '-x', 'c', 'flush.c'], {
      'flush.c': FLUSH_BEFORE_READ_SOURCE,
    })
  )
    .then((files) => {
      const object = files?.[FLUSH_BEFORE_READ];
      if (!(object instanceof Uint8Array)) throw new Error('clang left no object file');
      return object;
    })
    .catch((error) => {
      flushBeforeReadCompile = null;
      throw new Error(`The input helper could not be compiled: ${error}`);
    });
  return flushBeforeReadCompile;
};

export const compileC = async (fileName: string, source: string): Promise<CompileResult> => {
  await loadClang();
  const flushBeforeRead = await compileFlushBeforeRead();
  // Longer than the program's own name, so it can't be the same.
  const helperPath = `flush-before-read-${fileName}.o`;
  const decoder = new TextDecoder();
  let errors = '';

  try {
    const files = await commands.clang(
      // -x c compiles the file as C whatever its name ends in. clang reads a
      // name like "-main.c" as an option even after --, so it gets a ./ path.
      [
        ...['-g', '-O0', '-fno-color-diagnostics', '-o', OUTPUT],
        // Otherwise clang builds a local struct that's returned in the caller's
        // memory, and its debug info doesn't always say where that is.
        '-fno-elide-constructors',
        // 1 MiB: the default 64 KiB is too little for programs that return large
        // structs, as -fno-elide-constructors keeps a second copy on the stack.
        '-Wl,-z,stack-size=1048576',
        ...['-Wl,--wrap=__stdio_read', '-x', 'c', inputPath(fileName)],
        ...['-x', 'none', helperPath],
      ],
      { [fileName]: source, [helperPath]: flushBeforeRead },
      {
        stderr: (bytes) => {
          errors += decoder.decode(bytes ?? undefined, { stream: bytes !== null });
        },
      }
    );
    return { ok: true, wasm: files?.[OUTPUT] as Uint8Array<ArrayBuffer> };
  } catch (error) {
    if (error instanceof Exit) return { ok: false, errors };
    throw error;
  }
};
