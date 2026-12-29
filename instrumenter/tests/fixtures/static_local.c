int next(int by) {
    static int total = 1;
    total += by;
    return total;
}

int main(void) {
    return next(2);
}
