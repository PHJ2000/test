/* A freestanding streaming counter. All offsets are zero-based byte offsets. */
#ifndef YEOUL_SCAN_H
#define YEOUL_SCAN_H

#include <stddef.h>
#include <stdint.h>

typedef struct {
    uint64_t bytes, lf, cr, crlf, nul, longest, tail;
    uint64_t scalars, sequence, first_error;
    unsigned int pending, lo, hi;
    int invalid, previous_cr;
} Scan;

/* Start from a zero-initialized Scan. A negative return leaves it unchanged. */
int scan_feed(Scan *s, const unsigned char *data, size_t size);
uint64_t scan_longest(const Scan *s);
uint64_t scan_records(const Scan *s);
uint64_t scan_utf8_error(const Scan *s);
enum Encoding { UTF8_OK, UTF8_INVALID, UTF8_TRUNCATED };
enum Encoding scan_encoding(const Scan *s);

#endif
