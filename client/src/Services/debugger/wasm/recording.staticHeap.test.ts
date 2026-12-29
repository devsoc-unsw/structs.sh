import { describe, expect, it } from 'vitest';
import { CLANG_TIMEOUT, heapAt, record } from './__tests__/recordingTestKit';

// A static pointer can outlive what it points to, so it only adds to the heap: it never changes
// what the other variables, or earlier steps, say is there.

describe('recordRun: the heap that static pointers reach', () => {
  it(
    'shows what a static pointer reaches when no step has seen it before',
    async () => {
      // store doesn't know it's given a node, so the first step where a
      // variable reaches it is in look, through main's head.
      const source = [
        '#include <stdlib.h>', // 1
        '#include <string.h>', // 2
        'struct node { int value; struct node *next; };', // 3
        'void store(void *slot, void *made) { memcpy(slot, &made, sizeof made); }', // 4
        'int look(void) {', // 5
        '    return 0;', // 6
        '}', // 7
        'int main(void) {', // 8
        '    static struct node *head;', // 9
        '    return store(&head, calloc(1, sizeof(struct node))), look();', // 10
        '}', // 11
      ].join('\n');

      const recording = await record('store.c', source);

      expect(
        heapAt(recording, 6),
        'store.c line 6, in look: the node main’s head points to'
      ).toEqual(['struct node {"value":0,"next":"0x0"}']);
    },
    CLANG_TIMEOUT
  );

  it(
    'lets ordinary variables say what is on the heap, when a static pointer disagrees',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct node { int value; struct node *next; };', // 2
        'struct pair { int first, second; };', // 3
        'struct box { struct pair pair; int count; };', // 4
        'int reuse(void) {', // 5
        '    static struct node *stale;', // 6
        '    stale = calloc(1, sizeof(struct node));', // 7
        '    free(stale);', // 8
        '    struct pair *pair = calloc(1, sizeof(struct pair));', // 9
        '    pair->first = 7;', // 10
        '    int same = (void *)stale == (void *)pair;', // 11
        '    free(pair);', // 12
        '    return same;', // 13
        '}', // 14
        'int main(void) {', // 15
        '    int same = reuse();', // 16
        '    struct box *box = calloc(1, sizeof(struct box));', // 17
        '    box->count = 22;', // 18
        '    static struct pair *first;', // 19
        '    first = &box->pair;', // 20
        '    first->first++;', // 21
        '    return same - 1;', // 22
        '}', // 23
      ].join('\n');

      const recording = await record('disagree.c', source);

      expect(
        recording.end,
        'disagree.c: exits with 0 if malloc used the freed node’s memory for the pair'
      ).toEqual({ exitCode: 0 });
      expect(
        heapAt(recording, 12),
        'disagree.c line 12: the pair, though stale still points there as a node'
      ).toEqual(['struct pair {"first":7,"second":0}']);
      expect(
        heapAt(recording, 22),
        'disagree.c line 22: the whole box, though first points to the pair at its start'
      ).toEqual(['struct box {"pair":{"first":1,"second":0},"count":22}']);
    },
    CLANG_TIMEOUT
  );

  it(
    'doesn’t follow a stale one into memory that another variable uses now',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct node { int value; struct node *next; };', // 2
        'struct list { int length; int *items; };', // 3
        'int main(void) {', // 4
        '    static struct node *stale;', // 5
        '    int same;', // 6
        '    stale = calloc(1, sizeof(struct node));', // 7
        '    free(stale);', // 8
        '    {', // 9
        '        struct list *list = calloc(1, sizeof(struct list));', // 10
        '        list->items = calloc(2, sizeof(int));', // 11
        '        list->length = 2;', // 12
        '        same = (void *)stale == (void *)list;', // 13
        '    }', // 14
        '    return same - 1;', // 15
        '}', // 16
      ].join('\n');

      const recording = await record('stale.c', source);

      expect(
        recording.end,
        'stale.c: exits with 0 if malloc used the freed node’s memory for the list'
      ).toEqual({ exitCode: 0 });
      const list = [expect.stringMatching(/^struct list \{"length":2,"items":"0x\w+"\}$/)];
      expect(
        heapAt(recording, 13),
        'stale.c line 13: only the list, and no node where its items are'
      ).toEqual(list);
      expect(
        heapAt(recording, 15),
        'stale.c line 15: the same once list is out of scope, as it isn’t freed'
      ).toEqual(list);
    },
    CLANG_TIMEOUT
  );

  it(
    'keeps a whole struct when only a static pointer to its first field is left',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct pair { int x, y; };', // 2
        'struct box { struct pair start; int size; };', // 3
        'int main(void) {', // 4
        '    static struct pair *origin;', // 5
        '    {', // 6
        '        struct box *box = calloc(1, sizeof(struct box));', // 7
        '        box->size = 22;', // 8
        '        origin = &box->start;', // 9
        '    }', // 10
        '    origin->x++;', // 11
        '    return 0;', // 12
        '}', // 13
      ].join('\n');

      const recording = await record('origin.c', source);

      expect(
        heapAt(recording, 12),
        'origin.c line 12: the box, changed through origin, though box is out of scope'
      ).toEqual(['struct box {"start":{"x":1,"y":0},"size":22}']);
    },
    CLANG_TIMEOUT
  );

  it(
    'shows what another variable finds later, though a static pointer found part of it first',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct point { int x, y; };', // 2
        'struct node { struct point at; struct node *next; };', // 3
        'struct node *start;', // 4
        'struct node *make(void) {', // 5
        '    struct node *made = calloc(1, sizeof(struct node));', // 6
        '    return made;', // 7
        '}', // 8
        'int main(void) {', // 9
        '    static struct point *first;', // 10
        '    start = calloc(1, sizeof(struct node));', // 11
        '    first = &start->at;', // 12
        '    first->x = 7;', // 13
        '    start->next = make();', // 14
        '    start->next->next = start;', // 15
        '    return 0;', // 16
        '}', // 17
      ].join('\n');

      const recording = await record('ring.c', source);

      expect(heapAt(recording, 14), 'ring.c line 14: only first reaches the heap').toEqual([
        'struct point {"x":7,"y":0}',
      ]);
      expect(
        heapAt(recording, 16).sort(),
        'ring.c line 16: both nodes, as the one from make points to the first one'
      ).toEqual([
        expect.stringMatching(/^struct node \{"at":\{"x":0,"y":0\},"next":"0x\w{2,}"\}$/),
        expect.stringMatching(/^struct node \{"at":\{"x":7,"y":0\},"next":"0x\w{2,}"\}$/),
      ]);
    },
    CLANG_TIMEOUT
  );

  it(
    'keeps what only a static pointer found, once its function returns, until it’s freed',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct node { int value; struct node *next; };', // 2
        'void keep(int stop) {', // 3
        '    static struct node *only;', // 4
        '    if (stop) {', // 5
        '        free(only);', // 6
        '        return;', // 7
        '    }', // 8
        '    only = calloc(1, sizeof(struct node));', // 9
        '    only->value = 4;', // 10
        '}', // 11
        'int main(void) {', // 12
        '    keep(0);', // 13
        '    int between = 1;', // 14
        '    keep(between);', // 15
        '    return 0;', // 16
        '}', // 17
      ].join('\n');

      const recording = await record('only.c', source);

      expect(
        [14, 15, 16].map((line) => heapAt(recording, line)),
        'only.c lines 14, 15 and 16: the node, after keep(0) returns, then gone once keep(1) frees it'
      ).toEqual([
        ['struct node {"value":4,"next":"0x0"}'],
        ['struct node {"value":4,"next":"0x0"}'],
        [],
      ]);
    },
    CLANG_TIMEOUT
  );

  it(
    'forgets what only a static pointer found once it’s freed, when its memory is used again',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct node { int value; struct node *next; };', // 2
        'int main(void) {', // 3
        '    static struct node *only;', // 4
        '    only = calloc(1, sizeof(struct node));', // 5
        '    void *old = only;', // 6
        '    free(only);', // 7
        '    only = NULL;', // 8
        '    int *numbers = calloc(2, sizeof(int));', // 9
        '    return old == (void *)numbers;', // 10
        '}', // 11
      ].join('\n');

      const recording = await record('reused.c', source);

      expect(recording.end, 'reused.c: calloc gives the freed memory out again').toEqual({
        exitCode: 1,
      });
      expect(
        [6, 10].map((line) => heapAt(recording, line)),
        'reused.c lines 6 and 10: the node, then nothing, as its memory now holds two numbers'
      ).toEqual([['struct node {"value":0,"next":"0x0"}'], []]);
    },
    CLANG_TIMEOUT
  );

  it(
    'forgets what only a static pointer found once realloc shrinks its block past it',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct node { int value; struct node *next; };', // 2
        'int main(void) {', // 3
        '    static struct node *last;', // 4
        '    void *nodes = calloc(4, sizeof(struct node));', // 5
        '    last = (struct node *)nodes + 3;', // 6
        '    last->value = 4;', // 7
        '    last = NULL;', // 8
        '    void *shrunk = realloc(nodes, sizeof(struct node));', // 9
        '    int *numbers = calloc(4, sizeof(int));', // 10
        '    char *gone = (char *)nodes + 3 * sizeof(struct node);', // 11
        '    int inside = gone >= (char *)numbers && gone < (char *)(numbers + 4);', // 12
        '    return inside + 2 * (shrunk == nodes);', // 13
        '}', // 14
      ].join('\n');

      const recording = await record('shrunk.c', source);

      expect(
        recording.end,
        'shrunk.c: realloc leaves the block where it is, and numbers gets the memory of the last node'
      ).toEqual({ exitCode: 3 });
      expect(
        [8, 13].map((line) => heapAt(recording, line)),
        'shrunk.c lines 8 and 13: the last node, then nothing, as its memory now holds numbers'
      ).toEqual([['struct node {"value":4,"next":"0x0"}'], []]);
    },
    CLANG_TIMEOUT
  );

  it(
    'shows what a static pointer says now over what another static pointer said before',
    async () => {
      const source = [
        '#include <stdlib.h>', // 1
        'struct node { int value; struct node *next; };', // 2
        'struct pair { int first, second; };', // 3
        'int main(void) {', // 4
        '    static struct node *before;', // 5
        '    static struct pair *now;', // 6
        '    before = calloc(1, sizeof(struct node));', // 7
        '    before->value = 7;', // 8
        '    now = (void *)before;', // 9
        '    before = NULL;', // 10
        '    return now->first;', // 11
        '}', // 12
      ].join('\n');

      const recording = await record('now.c', source);

      expect(
        [8, 11].map((line) => heapAt(recording, line)),
        'now.c lines 8 and 11: a node, then the pair that now says is there'
      ).toEqual([['struct node {"value":0,"next":"0x0"}'], ['struct pair {"first":7,"second":0}']]);
    },
    CLANG_TIMEOUT
  );
});
