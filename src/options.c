#include "yeoul.h"
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>

static void usage(FILE *stream) {
    fputs("Usage: yeoul [OPTIONS] < input > output\n"
          "       command | yeoul --report run.json | next-command\n"
          "       yeoul --inspect --stats < input\n\n"
          "Forward bytes from stdin to stdout. Never writes reports to stdout.\n"
          "  --inspect        consume input, with no output stream\n"
          "  --report FILE    create a NEW JSON report in a trusted local directory\n"
          "  --stats          print a one-line summary to separate stderr\n"
          "  --progress       print updates on transfer (about 1/s) and a summary\n"
          "  --expect N       require N bytes at EOF (exit 3 on mismatch)\n"
          "  --block N        read buffer in bytes (1..1048576, default 65536)\n"
          "  --fast           count bytes and time only, skip text analysis\n"
          "  --allow-tty      permit sending trusted data to a terminal\n"
          "  --help           show this page\n"
          "  --version        show version\n\n"
          "Reports contain aggregate counts and timings, never the input itself.\n"
          "Exit 0 success, 1 I/O, 2 usage, 3 size, 4 report, 141 downstream closed.\n",
          stream);
}

static int decimal(const char *s, uint64_t *result) {
    if (!*s)
        return -1;
    uint64_t n = 0;
    for (; *s; ++s) {
        if (*s < '0' || *s > '9')
            return -1;
        unsigned digit = (unsigned)(*s - '0');
        if (n > (UINT64_MAX - digit) / 10u)
            return -1;
        n = n * 10u + digit;
    }
    *result = n;
    return 0;
}

int parse_options(int argc, char **argv, Options *opts) {
    *opts = (Options){.block = 65536};
    bool block_set = false;
    if (argc == 2 && strcmp(argv[1], "--help") == 0) {
        usage(stdout);
        return 1;
    }
    if (argc == 2 && strcmp(argv[1], "--version") == 0) {
        puts("yeoul " YEOUL_VERSION);
        return 1;
    }
    for (int i = 1; i < argc; ++i) {
        const char *arg = argv[i];
        if (!strcmp(arg, "--allow-tty"))
            opts->allow_tty = true;
        else if (!strcmp(arg, "--inspect"))
            opts->inspect = true;
        else if (!strcmp(arg, "--stats"))
            opts->stats = true;
        else if (!strcmp(arg, "--progress"))
            opts->progress = opts->stats = true;
        else if (!strcmp(arg, "--fast"))
            opts->fast = true;
        else if (!strcmp(arg, "--report") && !opts->report && ++i < argc) {
            if (!*argv[i] || argv[i][0] == '-')
                goto invalid;
            opts->report = argv[i];
        } else if (!strcmp(arg, "--expect") && !opts->expect && ++i < argc) {
            if (decimal(argv[i], &opts->expected))
                goto invalid;
            opts->expect = true;
        } else if (!strcmp(arg, "--block") && !block_set && ++i < argc) {
            uint64_t n;
            if (decimal(argv[i], &n) || !n || n > MAX_BLOCK)
                goto invalid;
            block_set = true;
            opts->block = (size_t)n;
        } else {
            goto invalid;
        }
    }
    if (opts->inspect && opts->allow_tty)
        goto invalid;
    if (opts->inspect && !opts->report)
        opts->stats = true;
    return 0;
invalid:
    fputs("yeoul: invalid option, value or combination. See yeoul --help.\n", stderr);
    return -1;
}

static const char *kind(int fd, const struct stat *st) {
    if (S_ISREG(st->st_mode))
        return "file";
    if (S_ISFIFO(st->st_mode))
        return "pipe";
    if (S_ISCHR(st->st_mode) && isatty(fd))
        return "tty";
    return "other";
}

static bool same(const struct stat *a, const struct stat *b) {
    return a->st_dev == b->st_dev && a->st_ino == b->st_ino;
}

int check_channels(Options *opts, Meter *meter) {
    struct stat in, out;
    if (fstat(STDIN_FILENO, &in) != 0) {
        perror("yeoul: stdin");
        return -1;
    }
    meter->input = kind(STDIN_FILENO, &in);
    meter->output = "none";
    if (opts->inspect)
        return 0;
    if (fstat(STDOUT_FILENO, &out) != 0) {
        perror("yeoul: stdout");
        return -1;
    }
    meter->output = kind(STDOUT_FILENO, &out);
    if ((S_ISREG(in.st_mode) || S_ISFIFO(in.st_mode)) && same(&in, &out)) {
        fputs("yeoul: refusing to read and write the same file or pipe\n", stderr);
        return -1;
    }
    if (!opts->allow_tty && isatty(STDOUT_FILENO)) {
        fputs(
            "yeoul: terminal output requires --allow-tty for trusted text, or use --inspect\n",
            stderr);
        return -1;
    }
    return 0;
}
