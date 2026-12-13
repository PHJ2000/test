#include "yeoul.h"
#include <stdlib.h>
#include <string.h>

static void check(int pass, int line) {
    if (!pass) {
        fprintf(stderr, "counters.c check failed at line %d\n", line);
        exit(1);
    }
}
#define REQUIRE(x) check((x), __LINE__)

static void boundaries(void) {
    static const unsigned char bytes[] = "a\r\n\0\rA\n\xe0\xa0\x80\xf4\x8f\xbf\xbf\r";
    size_t n = sizeof bytes - 1;
    for (size_t i = 0; i <= n; i++)
        for (size_t j = i; j <= n; j++) {
            Scan s = {0};
            REQUIRE(!scan_feed(&s, bytes, i));
            REQUIRE(!scan_feed(&s, bytes + i, j - i));
            REQUIRE(!scan_feed(&s, bytes + j, n - j));
            REQUIRE(s.bytes == 15 && s.lf == 2 && s.crlf == 1 && s.cr == 3 && s.nul == 1);
            REQUIRE(scan_records(&s) == 3 && scan_longest(&s) == 8);
            REQUIRE(scan_encoding(&s) == UTF8_OK && s.scalars == 10);
        }
    Scan s = {.bytes = UINT64_MAX - 1, .lf = UINT64_MAX - 1};
    REQUIRE(!scan_feed(&s, (const unsigned char *)"x", 1));
    REQUIRE(scan_feed(&s, (const unsigned char *)"y", 1) < 0);
    REQUIRE(s.bytes == UINT64_MAX && s.tail == 1 && scan_records(&s) == UINT64_MAX);
}

static void encodings(void) {
    /* Exercise every Unicode scalar separately and one invalid UTF-8
     * encoding of each surrogate. */
    for (uint32_t u = 0; u < 0x110000; ++u) {
        unsigned char b[4];
        size_t n = u < 128 ? 1 : u < 0x800 ? 2 : u < 0x10000 ? 3 : 4;
        uint32_t rest = u;
        for (size_t i = n - 1; i > 0; --i) {
            b[i] = (unsigned char)(0x80u | (rest & 63u));
            rest >>= 6;
        }
        b[0] = (unsigned char)((n == 1 ? 0u : n == 2 ? 0xc0u : n == 3 ? 0xe0u : 0xf0u) | rest);
        Scan s = {0};
        for (size_t i = 0; i < n; i++) {
            REQUIRE(!scan_feed(&s, b + i, 1));
            if (i + 1 < n && !s.invalid)
                REQUIRE(scan_encoding(&s) == UTF8_TRUNCATED);
        }
        if (u >= 0xd800 && u <= 0xdfff)
            REQUIRE(scan_encoding(&s) == UTF8_INVALID && scan_utf8_error(&s) == 0);
        else
            REQUIRE(scan_encoding(&s) == UTF8_OK && s.scalars == 1);
    }
    for (unsigned u = 0; u < 65536; ++u) {
        Scan s = {0};
        unsigned char b[2] = {(unsigned char)(u / 256), (unsigned char)(u % 256)};
        int valid = (b[0] < 128 && b[1] < 128) ||
                    (b[0] >= 0xc2 && b[0] <= 0xdf && b[1] >= 0x80 && b[1] <= 0xbf);
        REQUIRE(!scan_feed(&s, b, 2));
        REQUIRE((scan_encoding(&s) == UTF8_OK) == valid);
    }
}

static void trace(void) {
    History h = {0};
    Point p = {0};
    for (uint64_t i = 0; i < 1000000; ++i) {
        p.elapsed = i * 1000000;
        p.bytes = i * 1234;
        p.lf = i / 20;
        p.reading = p.elapsed / 3;
        p.writing = p.elapsed / 4;
        sample(&h, &p, false);
        REQUIRE(h.count <= MAX_SAMPLES);
    }
    sample(&h, &p, true);
    REQUIRE(h.count > MAX_SAMPLES / 2);
    REQUIRE(h.points[h.count - 1].bytes == p.bytes);
    for (size_t i = 1; i < h.count; ++i) {
        REQUIRE(h.points[i].elapsed > h.points[i - 1].elapsed);
        REQUIRE(h.points[i].bytes > h.points[i - 1].bytes);
    }
    History empty = {0};
    Point zero = {0};
    sample(&empty, &zero, true);
    REQUIRE(empty.count == 1 && empty.points[0].bytes == 0);
}

int main(void) {
    boundaries();
    encodings();
    trace();
    puts("C counters: all Unicode scalars, surrogates, 65536 byte pairs, 1000000 trace ticks "
         "OK");
    return 0;
}
