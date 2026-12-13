#include "scan.h"

/* RFC 3629. The first continuation's range also excludes overlong encodings,
 * surrogate code points and values above U+10FFFF. No input bytes are retained. */
static inline void character(Scan *s, unsigned int c, uint64_t index) {
    if (s->invalid)
        return;
    if (s->pending) {
        if (c < s->lo || c > s->hi) {
            s->invalid = 1;
            s->first_error = s->sequence;
            return;
        }
        s->lo = 0x80;
        s->hi = 0xbf;
        if (--s->pending == 0)
            ++s->scalars;
        return;
    }
    if (c <= 0x7f) {
        ++s->scalars;
        return;
    }
    if (c < 0xc2 || c > 0xf4) {
        s->invalid = 1;
        s->first_error = index;
        return;
    }
    s->sequence = index;
    s->pending = c < 0xe0 ? 1u : c < 0xf0 ? 2u : 3u;
    s->lo = c == 0xe0 ? 0xa0 : c == 0xf0 ? 0x90 : 0x80;
    s->hi = c == 0xed ? 0x9f : c == 0xf4 ? 0x8f : 0xbf;
}

int scan_feed(Scan *s, const unsigned char *data, size_t size) {
    if (size > UINT64_MAX - s->bytes)
        return -1;
    for (size_t i = 0; i < size; ++i) {
        unsigned int c = data[i];
        character(s, c, s->bytes + i);
        if (c == '\n') {
            uint64_t strip = (uint64_t)s->previous_cr;
            ++s->lf;
            s->crlf += strip;
            uint64_t width = s->tail - strip;
            if (width > s->longest)
                s->longest = width;
            s->tail = 0;
        } else {
            ++s->tail;
            if (c == '\r')
                ++s->cr;
            else if (c == 0)
                ++s->nul;
        }
        s->previous_cr = c == '\r';
    }
    s->bytes += size;
    return 0;
}

uint64_t scan_longest(const Scan *s) {
    return s->tail > s->longest ? s->tail : s->longest;
}

uint64_t scan_records(const Scan *s) {
    return s->lf + (s->tail > 0 ? 1u : 0u);
}

enum Encoding scan_encoding(const Scan *s) {
    return s->invalid ? UTF8_INVALID : s->pending ? UTF8_TRUNCATED : UTF8_OK;
}

uint64_t scan_utf8_error(const Scan *s) {
    return s->invalid ? s->first_error : s->sequence;
}
