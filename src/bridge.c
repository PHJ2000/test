/* A fixed-size WebAssembly interface for the local file reader and the lab. */
#include "scan.h"

static Scan state;
static unsigned char buffer[65536];

unsigned char *input(void) {
    return buffer;
}

void reset(void) {
    /* No libc or allocator is linked into the browser module. */
    volatile unsigned char *p = (unsigned char *)&state;
    for (size_t i = 0; i < sizeof(state); i++)
        p[i] = 0;
}

int feed(size_t n) {
    if (n > sizeof buffer)
        return -1;
    return scan_feed(&state, buffer, n);
}

uint64_t metric(unsigned int id) {
    switch (id) {
    case 0:
        return state.bytes;
    case 1:
        return state.lf;
    case 2:
        return state.crlf;
    case 3:
        return state.cr - state.crlf;
    case 4:
        return state.nul;
    case 5:
        return scan_longest(&state);
    case 6:
        return state.tail;
    case 7:
        return scan_records(&state);
    case 8:
        return (uint64_t)scan_encoding(&state);
    case 9:
        return state.scalars;
    case 10:
        return scan_utf8_error(&state);
    case 11:
        return state.pending;
    default:
        return UINT64_MAX;
    }
}
