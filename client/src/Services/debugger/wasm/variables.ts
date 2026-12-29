import type { DebugSection, DebugType, DebugVariable } from './debugSection';
import type { TypeTable } from './typeTable';
import { formatAddress, readValue, Value } from './values';

export type Variable = { addr: string; typeName: string; value: Value };

/** Where a call is, and what its variables' addresses are found from. */
export type CallFrame = {
  statement: number;
  frameBase: number;
  /** The wasm locals `structs.local` reported for the statement, by index. */
  locals: ReadonlyMap<number, number>;
};

/** A variable at a step, with its type's index in the TypeTable. */
export type LocatedVariable = {
  name: string;
  type: number;
  address: number;
  /** How readHeap takes it. One that holds no pointer can't lead to the heap. */
  heapWalk: 'ordinary' | 'static' | 'skip';
};

/** null if the address is in a wasm local that wasn't reported. */
const variableAddress = (variable: DebugVariable, frame: CallFrame): number | null => {
  if ('offset' in variable) return frame.frameBase + variable.offset;
  if ('local' in variable) return frame.locals.get(variable.local) ?? null;
  return variable.address;
};

/** The variables in scope at the statement a call is at, in the debug section's order. */
export const locateVariables = (
  debug: DebugSection,
  { sizedType, holdsPointer }: TypeTable,
  frame: CallFrame,
  memory: DataView
): LocatedVariable[] => {
  // NaN, for a length outside memory in a broken frame, makes a size that never
  // fits in memory, so the array can't be read.
  const readLength = ({ offset }: { offset: number }) => {
    const address = frame.frameBase + offset;
    const inMemory = address >= 0 && address + 4 <= memory.byteLength;
    return inMemory ? memory.getUint32(address, true) : NaN;
  };
  return (debug.statements[frame.statement]?.variables ?? []).flatMap((variable) => {
    const address = variableAddress(variable, frame);
    if (address === null) return [];
    const type = sizedType(variable.type, readLength);
    const kind = 'address' in variable ? 'static' : 'ordinary';
    return [{ name: variable.name, type, address, heapWalk: holdsPointer(type) ? kind : 'skip' }];
  });
};

/**
 * Whether all of a variable is in memory. A variable-length array may not be,
 * as its length can be wrong: `int n = -1; int a[n];` gives 4294967295.
 */
export const fitsInMemory = (
  types: DebugType[],
  { type, address }: LocatedVariable,
  memory: DataView
) => address + types[type].size <= memory.byteLength;

/**
 * The values of a call's variables. One that can't be read (an address past the
 * end of memory, which a broken frame could give) has the value null.
 */
export const readVariables = (
  types: DebugType[],
  located: LocatedVariable[],
  memory: DataView
): Record<string, Variable> => {
  const variables: Record<string, Variable> = Object.create(null);
  located.forEach((variable) => {
    const { name, type, address } = variable;
    // An inner variable hides an outer one with the same name, as in C.
    if (name in variables) return;
    let value: Value;
    try {
      value = fitsInMemory(types, variable, memory)
        ? readValue(types, type, memory, address)
        : null;
    } catch {
      value = null;
    }
    variables[name] = { addr: formatAddress(address), typeName: types[type].name, value };
  });
  return variables;
};
