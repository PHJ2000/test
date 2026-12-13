#include "yeoul.h"

/* Cumulative checkpoints allow exact differences after coarsening. Record only
 * between transfers. A blocking operation can still occupy a long interval. */
void sample(History *history, const Point *now, bool last) {
    if (!history->interval)
        history->interval = UINT64_C(2000000);
    if (history->count) {
        Point *prev = &history->points[history->count - 1];
        uint64_t since = now->elapsed - prev->elapsed;
        if (!since) {
            *prev = *now;
            return;
        }
        if (!last && since < history->interval)
            return;
    }
    if (!last && !history->count && now->elapsed < history->interval)
        return;
    if (history->count == MAX_SAMPLES) {
        for (size_t i = 0; i < MAX_SAMPLES / 2; ++i)
            history->points[i] = history->points[2 * i + 1];
        history->count /= 2;
        if (history->interval < UINT64_MAX / 2)
            history->interval *= 2;
    }
    history->points[history->count++] = *now;
}
