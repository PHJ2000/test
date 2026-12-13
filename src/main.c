#include "yeoul.h"
#include <errno.h>
#include <signal.h>
#include <stdlib.h>
#include <sys/stat.h>
#include <unistd.h>

/* Avoid all diagnostics inside a redirected data stream. Descriptors 0 and
 * 1 may refer to the same terminal; this guard is for pipes and files. */
static bool diagnostics_overlap(bool inspect) {
    struct stat err;
    if (fstat(STDERR_FILENO, &err) != 0 || S_ISCHR(err.st_mode))
        return false;
    for (int fd = STDIN_FILENO; fd <= (inspect ? STDIN_FILENO : STDOUT_FILENO); ++fd) {
        struct stat channel;
        if (fstat(fd, &channel) == 0 && err.st_dev == channel.st_dev &&
            err.st_ino == channel.st_ino)
            return true;
    }
    return false;
}

int main(int argc, char **argv) {
    Options options;
    int parsed = parse_options(argc, argv, &options);
    if (parsed)
        return parsed < 0 ? 2 : 0;
    if (diagnostics_overlap(options.inspect))
        return 2;
    Meter meter = {0};
    if (check_channels(&options, &meter))
        return 2;
    if (options.report && check_report(options.report) != 0) {
        perror("yeoul: report must be a new local file");
        return 4;
    }
    struct sigaction ignore = {.sa_handler = SIG_IGN};
    sigemptyset(&ignore.sa_mask);
    if (sigaction(SIGPIPE, &ignore, NULL) < 0) {
        perror("yeoul: SIGPIPE");
        return 1;
    }
    unsigned char *buffer = malloc(options.block);
    if (!buffer) {
        perror("yeoul: buffer");
        return 1;
    }
    enum Outcome outcome = transfer(&options, &meter, buffer);
    int saved = errno;
    free(buffer);
    if (!options.inspect && close(STDOUT_FILENO) < 0 &&
        (outcome == FINISHED || outcome == MISMATCH)) {
        outcome = OUTPUT_ERROR;
        saved = errno;
    }
    if (outcome == INPUT_ERROR || outcome == OUTPUT_ERROR || outcome == CLOCK_ERROR) {
        errno = saved;
        perror(outcome == INPUT_ERROR    ? "yeoul: input"
               : outcome == OUTPUT_ERROR ? "yeoul: output"
                                         : "yeoul: clock");
    } else if (outcome == COUNT_OVERFLOW) {
        fputs("yeoul: 64-bit byte count exceeded\n", stderr);
    }
    if (options.stats || outcome == MISMATCH)
        statistics(&options, &meter, outcome_name(outcome));
    if (options.report && outcome != CLOCK_ERROR && outcome != COUNT_OVERFLOW &&
        publish(options.report, &options, &meter, outcome) < 0) {
        perror("yeoul: could not publish report");
        if (outcome == FINISHED || outcome == MISMATCH)
            return 4;
    }
    return outcome == FINISHED ? 0 : outcome == CLOSED_PIPE ? 141 : outcome == MISMATCH ? 3 : 1;
}
