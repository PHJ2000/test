export const byteLimit = 16 * 1024 ** 3;
export const reportLimit = 80 * 1024;

export type Point = [bigint, bigint, bigint, bigint, bigint];
export interface Counts {
  lf: bigint;
  crlf: bigint;
  cr: bigint;
  nul: bigint;
  longest: bigint;
  tail: bigint;
  records: bigint;
  utf8: "ok" | "invalid" | "truncated";
  scalars: bigint | null;
  error: bigint | null;
}
export const outcomes = {
  ok: "완료",
  mismatch: "크기 불일치",
  input_error: "읽기 실패",
  output_error: "쓰기 실패",
  closed: "수신 종료",
};
export const ports = {
  file: "파일",
  pipe: "파이프",
  tty: "터미널",
  other: "기타 장치",
  none: "출력 없음",
};
export type Trace = {
  schema: "yeoul/1";
  kind: "inspect" | "pipe";
  result: keyof typeof outcomes;
  input: Exclude<keyof typeof ports, "none">;
  output: keyof typeof ports;
  block: number;
  expected: bigint | null;
  bytes: bigint;
  elapsed: bigint;
  reading: bigint;
  writing: bigint;
  reads: bigint;
  writes: bigint;
  points: Point[];
  text: Counts | null;
};
export type Local = { schema: "yeoul/file/1"; kind: "file"; bytes: bigint; text: Counts };
export type Reading = Trace | Local;
export class Invalid extends Error {}
export function expect(
  value: unknown,
  message = "기록 안의 수치가 서로 맞지 않습니다. 원본 파일을 확인하세요.",
): asserts value {
  if (!value) throw new Invalid(message);
}
export const message = (e: unknown) =>
  e instanceof Invalid ? e.message : "파일을 읽지 못했습니다. 원본과 파일 권한을 확인하세요.";
