#include <stdlib.h>

struct node {
    int value;
    struct node *next;
};

struct node *new_node(int value) {
    struct node *n = malloc(sizeof(struct node));
    n->value = value;
    n->next = NULL;
    return n;
}

int main(void) {
    struct node *list = new_node(1);
    list->next = new_node(2);
    list->next->next = new_node(3);
    struct node *last = list->next->next;
    struct node *alone = new_node(8);
    last->next = list;
    struct node *curr = list->next;
    curr = curr->next;
    curr = curr->next;
    alone->next = alone;
    return 0;
}
