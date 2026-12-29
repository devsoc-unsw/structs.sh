/**
 * The start of every program of programSource.ts: what its functions share. A new pair is cleared
 * before anything points to it as a pair, as the debugger would follow an old `next` left in it.
 */
export const PRELUDE = `#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
struct inner { short s; float f; };
struct pair { signed char c; double d; long long l; struct inner in; int a[3]; struct pair *next; };
int fuel = 40;
int counter = 3;
double ratio = 0.5;
long long table[4] = {1, -2, 3000000000LL, 4};
struct pair *list = NULL;
struct pair make_pair(double x) {
  struct pair made = {.c = 1, .d = x, .l = 5, .in = {2, 0.25f}, .a = {1, 2, 3}, .next = NULL};
  return made;
}
long long whole(double x) { return x >= -0x1p63 && x < 0x1p63 ? (long long)x : 0; }
unsigned long long total = 0;
void note(double x) {
  long long part;
  memcpy(&part, &x, sizeof part);
  total = total * 31 + (x != x ? 7 : part);
}
double shown(double x) { return x != x ? 0 : x; }
long long climb(int n, long long x) {
  if (n <= 0) return x;
  return climb(n - 1, x * 3 + n) - n;
}
double sum(int count, ...) {
  va_list values;
  double added = 0;
  va_start(values, count);
  for (int i = 0; i < count; i++) added += va_arg(values, double);
  va_end(values);
  return added;
}
struct pair *live[4096];
int lives = 0;
struct pair *new_pair(void) {
  void *memory = malloc(sizeof(struct pair));
  memset(memory, 0, sizeof(struct pair));
  struct pair *made = memory;
  if (lives == 4096) exit(9);
  live[lives++] = made;
  return made;
}
void free_pair(struct pair *old) {
  int i = 0;
  while (live[i] != old) i++;
  live[i] = live[--lives];
  free(old);
}
void push(double x) {
  struct pair *node = new_pair();
  *node = make_pair(x);
  node->next = list;
  list = node;
}
double pop(void) {
  if (list == NULL) return -1;
  struct pair *first = list;
  double x = first->d;
  list = first->next;
  free_pair(first);
  return x;
}
`;
