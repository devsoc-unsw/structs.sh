import { DebugType, isAnonymousStruct, resolveTypeIndex, unqualifiedType } from './debugSection';
import {
  clashesWithReached,
  ReachedByStart,
  ReachedStruct,
  indexReachedByStart,
} from './heapOverlap';
import { formatAddress, readValue, Value } from './values';
import { fitsInMemory, LocatedVariable } from './variables';

export type HeapField = { typeName: string; value: Value };

export type HeapEntry = { addr: string; typeName: string; value: Record<string, HeapField> };

export type Allocation = { start: number; size: number };

export const LOWEST_VALID_ADDRESS = 1024;

export type RememberedStructsOptions = {
  /** Each struct remembered from earlier steps, as [type, address]. */
  roots?: Iterable<[number, number]>;
  onRemembered?: (address: number, type: number) => void;
  /**
   * Called with a struct, as its address and type, that overlaps a different
   * one found in an earlier stage, so it's left out and can be forgotten.
   */
  onOverlapped?: (address: number, type: number) => void;
};

/** `found` is what the stage found on the heap, and `earlier` what those before it did. */
type WalkStage =
  | { from: 'variables'; found: ReachedStruct[] }
  | {
      from: 'remembered' | 'statics' | 'rememberedFromStatics';
      found: ReachedStruct[];
      earlier: ReachedStruct[][];
      byStart: ReachedByStart | null;
    };
type LaterStage = Exclude<WalkStage, { from: 'variables' }>;

const earlierByStart = (stage: LaterStage) => {
  stage.byStart ??= indexReachedByStart(stage.earlier.flat());
  return stage.byStart;
};

type StructType = Extract<DebugType, { kind: 'struct' }>;
type ArrayType = Extract<DebugType, { kind: 'array' }>;

/**
 * The structs on the heap that the variables of every frame reach, following
 * pointers through struct fields, arrays and tables of pointers. A pointer is
 * only followed into memory `allocationOf` says is live. The ordinary variables
 * are walked first, then what's `remembered` from them, then the static
 * variables, which can outlive what they point to, then what's
 * `rememberedFromStatics`, those only static variables have reached. What's
 * found first wins: a struct that overlaps one found in an earlier stage isn't
 * recorded or followed, unless it's that struct, or one is a field inside the
 * other.
 */
