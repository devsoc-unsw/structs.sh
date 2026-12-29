import {
  DataStructureType,
  LinkedListAnnotation,
  UserAnnotation,
} from '../../../Types/annotationType';
import { Addr, HeapValue, Name, ProgramState, RecordedValue } from '../../../Types/programState';
import { assertUnreachable } from '../Util/util';

export type LinkedListNode = {
  uid: Addr;
  data: RecordedValue;
  next: Addr;
};

type Fields = Record<Name, RecordedValue>;
/** An entry's own fields each have a type name too. Those further in are just values. */
type EntryFields = Record<Name, { value: RecordedValue }>;

const firstElement = (value: RecordedValue): RecordedValue =>
  Array.isArray(value) ? firstElement(value[0]) : value;

/**
 * Adds the list node at a heap entry's address: its own struct, or else the
 * first that it starts with whose type is one of `listTypes`. Another struct
 * can have a node's name, such as one declared in a block, so it's only one if
 * it has a node's fields too.
 */
const addNode = (
  nodes: LinkedListNode[],
  uid: Addr,
  entry: HeapValue,
  { typeName, value, next }: LinkedListAnnotation,
  listTypes: Set<string>
) => {
  const add = (data?: RecordedValue, to?: RecordedValue) => {
    if (data !== undefined && to !== undefined) nodes.push({ uid, data, next: to as Addr });
  };
  const ownField = (name: Name) => (entry.value as EntryFields)[name]?.value;

  if (entry.typeName === typeName) add(ownField(value.name), ownField(next.name));
  if (listTypes.has(entry.typeName)) return;
  let inner: Fields | null = null;
  for (let start = entry.startsWith; start; start = start.startsWith) {
    inner = firstElement(inner ? inner[start.field] : ownField(start.field)) as Fields;
    if (start.typeName === typeName) add(inner[value.name], inner[next.name]);
    if (listTypes.has(start.typeName)) return;
  }
};

/** The list nodes on the heap, in heap order, for each linked list annotation. */
export function readLinkedListNodes(
  programState: ProgramState,
  annotation: UserAnnotation
): LinkedListNode[] {
  const linkedList: LinkedListNode[] = [];
  const listTypes = new Set(
    Object.values(annotation.typeAnnotation)
      .filter(({ type }) => type === DataStructureType.LinkedList)
      .map(({ typeName }) => typeName)
  );

  Object.entries(annotation.typeAnnotation).forEach(([_, linkedListAnnotation]) => {
    switch (linkedListAnnotation.type) {
      case DataStructureType.BinaryTree: {
        break;
      }
      case DataStructureType.LinkedList: {
        (Object.keys(programState.heap) as Addr[]).forEach((uid) =>
          addNode(linkedList, uid, programState.heap[uid], linkedListAnnotation, listTypes)
        );
        break;
      }
      default: {
        assertUnreachable(linkedListAnnotation);
      }
    }
  });
  return linkedList;
}
