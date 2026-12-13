import { by, glyph, group, h, icon, set } from "./ui";
import { clock, fmt, human, intervals, percent, pretty, rates, speed, type Section } from "./analysis";
import { type Trace } from "./model";

export function graph(t: Trace, mode: number) {
  return h`<section class="card figure" aria-label="시간에 따른 전송 기록">
   <div class="bar"><h2>${icon("pulse")}${t.kind === "inspect" ? "읽기 흐름" : "전송 흐름"}</h2>
    ${group("그래프 세로축", ["속도", "누적량"], mode, "plot")}</div>
   <div id="drawing"></div>
   <div class="picker">
    ${glyph("left", "이전 구간", "prev")}
    <input type="range" id="cursor" aria-label="측정 구간" min="1" max="1" value="1">
    ${glyph("right", "다음 구간", "next")}
   </div>
   <div id="segment" class="segment"></div>
   <p class="fine">속도는 구간별 평균이고 누적량은 구간 끝의 측정값입니다. 표에서 모든 측정점을 볼 수 있습니다.</p>
  </section>`;
}
function nice(max: number) {
  if (!max) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(max)));
  return (Math.ceil((max / p) * 2) / 2) * p;
}

function draw(t: Trace, sections: Section[], mode: number) {
  const vals = sections.map(({ delta, end }) => (mode ? Number(end[1]) : rates(delta[1], delta[0])));
  const top = nice(Math.max(...vals));
  const height = 168,
    width = 800;
  const x = (n: bigint) => (t.elapsed ? (Number(n) / Number(t.elapsed)) * width : width);
  const y = (v: number) => height - (v / top) * height;
  let area = "M0 " + height;
  const positions: number[][] = [];
  let previous = 0;
  for (const [i, s] of sections.entries()) {
    const x2 = x(s.end[0]),
      v = y(vals[i]);
    if (mode) area += " L" + x2 + " " + v;
    else area += " V" + v + " H" + x2;
    positions.push([mode ? x2 : (previous + x2) / 2, v]);
    previous = x2;
  }
  const numberPower = Math.min(8, Math.max(0, Math.floor(Math.log(top) / Math.log(1024))));
  const unit =
    ["B", "KiB", "MiB", "GiB", "TiB", "PiB", "EiB", "ZiB", "YiB"][numberPower] + (mode ? "" : "/s");
  const divisor = 1024 ** numberPower;
  const timeDiv =
    t.elapsed >= 1000000000n ? 1e9 : t.elapsed >= 1000000n ? 1e6 : t.elapsed >= 1000n ? 1e3 : 1;
  const timeUnit = timeDiv === 1e9 ? "s" : timeDiv === 1e6 ? "ms" : timeDiv === 1e3 ? "µs" : "ns";
  const ticks = [0, 1, 2, 3, 4];
  const tick = (v: number) =>
    v ? (v >= 1e5 ? v.toExponential(1) : String(Number(v.toFixed(v < 10 ? 2 : 1)))) : "0";
  set(
    "drawing",
    h`<div class="axis-title"><span>${unit}</span><span>${sections.length}개 구간</span></div>
   <div class="plot">
    <div class="y-axis">${ticks.map((i) => h`<span>${tick(((4 - i) * top) / 4 / divisor)}</span>`)}</div>
    <div class="plot-body" id="selectPoint" aria-hidden="true">
     <svg viewBox="0 0 800 168" preserveAspectRatio="none" role="presentation">
      <defs><linearGradient id="fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stop-color="currentColor" stop-opacity=".35"/><stop offset="100%" stop-color="currentColor" stop-opacity=".02"/></linearGradient></defs>
      ${ticks.map((i) => h`<path class="rule" d="M0 ${i * 42} H800"/>`)}
      <path fill="url(#fill)" d="${area} V168 Z"/>
      <path fill="none" vector-effect="non-scaling-stroke" d="${area}" stroke="currentColor" stroke-width="2.3" stroke-linejoin="round"/>
     </svg>
     <div id="hair"><i></i></div>
    </div>
    <div class="x-axis">${ticks.map((i) => h`<span>${tick((Number(t.elapsed) * i) / 4 / timeDiv)}${i === 4 ? " " + timeUnit : ""}</span>`)}</div>
   </div>`,
  );
  return positions;
}
export function startGraph(t: Trace, mode: number, highlight: number, onSelect: (i: number) => void) {
  const parts = intervals(t, 44),
    positions = draw(t, parts, mode);
  const slider = by<HTMLInputElement>("cursor");
  slider.max = String(parts.length);
  slider.disabled = parts.length === 1;
  const left = by<HTMLButtonElement>("left"),
    right = by<HTMLButtonElement>("right");
  function move(value: number) {
    const index = Math.max(0, Math.min(parts.length - 1, value));
    onSelect(index);
    left.disabled = index === 0;
    right.disabled = index === parts.length - 1;
    slider.value = String(index + 1);
    const { delta, end } = parts[index];
    const a = clock(end[0] - delta[0]).join(" "),
      b = clock(end[0]).join(" ");
    const v = mode ? human(end[1]).join(" ") : speed(delta[1], delta[0]);
    slider.setAttribute("aria-valuetext", index + 1 + "번, " + a + " ~ " + b + ", " + v);
    const [x, y] = positions[index];
    const hair = by("hair");
    hair.style.left = pretty(x / 8, 4) + "%";
    hair.style.setProperty("--y", pretty(y / 1.68, 4) + "%");
    set(
      "segment",
      h`<div><small>${index + 1} / ${parts.length} 구간</small><strong>${a} – ${b}</strong></div>
      <div><small>${mode ? "누적량" : "평균 속도"}</small><strong>${v}</strong></div>
      <div><small>구간 크기</small><strong>${fmt(delta[1])} B</strong></div>
      <div><small>읽기 / 쓰기</small><strong>${percent(delta[3], delta[0])} / ${percent(delta[4], delta[0])}</strong></div>`,
    );
  }
  slider.oninput = () => move(slider.valueAsNumber - 1);
  left.onclick = () => move(slider.valueAsNumber - 2);
  right.onclick = () => move(slider.valueAsNumber);
  by("selectPoint").onclick = (e) => {
    const rect = by("selectPoint").getBoundingClientRect();
    const at = (e.clientX - rect.left) / rect.width;
    const index = parts.findIndex((s) => Number(s.end[0]) >= at * Number(t.elapsed));
    move(index === -1 ? parts.length - 1 : index);
  };
  move(highlight >= 0 ? highlight : Math.floor(parts.length * 0.31));
}
