int total(int count) {
    int sum = 0;
    int squares[count];
    squares[0] = 1;
    sum += squares[0];
    return sum;
}

int main(void) {
    return total(3);
}
