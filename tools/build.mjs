import { build } from "esbuild";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL("../", import.meta.url)));
const check = process.argv.includes("--check");
const read = (name) => readFileSync(name, "utf8").replaceAll("\r\n", "\n");
const b64 = (name) => readFileSync("web/assets/" + name).toString("base64");
const wasm = b64("scan.wasm");
const options = {
  write: false,
  target: "es2022",
  bundle: true,
  minify: true,
  charset: "utf8",
  legalComments: "none",
  supported: { "template-literal": false },
  format: "iife",
  platform: "browser",
  metafile: true,
};
async function pack(entry, vars) {
  const result = await build({
    ...options,
    entryPoints: ["web/" + entry + ".ts"],
    define: Object.fromEntries(Object.entries(vars).map(([k, v]) => [k, JSON.stringify(v)])),
  });
  if (Object.keys(result.metafile.inputs).some((name) => name.startsWith("node_modules/")))
    throw Error("Check runtime notices");
  return result.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
}
const worker = await pack("worker", { __WASM__: wasm });
const js = await pack("main", {
  __WASM__: wasm,
  __WORKER__: worker,
  __HELLO__: read("hello.c"),
  __LICENSE__: read("web/assets/OFL.txt"),
});
const css = (
  await build({
    entryPoints: ["web/style.css"],
    minify: true,
    charset: "utf8",
    bundle: true,
    write: false,
    external: ["PretendardVariable.woff2"],
  })
).outputFiles[0].text.replace(
  "PretendardVariable.woff2",
  () => "data:font/woff2;base64," + b64("PretendardVariable.woff2"),
);
const hash = createHash("sha256").update(js).digest("base64");
const html = `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${hash}' 'wasm-unsafe-eval'; worker-src blob:; style-src 'unsafe-inline'; font-src data:; img-src data:; form-action 'none'; object-src 'none'; base-uri 'none'; connect-src 'none'">
<title>여울 · UNIX 파이프 도구</title>
<style>${css}</style>
</head>
<body>
<div id="app"><noscript>여울은 JavaScript가 필요합니다.</noscript></div>
<script>${js}</script>
</body>
</html>
`;
if (check) {
  if (html !== read("Yeoul.html")) throw Error("npm run build로 Yeoul.html을 갱신하세요.");
} else writeFileSync("Yeoul.html", html);
console.log("Yeoul.html", Buffer.byteLength(html));
mkdirSync("build", { recursive: true });
await build({
  entryPoints: [
    "web/model.ts",
    "web/analysis.ts",
    "web/engine.ts",
    "web/commands.ts",
    "web/lab.ts",
    "web/ui.ts",
  ],
  define: { __WASM__: JSON.stringify(wasm) },
  bundle: true,
  format: "esm",
  platform: "node",
  target: "node22",
  outdir: "build/test",
  outExtension: { ".js": ".mjs" },
});
