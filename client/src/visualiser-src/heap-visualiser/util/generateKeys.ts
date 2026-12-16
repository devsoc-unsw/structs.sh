export const INITIAL_HEAP_SIZE = 7;

const KEY_COUNT = 100;

/** `count` distinct random keys from 0 to 99. */
export const generateHeapKeys = (count: number = INITIAL_HEAP_SIZE): number[] => {
  if (!Number.isInteger(count) || count < 0 || count > KEY_COUNT) {
    throw new RangeError(`count must be an integer from 0 to ${KEY_COUNT}, got ${count}`);
  }
  const keys = new Set<number>();
  while (keys.size < count) keys.add(Math.floor(Math.random() * KEY_COUNT));
  return [...keys];
};
