import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parse, decimal, encode, zero } from "../build/test/model.mjs";
import { clock, human, intervals, csv, alerts, observation, speed } from "../build/test/analysis.mjs";
import { h } from "../build/test/ui.mjs";
import { command, defaults, sampleData } from "../build/test/commands.mjs";

const json = readFileSync("examples/producer.json", "utf8");
const x = parse(json);
const y = parse(readFileSync("examples/consumer.json", "utf8"));
const mutated = (edit) => {
  const copy = JSON.parse(json);
  edit(copy);
  return JSON.stringify(copy);
};

test("64-bit values remain exact", () => {
  const max = 2n ** 64n - 1n;
  assert.equal(decimal(String(max)), max);
  for (const bad of [String(max + 1n), -1, "", null, "01", "-1", "+1", "0.1", "1e9", "９", "22\n"])
    assert.throws(() => decimal(bad));
  const near = {
    ...x,
    bytes: max,
    text: null,
    expected: null,
    points: [[max, max, 0n, 20n, 40n]],
    elapsed: max,
    reading: 20n,
    writing: 40n,
    reads: max,
    writes: max,
  };
  assert.deepEqual(parse(encode(near)), near);
});

test("measured examples use the same 40-byte records and different endpoints", () => {
  assert.deepEqual(x.text, y.text);
  assert.equal(x.bytes, 40n * 229376n);
  assert.equal(y.bytes, x.bytes);
  assert.equal(x.text.longest, 39n);
  assert.equal(x.text.tail, 0n);
  assert.equal(x.text.lf, x.bytes / 40n);
  assert.ok(x.reading > x.writing);
  assert.ok(y.reading < y.writing);
  assert.match(observation(x), /읽기/);
  assert.match(observation(y), /쓰기/);
  assert.deepEqual(alerts(x), []);
  for (const r of [x, y]) assert.deepEqual(parse(encode(r)), r);
});
test("report keys, type, uniqueness and limits", () => {
  for (const bad of [
    "",
    null,
    "false",
    "[]",
    "0",
    '{"kind":"inspect"}',
    "a".repeat(81921),
    '{"kind":"pipe",' + json.slice(1),
    json.replace('"bytes"', '"b\\u0079tes"'),
    json.replace("pipe", "other-kind"),
    json.replace('"utf8":"ok"', '"utf8":"ok","utf8":"ok"'),
    json + "{}",
    json.slice(0, -4),
  ]) {
    assert.throws(() => parse(bad));
  }
});
test("reject incoherent totals, points, encodings and states", () => {
  for (const edit of [
    (m) => (m.filename = "not allowed"),
    (m) => (m.block = 0),
    (m) => (m.block = 1.2),
    (m) => (m.block = 1048577),
    (m) => (m.expected = "0"),
    (m) => (m.kind = "inspect"),
    (m) => (m.result = "mismatch"),
    (m) => (m.reads = "1"),
    (m) => (m.writes = "0"),
    (m) => (m.output = "none"),
    (m) => (m.input = "__proto__"),
    (m) => (m.elapsed = "99999"),
    (m) => (m.writing = m.elapsed),
    (m) => (m.text.crlf = "1.1"),
    (m) => (m.text.nul = m.bytes),
    (m) => (m.text.tail = "8"),
    (m) => (m.text.utf8 = "bad"),
    (m) => (m.text.error = "1"),
    (m) => (m.text.scalars = "2"),
    (m) => (m.text.longest = "0"),
    (m) => m.points.pop(),
    (m) => (m.points[2][0] = m.points[1][0]),
    (m) => (m.points[2][1] = "0"),
    (m) => (m.points[1][2] = m.bytes),
    (m) => (m.points[2][3] = m.elapsed),
    (m) => m.points[2].pop(),
    (m) => (m.points = []),
    (m) => (m.points = Array(385).fill(m.points[0])),
    (m) => (m.points = null),
    (m) => (m.text = null),
  ])
    assert.throws(() => parse(mutated(edit)), String(edit));
});
test("cumulative marks and time aggregation conserve every unit", () => {
  for (const trace of [x, y])
    for (let n = 1; n <= 400; ++n) {
      const sections = intervals(trace, n);
      let prev = 0,
        total = zero;
      for (const s of sections) {
        assert.equal(s.first, prev);
        total = total.map((v, i) => v + s.delta[i]);
        assert.deepEqual(total, s.end);
        prev = s.last + 1;
      }
      assert.deepEqual(total, trace.points.at(-1));
      assert.equal(prev, trace.points.length);
    }
});
test("CSV deltas and zero-time display", () => {
  const lines = csv(x)
    .trim()
    .split("\r\n")
    .slice(1)
    .map((line) => line.split(",").map(BigInt));
  assert.equal(lines.length, x.points.length);
  const col = (i) => lines.reduce((s, row) => s + row[i], 0n);
  assert.equal(col(3), x.bytes);
  assert.equal(col(4), x.text.lf);
  assert.equal(col(5), x.reading);
  assert.equal(col(6), x.writing);
  assert.equal(col(5) + col(6) + col(7), x.elapsed);
  assert.equal(speed(20n, 0n), "–");
  assert.deepEqual(clock(0n), ["0", "ns"]);
  assert.deepEqual(human(1048576n), ["1.00", "MiB"]);
  assert.equal(speed(1048576n, 1000000000n), "1.00 MiB/s");
});
test("escaped rendering of submitted names and bytes", () => {
  const example = h`<pre>${['<a href="#">', h`<b>${"&"}</b>`, "'"]}</pre>`;
  assert.equal(example.value, "<pre>&lt;a href=&quot;#&quot;&gt;<b>&amp;</b>&#39;</pre>");
});
test("template commands only interpolate approved values", () => {
  assert.equal(command(defaults), "./hello | ./yeoul --stats --report first.json --expect 40 | wc -c");
  assert.equal(
    command({
      ...defaults,
      inspect: true,
      fast: true,
      progress: true,
      block: "32",
      from: 1,
      expected: "",
    }),
    "./yeoul --progress --report first.json --inspect --block 32 --fast < sample.txt",
  );
  for (const name of [
    "--help",
    "bad name.json",
    "path/a.json",
    "a.json\n",
    "x|1.json",
    '".json',
    "x.json.txt",
    "-1.json",
  ])
    assert.throws(() => command({ ...defaults, name }));
  assert.equal(Buffer.byteLength(sampleData()), 1048576);
  assert.ok(sampleData().endsWith("\n"));
});
