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
    struct node *list = prepend(NULL, 3);
    list = prepend(list, 2);
    list = prepend(list, 1);
    struct node *gone = list->next;
    struct node *other = prepend(gone, 7);
    struct node *rest = gone->next;
    free(gone);
    other->value = 8;
    list->next = rest;
    other->next = NULL;
    struct node *again = malloc(sizeof(struct node));
    again->value = 5;
    again->next = rest;
    return 0;
}
