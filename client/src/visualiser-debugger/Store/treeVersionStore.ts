import { create } from 'zustand';

/** Goes up each time an item is added to or deleted from the file tree, which is changed in place. */
export const useTreeVersionStore = create<{ version: number }>(() => ({ version: 0 }));
