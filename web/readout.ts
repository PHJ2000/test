import { type Reading, type Trace, ports, outcomes, minus, zero } from "./model";
import { h, icon, tip, field, button, hero, glyph, type Icon } from "./ui";
import { alerts, clock, fmt, human, observation, percent, rates, speed } from "./analysis";
import { graph } from "./graph";

export interface Source {
  reading: Reading;
  label: string;
  demo: boolean;
}
export const sample = (label: string, r: Reading, demo = false): Source => ({ label, reading: r, demo });
export function metric(key: Icon, title: string, value: [string, string], sub: string) {
  return h`<div class="metric"><dt>${icon(key)}${title}</dt><dd>${value[0]} <span>${value[1]}</span></dd><dd class="extra">${sub}</dd></div>`;
}
export function textReadout(r: Reading) {
  const t = r.text;
  if (!t)
    return tip(
      "빠른 모드로 측정해 텍스트 정보가 없습니다. --fast를 빼고 다시 측정하면 확인할 수 있습니다.",
    );
  const lf = t.lf - t.crlf;
  return h`<section class="text-data">
    <div class="bar"><h2>${icon("text")}텍스트 특성</h2>
    <span class="tag ${t.utf8 === "ok" ? "ok" : "bad"}">${t.utf8 === "ok" ? "UTF-8 유효" : t.utf8 === "invalid" ? "UTF-8 오류" : "미완성 UTF-8"}</span></div>
    <dl class="grid-stats">
     ${field("LF 합계", fmt(t.lf))}${field("논리적 줄", fmt(t.records))}
     ${field("최장 본문", fmt(t.longest) + " B")}${field("줄 끝 없는 꼬리", fmt(t.tail) + " B")}
     ${field("단독 LF", fmt(lf))}${field("CRLF", fmt(t.crlf))}${field("단독 CR", fmt(t.cr))}${field("NUL", fmt(t.nul))}
     ${field("유니코드 코드 포인트", t.scalars === null ? "–" : fmt(t.scalars))}${field("첫 오류 바이트 위치", t.error === null ? "–" : fmt(t.error))}
    </dl>
    ${alerts(r).map((s) => tip(s, "warn"))}
    <p class="fine">LF 합계는 wc -l과 같은 기준입니다. 끝에 본문이 남으면 논리적 줄에 더합니다. 최장 본문은 LF와 CRLF를 제외한 바이트 수입니다.</p>
  </section>`;
}
function duration(r: Trace) {
  const other = r.elapsed - r.reading - r.writing;
  const rows: [string, bigint, string][] = [
    ["읽기", r.reading, "in"],
    ["쓰기", r.writing, "out"],
    ["나머지", other, "etc"],
  ];
  return h`<section class="card time">
    <div class="bar"><h2>${icon("clock")}시간 구성</h2>${glyph("explain", "측정 방법 보기", "help")}</div>
    <div class="split" aria-hidden="true">${rows.map(([, n, k]) => h`<span class="${k}" style="width:${r.elapsed ? (Number(n) / Number(r.elapsed)) * 100 : 0}%"></span>`)}</div>
    <dl class="duration">${rows.map(([name, n, k]) => h`<div><dt><i class="${k}"></i>${name}</dt><dd>${clock(n).join(" ")}</dd><dd>${percent(n, r.elapsed)}</dd></div>`)}</dl>
    ${tip(observation(r), r.result === "ok" ? "" : "warn")}
    <p class="fine">읽기와 쓰기에는 각각의 호출 및 대기 시간이 포함됩니다. 원인을 확정하려면 앞뒤 명령도 확인하세요.</p>
  </section>`;
}
function metrics(r: Reading) {
  if (r.kind === "file")
    return h`<dl class="metrics">
  ${metric("file", "파일 크기", human(r.bytes), fmt(r.bytes) + " B")}
  ${metric("text", "LF 합계", [fmt(r.text.lf), "개"], "단독 LF와 CRLF")}
  ${metric("table", "논리적 줄", [fmt(r.text.records), "줄"], "마지막 본문 포함")}
  ${metric("inspect", "UTF-8", [r.text.utf8 === "ok" ? "유효" : r.text.utf8 === "invalid" ? "오류" : "미완성", ""], r.text.scalars === null ? "아래의 오류 위치 확인" : fmt(r.text.scalars) + " 코드 포인트")}
  </dl>`;
  const [value, unit] = human(rates(r.bytes, r.elapsed));
  return h`<dl class="metrics">
    ${metric("stack", r.kind === "pipe" ? "전달량" : "읽은 양", human(r.bytes), fmt(r.bytes) + " B")}
    ${metric("pulse", "평균 속도", r.elapsed ? [value, unit + "/s"] : ["–", ""], "경과 시간 기준")}
    ${metric("clock", "경과 시간", clock(r.elapsed), fmt(r.points.length) + "개 측정점")}
    ${metric("text", "LF 합계", r.text ? [fmt(r.text.lf), "개"] : ["–", ""], r.text ? "논리적 줄 " + fmt(r.text.records) + "개" : "빠른 모드")}
  </dl>`;
}

