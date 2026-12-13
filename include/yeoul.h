#ifndef YEOUL_H
#define YEOUL_H

#include "scan.h"
#include <stdbool.h>
#include <stdio.h>

#define YEOUL_VERSION "1.0.0"
#define MAX_BLOCK (1024u * 1024u)
#define MAX_SAMPLES 384
#define TICK_NS UINT64_C(1000000000)

typedef struct {
    size_t block;
    uint64_t expected;
    const char *report;
    bool inspect, allow_tty, expect, fast, progress, stats;
} Options;

enum Outcome {
    FINISHED,
    MISMATCH,
    INPUT_ERROR,
    OUTPUT_ERROR,
    CLOSED_PIPE,
    COUNT_OVERFLOW,
    CLOCK_ERROR
};

typedef struct {
    uint64_t elapsed, bytes, lf, reading, writing;
} Point;

typedef struct {
    Point points[MAX_SAMPLES];
    size_t count;
    uint64_t interval;
} History;

typedef struct {
    Scan scan;
    Point total;
    uint64_t reads, writes;
    History history;
    const char *input, *output;
} Meter;

int parse_options(int argc, char **argv, Options *opts);
int check_channels(Options *opts, Meter *meter);
int check_report(const char *path);
int publish(const char *path, const Options *opts, const Meter *meter, enum Outcome outcome);
void sample(History *history, const Point *now, bool last);
void statistics(const Options *opts, const Meter *meter, const char *status);
enum Outcome transfer(const Options *opts, Meter *meter, unsigned char *buffer);
const char *outcome_name(enum Outcome outcome);
#endif
