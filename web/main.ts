import producer from "../examples/producer.json";
import consumer from "../examples/consumer.json";
import { type Reading, encode, expect, parse, message, byteLimit, reportLimit } from "./model";
import { by, icon, h, set, button, glyph, save, hero, tip, type Icon, type Block } from "./ui";
import { dashboard, type Source, sample } from "./readout";
import { engine } from "./engine";
import { Workshop } from "./workshop";
import { Commands, defaults, sampleData } from "./commands";
import { startGraph } from "./graph";
import { csv, human, fmt } from "./analysis";

const examples = [
  sample("입력 간격 조절", parse(JSON.stringify(producer)), true),
  sample("출력 간격 조절", parse(JSON.stringify(consumer)), true),
];
const nav: [Icon, string][] = [
  ["graph", "흐름 분석"],
  ["inspect", "파일 검사"],
  ["blocks", "바이트 실습"],
  ["terminal", "명령 만들기"],
];
const command = new Commands();
let lab: Workshop | undefined;
let tab = 0,
  mode = 0,
  page = 0,
  segment = -1;
let a: Source = examples[0],
  b: Source | null = null;
let count = 0,
  compare = false;
let worker: Worker | undefined;
let workerUrl: string | undefined;
let ticket = 0;

function say(text: string) {
  by("message").textContent = text;
  by("message").classList.add("show");
  const n = ++ticket;
  setTimeout(() => {
    if (n === ticket) by("message").classList.remove("show");
  }, 4500);
}
function theme(light: boolean) {
  document.documentElement.dataset.theme = light ? "light" : "dark";
  set("appearance", glyph("theme", light ? "어둡게 보기" : "밝게 보기", light ? "dark" : "light"));
}
function shell() {
  set(
    "app",
    h`<a class="skip" href="#heading">본문 바로가기</a>
  <header><div class="wrap top">
    <div class="brand">
    <svg width="39" height="39" viewBox="0 0 40 40" fill="none" aria-hidden="true">
     <path d="M3 13C10 13 11 6 19 6S28 14 37 12" stroke="currentColor" stroke-width="4.5" stroke-linecap="round"/>
     <path d="M3 22C10 22 11 15 19 15S28 23 37 21" stroke="currentColor" stroke-width="4.5" stroke-linecap="round" opacity=".77"/>
     <path d="M3 31C10 31 11 24 19 24S28 32 37 30" stroke="currentColor" stroke-width="4.5" stroke-linecap="round" opacity=".48"/>
    </svg>
    <strong>여울</strong><span>YEOUL</span></div>
    <nav aria-label="주 메뉴">${nav.map(([key, title], i) => h`<button id="tab-${i}">${icon(key)}${title}</button>`)}</nav>
    <div class="corner"><span class="offline"><i></i>오프라인</span><div id="appearance"></div>${glyph("guide", "사용 안내", "help")}</div>
  </div></header>
  <main id="content" class="wrap"></main>
  <footer class="wrap"><span>여울 1.0 · UNIX 파이프 도구</span><button id="about">측정 기준과 고지</button></footer>
  <input hidden type="file" accept=".json,application/json" id="report-file">
  <input hidden type="file" id="local">
  <dialog aria-labelledby="popup-title" id="popup"></dialog>
  <div id="message" role="status" aria-live="polite"></div>`,
  );
  theme(false);
}
const modal = () => by<HTMLDialogElement>("popup");
function show(title: string, body: Block) {
  set(
    "popup",
    h`<div class="bar"><h2 id="popup-title">${title}</h2>${glyph("close", "닫기", "close")}</div><div class="dialog-body">${body}</div>`,
  );
  modal().showModal();
}
function pick(second: boolean) {
  show(
    second ? "비교할 기록 선택" : "실측 예제",
    h`<p>원본 hello.c의 한 줄을 229,376번 흘려보내며 서로 다른 쪽에 짧은 대기 시간을 뒀습니다. 이 값은 예제 환경의 측정치입니다.</p>
   <div class="picks">
    ${second ? h`<button id="other">${icon("up")}<span><b>기록 파일 열기</b><small>다른 여울 JSON을 선택하세요.</small></span>${icon("next")}</button>` : null}
    ${examples.map((s, i) => h`<button id="${second ? "second" : "demo"}-${i}">${icon("pulse")}<span><b>${s.label}</b><small>${i ? "받는 쪽에서 간격을 뒀습니다." : "보내는 쪽에서 간격을 뒀습니다."}</small></span>${icon("next")}</button>`)}
   </div>
   ${second ? null : button("pair-demos", "두 예제 비교", "compare", "main")}`,
  );
}
function info() {
  show(
    "측정 기준과 고지",
    h`<p>여울 1.0 · C17과 WebAssembly로 같은 바이트 기준을 사용합니다.</p>
   <h3>처리량과 시간</h3>
   <p>CLI는 단조 시계로 전송 루프를 잽니다. 전달량은 write가 받아들인 바이트 수이며 입력 전용 모드에서는 read가 읽은 양입니다. 디스크에 영구 저장됐는지, 다음 프로그램이 모두 처리했는지는 알 수 없습니다.</p>
   <p>읽기·쓰기에는 해당 호출과 비차단 입출력 대기가 포함됩니다. 나머지는 글자 집계, 기록 관리, 진행 표시 등의 시간입니다. 프로그램 시작과 보고서 작성 시간은 제외합니다.</p>
   <h3>측정 간격</h3>
   <p>입출력 묶음이 끝날 때 약 2 ms 이상 지나면 누적값을 남깁니다. 기록 길이에 맞춰 간격을 늘리며 최대 384점까지 보관합니다. 대기가 길면 한 구간이 길어집니다. 차트는 인접한 점을 묶고 CSV에는 원래 구간을 나노초로 기록합니다.</p>
   <h3>내용과 보관</h3>
   <p>유니코드 코드 포인트 수는 결합 문자나 이모지가 보이는 글자 수와 다를 수 있습니다. 이 도구는 인코딩을 자동 변환하지 않습니다.</p>
   <p>파일은 이 브라우저에서만 처리합니다. 기록에는 파일명과 본문이 없지만 크기·시간·줄 수 등의 통계가 평문으로 들어갑니다. 공유할 범위를 확인하세요.</p>
   <details><summary>글꼴 라이선스</summary><pre>${__LICENSE__}</pre></details>`,
  );
}
function help() {
  show(
    "여울 사용 안내",
    h`<ul class="steps">
    <li><h3>흐름 분석</h3><p>예제로 시작하거나 여울 CLI가 만든 JSON을 여세요. 그래프를 누르거나 아래 슬라이더를 방향키로 움직이면 구간별 수치를 볼 수 있습니다.</p></li>
    <li><h3>파일 검사</h3><p>로컬 파일을 조각으로 읽고 줄바꿈, 유니코드와 크기를 확인합니다. 검사 도중 다른 화면으로 가면 중단됩니다.</p></li>
    <li><h3>바이트 실습</h3><p>실습 10개와 자유 입력으로 파이프의 바이트 경계를 익힙니다. 탭을 닫으면 입력과 진도가 지워집니다.</p></li>
    <li><h3>명령 만들기</h3><p>실행할 명령을 만들고 복사하세요. 터미널에서 요청한 다음 파일로 받은 결과를 다시 열 수 있습니다.</p></li></ul>
   ${button("quick", "명령 만들기", "terminal", "main")}`,
  );
}

