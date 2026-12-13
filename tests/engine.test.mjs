import assert from "node:assert/strict";
import { test } from "node:test";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { engine } from "../build/test/engine.mjs";
import { frames, lessons, input, hex, literal } from "../build/test/lab.mjs";
import { encode, parse } from "../build/test/model.mjs";

test("memory, imports and bounds of the compiled C core", async () => {
  const wasm = await WebAssembly.compile(readFileSync("web/assets/scan.wasm"));
  assert.deepEqual(WebAssembly.Module.imports(wasm), []);
  const { exports: api } = await WebAssembly.instantiate(wasm);
  assert.equal(api.memory.buffer.byteLength, 196608);
  assert.throws(() => api.memory.grow(1));
  assert.equal(api.feed(65537), -1);
  assert.equal(api.feed(-1), -1);
  assert.equal(api.metric(0), 0n);
});

test("every exercise keeps the same result at every block size", async () => {
  const counter = await engine();
  assert.equal(lessons.length, 10);
  for (const lesson of lessons) {
    const { codec, source, answer, options } = lesson;
    assert.ok(options[answer]);
    const data = input(codec, source);
    const total = frames(counter, data, 64).at(-1).data;
    assert.deepEqual(parse(encode(total)), total);
    for (let i = 1; i <= 64; ++i) {
      const seq = frames(counter, data, i);
      assert.equal(seq.length, 1 + Math.ceil(data.length / i));
      assert.deepEqual(seq.at(-1).data, total);
    }
  }
});
test("the first exercise runs the unchanged program", () => {
  const ref = spawnSync("./hello");
  assert.equal(ref.status, 0);
  assert.equal(ref.stdout.toString(), lessons[0].source);
});
test("incomplete and invalid characters and line ends", async () => {
  const counter = await engine();
  const result = frames(counter, input("utf8", "A🌊B"), 3);
  assert.equal(result[1].pending, 2);
  assert.equal(result[1].data.text.error, 1n);
  assert.equal(result[2].data.text.scalars, 3n);
  const bad = frames(counter, input("hex", "61 f4 90 90 90"), 2);
  assert.equal(bad.at(-1).data.text.utf8, "invalid");
  assert.equal(bad.at(-1).data.text.error, 1n);
  const lines = frames(counter, input("utf8", "ok\r\n"), 3);
  assert.equal(lines[1].data.text.cr, 1n);
  assert.equal(lines[1].data.text.longest, 3n);
  assert.equal(lines[2].data.text.cr, 0n);
  assert.equal(lines[2].data.text.longest, 2n);
  assert.equal(lines[2].data.text.crlf, 1n);
});
test("input size limits and formatting", () => {
  for (const bad of ["0", "fg", "01 003", "0xFF", "00 ".repeat(257)])
    assert.throws(() => input("hex", bad));
  assert.throws(() => input("utf8", "🚋".repeat(65)));
  assert.equal(input("utf8", "🚋".repeat(64)).length, 256);
  assert.equal(literal(0), "NUL");
  assert.equal(literal(10), "LF");
  assert.equal(hex(10), "0A");
});
test("byte-exact native / WASM reports with varied chunk boundaries", async () => {
  const scan = await engine();
  const root = mkdtempSync(join(tmpdir(), "yeoul-cross-"));
  const path = join(root, "out.json");
  let state = 1234;
  const rand = (n) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state % n;
  };
  const size = Number(process.env.YEOUL_CASES ?? 150);
  const values = Array.from("abc가나다🚋🌸é\r\n\n\u0000\u0301");
  let total = 0;
  try {
    for (let i = 0; i < size; ++i) {
      const n = i === 0 ? 0 : i === 1 ? 1500000 : rand(500);
      const data =
        i % 3 === 0
          ? Uint8Array.from({ length: n }, () => rand(256))
          : new TextEncoder().encode(
              Array.from({ length: n }, () => values[rand(values.length)]).join(""),
            );
      total += data.length;
      const b = i === 1 ? 65536 : rand(1000) + 1;
      const res = spawnSync(process.env.YEOUL || "./yeoul", ["--block", String(b), "--report", path], {
        input: data,
        maxBuffer: data.length + 1048576,
        timeout: 5000,
      });
      assert.equal(res.status, 0, res.stderr.toString());
      assert.deepEqual(res.stdout, Buffer.from(data));
      const native = parse(readFileSync(path, "utf8"));
      unlinkSync(path);
      scan.reset();
      for (let offset = 0; offset < data.length;) {
        const amount = i === 1 ? 139293 : rand(35) + 1;
        scan.feed(data.subarray(offset, offset + amount));
        offset += amount;
      }
      const browser = scan.read();
      assert.equal(native.bytes, browser.bytes);
      assert.deepEqual(native.text, browser.text);
      assert.deepEqual(parse(encode(browser)), browser);
    }
    console.log("C / WASM", size, "streams", total, "bytes");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
