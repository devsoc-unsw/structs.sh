import { runHeapStepLog } from '@/Services/crumbs/crumbs';
import type { HeapOp, HeapOrder } from '@/Services/crumbs/crumbs';
import GraphicalDataStructure from '@/visualiser-src/common/GraphicalDataStructure';
import { injectIds } from '@/visualiser-src/common/helpers';
import { Documentation } from '@/visualiser-src/common/typedefs';
import HeapStepPlayer from '../animation-producer/HeapStepPlayer';
import { generateHeapKeys } from '../util/generateKeys';
import { HEAP_CAPACITY, type HeapState, isHeap, isHeapKey, readHeapState } from '../util/heapState';
import { readParsedHeapShare } from '../util/shareEncoding';
import { type HeapScene, drawHeap } from './heapScene';

const keyError = (value: unknown): RangeError =>
  new RangeError(`A heap key must be a whole number from 0 to 99, got ${String(value)}`);

const assertKeys = (keys: readonly number[]): void => {
  for (let i = 0; i < keys.length; i++) {
    if (!(i in keys)) throw new RangeError(`keys has a hole at index ${i}`);
    if (!isHeapKey(keys[i])) throw keyError(keys[i]);
  }
};

export default class GraphicalHeap extends GraphicalDataStructure {
  private static documentation: Documentation = injectIds({
    insert: {
      args: ['value'],
      description: 'Insert a key and sift it up',
    },
    pop: {
      args: [],
      description: 'Remove the root and sift the last key down',
    },
    switchToMin: {
      args: [],
      description: 'Rebuild the keys as a min-heap',
      menu: 'hidden',
    },
    switchToMax: {
      args: [],
      description: 'Rebuild the keys as a max-heap',
      menu: 'hidden',
    },
  });

  private _order: HeapOrder = 'max';

  private _items: number[] = [];

  private _scene: HeapScene;

  public constructor() {
    super();
    this._scene = drawHeap(this._items);
  }

  public get documentation(): Documentation {
    return GraphicalHeap.documentation;
  }

  public get order(): HeapOrder {
    return this._order;
  }

  public get data(): number[] {
    return [...this._items];
  }

  /** Loads `keys` as a max-heap: as they stand when they are one, otherwise inserted in order. */
  public load(keys: number[]): void {
    assertKeys(keys);
    if (keys.length <= HEAP_CAPACITY && isHeap('max', keys)) {
      this.show('max', [...keys]);
      return;
    }
    this.loadKeys('max', keys);
  }

  /** Inserts `keys` in order into an empty heap of `order` and draws the result. */
  public loadKeys(order: HeapOrder, keys: readonly number[]): void {
    assertKeys(keys);
    let items: number[] = [];
    keys.forEach((key) => {
      items = runHeapStepLog({
        order,
        capacity: HEAP_CAPACITY,
        items,
        op: { kind: 'insert', key },
      }).items;
    });
    this.show(order, items);
  }

  /** Draws exactly `state`, throwing without changing anything when it isn't a valid heap. */
  public loadState(state: unknown): void {
    const valid = readHeapState(state);
    if (valid === undefined) {
      throw new TypeError(
        `Expected a heap: an order and at most ${HEAP_CAPACITY} keys from 0 to 99 that form a heap of that order.`
      );
    }
    this.show(valid.order, valid.items);
  }

  public generate(): void {
    this.loadKeys(this._order, generateHeapKeys());
  }

  public snapshotState(): HeapState {
    return { order: this._order, items: this.data };
  }

  public emptyVariantState(): HeapState {
    return { order: this._order, items: [] };
  }

  /** Rebuilds from `snapshotState`, or from a share link that `decodeHeapShare` read. */
  public restoreState(state: unknown): void {
    if (readHeapState(state) !== undefined) {
      this.loadState(state);
      return;
    }
    const share = readParsedHeapShare(state);
    if (share === undefined) {
      super.restoreState(state);
      return;
    }
    switch (share.kind) {
      case 'heap':
        this.loadState(share.state);
        return;
      case 'insertInOrder':
        this.loadKeys(share.order, share.keys);
        return;
      default:
        share satisfies never;
    }
  }

  public insert(key: number): HeapStepPlayer {
    if (!isHeapKey(key)) throw keyError(key);
    return this.run({ kind: 'insert', key }, this._order);
  }

  public pop(): HeapStepPlayer {
    return this.run({ kind: 'pop' }, this._order);
  }

  /** Rebuilds the keys as a heap of `order`, or does nothing when the heap is already one. */
  public rebuild(order: HeapOrder): HeapStepPlayer {
    if (order === this._order) return new HeapStepPlayer(this._scene, order, { kind: 'rebuild' });
    return this.run({ kind: 'rebuild' }, order);
  }

  public switchToMin(): HeapStepPlayer {
    return this.rebuild('min');
  }

  public switchToMax(): HeapStepPlayer {
    return this.rebuild('max');
  }

  private show(order: HeapOrder, items: number[]): void {
    this._scene = drawHeap(items);
    this._order = order;
    this._items = items;
  }

  private run(op: HeapOp, order: HeapOrder): HeapStepPlayer {
    const before = this.data;
    const result = runHeapStepLog({ order, capacity: HEAP_CAPACITY, items: before, op });
    this._scene = drawHeap(before);
    this._order = order;
    this._items = [...result.items];
    const player = new HeapStepPlayer(this._scene, order, op);
    player.playSteps(result.steps);
    return player;
  }
}
