import type { HeapOrder } from '@/Services/crumbs/crumbs';

const better = (order: HeapOrder): string => (order === 'max' ? '>' : '<');

export const insertCodeSnippet = (order: HeapOrder): string => `void insert(Heap *h, int key) {
    if (h->size == CAPACITY) {
        return;
    }
    int i = h->size++;
    h->a[i] = key;
    while (i > 0) {
        int p = (i - 1) / 2;
        if (h->a[i] ${better(order)} h->a[p]) {
            swap(&h->a[i], &h->a[p]);
            i = p;
        } else {
            break;
        }
    }
}`;

export const popCodeSnippet = (order: HeapOrder): string => `int pop(Heap *h) {
    if (h->size == 0) {
        return -1;
    }
    int root = h->a[0];
    h->size--;
    if (h->size == 0) {
        return root;
    }
    h->a[0] = h->a[h->size];
    int i = 0;
    while (2 * i + 1 < h->size) {
        int best = 2 * i + 1;
        int right = best + 1;
        if (right < h->size && h->a[right] ${better(order)} h->a[best]) {
            best = right;
        }
        if (h->a[best] ${better(order)} h->a[i]) {
            swap(&h->a[i], &h->a[best]);
            i = best;
        } else {
            break;
        }
    }
    return root;
}`;

export const rebuildCodeSnippet = (order: HeapOrder): string => `void rebuild(Heap *h) {
    int n = h->size;
    int old[CAPACITY];
    for (int k = 0; k < n; k++) {
        old[k] = h->a[k];
    }
    h->size = 0;
    for (int k = 0; k < n; k++) {
        int i = h->size++;
        h->a[i] = old[k];
        while (i > 0) {
            int p = (i - 1) / 2;
            if (h->a[i] ${better(order)} h->a[p]) {
                swap(&h->a[i], &h->a[p]);
                i = p;
            } else {
                break;
            }
        }
    }
}`;