function filePage() {
  return h`${hero("파일 검사", "원본을 바꾸지 않고 바이트 수와 줄 끝, UTF-8 상태를 확인합니다.")}
  <div class="guide-grid local-grid"><section id="drop" class="card drop">
  <div id="drop-body">
    <div class="drop-icon">${icon("inspect")}</div>
    <h2>여기에 파일 하나를 놓으세요</h2>
    <p>텍스트와 바이너리 · 최대 16 GiB</p>
    ${button("choose", "파일 선택", "up", "main")}
  </div>
  <div id="read-status" role="status" aria-live="polite"></div>
  </section>
  <div class="card checklist"><h2>${icon("shield")}내 기기에서만 처리</h2>
   <ol class="steps"><li><h3>1 MiB씩 읽기</h3><p>파일을 작은 조각으로 읽고 별도 작업 스레드에서 계산합니다. 언제든 중단할 수 있습니다.</p></li>
   <li><h3>내용 통계 열기</h3><p>파일 이름과 원문은 기록에 담지 않습니다. 이전 파일과 비교하려면 먼저 결과를 JSON으로 저장하세요.</p></li>
   <li><h3>파이프 측정은 터미널에서</h3><p>파일 검사에는 운영체제의 read와 write 시간이 포함되지 않습니다.</p></li></ol>
   ${button("to-cmd", "명령 만들기", "terminal")}
  </div></div>`;
}
function stop() {
  if (worker) worker.terminate();
  worker = undefined;
  if (workerUrl) URL.revokeObjectURL(workerUrl);
  workerUrl = undefined;
}
function render(focus?: string) {
  nav.forEach((_, i) => {
    const el = by("tab-" + i);
    if (i === tab) el.setAttribute("aria-current", "page");
    else el.removeAttribute("aria-current");
  });
  document.title = "여울 · " + nav[tab][1];
  if (tab === 0) {
    set("content", dashboard(a, b, mode, page));
    if (a.reading.kind !== "file") startGraph(a.reading, mode, segment, (value) => (segment = value));
  } else if (tab === 1) {
    set("content", filePage());
    const drop = by("drop");
    drop.ondragover = (e) => {
      e.preventDefault();
      drop.classList.add("over");
    };
    drop.ondragleave = () => drop.classList.remove("over");
    drop.ondrop = (e) => {
      e.preventDefault();
      drop.classList.remove("over");
      if (worker) return;
      const files = e.dataTransfer?.files;
      if (files?.length === 1) inspect(files[0]);
      else say("파일을 하나씩 선택하세요.");
    };
  } else if (tab === 2) {
    if (lab) {
      set("content", lab.render());
      lab.bind();
    } else {
      set("content", h`${hero("바이트 실습", "실습을 준비하고 있습니다.")}<div id="wait"></div>`);
      engine()
        .then((scan) => {
          lab ??= new Workshop(scan);
          if (tab === 2) render();
        })
        .catch((e) => {
          if (tab === 2) set("wait", tip(message(e), "warn"));
        });
    }
  } else {
    set("content", command.render());
    command.bind();
  }
  if (focus) by(focus)?.focus({ preventScroll: true });
}
function go(to: number) {
  by("message").classList.remove("show");
  stop();
  lab?.stop();
  tab = to;
  render("heading");
  window.scrollTo({ top: 0 });
}
function reset() {
  segment = -1;
  page = 0;
  mode = 0;
}
function present(first: Source, second: Source | null = null) {
  a = first;
  b = second;
  reset();
  go(0);
  if (b) {
    by("compare-name").focus();
    by("comparison").scrollIntoView({ block: "start" });
  }
}
function openFile(second: boolean) {
  compare = second;
  by<HTMLInputElement>("report-file").click();
}
function next(r: Reading) {
  return sample((r.kind === "file" ? "파일 검사 " : "측정 기록 ") + ++count, r);
}
async function read(file: File, second: boolean) {
  try {
    expect(
      file.size <= reportLimit,
      "여울 기록은 80 KiB까지입니다. 데이터는 파일 검사 메뉴에서 열어 주세요.",
    );
    const source = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
    const reading = next(parse(source));
    if (second) present(a, reading);
    else present(reading);
  } catch (e) {
    say(message(e));
  }
}
function inspect(file: File) {
  stop();
  if (file.size > byteLimit) {
    set("read-status", tip("16 GiB 이하의 파일을 선택하세요.", "warn"));
    return;
  }
  set(
    "drop-body",
    h`<h2 tabindex="-1" id="running">파일 읽는 중</h2>
    <progress id="progress" value="0" aria-label="읽은 바이트" max="${file.size || 1}"></progress>
    <p id="percent">0 B / ${human(file.size).join(" ")}</p>${button("cancel", "검사 중단", "close")}`,
  );
  by("cancel").focus();
  const url = URL.createObjectURL(new Blob([__WORKER__], { type: "text/javascript" }));
  const fail = (why: string) => {
    stop();
    render("choose");
    set("read-status", tip(why, "warn"));
  };
  try {
    workerUrl = url;
    const instance = new Worker(url);
    worker = instance;
    instance.onerror = (e) => {
      e.preventDefault();
      if (instance === worker) fail("검사 환경이 차단됐습니다. 다른 브라우저나 CLI를 사용하세요.");
    };
    const nextPiece = async (pos: number) => {
      try {
        const end = Math.min(pos + 1024 * 1024, file.size);
        const piece = await file.slice(pos, end).arrayBuffer();
        if (instance !== worker) return;
        expect(piece.byteLength === end - pos, "파일 크기가 달라졌습니다. 다시 선택하세요.");
        instance.postMessage({ piece, last: end === file.size }, [piece]);
      } catch (error) {
        if (instance === worker) fail(message(error));
      }
    };
    let last = 0;
    instance.onmessage = (e) => {
      if (instance !== worker) return;
      if (e.data.error) fail(e.data.error);
      else if (e.data.result) {
        try {
          const result = parse(e.data.result);
          expect(result.bytes === BigInt(file.size));
          stop();
          present(next(result));
          say(fmt(file.size) + "바이트를 검사했습니다.");
        } catch (error) {
          fail(message(error));
        }
      } else {
        if (performance.now() - last >= 120) {
          by<HTMLProgressElement>("progress").value = e.data.read;
          by("percent").textContent = human(e.data.read).join(" ") + " / " + human(file.size).join(" ");
          last = performance.now();
        }
        void nextPiece(e.data.read);
      }
    };
    void nextPiece(0);
  } catch {
    fail("파일을 처리할 수 없습니다. CLI에서 검사하세요.");
  }
}
function act(id: string) {
  if (id.startsWith("tab-")) {
    go(Number(id.slice(4)));
    return;
  }
  if (id.startsWith("plot-")) {
    mode = Number(id.slice(5));
    render(id);
    return;
  }
  if (id.startsWith("demo-")) {
    modal().close();
    present(examples[Number(id.slice(5))]);
    return;
  }
  if (id.startsWith("second-")) {
    modal().close();
    present(a, examples[Number(id.slice(7))]);
    return;
  }
  switch (id) {
    case "theme":
      theme(document.documentElement.dataset.theme !== "light");
      by("theme").focus();
      break;
    case "guide":
      help();
      break;
    case "about":
    case "explain":
      info();
      break;
    case "demo":
      pick(false);
      break;
    case "pair":
      pick(true);
      break;
    case "close":
      modal().close();
      break;
    case "pair-demos":
      modal().close();
      present(examples[0], examples[1]);
      break;
    case "other":
      modal().close();
      openFile(true);
      break;
    case "open-result":
    case "import":
      openFile(false);
      break;
    case "clear":
      present(examples[0]);
      say("내 기록을 비웠습니다.");
      break;
    case "exchange":
      if (b) present(b, a);
      break;
    case "clear-second":
      b = null;
      render("pair");
      by("heading").scrollIntoView({ block: "start" });
      break;
    case "save":
      save("yeoul-record.json", encode(a.reading), "application/json");
      break;
    case "print":
      window.print();
      break;
    case "get-csv":
      if (a.reading.kind !== "file") save("yeoul-points.csv", csv(a.reading), "text/csv;charset=utf-8");
      break;
    case "prev-page":
    case "next-page":
      if (a.reading.kind !== "file") {
        const max = Math.ceil(a.reading.points.length / 12) - 1;
        page = Math.min(max, Math.max(0, page + (id === "prev-page" ? -1 : 1)));
        render(page === 0 ? "next-page" : page === max ? "prev-page" : id);
        by("get-csv").scrollIntoView({ block: "nearest" });
      }
      break;
    case "choose":
      by("local").click();
      break;
    case "cancel":
      stop();
      render("choose");
      say("파일 검사를 중단했습니다.");
      break;
    case "quick":
      modal().close();
      go(3);
      break;
    case "to-cmd":
      go(3);
      break;
    case "sample":
      save("sample.txt", sampleData(), "text/plain");
      break;
    case "reset-cmd":
      command.data = { ...defaults };
      render("reset-cmd");
      break;
    case "copy":
      if (!command.line) break;
      void (async () => {
        try {
          await navigator.clipboard.writeText(command.line);
          say("명령을 복사했습니다.");
        } catch {
          const node = by("line");
          if (node) {
            const range = document.createRange();
            range.selectNodeContents(node);
            const selection = window.getSelection();
            selection?.removeAllRanges();
            selection?.addRange(range);
            say("명령을 선택했습니다. Ctrl 또는 ⌘와 C로 복사하세요.");
          }
        }
      })();
      break;
    default:
      if (tab === 2) lab?.action(id);
  }
}
shell();
render();
document.addEventListener("click", (e) => {
  const el = e.target instanceof Element ? e.target.closest("button") : null;
  if (el?.id && !el.disabled) act(el.id);
});
for (const key of ["report-file", "local"]) {
  const el = by<HTMLInputElement>(key);
  el.onchange = () => {
    const file = el.files?.[0];
    el.value = "";
    if (!file) return;
    if (key === "local") inspect(file);
    else void read(file, compare);
  };
}
for (const event of ["dragover", "drop"]) window.addEventListener(event, (e) => e.preventDefault());
window.addEventListener("pagehide", () => {
  stop();
  lab?.stop();
});
window.addEventListener("pageshow", (e) => {
  if (e.persisted) render();
});
