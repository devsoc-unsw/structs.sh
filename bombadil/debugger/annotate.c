#include <stdlib.h>

struct item {
    int id;
    double weight;
    struct item *next;
    struct item *prev;
};

struct node {
    int value;
    struct node *next;
};

struct pair {
    int a;
    int b;
};

struct item *add(struct item *head, int id) {
    struct item *n = malloc(sizeof(struct item));
    n->id = id;
    n->weight = id + 0.5;
    n->next = head;
    if (head != NULL) head->prev = n;
    return n;
}

int main(void) {
    int count = 3;
    struct pair p = {1, 2};
    struct item *list = add(add(add(NULL, 30), 20), 10);
    struct item *last = list->next->next;
    struct node *solo = malloc(sizeof(struct node));
    solo->value = 4;
    int *num = &count;
    count = 4;
    count = 5;
    p.a = 6;
    p.b = 7;
    count = 6;
    count = 7;
    count = 8;
    count = 9;
    count = 10;
    count = 11;
    count = 12;
    count = 13;
    count = 14;
    count = 15;
    return 0;
}
