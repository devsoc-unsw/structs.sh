export type TopicSlug =
  | 'linked-lists'
  | 'binary-search-trees'
  | 'avl-trees'
  | 'sorting-algorithms'
  | 'hash-tables'
  | 'heaps'
  | 'graphs';

export const topicTitles: Record<TopicSlug, string> = {
  'linked-lists': 'Linked Lists',
  'binary-search-trees': 'Binary Search Trees',
  'avl-trees': 'AVL Trees',
  'sorting-algorithms': 'Sorting Algorithms',
  'hash-tables': 'Hash Tables',
  heaps: 'Heaps',
  graphs: 'Graphs',
};

/** The label the UI shows for each engine command. */
export const operationLabels: Record<string, string> = {
  append: 'Append',
  prepend: 'Prepend',
  insert: 'Insert at index',
  search: 'Search',
  delete: 'Delete at index',
  rotateLeft: 'Rotate left',
  rotateRight: 'Rotate right',
  inorderTraversal: 'In-order',
  preorderTraversal: 'Pre-order',
  postorderTraversal: 'Post-order',
  bubble: 'Bubble sort',
  insertion: 'Insertion sort',
  selection: 'Selection sort',
  merge: 'Merge sort',
  quick: 'Quick sort',
};

/**
 * Labels that differ by structure: a tree's, hash table's or heap's insert takes no index, and sorting adds whole
 * lists. A heap's other operation is Pop, which takes nothing.
 */
export const topicLabels: Partial<Record<TopicSlug, Record<string, string>>> = {
  'binary-search-trees': { insert: 'Insert', delete: 'Delete' },
  'avl-trees': { insert: 'Insert', delete: 'Delete' },
  'sorting-algorithms': { append: 'Add values', delete: 'Remove values' },
  'hash-tables': { insert: 'Insert', delete: 'Delete' },
  heaps: { insert: 'Insert', pop: 'Pop' },
  graphs: { insert: 'Insert vertex', delete: 'Delete vertex', addEdge: 'Add edge', deleteEdge: 'Delete edge' },
};
