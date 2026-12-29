import type { DebugSection, DebugVariable } from './debugSection';
import { formatAddress, readValue, Value } from './values';

export type Variable = { addr: string; typeName: string; value: Value };

/** Where a call is, and what its variables' addresses are found from. */
export type CallFrame = {
  statement: number;
  frameBase: number;
  /** The wasm locals `structs.local` reported for the statement, by index. */
  locals: ReadonlyMap<number, number>;
};

/** null if the address is in a wasm local that wasn't reported. */
export const variableAddress = (variable: DebugVariable, frame: CallFrame): number | null =>
  'offset' in variable
    ? frame.frameBase + variable.offset
    : (frame.locals.get(variable.local) ?? null);

/**
 * The variables in scope at the statement a call is at. A variable that can't
 * be read (an address past the end of memory, which a broken frame could give)
 * has the value null.
 */
export const readVariables = (
  debug: DebugSection,
  frame: CallFrame,
  memory: DataView
): Record<string, Variable> => {
  const variables: Record<string, Variable> = Object.create(null);
  (debug.statements[frame.statement]?.variables ?? []).forEach((variable) => {
    const { name, type } = variable;
    // An inner variable hides an outer one with the same name, as in C.
    if (name in variables) return;
    const address = variableAddress(variable, frame);
    if (address === null) return;
    let value: Value;
    try {
      value = readValue(debug.types, type, memory, address);
    } catch {
      value = null;
    }
    variables[name] = { addr: formatAddress(address), typeName: debug.types[type].name, value };
  });
  return variables;
};
