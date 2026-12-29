struct node {
    int value;
    struct node *next;
};

int value_of(int extra, struct node n) {
    return n.value + extra;
}

struct node make(int value) {
    struct node made = {value, 0};
    return made;
}

int main(void) {
    return value_of(1, make(2));
}
