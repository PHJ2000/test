import { type Engine } from "./engine";
import { message } from "./model";
import { lessons, frames, hex, input, literal, type Frame, type Lesson } from "./lab";
import { by, button, field, glyph, h, hero, icon, set, tip } from "./ui";

type Draft = { codec: Lesson["codec"]; source: string; size: string };
const draft = (l: Lesson): Draft => ({ codec: l.codec, source: l.source, size: String(l.size) });
export class Workshop {
  readonly drafts = lessons.map(draft);
  readonly done = new Set<number>();
  readonly answers = new Map<number, number>();
  index = 0;
  at = 0;
  bytes: Uint8Array = new Uint8Array();
  steps: Frame[] = [];
  timer = 0;
  constructor(private readonly scan: Engine) {}
  get item() {
    return this.drafts[this.index];
  }
  get lesson() {
    return lessons[this.index];
  }
  render() {
    const k = this.index;
    const custom =
      this.item.source !== this.lesson.source ||
      this.item.codec !== this.lesson.codec ||
      this.item.size !== String(this.lesson.size);
    return h`${hero("바이트 실습", "같은 데이터를 다른 크기로 읽으며 줄과 글자가 완성되는 순간을 살펴보세요.", h`<span class="counter" id="done">완료 ${this.done.size} / ${lessons.length}</span>${button("reset-lab", "전체 초기화", "redo")}`)}
      <div class="lab-grid">
        <aside class="card classes"><label for="lesson">실습 목록</label>
          <select id="lesson">${lessons.map((l, i) => h`<option value="${i}" ${k === i ? h`selected` : null}>${String(i + 1).padStart(2, "0")} · ${l.title}${this.done.has(i) ? " ✓" : ""}</option>`)}</select>
          <div class="course-buttons">${lessons.map((l, i) => h`<button id="lesson-${i}" aria-pressed="${k === i}"><span>${String(i + 1).padStart(2, "0")}</span>${l.title}${this.done.has(i) ? h`<span class="completed" aria-label="완료">${icon("check")}</span>` : null}</button>`)}</div>
        </aside>
        <div class="course">
         <section class="card">
          <div class="bar"><h2 tabindex="-1" id="lab-title"><span class="rank">${String(k + 1).padStart(2, "0")}</span> ${this.lesson.title}</h2>
            ${button("restore", "원래 예제", "redo", "small")}</div>
          <div class="source-fields">
            <label>입력 형식<select id="codec"><option value="utf8">UTF-8 텍스트</option><option value="hex">16진수 바이트</option></select></label>
            <label>한 번에 읽을 바이트<input type="number" id="chunk" min="1" max="64" step="1" value="${this.item.size}"></label>
          </div>
          <label for="lab-in" id="lab-in-label">실습 입력</label>
          <textarea id="lab-in" spellcheck="false" maxlength="1024" rows="2"></textarea>
          <p class="fine" id="input-help"></p>
          <div id="stage"></div>
          <p class="fine">실습은 조각 크기를 고정한 모형입니다. 실제 read는 요청한 바이트보다 적게 돌려줄 수 있습니다.</p>
         </section>
         <section class="card quiz">
          <h2>${icon("help")}예제 확인</h2>
          <p class="fine" id="quiz-rule">${custom ? "원래 예제를 기준으로 답하세요." : "위 예제를 기준으로 답하세요."}</p>
          <p class="question">${this.lesson.question}</p>
          <div class="choices">${this.lesson.options.map((v, i) => h`<button id="guess-${i}" aria-pressed="${this.answers.get(k) === i}"><span>${i + 1}</span>${v}</button>`)}</div>
          <div aria-live="polite" id="explanation">${this.feedback()}</div>
          <div class="bar footer-actions">
           ${glyph("before", "앞 실습", "prev", k === 0)}
           ${k === lessons.length - 1 ? button("missing", this.done.size === lessons.length ? "처음부터 보기" : "남은 실습 보기", "redo", "main") : button("after", "다음 실습", "arrow", "main")}
          </div>
         </section>
        </div>
      </div>`;
  }
  feedback() {
    const choice = this.answers.get(this.index);
    if (choice === undefined) return h``;
    const ok = choice === this.lesson.answer;
    return tip(
      ok
        ? "맞습니다. " + this.lesson.why
        : "다시 확인해 보세요. 원래 예제에서 마지막 조각까지 이동해 숫자를 대조해 보세요.",
      ok ? "" : "warn",
    );
  }
  stop() {
    if (this.timer) window.clearInterval(this.timer);
    this.timer = 0;
  }
  bind() {
    const codec = by<HTMLSelectElement>("codec"),
      field = by<HTMLTextAreaElement>("lab-in");
    const size = by<HTMLInputElement>("chunk");
    codec.value = this.item.codec;
    field.value = this.item.source;
    by<HTMLSelectElement>("lesson").onchange = (e) =>
      this.select(Number((e.target as HTMLSelectElement).value));
    codec.onchange = () => {
      this.item.codec = codec.value === "hex" ? "hex" : "utf8";
      this.rebuild();
    };
    field.oninput = () => {
      this.item.source = field.value;
      this.rebuild();
    };
    size.oninput = () => {
      this.item.size = size.value;
      this.rebuild();
    };
    this.rebuild();
  }
  select(i: number, focus = "lab-title") {
    this.stop();
    this.index = i;
    set("content", this.render());
    this.bind();
    by(focus).focus();
  }
  action(id: string) {
    if (id.startsWith("lesson-")) this.select(Number(id.slice(7)));
    if (id.startsWith("guess-")) {
      const n = Number(id.slice(6));
      this.answers.set(this.index, n);
      if (n === this.lesson.answer) {
        this.done.add(this.index);
        const lesson = by("lesson-" + this.index);
        if (!lesson.querySelector(".completed"))
          lesson.insertAdjacentHTML(
            "beforeend",
            h`<span class="completed" aria-label="완료">${icon("check")}</span>`.value,
          );
        const option = by<HTMLSelectElement>("lesson").options[this.index];
        if (!option.textContent.endsWith(" ✓")) option.textContent += " ✓";
      }
      by("done").textContent = "완료 " + this.done.size + " / " + lessons.length;
      if (this.done.size === lessons.length && by("missing"))
        by("missing").querySelector("span")!.textContent = "처음부터 보기";
      this.lesson.options.forEach((_, i) =>
        by("guess-" + i).setAttribute("aria-pressed", String(i === n)),
      );
      set("explanation", this.feedback());
    }
    if (id === "before") this.select(this.index - 1);
    if (id === "after") this.select(this.index + 1);
    if (id === "missing")
      this.select(
        Math.max(
          0,
          lessons.findIndex((_, i) => !this.done.has(i)),
        ),
      );
    if (id === "restore") {
      this.drafts[this.index] = draft(this.lesson);
      this.select(this.index, "restore");
    }
    if (id === "reset-lab" && window.confirm("현재 탭에 입력한 실습과 진도를 모두 지울까요?")) {
      this.done.clear();
      this.answers.clear();
      lessons.forEach((l, i) => (this.drafts[i] = draft(l)));
      this.select(0);
    }
    if (id === "walk") {
      if (this.timer) {
        this.stop();
        this.show(this.at);
      } else {
        if (this.at === this.steps.length - 1) this.at = 0;
        this.timer = window.setInterval(() => this.show(this.at + 1), 550);
        this.show(this.at);
      }
    }
    if (["back", "forward", "last", "first"].includes(id)) {
      this.stop();
      this.show(
        id === "back"
          ? this.at - 1
          : id === "forward"
            ? this.at + 1
            : id === "last"
              ? this.steps.length - 1
              : 0,
      );
    }
  }
  rebuild() {
    this.stop();
    this.scan.reset();
    this.bytes = new Uint8Array();
    this.steps = [];
    const hint =
      this.item.codec === "utf8"
        ? "줄바꿈은 LF로 처리합니다. CRLF는 16진수에서 0D 0A로 넣으세요."
        : "예시 41 0D 0A · 두 자리씩 공백으로 나누세요.";
    by("input-help").textContent = hint + " 최대 256바이트까지 입력합니다.";
    by("quiz-rule").textContent = "입력을 바꿨다면 원래 예제 기준으로 답하세요.";
    try {
      this.bytes = input(this.item.codec, this.item.source);
      this.steps = frames(this.scan, this.bytes, Number(this.item.size));
    } catch (e) {
      set("stage", tip(message(e), "warn"));
      return;
    }
    const last = this.steps.length - 1;
    set(
      "stage",
      h`<div class="cells" id="cells" tabindex="0" role="region" aria-label="바이트 위치와 16진수 값">
      ${this.bytes.length ? Array.from(this.bytes, (b, i) => h`<div class="cell" title="위치 ${i} · ${b}"><small>${i}</small><b>${hex(b)}</b><span>${literal(b)}</span></div>`) : h`<span class="fine">입력 0 B</span>`}</div>
     <div class="transport">
       ${glyph("first", "처음", "redo")}${glyph("back", "이전 조각", "prev")}
       ${glyph("walk", "재생", "play", !last)}${glyph("forward", "다음 조각", "next")}
       ${button("last", "끝으로", "arrow", "small")}
       <input type="range" id="step" aria-label="읽은 조각 수" min="0" max="${last}" value="0" ${last ? null : h`disabled`}>
     </div>
     <div id="results" aria-live="polite"></div>`,
    );
    const slider = by<HTMLInputElement>("step");
    slider.oninput = () => {
      this.stop();
      this.show(slider.valueAsNumber);
    };
    this.show(Math.min(1, last));
  }
  show(index: number) {
    const last = this.steps.length - 1;
    this.at = Math.max(0, Math.min(last, index));
    const done = this.at === last;
    if (done) this.stop();
    const { start, end, data, pending } = this.steps[this.at];
    const all = by("cells");
    for (const [i, c] of Array.from(all.children).entries())
      c.className = !this.bytes.length ? "fine" : i < start ? "cell read" : i < end ? "cell now" : "cell";
    const active = all.children[Math.max(0, end - 1)] as HTMLElement;
    if (active) {
      const box = active.getBoundingClientRect(),
        outer = all.getBoundingClientRect();
      if (box.bottom > outer.bottom || box.top < outer.top) all.scrollTop += box.top - outer.top - 24;
    }
    by<HTMLInputElement>("step").value = String(this.at);
    for (const id of ["forward", "last"]) by<HTMLButtonElement>(id).disabled = done;
    for (const id of ["first", "back"]) by<HTMLButtonElement>(id).disabled = !this.at;
    const label = this.timer ? "일시 정지" : "재생";
    by("walk").title = label;
    by("walk").setAttribute("aria-label", label);
    set("walk", icon(this.timer ? "pause" : "play"));
    const t = data.text;
    const info =
      t.utf8 === "invalid"
        ? "잘못된 형식"
        : t.utf8 === "ok"
          ? done
            ? "유효한 UTF-8"
            : "현재까지 유효"
          : done
            ? "미완성 UTF-8"
            : pending + " B 더 필요";
    set(
      "results",
      h`<dl class="step-stats">${field("읽은 조각", this.at + " / " + last)}${field("누적량", end + " / " + this.bytes.length + " B")}
      ${field("LF · CRLF", t.lf + " · " + t.crlf)}${field(done ? "논리적 줄" : "현재까지의 줄", String(t.records))}
      ${field("코드 포인트", t.scalars === null ? "–" : String(t.scalars))}${field("문자 상태", info)}</dl>
      ${t.error !== null && (done || t.utf8 === "invalid") ? tip("오류가 시작된 바이트 위치는 " + t.error + "입니다.", "warn") : null}`,
    );
  }
}
