/** A line where a program prints its variables. */
export type Look = {
  function: string;
  /**
   * The variables that are only declared further down, which the debugger may show already, as
   * garbage. Call it once the program is written.
   */
  notYetDeclared: () => Set<string>;
};

/** `blocks` has the names each block the look is in declares, which grow as they're written. */
export const lookAt = (functionName: string, blocks: string[][]): Look => {
  const declared = new Set(blocks.flat());
  return {
    function: functionName,
    notYetDeclared: () => new Set(blocks.flat().filter((name) => !declared.has(name))),
  };
};
