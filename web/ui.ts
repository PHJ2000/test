export const by = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id)! as T;
const escape = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
class Markup {
  constructor(readonly value: string) {}
}
function insert(v: unknown): string {
  if (v instanceof Markup) return v.value;
  if (v === undefined || v === null || v === false) return "";
  if (Array.isArray(v)) return v.map((x) => insert(x)).join("");
  return escape(String(v));
}
export const h = (segments: TemplateStringsArray, ...values: unknown[]) =>
  new Markup(segments.reduce((s, part, i) => s + (i ? insert(values[i - 1]) : "") + part, ""));
export type Block = ReturnType<typeof h>;
export const set = (id: string, v: Block) => {
  by(id).innerHTML = v.value;
};
export function save(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}
const icons = {
  graph: "M3 3v18h18M7 15l4-6 4 3 6-8",
  file: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 12h5m-5 4h8",
  inspect:
    "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h6M14 2v6h6v3M13 16a3 3 0 1 0 6 0a3 3 0 1 0-6 0M18.5 18.5l3 3",
  blocks: "M3 4h7v7H3zM14 4h7v7h-7zM3 15h7v6H3zM14 15h7v6h-7z",
  terminal: "M4 5l7 7-7 7m9 0h7",
  light:
    "M16 12a4 4 0 1 0-8 0 4 4 0 0 0 8 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5",
  dark: "M20 15A8 8 0 0 1 9 4a9 9 0 1 0 11 11Z",
  up: "M4 15v5h16v-5m-8 1V4M7 9l5-5 5 5",
  down: "M4 15v5h16v-5m-8-11v12m-5-5 5 5 5-5",
  print: "M6 17H3V8h18v9h-3M6 8V3h12v5M6 14h12v7H6zm11-3h1",
  check: "M4 12l5 5L20 6",
  next: "M9 5l7 7-7 7",
  prev: "M15 5l-7 7 7 7",
  more: "M5 9l7 7 7-7",
  close: "M5 5l14 14M19 5L5 19",
  compare: "M3 7h18l-4-4m4 14H3l4 4",
  clock: "M12 3a9 9 0 1 0 .01 0M12 7v5l4 2",
  arrow: "M3 12h18m-5-5 5 5-5 5",
  stack: "M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5",
  help: "M12 2a10 10 0 1 0 .01 0M9 9a3 3 0 1 1 5 2l-2 2v1m0 3h.01",
  info: "M12 2a10 10 0 1 0 .01 0M12 10v7m0-10h.01",
  play: "M6 3l14 9-14 9z",
  pause: "M7 4v16m10-16v16",
  redo: "M4 5v6h6M4 11a8 8 0 1 1 1 6",
  text: "M4 5h16M4 10h11M4 15h16M4 20h8",
  table: "M3 4h18v16H3zM3 9h18M3 14h18M9 9v11",
  copy: "M8 8h12v13H8zM4 16V3h12",
  shield: "M12 2l8 4v5c0 5-4 9-8 11-4-2-8-6-8-11V6zM8 11l3 3 5-5",
  warn: "M12 3L2 21h20zM12 9v5m0 3h.01",
  pulse: "M2 12h5l3-8 4 16 3-8h5",
};
export type Icon = keyof typeof icons;
export const icon = (key: Icon) =>
  h`<svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[key]}"/></svg>`;
export const button = (id: string, label: string, key: Icon, cls = "") =>
  h`<button id="${id}" type="button" class="btn ${cls}">${icon(key)}<span>${label}</span></button>`;
export const glyph = (id: string, label: string, key: Icon, disabled = false) =>
  h`<button id="${id}" class="btn mini" title="${label}" type="button" aria-label="${label}" ${disabled ? h`disabled` : null}>${icon(key)}</button>`;
export const tip = (s: string, cls = "") =>
  h`<div class="tip ${cls}">${icon(cls.includes("warn") ? "warn" : "info")}<p>${s}</p></div>`;
export const field = (name: string, desc: string) =>
  h`<div class="desc"><dt>${name}</dt><dd>${desc}</dd></div>`;
export function group(label: string, tabs: readonly string[], selected: number, prefix: string) {
  return h`<div class="seg" role="group" aria-label="${label}">${tabs.map((item, i) => h`<button type="button" id="${prefix}-${i}" aria-pressed="${i === selected}">${item}</button>`)}</div>`;
}
export const hero = (name: string, sub: string, actions?: Block) =>
  h`<div class="hero"><div><h1 tabindex="-1" id="heading">${name}</h1><p>${sub}</p></div>${actions ? h`<div class="actions">${actions}</div>` : null}</div>`;
