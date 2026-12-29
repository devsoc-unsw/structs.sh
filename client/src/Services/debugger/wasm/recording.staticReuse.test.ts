import { describe, expect, it } from 'vitest';
import { CLANG_TIMEOUT, heapAt, record } from './__tests__/recordingTestKit';

// A block of memory can hold one struct after another without being freed in between. What a static
// pointer found there earlier must not come back once something else has been seen there.

describe('recordRun: memory reused after a static pointer found a struct there', () => {
  it(
    'forgets the struct once an ordinary variable finds another there, though the block then shrinks',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct node { int value; struct node *next; };', // 2
        'struct list { int count; int *items; int extra; };', // 3
        'int main(void) {', // 4
        '    void *pool = calloc(1, sizeof(struct list));', // 5
        '    static struct node *found;', // 6
        '    found = pool;', // 7
        '    *found = (struct node){7, NULL};', // 8
        '    found = NULL;', // 9
        '    struct list *list = pool;', // 10
        '    *list = (struct list){2, calloc(2, sizeof(int)), 3};', // 11
        '    list->items[0] = 777;', // 12
        '    list = NULL;', // 13
        '    pool = realloc(pool, 8);', // 14
        '    return 0;', // 15
        '}', // 16
      ].join('\n');

      const recording = await record('shrink.c', source);

      expect(
        [9, 13].map((line) => heapAt(recording, line)),
        'shrink.c lines 9 and 13: the node, then the list that took its place'
      ).toEqual([
        ['struct node {"value":7,"next":"0x0"}'],
        [expect.stringMatching(/^struct list \{"count":2,"items":"0x\w{2,}","extra":3\}$/)],
      ]);
      expect(
        heapAt(recording, 15),
        'shrink.c line 15: nothing, as the list no longer fits and the node was overwritten'
      ).toEqual([]);
    },
    CLANG_TIMEOUT
  );

  it(
    'forgets the struct once an ordinary variable finds another there, though a third then takes its place',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct node { int value; struct node *next; };', // 2
        'struct list { int *items; int length; };', // 3
        'struct pair { int first, second; };', // 4
        'int main(void) {', // 5
        '    char *pool = calloc(1, 16);', // 6
        '    static struct node *found;', // 7
        '    found = (void *)pool;', // 8
        '    *found = (struct node){7, NULL};', // 9
        '    found = NULL;', // 10
        '    int *words = calloc(2, sizeof(int));', // 11
        '    words[0] = 777;', // 12
        '    struct list *list = (void *)(pool + 4);', // 13
        '    *list = (struct list){words, 2};', // 14
        '    list = NULL;', // 15
        '    struct pair *pair = (void *)(pool + 8);', // 16
        '    *pair = (struct pair){10, 20};', // 17
        '    return 0;', // 18
        '}', // 19
      ].join('\n');

      const recording = await record('third.c', source);

      expect(
        [10, 15].map((line) => heapAt(recording, line)),
        'third.c lines 10 and 15: the node, then the list that overlaps it'
      ).toEqual([
        ['struct node {"value":7,"next":"0x0"}'],
        [expect.stringMatching(/^struct list \{"items":"0x\w{2,}","length":2\}$/)],
      ]);
      expect(
        heapAt(recording, 18),
        'third.c line 18: only the pair, which overlaps the list but not the node'
      ).toEqual(['struct pair {"first":10,"second":20}']);
    },
    CLANG_TIMEOUT
  );

  it(
    'forgets the struct at once when another takes its place, though an ordinary variable found it too',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct node { int value; struct node *next; };', // 2
        'struct list { int count; int *items; int extra; };', // 3
        'int main(void) {', // 4
        '    void *pool = calloc(1, sizeof(struct list));', // 5
        '    static struct node *found;', // 6
        '    found = pool;', // 7
        '    *found = (struct node){7, NULL};', // 8
        '    struct node *same = found;', // 9
        '    found = NULL;', // 10
        '    same = NULL;', // 11
        '    int *items = calloc(2, sizeof(int));', // 12
        '    items[0] = 777;', // 13
        '    struct list *list = pool;', // 14
        '    *list = (struct list){2, items, 3}, list = NULL, pool = realloc(pool, 8);', // 15
        '    return 0;', // 16
        '}', // 17
      ].join('\n');

      const recording = await record('both.c', source);

      expect(
        [14, 15, 16].map((line) => heapAt(recording, line)),
        'both.c lines 14, 15 and 16: the node, the list that took its place for one step, then nothing'
      ).toEqual([
        ['struct node {"value":7,"next":"0x0"}'],
        ['struct list {"count":7,"items":"0x0","extra":0}'],
        [],
      ]);
    },
    CLANG_TIMEOUT
  );

  it(
    'forgets the struct once another static pointer finds a different one there',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct node { int value; struct node *next; };', // 2
        'struct list { int count; int *items; };', // 3
        'int main(void) {', // 4
        '    void *pool = calloc(1, sizeof(struct list));', // 5
        '    static struct node *found;', // 6
        '    static struct list *list;', // 7
        '    found = pool;', // 8
        '    *found = (struct node){7, NULL};', // 9
        '    found = NULL;', // 10
        '    list = pool, *list = (struct list){2, calloc(2, sizeof(int))};', // 11
        '    list->items[0] = 777;', // 12
        '    return 0;', // 13
        '}', // 14
      ].join('\n');

      const recording = await record('two.c', source);

      expect(
        [10, 13].map((line) => heapAt(recording, line)),
        'two.c lines 10 and 13: the node, then only the list, not a node made of its items'
      ).toEqual([
        ['struct node {"value":7,"next":"0x0"}'],
        [expect.stringMatching(/^struct list \{"count":2,"items":"0x\w{2,}"\}$/)],
      ]);
    },
    CLANG_TIMEOUT
  );

  it(
    'stays fast with a large static array of structs that hold no pointers',
    async () => {
      const source = [
        'struct point { int x, y; };', // 1
        'int main(void) {', // 2
        '    static struct point grid[50000];', // 3
        '    for (int i = 0; i < 1000; i++) {', // 4
        '        grid[i].x = i;', // 5
        '    }', // 6
        '    return grid[7].x;', // 7
        '}', // 8
      ].join('\n');

      // Looking through the whole array for pointers at every step takes over 30 seconds.
      const { end, steps } = await record('grid.c', source, { timeLimitMs: 5_000 });

      expect(end, `grid.c: how it ended, after ${steps.length} steps in at most 5 seconds`).toEqual(
        {
          exitCode: 7,
        }
      );
    },
    CLANG_TIMEOUT
  );
});