function timeline(r: Trace, page: number) {
  const per = 12,
    max = Math.ceil(r.points.length / per);
  return h`<section class="card raw">
    <div class="bar"><h2>${icon("table")}구간별 기록</h2>${button("get-csv", "CSV 받기", "down", "small")}</div>
    <p class="fine top-note">누적값을 연속한 두 점에서 빼서 계산합니다. 짧은 구간일수록 속도 편차가 커집니다.<span class="mobile-scroll"> 표를 좌우로 밀어 나머지 항목을 확인하세요.</span></p>
    <div class="scroll" tabindex="0" role="region" aria-label="모든 측정점">
    <table><thead><tr>${["번호", "종료 시각", "구간 크기", "LF", "평균 속도", "읽기", "쓰기", "누적 바이트"].map((v) => h`<th scope="col">${v}</th>`)}</tr></thead>
    <tbody>${r.points.slice(page * per, (page + 1) * per).map((p, i) => {
      const at = page * per + i;
      const [dt, b, lf, read, write] = minus(p, r.points[at - 1] ?? zero);
      return h`<tr><th scope="row">${at + 1}</th><td>${clock(p[0]).join(" ")}</td><td>${fmt(b)} B</td><td>${r.text ? fmt(lf) : "–"}</td><td>${speed(b, dt)}</td><td>${clock(read).join(" ")}</td><td>${clock(write).join(" ")}</td><td>${fmt(p[1])}</td></tr>`;
    })}</tbody></table></div>
    <div class="pagination">${glyph("prev-page", "이전 페이지", "prev", !page)}<span>${page + 1} / ${max}</span>${glyph("next-page", "다음 페이지", "next", page + 1 === max)}</div>
  </section>`;
}

function compare(a: Source, b: Source) {
  const first = a.reading,
    second = b.reading;
  const rows: [string, string, string, string][] = [];
  const delta = (x: bigint, y: bigint) =>
    y === x ? "같음" : y > x ? "+" + fmt(y - x) : "−" + fmt(x - y);
  rows.push([
    "전체 크기",
    fmt(first.bytes) + " B",
    fmt(second.bytes) + " B",
    delta(first.bytes, second.bytes),
  ]);
  const notes: string[] = [];
  if (first.kind !== "file" && second.kind !== "file") {
    const x = first,
      y = second;
    const kind = (t: Trace) => ports[t.input] + " → " + ports[t.output];
    const comparable =
      x.kind === y.kind &&
      x.result === "ok" &&
      y.result === "ok" &&
      x.bytes === y.bytes &&
      !!x.bytes &&
      !!x.elapsed &&
      !!y.elapsed;
    rows.push(
      ["입출력", kind(x), kind(y), "–"],
      ["버퍼", fmt(x.block) + " B", fmt(y.block) + " B", delta(BigInt(x.block), BigInt(y.block))],
      ["상태", outcomes[x.result], outcomes[y.result], "–"],
      [
        "경과 시간",
        clock(x.elapsed).join(" "),
        clock(y.elapsed).join(" "),
        comparable ? delta(x.elapsed, y.elapsed) + " ns" : "–",
      ],
      [
        "평균 속도",
        speed(x.bytes, x.elapsed),
        speed(y.bytes, y.elapsed),
        comparable ? percent(x.elapsed, y.elapsed) + " (A 대비)" : "–",
      ],
      ["읽기 비중", percent(x.reading, x.elapsed), percent(y.reading, y.elapsed), "–"],
      ["쓰기 비중", percent(x.writing, x.elapsed), percent(y.writing, y.elapsed), "–"],
    );
    if (!comparable)
      notes.push("완료한 같은 크기·같은 모드의 유효한 두 측정에만 시간 차이와 속도 비율을 표시합니다.");
    else if (x.input !== y.input || x.output !== y.output || x.block !== y.block || !!x.text !== !!y.text)
      notes.push(
        "입출력 종류, 버퍼 또는 글자 검사 조건이 다릅니다. 실측값을 비교할 때 설정 차이를 고려하세요.",
      );
    if (x.elapsed < 10000000n || y.elapsed < 10000000n)
      notes.push("10 ms 미만의 짧은 측정이 있어 속도 편차가 클 수 있습니다.");
  } else notes.push("파일 검사에는 파이프 시간이 없어 내용 통계만 대조합니다.");
  if (first.text && second.text) {
    const x = first.text,
      y = second.text;
    const fields = [
      ["LF 합계", "lf"],
      ["논리적 줄", "records"],
      ["CRLF", "crlf"],
      ["단독 CR", "cr"],
      ["최장 본문 (B)", "longest"],
      ["NUL", "nul"],
    ] as const;
    for (const [label, key] of fields)
      rows.push([label, fmt(x[key]), fmt(y[key]), delta(x[key], y[key])]);
    rows.push(["UTF-8", x.utf8, y.utf8, x.utf8 === y.utf8 ? "같음" : "다름"]);
  } else notes.push("빠른 모드에서는 글자 통계가 없습니다.");
  return h`<section class="card compare" id="comparison">
    <div class="bar"><h2 tabindex="-1" id="compare-name">${icon("compare")}기록 비교</h2><div class="actions">${button("exchange", "순서 바꾸기", "compare", "small")}${glyph("clear-second", "비교 닫기", "close")}</div></div>
    <div class="mobile-names"><span>A · ${a.label}</span><span>B · ${b.label}</span></div>
    <div tabindex="0" role="region" class="scroll" aria-label="선택한 두 기록 비교표">
    <table><thead><tr><th scope="col">항목</th><th scope="col">A · ${a.label}</th><th scope="col">B · ${b.label}</th><th scope="col">B의 변화</th></tr></thead>
    <tbody>${rows.map(([label, l, r, d]) => h`<tr><th scope="row">${label}</th><td><span class="compare-id">A · </span>${l}</td><td><span class="compare-id">B · </span>${r}</td><td><span class="compare-id">B의 변화 · </span>${d}</td></tr>`)}</tbody></table></div>
    ${notes.map((n) => tip(n))}
    <p class="fine">크기와 통계가 같아도 파일 내용이 다를 수 있습니다. 본문은 기록에 포함되지 않습니다.</p>
  </section>`;
}

