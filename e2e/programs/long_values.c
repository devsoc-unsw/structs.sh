#include <stdlib.h>

struct node {
    int value;
    struct node *next;
};

struct reading {
    double value;
    struct reading *next;
};

struct node *prepend(struct node *head, int value) {
    struct node *n = malloc(sizeof(struct node));
    n->value = value;
    n->next = head;
    return n;
}

int main(void) {
    struct node *list = prepend(NULL, 1000);
    list = prepend(list, 999999);
    list = prepend(list, 5123456);
    list = prepend(list, -2147483647);
    struct reading *readings = calloc(1, sizeof(struct reading));
    readings->value = 1.0 / 3;
    return 0;
}