export function object(value: unknown, keys: string): asserts value is Record<string, unknown> {
  const names = keys.split(" ");
  expect(
    value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      Object.keys(value).length === names.length &&
      names.every((k) => Object.hasOwn(value, k)),
    "여울 파일의 항목과 형식을 확인하세요.",
  );
}
export function decimal(raw: unknown) {
  expect(
    typeof raw === "string" && /^(?:0|[1-9][0-9]{0,19})$/.test(raw),
    "올바른 64비트 정수 기록이 필요합니다.",
  );
  const n = BigInt(raw);
  expect(n <= 18446744073709551615n, "기록이 64비트 범위를 넘습니다.");
  return n;
}
function one<T extends string>(raw: unknown, values: readonly T[]) {
  expect(typeof raw === "string" && values.some((k) => k === raw), "알 수 없는 기록 종류입니다.");
  return raw as T;
}
function counts(value: unknown, bytes: bigint): Counts {
  object(value, "lf crlf cr nul longest tail records utf8 scalars error");
  const lf = decimal(value.lf),
    crlf = decimal(value.crlf),
    cr = decimal(value.cr),
    nul = decimal(value.nul);
  const longest = decimal(value.longest),
    tail = decimal(value.tail),
    records = decimal(value.records);
  const utf8 = one(value.utf8, ["ok", "truncated", "invalid"] as const);
  const scalars = value.scalars === null ? null : decimal(value.scalars);
  const error = value.error === null ? null : decimal(value.error);
  expect(crlf <= lf && lf + crlf + cr + nul <= bytes);
  expect(records === lf + (tail ? 1n : 0n));
  const content = bytes - lf - crlf;
  expect(longest >= tail && longest <= content && content <= records * longest);
  expect(longest === tail || longest <= content - tail);
  if (utf8 === "ok") {
    expect(
      scalars !== null &&
        error === null &&
        scalars <= bytes &&
        scalars * 4n >= bytes &&
        scalars >= lf + crlf + cr + nul,
    );
  } else {
    expect(scalars === null && error !== null && error < bytes);
    if (utf8 === "truncated") expect(bytes - error <= 3n && tail >= bytes - error);
  }
  return { lf, crlf, cr, nul, longest, tail, records, utf8, scalars, error };
}
const portsIn = ["file", "pipe", "tty", "other"] as const;
const results = ["ok", "mismatch", "input_error", "output_error", "closed"] as const;
export const zero: Point = [0n, 0n, 0n, 0n, 0n];
export function minus(p: Point, a: Point): Point {
  return [p[0] - a[0], p[1] - a[1], p[2] - a[2], p[3] - a[3], p[4] - a[4]];
}
function validate(value: unknown): Reading {
  if ((value as { schema?: unknown } | null)?.schema === "yeoul/file/1") {
    object(value, "schema kind bytes text");
    expect(value.kind === "file");
    const bytes = decimal(value.bytes);
    return { schema: "yeoul/file/1", kind: "file", bytes, text: counts(value.text, bytes) };
  }
  object(
    value,
    "schema kind result input output block expected bytes elapsed reading writing reads writes points text",
  );
  expect(value.schema === "yeoul/1", "여울 1 버전의 측정 기록을 여세요.");
  const kind = one(value.kind, ["pipe", "inspect"] as const),
    result = one(value.result, results);
  const input = one(value.input, portsIn),
    output = one(value.output, [...portsIn, "none"] as const);
  const block = value.block;
  expect(typeof block === "number" && Number.isInteger(block) && block > 0 && block <= 1048576);
  const expected = value.expected === null ? null : decimal(value.expected);
  const bytes = decimal(value.bytes),
    elapsed = decimal(value.elapsed),
    reading = decimal(value.reading),
    writing = decimal(value.writing);
  const reads = decimal(value.reads),
    writes = decimal(value.writes);
  const text = value.text === null ? null : counts(value.text, bytes);
  if (kind === "inspect")
    expect(output === "none" && !writes && !writing && result !== "closed" && result !== "output_error");
  else expect(output !== "none" && bytes <= writes * BigInt(block));
  if (result === "ok") expect(expected === null || expected === bytes);
  if (result === "mismatch") expect(expected !== null && expected !== bytes);
  const complete = result === "ok" || result === "mismatch";
  expect(reads && bytes <= (reads - (complete ? 1n : 0n)) * BigInt(block));
  expect(Array.isArray(value.points) && value.points.length > 0 && value.points.length <= 384);
  const points: Point[] = [];
  let prev = zero;
  for (const row of value.points) {
    expect(Array.isArray(row) && row.length === 5);
    const point = row.map(decimal) as Point;
    const delta = minus(point, prev);
    expect(delta.every((v) => v >= 0n) && delta[0] >= delta[3] + delta[4] && delta[1] >= delta[2]);
    if (points.length) expect(delta[0] > 0n);
    points.push(point);
    prev = point;
  }
  const total = [elapsed, bytes, text?.lf ?? 0n, reading, writing];
  expect(prev.every((v, i) => v === total[i]));
  return {
    schema: "yeoul/1",
    kind,
    result,
    input,
    output,
    block,
    expected,
    bytes,
    elapsed,
    reading,
    writing,
    reads,
    writes,
    points,
    text,
  };
}
export const encode = (r: Reading) =>
  JSON.stringify(r, (_, value) => (typeof value === "bigint" ? String(value) : value)) + "\n";
export function parse(raw: string): Reading {
  expect(raw.length <= reportLimit, "기록은 80 KiB까지 지원합니다. 데이터는 파일 검사에서 열어 주세요.");
  // No schema keys repeat, including nested text fields. All emitted strings
  // are ASCII identifiers or decimal digits, with no escape sequences.
  expect(!raw.includes("\\"), "기록의 문자열에 지원하지 않는 문자가 있습니다.");
  const keys = [...raw.matchAll(/"([^"]*)"\s*:/g)].map((m) => m[1]);
  expect(new Set(keys).size === keys.length, "같은 항목이 두 번 들어 있습니다.");
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Invalid("JSON 형식의 여울 측정 기록을 선택하세요.");
  }
  return validate(value);
}