export const readHeap = (
  types: DebugType[],
  /** Each frame's variables. */
  frames: LocatedVariable[][],
  memory: DataView,
  allocationOf: (address: number) => Allocation | null,
  /** Called now and then during a long walk; it may throw to stop it. */
  checkTime: () => void = () => {},
  remembered: RememberedStructsOptions = {},
  rememberedFromStatics: RememberedStructsOptions = {}
): Record<string, HeapEntry> => {
  const heap: Record<string, HeapEntry> = Object.create(null);
  const inAllocation = (address: number, size: number) => {
    const allocation = allocationOf(address);
    return allocation !== null && address + size <= allocation.start + allocation.size;
  };
  const mayContainPointers = (index: number) => {
    const { kind } = types[resolveTypeIndex(types, index)];
    return kind === 'pointer' || kind === 'struct' || kind === 'array';
  };

  let work = 0;
  const tick = () => {
    work += 1;
    if (work % 10_000 === 0) checkTime();
  };

  // A list rather than recursion, so a long linked list can't overflow the
  // call stack.
  const pendingStack: [number, number][] = [];
  const visited = new Set<string>();
  const visit = (index: number, address: number) => {
    const key = `${index}@${address}`;
    if (visited.has(key)) return;
    visited.add(key);
    pendingStack.push([index, address]);
  };
  const visitInGivenOrder = (structs: Iterable<[number, number]>) =>
    [...structs].reverse().forEach(([type, address]) => visit(type, address));

  let stage: WalkStage = { from: 'variables', found: [] };
  const startStage = (from: LaterStage['from']) => {
    const earlier = stage.from === 'variables' ? [] : stage.earlier;
    stage = { from, found: [], earlier: [...earlier, stage.found], byStart: null };
  };
  const stageRemembers = () =>
    stage.from === 'variables' || stage.from === 'remembered' ? remembered : rememberedFromStatics;

  const lowestSlotScanned = new Map<string, number>();
  const scanPointerTable = (slotType: number, slotSize: number, firstSlot: number) => {
    const allocation = allocationOf(firstSlot);
    if (allocation === null) return;
    const alignment = firstSlot % 4;
    const table = `${slotType}@${allocation.start}@${alignment}`;
    const scannedFrom = lowestSlotScanned.get(table) ?? allocation.start + allocation.size;
    if (firstSlot >= scannedFrom) return;
    lowestSlotScanned.set(table, firstSlot);
    for (let slot = firstSlot; slot + slotSize <= scannedFrom; slot += 4) {
      tick();
      if (memory.getUint32(slot, true) >= LOWEST_VALID_ADDRESS) visit(slotType, slot);
    }
  };

  const followPointer = (to: number, address: number) => {
    const target = memory.getUint32(address, true);
    const pointee = types[resolveTypeIndex(types, to)];
    if (pointee.kind === 'struct' || pointee.kind === 'array') {
      if (inAllocation(target, pointee.size)) visit(to, target);
    } else if (pointee.kind === 'pointer') {
      scanPointerTable(to, pointee.size, target);
    }
  };

  const recordHeapStruct = (index: number, resolved: number, type: StructType, address: number) => {
    const heapKey = formatAddress(address);
    const onHeap = inAllocation(address, type.size);
    if (onHeap) {
      const struct: ReachedStruct = [address, address + type.size, resolved];
      switch (stage.from) {
        case 'variables':
          break;
        case 'remembered':
        case 'statics':
        case 'rememberedFromStatics':
          if (clashesWithReached(types, earlierByStart(stage), ...struct)) {
            stageRemembers().onOverlapped?.(address, index);
            return;
          }
          break;
        default:
          stage satisfies never;
      }
      stage.found.push(struct);
    }
    if (!(heapKey in heap) && onHeap) {
      const whole = readValue(types, resolveTypeIndex(types, index), memory, address) as Record<
        string,
        Value
      >;
      heap[heapKey] = {
        addr: heapKey,
        typeName: isAnonymousStruct(type) ? unqualifiedType(types, index).name : type.name,
        value: Object.fromEntries(
          type.fields.map((field) => [
            field.name,
            { typeName: types[field.type].name, value: whole[field.name] },
          ])
        ),
      };
      stageRemembers().onRemembered?.(address, index);
    }
    type.fields
      .filter((field) => field.bitSize === undefined && mayContainPointers(field.type))
      .forEach((field) => visit(field.type, address + field.offset));
  };

  const followArray = (type: ArrayType, address: number) => {
    const { size } = types[type.of];
    // Such as `struct node *a[n][0]`, which fits in memory however wrong n is.
    if (size === 0) return;
    const pointers = types[resolveTypeIndex(types, type.of)].kind === 'pointer';
    for (let i = 0; i < type.count; i += 1) {
      tick();
      const at = address + i * size;
      if (!pointers || memory.getUint32(at, true) >= LOWEST_VALID_ADDRESS) visit(type.of, at);
    }
  };

  const inspect = (index: number, address: number) => {
    const resolved = resolveTypeIndex(types, index);
    const type = types[resolved];
    if (type.kind === 'pointer' && type.to !== null) followPointer(type.to, address);
    else if (type.kind === 'struct') recordHeapStruct(index, resolved, type, address);
    else if (type.kind === 'array' && mayContainPointers(type.of)) followArray(type, address);
  };

  const walk = () => {
    while (pendingStack.length > 0) {
      tick();
      const [type, address] = pendingStack.pop()!;
      try {
        inspect(type, address);
      } catch (error) {
        // An address past the end of memory has nothing to follow. Anything
        // else, such as checkTime stopping the walk, goes on up.
        if (!(error instanceof RangeError)) throw error;
      }
    }
  };

  const statics: LocatedVariable[] = [];
  frames.forEach((variables) =>
    variables.forEach((variable) => {
      if (variable.heapWalk === 'skip' || !fitsInMemory(types, variable, memory)) return;
      if (variable.heapWalk === 'static') statics.push(variable);
      else visit(variable.type, variable.address);
    })
  );
  walk();
  startStage('remembered');
  visitInGivenOrder(remembered.roots ?? []);
  walk();
  startStage('statics');
  statics.forEach(({ type, address }) => visit(type, address));
  walk();
  startStage('rememberedFromStatics');
  visitInGivenOrder(rememberedFromStatics.roots ?? []);
  walk();
  return heap;
};
