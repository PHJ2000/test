#include "yeoul.h"
#include <errno.h>
#include <poll.h>
#include <time.h>
#include <unistd.h>

/* Timestamp failures invalidate the trace. Measure read/write durations
 * separately, including any poll needed by a non-blocking descriptor. */
static int stamp(uint64_t *ns) {
    struct timespec t;
    if (clock_gettime(CLOCK_MONOTONIC, &t) < 0)
        return -1;
    *ns = (uint64_t)t.tv_sec * TICK_NS + (uint64_t)t.tv_nsec;
    return 0;
}

static ssize_t move_bytes(int fd, bool writing, unsigned char *data, size_t n,
                          uint64_t *calls) {
    while (true) {
        ++*calls;
        ssize_t result = writing ? write(fd, data, n) : read(fd, data, n);
        if (result >= 0)
            return result;
        if (errno == EINTR)
            continue;
        if (errno != EAGAIN && errno != EWOULDBLOCK)
            return -1;
        struct pollfd fds = {.fd = fd, .events = writing ? POLLOUT : POLLIN};
        int ready;
        do {
            ready = poll(&fds, 1, -1);
        } while (ready < 0 && errno == EINTR);
        if (ready < 0)
            return -1;
        if (fds.revents & POLLNVAL) {
            errno = EBADF;
            return -1;
        }
        /* POLLHUP and POLLERR are retried as I/O. A hung-up pipe can still
         * have unread bytes, and the next write can report EPIPE. */
    }
}

static int accepted(const Options *o, Meter *m, const unsigned char *ptr, size_t n) {
    if (n > UINT64_MAX - m->total.bytes)
        return -1;
    if (!o->fast) {
        if (scan_feed(&m->scan, ptr, n) < 0)
            return -1;
        m->total.lf = m->scan.lf;
    }
    m->total.bytes += n;
    return 0;
}

enum Outcome transfer(const Options *opts, Meter *meter, unsigned char *buffer) {
    uint64_t start, before, after, shown = 0;
    if (stamp(&start))
        return CLOCK_ERROR;
    enum Outcome result = FINISHED;
    for (;;) {
        if (stamp(&before))
            return CLOCK_ERROR;
        ssize_t n = move_bytes(STDIN_FILENO, false, buffer, opts->block, &meter->reads);
        int failure = errno;
        if (stamp(&after))
            return CLOCK_ERROR;
        meter->total.reading += after - before;
        if (n < 0) {
            result = INPUT_ERROR;
            errno = failure;
            break;
        }
        if (n == 0) {
            if (opts->expect && meter->total.bytes != opts->expected)
                result = MISMATCH;
            break;
        }
        if (opts->inspect) {
            if (accepted(opts, meter, buffer, (size_t)n)) {
                result = COUNT_OVERFLOW;
                break;
            }
        } else {
            size_t pos = 0;
            while (pos < (size_t)n) {
                if (stamp(&before))
                    return CLOCK_ERROR;
                ssize_t written = move_bytes(STDOUT_FILENO, true, buffer + pos, (size_t)n - pos,
                                             &meter->writes);
                failure = errno;
                if (stamp(&after))
                    return CLOCK_ERROR;
                meter->total.writing += after - before;
                if (written <= 0) {
                    errno = written ? failure : EIO;
                    result = errno == EPIPE ? CLOSED_PIPE : OUTPUT_ERROR;
                    break;
                }
                /* Count only data accepted by stdout, including short writes. */
                if (accepted(opts, meter, buffer + pos, (size_t)written)) {
                    result = COUNT_OVERFLOW;
                    break;
                }
                pos += (size_t)written;
            }
            if (result != FINISHED)
                break;
        }
        if (stamp(&after))
            return CLOCK_ERROR;
        meter->total.elapsed = after - start;
        if (opts->report)
            sample(&meter->history, &meter->total, false);
        if (opts->progress && meter->total.elapsed - shown >= TICK_NS) {
            statistics(opts, meter, "running");
            shown = meter->total.elapsed;
        }
    }
    int saved = errno;
    if (stamp(&after))
        return CLOCK_ERROR;
    meter->total.elapsed = after - start;
    if (opts->report)
        sample(&meter->history, &meter->total, true);
    errno = saved;
    return result;
}
