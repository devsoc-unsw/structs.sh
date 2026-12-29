# Test fixtures

Programs from `e2e/programs/`, compiled the way the browser compiles them:
`compileC()` in `client/src/Services/debugger/wasm/clang.ts`, which runs
the pinned `@yowasp/clang` with `-g -O0`. They include DWARF debug info.

To remake them after changing the compiler or its flags, compile each program
with `compileC()` (for example from a throwaway Vitest test) and write the
result here as `<name>.wasm`.

`unused_function.c`, `by_value.c`, `variable_length.c` and `static_local.c`
aren't from `e2e/programs/`: they're kept here beside their `.wasm` files, made
the same way with `compileC()`.

`by_value.c` passes a struct to a function and returns one from another. Its
tests rely on `compileC()`'s `-fno-elide-constructors`; the others were compiled
before that flag was added.

In `unused_function.c`, nothing calls
`never_called`, which comes before the code that runs, so the linker leaves
its code out but keeps its debug info, which gives the function the start
address `0xffffffff`.

`variable_length.c` declares an array whose length is only known as it runs.

`static_local.c` has a function with a `static` variable.
