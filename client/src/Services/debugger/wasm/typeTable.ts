import type { DebugType, VariableLengthArray } from './debugSection';

type Length = VariableLengthArray['length'];

/** Each variable-length array's length that the type at `index` is made with. */
const lengthsIn = (types: (DebugType | VariableLengthArray)[], index: number): Length[] => {
  const type = types[index];
  switch (type.kind) {
    case 'variable-length array':
      return [type.length, ...lengthsIn(types, type.of)];
    case 'array':
      return lengthsIn(types, type.of);
    case 'pointer':
    case 'typedef':
    case 'qualified':
      return type.to === null ? [] : lengthsIn(types, type.to);
    // A struct can't contain one, so this never goes round a recursive struct.
    case 'struct':
    case 'int':
    case 'float':
    case 'other':
      return [];
    default:
      return type satisfies never;
  }
};

/**
 * The program's types with every array's length known. It starts as
 * `debugTypes`, with the same indexes, and only `sizedType` adds to it. A type
 * never moves or changes once it's there, so an index can be kept between steps.
 */
export const createTypeTable = (debugTypes: (DebugType | VariableLengthArray)[]) => {
  const types = debugTypes.map(
    (type): DebugType =>
      type.kind === 'variable-length array'
        ? { kind: 'array', name: type.name, size: 0, of: type.of, count: 0 }
        : type
  );
  const lengthsByType = new Map(
    debugTypes
      .map((_, index) => [index, lengthsIn(debugTypes, index)] as const)
      .filter(([, lengths]) => lengths.length > 0)
  );
  const sizedTypes = new Map<string, number>();

  /** The index of the type `index` is in a call where each length is what `readLength` gives. */
  const sizedType = (index: number, readLength: (length: Length) => number): number => {
    const lengths = lengthsByType.get(index);
    if (!lengths) return index;
    const counts = lengths.map(readLength);
    const key = `${index}:${counts.join()}`;
    const made = sizedTypes.get(key);
    if (made !== undefined) return made;

    const type = debugTypes[index];
    const name = lengths.reduce(
      (sized, { variable }, i) => sized.replace(`[${variable}]`, `[${counts[i]}]`),
      type.name
    );
    if (type.kind === 'variable-length array' || type.kind === 'array') {
      const of = sizedType(type.of, readLength);
      const count = type.kind === 'array' ? type.count : counts[0];
      types.push({ kind: 'array', name, size: count * types[of].size, of, count });
    } else if ('to' in type && type.to !== null) {
      const to = sizedType(type.to, readLength);
      types.push({ ...type, name, to, size: type.kind === 'pointer' ? type.size : types[to].size });
    }
    sizedTypes.set(key, types.length - 1);
    return types.length - 1;
  };

  const pointerHolders = new Map<number, boolean>();

  /**
   * Whether a value of a type has a pointer anywhere in it. This never goes
   * round a recursive struct, as one can only contain itself through a pointer.
   */
  const holdsPointer = (index: number): boolean => {
    const known = pointerHolders.get(index);
    if (known !== undefined) return known;
    const type = types[index];
    const holds =
      type.kind === 'pointer' ||
      (type.kind === 'array' && holdsPointer(type.of)) ||
      (type.kind === 'struct' && type.fields.some((field) => holdsPointer(field.type))) ||
      ((type.kind === 'typedef' || type.kind === 'qualified') &&
        type.to !== null &&
        holdsPointer(type.to));
    pointerHolders.set(index, holds);
    return holds;
  };

  return { types, sizedType, holdsPointer };
};

export type TypeTable = ReturnType<typeof createTypeTable>;
