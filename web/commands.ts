import { by, h, button, tip, hero, icon, set } from "./ui";
import { decimal, expect, message } from "./model";

export type Form = {
  from: number;
  block: string;
  name: string;
  expected: string;
  inspect: boolean;
  fast: boolean;
  progress: boolean;
};
export const defaults: Form = {
  from: 0,
  block: "65536",
  name: "first.json",
  expected: "40",
  inspect: false,
  fast: false,
  progress: false,
};
export function command(f: Form) {
  expect(
    /^[a-zA-Z0-9_][a-zA-Z0-9_-]{0,47}\.json$/.test(f.name),
    "새 이름을 영문, 숫자, 밑줄, 붙임표로 작성하고 .json으로 끝내세요.",
  );
  const size = decimal(f.block);
  expect(size > 0n && size <= 1048576n, "읽기 버퍼 크기는 1부터 1,048,576바이트까지입니다.");
  const cmd = ["./yeoul", f.progress ? "--progress" : "--stats", "--report", f.name];
  if (f.inspect) cmd.push("--inspect");
  if (size !== 65536n) cmd.push("--block", String(size));
  if (f.fast) cmd.push("--fast");
  if (f.expected) cmd.push("--expect", String(decimal(f.expected)));
  const input = f.from === 0 ? "./hello | " : f.from === 1 ? "" : "printf 'a\\nb' | ";
  return input + cmd.join(" ") + (f.from === 1 ? " < sample.txt" : "") + (f.inspect ? "" : " | wc -c");
}

export class Commands {
  data = { ...defaults };
  line = "";
  render() {
    const f = this.data;
    return h`${hero("명령 만들기", "프로젝트 폴더에서 실행할 UNIX 명령을 조립하세요. 브라우저가 직접 실행하지 않습니다.")}
     <div class="guide-grid">
      <section class="card builder">
       <div class="bar"><h2>${icon("terminal")}파이프 구성</h2>${button("reset-cmd", "초기화", "redo", "small")}</div>
       <label>입력 예제<select id="from"><option>hello.c 출력 · 40 B</option><option>sample.txt · 1 MiB</option><option>마지막 LF가 없는 두 줄 · 3 B</option></select></label>
       <label>기록 파일 이름<input id="filename" spellcheck="false" maxlength="53" value="${f.name}"></label>
       <div class="source-fields">
        <label>버퍼 크기 (B)<input id="block" inputmode="numeric" maxlength="7" value="${f.block}"></label>
        <label>예상 크기 (B)<input id="expect" placeholder="선택" inputmode="numeric" maxlength="20" value="${f.expected}"></label>
       </div>
       <div class="toggles">
       <label><input type="checkbox" id="inspect" ${f.inspect ? h`checked` : null}>입력만 검사하기 <code>--inspect</code></label>
       <label><input type="checkbox" id="fast" ${f.fast ? h`checked` : null}>글자 검사 생략 <code>--fast</code></label>
       <label><input type="checkbox" id="progress" ${f.progress ? h`checked` : null}>진행 상황 출력 <code>--progress</code></label>
       </div><div id="command" aria-live="polite"></div>
      </section>
      <section class="card manual"><h2>${icon("file")}처음 실행하는 순서</h2>
       <ol class="steps">
        <li><h3>환경 준비</h3><p>소스 폴더에서 <code>make</code>로 두 실행 파일을 만드세요. Linux x86-64 실행판은 압축을 풀면 준비됩니다.</p></li>
        <li><h3>새 이름으로 측정</h3><p>위 명령을 터미널에 붙여넣고 결과를 확인합니다. 같은 이름의 기록이 있으면 새 이름을 고르세요.</p>
         ${button("sample", "sample.txt 받기", "down", "small")}</li>
        <li><h3>결과 열기</h3><p>이 페이지의 흐름 분석에서 기록 JSON을 열고 예제와 비교할 수 있습니다.</p>
         ${button("open-result", "기록 열기", "up", "small")}</li>
       </ol>
       <details><summary>원본 hello.c</summary><pre>${__HELLO__}</pre></details>
      </section>
     </div>
     <section class="card note"><h2>종료 코드 읽기</h2><p>0 완료 · 1 입출력 실패 · 2 사용법 또는 채널 문제 · 3 크기 불일치 · 4 기록 저장 실패 · 141 다음 명령이 닫힘</p>
     <p>Bash에서 명령 직후 <code>echo "\${PIPESTATUS[@]}"</code>로 각 단계의 종료 코드를 확인하세요. 마지막 명령이 성공해도 앞 단계에 문제가 있을 수 있습니다.</p>
     <p>보고서는 로컬의 신뢰할 수 있는 폴더에 만드세요. 입력과 출력에 같은 파일을 지정하지 마세요. 표준 오류와 표준 출력도 구분하세요.</p></section>`;
  }
  bind() {
    const from = by<HTMLSelectElement>("from");
    from.selectedIndex = this.data.from;
    from.onchange = () => {
      this.data.from = from.selectedIndex;
      this.data.expected = ["40", "1048576", "3"][this.data.from];
      by<HTMLInputElement>("expect").value = this.data.expected;
      this.update();
    };
    const ids = { filename: "name", block: "block", expect: "expected" } as const;
    for (const key of Object.keys(ids) as (keyof typeof ids)[]) {
      const box = by<HTMLInputElement>(key);
      box.oninput = () => {
        this.data[ids[key]] = box.value;
        this.update();
      };
    }
    for (const key of ["inspect", "progress", "fast"] as const) {
      const box = by<HTMLInputElement>(key);
      box.onchange = () => {
        this.data[key] = box.checked;
        this.update();
      };
    }
    this.update();
  }
  update() {
    this.line = "";
    try {
      this.line = command(this.data);
    } catch (e) {
      set("command", tip(message(e), "warn"));
      return;
    }
    set(
      "command",
      h`<div class="code">
      <div class="bar"><span>UNIX SHELL</span>${button("copy", "복사", "copy", "small")}</div>
      <pre tabindex="0" id="line">${this.line}</pre></div>
      <p class="fine">${this.data.inspect ? "표준 출력으로 본문을 보내지 않습니다." : "wc -c가 실제로 받은 바이트 수를 출력합니다."} 크기 검사는 전달이 끝난 뒤에 수행합니다.</p>`,
    );
  }
}
export const sampleData = () =>
  "Hello, Introduction to UNIX Programming\n".repeat(26214) + "0123456789abcde\n";
