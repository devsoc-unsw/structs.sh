import GraphicalLinkedList from '@/visualiser-src/linked-list-visualiser/data-structure/GraphicalLinkedList';
import GraphicalBST from '@/visualiser-src/binary-search-tree-visualiser/data-structure/GraphicalBST';
import GraphicalAVL from '@/visualiser-src/avl-tree-visualiser/data-structure/GraphicalAVL';
import GraphicalSorts from '@/visualiser-src/sorting-visualiser/data-structure/GraphicalSorts';
import GraphicalHashTable from '@/visualiser-src/hash-table-visualiser/data-structure/GraphicalHashTable';
import GraphicalHeap from '@/visualiser-src/heap-visualiser/data-structure/GraphicalHeap';
import GraphicalGraph from '@/visualiser-src/graph-visualiser/data-structure/GraphicalGraph';
import GraphicalDataStructure from './GraphicalDataStructure';
import { DataStructure } from './typedefs';

class GraphicalDataStructureFactory {
  public static create(topicTitle: string): GraphicalDataStructure {
    switch (topicTitle.toLowerCase()) {
      case DataStructure.LINKED_LISTS.toLowerCase():
        return new GraphicalLinkedList();
      case DataStructure.BINARY_SEARCH_TREE.toLowerCase():
        return new GraphicalBST();
      case DataStructure.SORTING.toLowerCase():
        return new GraphicalSorts();
      case DataStructure.AVL_TREE.toLowerCase():
        return new GraphicalAVL();
      case DataStructure.HASH_TABLES.toLowerCase():
        return new GraphicalHashTable();
      case DataStructure.HEAPS.toLowerCase():
        return new GraphicalHeap();
      case DataStructure.GRAPH.toLowerCase():
        return new GraphicalGraph();
      default:
        throw Error('Invalid Topic Title');
    }
  }
}

export default GraphicalDataStructureFactory;
