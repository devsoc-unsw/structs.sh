import { Text, Rect } from '@svgdotjs/svg.js';

export interface CodeLine {
  rectTarget: Rect;
  textTarget: Text;
}

export interface OperationUsage {
  args: string[];
  argLabels?: string[];
  description: string;
  id?: number;
  noTimeline?: boolean;
  /** Shown by default. A disabled command stays visible while unavailable. */
  menu?: 'shown' | 'disabled' | 'hidden';
}

export enum DataStructure {
  LINKED_LISTS = 'Linked Lists',
  BINARY_SEARCH_TREE = 'Binary Search Trees',
  AVL_TREE = 'AVL Trees',
  SORTING = 'Sorting Algorithms',
  HASH_TABLES = 'Hash Tables',
  HEAPS = 'Heaps',
  GRAPH = 'Graphs',
}

export interface Documentation {
  [command: string]: OperationUsage;
}
