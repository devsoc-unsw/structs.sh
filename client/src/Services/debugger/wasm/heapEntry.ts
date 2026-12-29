import { DebugType, isAnonymousStruct, resolveTypeIndex, unqualifiedType } from './debugSection';
import { formatAddress, readValue, Value } from './values';

export type HeapField = { typeName: string; value: Value };

/** A struct that another starts with: its `field`, or that array's first element. */
export type StructStart = {
  field: string;
  typeName: string;
  startsWith?: StructStart;
};

export type HeapEntry = {
  addr: string;
  typeName: string;
  value: Record<string, HeapField>;
  startsWith?: StructStart;
};

export type StructType = Extract<DebugType, { kind: 'struct' }>;

const structName = (types: DebugType[], index: number) => {
  const type = types[resolveTypeIndex(types, index)];
  return isAnonymousStruct(type) ? unqualifiedType(types, index).name : type.name;
};

const firstStruct = (types: DebugType[], index: number): number | null => {
  const type = types[resolveTypeIndex(types, index)];
  if (type.kind === 'array') return firstStruct(types, type.of);
  return type.kind === 'struct' ? index : null;
};

/** The field a struct starts with. In a union, nothing says which field is in use. */
const firstField = (types: DebugType[], { fields }: StructType) => {
  const first = fields.filter(({ offset, type }) => offset === 0 && types[type].size > 0);
  return first.length === 1 && first[0].bitSize === undefined ? first[0] : null;
};

type Start = { type: number; description: StructStart };
const starts = new WeakMap<StructType, Start | null>();

/** What the struct of type `index` starts with, worked out once for each struct. */
const startOf = (types: DebugType[], index: number): Start | null => {
  const struct = types[resolveTypeIndex(types, index)] as StructType;
  const known = starts.get(struct);
  if (known !== undefined) return known;

  const field = firstField(types, struct);
  const type = field && firstStruct(types, field.type);
  let start: Start | null = null;
  if (field && type !== null) {
    start = { type, description: { field: field.name, typeName: structName(types, type) } };
    const next = startOf(types, type);
    if (next) start.description.startsWith = next.description;
  }
  starts.set(struct, start);
  return start;
};

/** Whether a struct starts with an `inner` one, however many structs further in. */
export const startsWithStruct = (types: DebugType[], outer: number, inner: number) => {
  for (let start = startOf(types, outer); start; start = startOf(types, start.type)) {
    if (resolveTypeIndex(types, start.type) === resolveTypeIndex(types, inner)) return true;
  }
  return false;
};

export const readHeapEntry = (
  types: DebugType[],
  index: number,
  memory: DataView,
  address: number
): HeapEntry => {
  const resolved = resolveTypeIndex(types, index);
  const { fields } = types[resolved] as StructType;
  const whole = readValue(types, resolved, memory, address) as Record<string, Value>;
  const entry: HeapEntry = {
    addr: formatAddress(address),
    typeName: structName(types, index),
    value: Object.fromEntries(
      fields.map(({ name, type }) => [name, { typeName: types[type].name, value: whole[name] }])
    ),
  };
  const start = startOf(types, index);
  if (start) entry.startsWith = start.description;
  return entry;
};
