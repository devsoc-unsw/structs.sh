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
    struct node *list = prepend(NULL, 7);
    list = prepend(list, 0);
    list = prepend(list, -3);
    list->value = 0;
    return 0;
}
