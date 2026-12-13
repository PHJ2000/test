import { minus, zero, type Point, type Trace, type Reading } from "./model";
export type Section = { end: Point; delta: Point; first: number; last: number };
/** Coarsen only at real checkpoints. Do not interpolate busy and idle time. */
export function intervals(t: Trace, limit: number): Section[] {
  const sections: Section[] = [];
  const target = t.elapsed / BigInt(Math.max(1, limit));
  let first = 0,
    start = zero;
  for (let i = 0; i < t.points.length; ++i) {
    const end = t.points[i],
      delta = minus(end, start);
    if (i + 1 !== t.points.length && delta[0] < target) continue;
    if (i + 1 === t.points.length && sections.length && delta[0] * 2n < target) {
      first = sections.pop()!.first;
      start = sections.at(-1)?.end ?? zero;
    }
    sections.push({ end, delta: minus(end, start), first, last: i });
    start = end;
    first = i + 1;
  }
  return sections;
}

export const fmt = (v: bigint | number) => v.toLocaleString("en-US");
export const pretty = (v: number, places = 2) =>
  v.toLocaleString("en-US", { maximumFractionDigits: places, minimumFractionDigits: places });
export const ratio = (n: bigint, d: bigint) => (d ? Number(n) / Number(d) : 0);
export const percent = (n: bigint, d: bigint) => (d ? pretty(ratio(n, d) * 100, 1) + "%" : "–");
export const rates = (bytes: bigint, nanos: bigint) => ratio(bytes, nanos) * 1e9;
export function human(n: number | bigint, places = 2): [string, string] {
  const labels = ["B", "KiB", "MiB", "GiB", "TiB", "PiB", "EiB", "ZiB", "YiB"];
  let v = Number(n),
    i = 0;
  while (v >= 1024 && i < labels.length - 1) {
    v /= 1024;
    ++i;
  }
  return [
    i === 0 && Number.isInteger(v) ? fmt(v) : v > 0 && v < 0.01 ? "<0.01" : pretty(v, places),
    labels[i],
  ];
}
export const speed = (bytes: bigint, nanos: bigint) =>
  nanos ? human(rates(bytes, nanos)).join(" ") + "/s" : "–";
export function clock(n: bigint): [string, string] {
  if (n < 1000n) return [fmt(n), "ns"];
  if (n < 1000000n) return [pretty(Number(n) / 1e3), "µs"];
  if (n < 1000000000n) return [pretty(Number(n) / 1e6), "ms"];
  return [pretty(Number(n) / 1e9, 3), "s"];
}
export function csv(t: Trace) {
  let prev = zero;
  const result = ["segment,start_ns,end_ns,bytes,lf,read_ns,write_ns,other_ns,total_bytes,total_lf"];
  for (const [i, p] of t.points.entries()) {
    const [elapsed, bytes, lf, read, write] = minus(p, prev);
    result.push(
      [
        i + 1,
        prev[0],
        p[0],
        bytes,
        t.text ? lf : "",
        read,
        write,
        elapsed - read - write,
        p[1],
        t.text ? p[2] : "",
      ].join(","),
    );
    prev = p;
  }
  return "\ufeff" + result.join("\r\n") + "\r\n";
}

export function observation(t: Trace) {
  if (t.result === "closed")
    return "다음 명령이 파이프를 닫았습니다. 기록된 용량은 표준 출력이 받아들인 부분까지입니다.";
  if (t.result === "input_error") return "입력을 읽지 못해 중단했습니다. 원본과 읽기 권한을 확인하세요.";
  if (t.result === "output_error")
    return "출력 도중 오류가 났습니다. 남은 공간과 대상 파일을 확인하세요. 이번 전달량에는 저장되지 못한 값이 포함될 수 있습니다.";
  if (t.result === "mismatch")
    return "예상 크기와 실제 크기가 다릅니다. 원본의 바이트 수와 줄 끝 문자를 확인하세요.";
  if (!t.elapsed) return "측정 시간이 시계의 최소 단위보다 짧습니다. 더 긴 구간에서 다시 측정해 보세요.";
  if (!t.bytes)
    return "읽은 데이터가 없습니다. 입력을 보내는 명령이 끝나기 전에 내용을 출력했는지 확인하세요.";
  if (t.elapsed < 10000000n)
    return "10 ms 미만의 짧은 기록입니다. 속도를 비교하려면 같은 조건으로 더 많은 데이터를 흘려보세요.";
  if (t.reading * 2n > t.elapsed)
    return "읽기 구간이 가장 깁니다. 입력을 만드는 쪽의 속도와 간격을 살펴보세요.";
  if (t.writing * 2n > t.elapsed)
    return "쓰기 구간이 가장 깁니다. 받는 명령의 처리 속도와 저장 장치를 살펴보세요.";
  if ((t.reading + t.writing) * 2n < t.elapsed)
    return "입출력 외의 시간이 가장 깁니다. --fast 옵션으로 글자 검사를 생략한 결과와 비교해 보세요.";
  return "입출력 시간이 여러 구간에 나뉩니다. 긴 구간을 선택해 읽기와 쓰기의 차이를 확인하세요.";
}
export function alerts(r: Reading) {
  const t = r.text;
  if (!t) return ["빠른 모드로 측정해 텍스트 정보가 없습니다."];
  const tips: string[] = [];
  if (t.utf8 !== "ok")
    tips.push(
      (t.utf8 === "invalid" ? "올바르지 않은 UTF-8" : "끝까지 오지 않은 UTF-8") +
        " 바이트열이 위치 " +
        fmt(t.error!) +
        "에서 시작합니다. 위치는 0부터 셉니다.",
    );
  if (t.nul) tips.push("NUL 값이 있습니다. 바이너리 파일인지 확인한 뒤 줄 통계를 해석하세요.");
  if (t.crlf && t.crlf !== t.lf) tips.push("LF와 CRLF 줄 끝이 섞여 있습니다.");
  if (t.cr) tips.push("LF가 뒤따르지 않은 CR은 본문에 포함했습니다.");
  if (t.tail) tips.push("끝에 LF가 없어 마지막 한 줄이 wc -l의 결과에 포함되지 않습니다.");
  return tips;
}
