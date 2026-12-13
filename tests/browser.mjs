import { chromium, firefox, webkit } from "playwright";
import AxeBuilder from "@axe-core/playwright";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
import { parse } from "../build/test/model.mjs";
import { csv } from "../build/test/analysis.mjs";
import { lessons } from "../build/test/lab.mjs";

const name = process.env.ENGINE ?? "chromium";
const widths = (process.env.WIDTHS ?? "1376,390,320,360,580,768,945,1024,1920").split(",").map(Number);
const root = await mkdtemp(join(tmpdir(), "yeoul-browser-"));
const entry = pathToFileURL(resolve(process.env.ENTRY || "Yeoul.html")).href;
const browser = await { chromium, firefox, webkit }[name].launch({
  channel: name === "chromium" ? process.env.PLAYWRIGHT_CHANNEL : undefined,
});
const errors = [];
const measured = parse(await readFile("examples/producer.json", "utf8"));
const run = async (p, button) => {
  const [file] = await Promise.all([p.waitForEvent("download"), p.locator("#" + button).click()]);
  return readFile(await file.path());
};
const upload = async (p, key, data, name = "test.json") =>
  p
    .locator("#" + key)
    .setInputFiles({
      name,
      mimeType: name.endsWith(".json") ? "application/json" : "application/octet-stream",
      buffer: data,
    });
