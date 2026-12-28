#include <stdlib.h>

struct node {
    int value;
    struct node *next;
};

struct node *prepend(struct node *head, int value) {
    struct node *n = malloc(sizeof(struct node));
    n->value = value;
    n->next = head;
    return n;
}

int main(void) {
    struct node *tail = prepend(NULL, 5);
    struct node *a = prepend(tail, 1);
    struct node *b = prepend(tail, 2);
    struct node *other = prepend(prepend(NULL, 9), 8);
    struct node *c = prepend(tail, 3);
    struct node *d = prepend(b, 4);
    struct node *e = prepend(b, 6);
    struct node *same = b;
    return 0;
}
