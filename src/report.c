#include "yeoul.h"
#include <errno.h>
#include <inttypes.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>

const char *outcome_name(enum Outcome outcome) {
    switch (outcome) {
    case FINISHED:
        return "ok";
    case MISMATCH:
        return "mismatch";
    case INPUT_ERROR:
        return "input_error";
    case OUTPUT_ERROR:
        return "output_error";
    case CLOSED_PIPE:
        return "closed";
    case COUNT_OVERFLOW:
        return "overflow";
    case CLOCK_ERROR:
        return "clock_error";
    }
    return "error";
}

void statistics(const Options *opts, const Meter *meter, const char *status) {
    const Point *p = &meter->total;
    double seconds = (double)p->elapsed / 1e9;
    fprintf(stderr, "yeoul %s | %" PRIu64 " B", status, p->bytes);
    if (opts->expect)
        fprintf(stderr, " / %" PRIu64 " B", opts->expected);
    if (!opts->fast)
        fprintf(stderr, " | %" PRIu64 " LF | %" PRIu64 " records", p->lf,
                scan_records(&meter->scan));
    fprintf(stderr, " | %.6f s", seconds);
    if (p->elapsed)
        fprintf(stderr, " | %.2f MiB/s", (double)p->bytes / 1048576.0 / seconds);
    fputc('\n', stderr);
}

/* All strings below are constants. Decimal strings retain 64-bit precision
 * when the result is consumed by a JavaScript client. */
#define QUOTED "\"%" PRIu64 "\""

static void text_json(FILE *fp, const Scan *s) {
    enum Encoding enc = scan_encoding(s);
    const char *kind = enc == UTF8_OK ? "ok" : enc == UTF8_TRUNCATED ? "truncated" : "invalid";
    fprintf(fp,
            "{\"lf\":" QUOTED ",\"crlf\":" QUOTED ",\"cr\":" QUOTED ",\"nul\":" QUOTED
            ",\"longest\":" QUOTED ",\"tail\":" QUOTED ",\"records\":" QUOTED
            ",\"utf8\":\"%s\",",
            s->lf, s->crlf, s->cr - s->crlf, s->nul, scan_longest(s), s->tail, scan_records(s),
            kind);
    if (enc == UTF8_OK)
        fprintf(fp, "\"scalars\":" QUOTED ",\"error\":null}", s->scalars);
    else
        fprintf(fp, "\"scalars\":null,\"error\":" QUOTED "}", scan_utf8_error(s));
}

static void json(FILE *fp, const Options *o, const Meter *m, enum Outcome outcome) {
    fputs("{\"schema\":\"yeoul/1\",\"kind\":", fp);
    fprintf(fp, "\"%s\",\"result\":\"%s\",\"input\":\"%s\",\"output\":\"%s\",\"block\":%zu,",
            o->inspect ? "inspect" : "pipe", outcome_name(outcome), m->input, m->output,
            o->block);
    fputs("\"expected\":", fp);
    if (o->expect)
        fprintf(fp, QUOTED, o->expected);
    else
        fputs("null", fp);
    fprintf(fp,
            ",\"bytes\":" QUOTED ",\"elapsed\":" QUOTED ",\"reading\":" QUOTED
            ",\"writing\":" QUOTED ",\"reads\":" QUOTED ",\"writes\":" QUOTED ",\"text\":",
            m->total.bytes, m->total.elapsed, m->total.reading, m->total.writing, m->reads,
            m->writes);
    if (o->fast)
        fputs("null", fp);
    else
        text_json(fp, &m->scan);
    fputs(",\"points\":[", fp);
    for (size_t i = 0; i < m->history.count; i++) {
        const Point *p = &m->history.points[i];
        fprintf(fp, "%s\n[" QUOTED "," QUOTED "," QUOTED "," QUOTED "," QUOTED "]",
                i ? "," : "", p->elapsed, p->bytes, p->lf, p->reading, p->writing);
    }
    fputs("\n]}\n", fp);
}

/* Keep the temporary sibling short even for a long destination name. */
static char *sibling(const char *path) {
    const char *slash = strrchr(path, '/');
    size_t prefix = slash ? (size_t)(slash - path) + 1 : 0;
    const char pattern[] = ".yeoul-XXXXXX";
    if (prefix > SIZE_MAX - sizeof pattern) {
        errno = ENAMETOOLONG;
        return NULL;
    }
    char *temp = malloc(prefix + sizeof pattern);
    if (temp) {
        memcpy(temp, path, prefix);
        memcpy(temp + prefix, pattern, sizeof pattern);
    }
    return temp;
}

int check_report(const char *path) {
    struct stat st;
    if (lstat(path, &st) == 0) {
        errno = EEXIST;
        return -1;
    }
    if (errno != ENOENT)
        return -1;
    if (path[strlen(path) - 1] == '/') {
        errno = EISDIR;
        return -1;
    }
    char *name = sibling(path);
    if (!name)
        return -1;
    char *slash = strrchr(name, '/');
    if (slash)
        slash[1] = '\0';
    int allowed = access(slash ? name : ".", W_OK | X_OK);
    int err = errno;
    free(name);
    errno = err;
    return allowed;
}

/* Within a trusted directory, publish a complete report without ever
 * replacing another file. link() also refuses a concurrently created path. */
int publish(const char *path, const Options *opts, const Meter *meter, enum Outcome outcome) {
    char *name = sibling(path);
    if (!name)
        return -1;
    int fd = mkstemp(name);
    if (fd < 0) {
        int err = errno;
        free(name);
        errno = err;
        return -1;
    }
    FILE *fp = fdopen(fd, "w");
    int failure = 0;
    if (!fp) {
        failure = errno;
        close(fd);
    } else {
        json(fp, opts, meter, outcome);
        if (ferror(fp) || fflush(fp) == EOF || fsync(fd) < 0)
            failure = errno ? errno : EIO;
        if (fclose(fp) != 0 && !failure)
            failure = errno;
    }
    if (!failure && link(name, path) < 0)
        failure = errno;
    if (unlink(name) < 0 && !failure)
        failure = errno;
    free(name);
    if (failure) {
        errno = failure;
        return -1;
    }
    return 0;
}