async function size(p, w, label, axe = false) {
  const layout = await p.evaluate(async () => {
    await document.fonts.ready;
    const bad = [];
    if (document.documentElement.scrollWidth > innerWidth + 1) bad.push("page");
    const ids = new Set();
    for (const el of document.querySelectorAll("[id]")) {
      if (ids.has(el.id)) bad.push("id " + el.id);
      ids.add(el.id);
    }
    for (const el of document.querySelectorAll(
      "header,.top,nav,nav button,.card,.bar,.metric,.origin,.source,.path,.time,.axis-title,.x-axis,.desc,.snapshot,.choices button,.hero,.seg,.transport,.tip,.toast,.toggles label,.actions,.btn,.picks button,.step-stats,.segment,.command,.command pre,.lab-grid,.local-grid,.cells,.compare .scroll,.classes,.code,.hintline",
    )) {
      if (!el.clientWidth) continue;
      if (el.scrollWidth > el.clientWidth + 2)
        bad.push([el.className || el.id || el.nodeName, el.scrollWidth - el.clientWidth]);
    }
    for (const group of [".source > *,.path", "nav button", ".hero > *", ".transport > *"]) {
      const nodes = Array.from(document.querySelectorAll(group)).filter((n) => n.clientWidth);
      for (const a of nodes)
        for (const b of nodes) {
          if (a === b) continue;
          const r = a.getBoundingClientRect(),
            s = b.getBoundingClientRect();
          if (
            Math.min(r.right, s.right) > Math.max(r.left, s.left) + 1 &&
            Math.min(r.bottom, s.bottom) > Math.max(r.top, s.top) + 1
          )
            bad.push(["overlap", group]);
        }
    }
    return bad;
  });
  assert.deepEqual(layout, [], label + " " + w + " " + JSON.stringify(layout));
  if (axe && name === "chromium" && [1376, 390].includes(w) && process.env.AXE === "yes") {
    const a = await new AxeBuilder({ page: p })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    const issues = a.violations.map((v) => [v.id, v.nodes.slice(0, 2).map((n) => n.target)]);
    assert.deepEqual(issues, [], label + " " + JSON.stringify(issues));
  }
}
async function open(w) {
  const c = await browser.newContext({
    viewport: { width: w, height: 920 },
    locale: "ko-KR",
    reducedMotion: "reduce",
  });
  const p = await c.newPage();
  p.setDefaultTimeout(10500);
  p.on("pageerror", (e) => errors.push(e.message.slice(0, 200)));
  p.on("request", (req) => {
    if (/^https?:/.test(req.url())) errors.push("unexpected network request");
  });
  await p.goto(entry);
  await p.locator("#import").waitFor();
  return { c, p };
}
async function flow(w) {
  const { c, p } = await open(w);
  const get = (id) => p.locator("#" + id);
  const click = (id) => get(id).click();
  try {
    await size(p, w, "start", true);
    await click("theme");
    await size(p, w, "light", true);
    await click("plot-1");
    await get("cursor").press("End");
    assert.equal(await get("right").isDisabled(), true);
    await click("left");
    assert.equal(await get("right").isDisabled(), false);
    await click("next-page");
    assert.equal(await p.locator(".raw tbody th").first().innerText(), "13");
    await click("prev-page");
    assert.equal((await run(p, "get-csv")).toString(), csv(measured));
    assert.deepEqual(parse((await run(p, "save")).toString()), measured);
    await click("demo");
    await size(p, w, "dialog", true);
    await click("pair-demos");
    await size(p, w, "compare", true);
    await click("exchange");
    assert.match(await p.locator(".origin").innerText(), /출력 간격/);
    await click("clear-second");
    await click("theme");
    await click("guide");
    await p.keyboard.press("Escape");
    await click("tab-1");
    await size(p, w, "file", true);
    const data = Buffer.from("A\r\n한글🍏\u0000\r환\n".repeat(4400) + "미완성");
    const path = join(root, w + ".json");
    const native = spawnSync(process.env.YEOUL || "./yeoul", ["--report", path], { input: data });
    assert.equal(native.status, 0);
    await upload(p, "local", data, "비공개.bin");
    await get("save").waitFor();
    const downloaded = await run(p, "save");
    const local = parse(downloaded.toString()),
      ref = parse(await readFile(path, "utf8"));
    assert.deepEqual(local.text, ref.text);
    assert.equal(local.bytes, ref.bytes);
    assert.equal(downloaded.toString().includes("비공개"), false);
    assert.equal(downloaded.toString().includes("미완성"), false);
    await size(p, w, "local stats", true);
    await click("pair");
    await click("other");
    await get("report-file").setInputFiles(path);
    await get("comparison").waitFor();
    await size(p, w, "comparison with local file");
    await click("exchange");
    await click("clear-second");
    assert.deepEqual(parse((await run(p, "save")).toString()), ref);
    await click("import");
    await upload(p, "report-file", Buffer.from('{"schema":"test"}'));
    await p.locator("#message.show").filter({ hasText: /형식/ }).waitFor();
    assert.deepEqual(parse((await run(p, "save")).toString()), ref);
    await click("tab-2");
    await get("lab-in").waitFor();
    await size(p, w, "course", true);
    await click("last");
    assert.match(await get("results").innerText(), /40 \/ 40 B/);
    await click("guess-0");
    await click("guess-1");
    assert.match(await get("done").innerText(), /1 \/ 10/);
    await click("after");
    await get("chunk").fill("1");
    await click("last");
    assert.match(await get("results").innerText(), /7 \/ 7 B/);
    await get("codec").selectOption("hex");
    await get("lab-in").fill("61 F0 9F");
    await click("last");
    assert.match(await get("results").innerText(), /미완성 UTF-8/);
    await get("lab-in").fill("z");
    assert.match(await get("stage").innerText(), /16진수/);
    await click("restore");
    await get("lab-in").fill("<img id='hidden-image' src='https://example.invalid/'>");
    await click("tab-3");
    await size(p, w, "command", true);
    assert.equal(
      await get("line").textContent(),
      "./hello | ./yeoul --stats --report first.json --expect 40 | wc -c",
    );
    await get("filename").fill("a b.json");
    assert.equal(await get("copy").count(), 0);
    await get("filename").fill("lab_2.json");
    await get("inspect").check();
    await get("from").selectOption({ index: 1 });
    await get("fast").check();
    assert.equal(
      await get("line").textContent(),
      "./yeoul --stats --report lab_2.json --inspect --fast --expect 1048576 < sample.txt",
    );
    assert.equal((await run(p, "sample")).length, 1048576);
    await click("tab-2");
    await get("lab-in").waitFor();
    assert.equal(await get("hidden-image").count(), 0);
    assert.match(await get("lab-in").inputValue(), /^<img/);
    await click("tab-0");
    await click("clear");
    assert.deepEqual(parse((await run(p, "save")).toString()), measured);
    console.log(name, w, "cursor, JSON / CSV, comparison, C parity, lessons, command builder");
  } finally {
    await c.close();
  }
}
async function extended(w) {
  const { c, p } = await open(w);
  const get = (id) => p.locator("#" + id);
  const click = (id) => get(id).click();
  try {
    await click("tab-2");
    await get("lab-in").waitFor();
    for (const [i, l] of lessons.entries()) {
      await click("guess-" + l.answer);
      assert.match(await get("explanation").innerText(), /맞습니다/);
      await size(p, w, "lesson " + i, i === 2);
      if (i < lessons.length - 1) await click("after");
    }
    assert.match(await get("done").innerText(), /10 \/ 10/);
    await click("missing");
    await click("walk");
    await p.locator("#walk[aria-label='일시 정지']").waitFor();
    await click("walk");
    await get("lab-in").fill("a".repeat(256));
    await get("chunk").fill("1");
    await click("last");
    assert.match(await get("results").innerText(), /256 \/ 256 B/);
    await size(p, w, "256 bytes");
    p.once("dialog", (d) => d.accept());
    await click("reset-lab");
    await click("tab-1");
    await p.evaluate(() => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([new Uint8Array(64 * 1024 * 1024)], "private.bin"));
      document
        .getElementById("drop")
        .dispatchEvent(new DragEvent("drop", { bubbles: true, dataTransfer: transfer }));
      document.getElementById("cancel")?.click();
    });
    await get("choose").waitFor();
    await upload(p, "local", Buffer.alloc(0));
    await get("save").waitFor();
    assert.equal(parse((await run(p, "save")).toString()).bytes, 0n);
    await click("tab-1");
    const large = Buffer.alloc(5 * 1024 * 1024 + 1, 0);
    large[large.length - 1] = 0xf4;
    await upload(p, "local", large, "test.bin");
    await get("save").waitFor();
    const r = parse((await run(p, "save")).toString());
    assert.equal(r.text.error, BigInt(large.length - 1));
    assert.equal(r.text.utf8, "truncated");
    assert.equal(r.text.nul, BigInt(large.length - 1));
    await size(p, w, "binary");
    console.log(name, w, "all 10 lessons, 256 steps, cancel, empty, large input");
  } finally {
    await c.close();
  }
}
try {
  for (const w of widths) await flow(w);
  if (!process.env.QUICK) for (const w of [1376, 320]) await extended(w);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await rm(root, { recursive: true, force: true });
}
