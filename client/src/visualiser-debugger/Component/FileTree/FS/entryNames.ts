/** Dot names refer to directories. Assigning __proto__ can change the prototype of the children object. */
export const isReservedEntryName = (name: string): boolean =>
  name === '.' || name === '..' || name === '__proto__';