export function dashboard(a: Source, b: Source | null, mode: number, page: number) {
  const r = a.reading;
  return h`${hero("흐름 분석", "UNIX 파이프의 전달량과 입출력 시간을 읽습니다.", h`${button("demo", "예제 선택", "stack")}${button("import", "기록 열기", "up", "main")}`)}
   <section class="overview">
    <div class="source">
     <div class="origin"><span class="tag">${a.demo ? "실측 예제" : r.kind === "file" ? "로컬 검사" : "내 기록"}</span>
      <h2>${a.label}</h2>
      ${r.kind !== "file" ? h`<span class="state ${r.result === "ok" ? "" : "bad"}">${icon(r.result === "ok" ? "check" : "warn")}${outcomes[r.result]}</span>` : null}</div>
     <div class="actions">${button("pair", "비교하기", "compare", "small clear")}${glyph("save", "기록 JSON 받기", "down")}${glyph("print", "인쇄", "print")}${!a.demo || b ? glyph("clear", "내 기록 비우기", "close") : null}</div>
    </div>
    ${r.kind !== "file" ? h`<div class="path"><span>${ports[r.input]} 입력</span>${icon("arrow")}<b>yeoul · ${human(r.block, 0).join(" ")}</b>${icon("arrow")}<span>${ports[r.output]}${r.output === "none" ? "" : " 출력"}</span></div>` : null}
    ${metrics(r)}
   </section>
   ${b ? compare(a, b) : null}
   ${r.kind !== "file" ? h`<div class="charts">${graph(r, mode)}${duration(r)}</div>` : null}
   <div class="card details">${textReadout(r)}
     ${
       r.kind !== "file"
         ? h`<dl class="grid-stats trace-meta">
       ${field("read 호출", fmt(r.reads))}${field("write 호출", fmt(r.writes))}${field("읽기 버퍼", fmt(r.block) + " B")}
       ${field("예상 크기", r.expected === null ? "미지정" : fmt(r.expected) + " B")}${field("측정 방식", r.kind === "inspect" ? "입력만 검사" : "전달")}
      </dl>`
         : null
     }
   </div>
   ${r.kind !== "file" ? timeline(r, page) : tip("브라우저에서 파일 내용만 검사한 결과입니다. 파이프 시간은 터미널에서 여울로 측정하세요.")}
   <div class="hintline">${icon("shield")}<span>파일 이름과 본문은 보고서에서 제외합니다. 이 탭을 닫으면 기록이 사라집니다.</span></div>`;
}
