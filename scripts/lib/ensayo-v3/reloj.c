/*
 * El reloj de la red propia (docs/deployments.md, El ensayo en una red propia). Se carga adelante de cada programa del contenedor (/etc/ld.so.preload) y a
 * stellar-core le contesta la hora que está escrita en un archivo, en nanosegundos desde 1970. Así la hora de cierre de cada bloque es la que pide el
 * ensayo, al segundo, también una de hace meses, cuando los números de drand de esa hora ya existen.
 *
 * Solo toca la hora del calendario y solo en stellar-core: los relojes que miden cuánto pasa (CLOCK_MONOTONIC) siguen siendo los de
 * verdad, así que la red cierra un bloque por segundo como siempre. Dos bloques seguidos pueden tener la misma hora en segundos: cada
 * uno queda un milisegundo después del anterior, que es la regla de la red desde el protocolo 30.
 *
 *   gcc -shared -fPIC -O2 -o reloj.so reloj.c
 */
#define _GNU_SOURCE
#include <fcntl.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/syscall.h>
#include <sys/time.h>
#include <time.h>
#include <unistd.h>

static const volatile int64_t *puesta = NULL;

__attribute__((constructor)) static void preparar(void) {
  char quien[32] = {0};
  int f = open("/proc/self/comm", O_RDONLY);
  if (f < 0) return;
  ssize_t n = read(f, quien, sizeof quien - 1);
  close(f);
  if (n <= 0 || strncmp(quien, "stellar-core", 12) != 0) return;
  f = open("/reloj/ahora", O_RDONLY);
  if (f < 0) abort(); /* sin el archivo la red andaría con la hora de verdad y el ensayo no diría nada */
  void *p = mmap(NULL, sizeof(int64_t), PROT_READ, MAP_SHARED, f, 0);
  close(f);
  if (p == MAP_FAILED) abort();
  puesta = p;
}

int clock_gettime(clockid_t cual, struct timespec *t) {
  if (puesta && (cual == CLOCK_REALTIME || cual == CLOCK_REALTIME_COARSE)) {
    int64_t ns = __atomic_load_n(puesta, __ATOMIC_RELAXED);
    t->tv_sec = ns / 1000000000;
    t->tv_nsec = ns % 1000000000;
    return 0;
  }
  return (int)syscall(SYS_clock_gettime, cual, t);
}

int gettimeofday(struct timeval *restrict t, void *restrict zona) {
  (void)zona;
  struct timespec ahora;
  clock_gettime(CLOCK_REALTIME, &ahora);
  t->tv_sec = ahora.tv_sec;
  t->tv_usec = ahora.tv_nsec / 1000;
  return 0;
}

time_t time(time_t *t) {
  struct timespec ahora;
  clock_gettime(CLOCK_REALTIME, &ahora);
  if (t) *t = ahora.tv_sec;
  return ahora.tv_sec;
}
