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
    struct node *list = NULL;
    for (int i = 1; i <= 3; i++) list = prepend(list, i);
    int three = 3;
    for (int i = 4; i <= 9; i++) list = prepend(list, i);
    int nine = 9;
    return nine - three * 3;
}
