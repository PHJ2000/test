CC ?= cc
CFLAGS ?= -O2 -g
WARN = -Wall -Wextra -Wpedantic -Wconversion -Wshadow -Wstrict-prototypes -Wformat=2
COMMON = -std=c17 -Iinclude -D_POSIX_C_SOURCE=200809L -D_FILE_OFFSET_BITS=64 $(WARN)
SOURCES = src/main.c src/scan.c src/options.c src/io.c src/history.c src/report.c
HEADERS = include/yeoul.h include/scan.h
PREFIX ?= /usr/local
BINDIR ?= $(PREFIX)/bin
MANDIR ?= $(PREFIX)/share/man
MUSL_CC ?= musl-gcc
STATIC_FLAGS = -Os -fstack-protector-strong -static-pie -fPIE -march=x86-64 -mtune=generic -Wl,-z,relro,-z,now,-z,noexecstack -s
WASM_CC ?= clang
WASM_LD ?= wasm-ld
PYTHON ?= python3

.PHONY: all linux test check check-js install wasm web package clean

all: yeoul hello

yeoul: $(SOURCES) $(HEADERS)
	$(CC) $(CPPFLAGS) $(COMMON) $(CFLAGS) $(SOURCES) $(LDFLAGS) $(LDLIBS) -o $@

hello: hello.c
	$(CC) $(CPPFLAGS) $(CFLAGS) -std=c17 hello.c $(LDFLAGS) $(LDLIBS) -o $@

build:
	mkdir -p $@

linux: | build
	mkdir -p build/linux
	$(MUSL_CC) $(COMMON) $(STATIC_FLAGS) $(SOURCES) -o build/linux/yeoul
	$(MUSL_CC) -std=c17 $(STATIC_FLAGS) hello.c -o build/linux/hello

build/counters: tests/counters.c src/scan.c src/history.c $(HEADERS) | build
	$(CC) $(CPPFLAGS) $(COMMON) $(CFLAGS) src/scan.c src/history.c tests/counters.c $(LDFLAGS) $(LDLIBS) -o $@

test: all build/counters
	./build/counters
	$(PYTHON) -m unittest discover -s tests -p 'test_*.py'

build/%.wasm.o: src/%.c include/scan.h | build
	$(WASM_CC) --target=wasm32 -std=c17 -ffreestanding -fno-builtin -nostdlib -Iinclude -O3 $(WARN) -c $< -o $@

web/assets/scan.wasm: build/bridge.wasm.o build/scan.wasm.o
	$(WASM_LD) --no-entry --strip-all --export=input --export=reset --export=feed --export=metric --export-memory --initial-memory=196608 --max-memory=196608 $^ -o $@
	chmod 644 $@

wasm: web/assets/scan.wasm

web:
	npm run build

check-js: all
	npm test

check: test check-js

package: check
	$(PYTHON) tools/package.py

install: yeoul
	install -d "$(DESTDIR)$(BINDIR)" "$(DESTDIR)$(MANDIR)/man1"
	install -m 755 yeoul "$(DESTDIR)$(BINDIR)/yeoul"
	install -m 644 docs/yeoul.1 "$(DESTDIR)$(MANDIR)/man1/yeoul.1"

clean:
	$(RM) yeoul hello build/linux/yeoul build/linux/hello build/counters build/bridge.wasm.o build/scan.wasm.o
