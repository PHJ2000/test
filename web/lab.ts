import { expect, type Local } from "./model";
import type { Engine } from "./engine";
export type Lesson = {
  title: string;
  codec: "utf8" | "hex";
  source: string;
  size: number;
  question: string;
  options: string[];
  answer: number;
  why: string;
};
export const lessons: Lesson[] = [
  {
    title: "첫 파이프",
    codec: "utf8",
    source: "Hello, Introduction to UNIX Programming\n",
    size: 10,
    question: "hello.c의 한 줄을 wc -c로 세면 몇 바이트일까요?",
    options: ["39", "40", "41"],
    answer: 1,
    why: "본문 39바이트에 마지막 LF 한 바이트가 붙습니다. C 문자열 끝의 NUL은 printf가 쓰지 않습니다.",
  },
  {
    title: "글자와 용량",
    codec: "utf8",
    source: "여울\n",
    size: 2,
    question: "UTF-8로 저장한 ‘여울’에 LF 한 개를 더하면 몇 바이트일까요?",
    options: ["3", "6", "7"],
    answer: 2,
    why: "한글 음절 한 개는 여기서 3바이트입니다. 코드 포인트 수에는 LF도 포함됩니다.",
  },
  {
    title: "조각의 경계",
    codec: "utf8",
    source: "A🌊B",
    size: 3,
    question: "첫 3바이트까지만 읽으면 무엇이 남을까요?",
    options: ["파도 글자의 나머지 두 바이트가 필요함", "온전한 두 글자", "처음부터 잘못된 UTF-8"],
    answer: 0,
    why: "A 뒤의 이모지 한 개는 4바이트입니다. 읽은 조각의 마지막과 파일의 마지막은 다릅니다.",
  },
  {
    title: "두 가지 줄 끝",
    codec: "hex",
    source: "41 0D 0A 42 0A",
    size: 2,
    question: "이 입력에서 LF 바이트는 몇 개인가요?",
    options: ["1개", "2개", "3개"],
    answer: 1,
    why: "CRLF와 단독 LF에 하나씩 들어 있습니다. 0D와 0A가 다른 조각에 들어가도 LF 수가 바뀌지 않습니다.",
  },
  {
    title: "빈 마지막 칸",
    codec: "utf8",
    source: "A\n\nB",
    size: 2,
    question: "wc -l의 결과와 여울의 논리적 줄 수는 각각 얼마일까요?",
    options: ["3과 3", "2와 2", "2와 3"],
    answer: 2,
    why: "LF 두 개 뒤에 B가 남았습니다. 여울은 줄 끝을 만나지 못한 본문 한 줄도 셉니다.",
  },
  {
    title: "보이지 않는 값",
    codec: "hex",
    source: "41 00 42 0A",
    size: 2,
    question: "파이프가 NUL(00)을 만나면 어떻게 될까요?",
    options: ["4바이트를 모두 전달", "A에서 종료", "LF만 전달"],
    answer: 0,
    why: "read와 write는 길이를 사용합니다. NUL에 특별한 종료 의미가 생기지 않습니다.",
  },
  {
    title: "끝나지 않은 문자",
    codec: "hex",
    source: "78 ED 95",
    size: 1,
    question: "결과에서 UTF-8 오류 시작 위치는 어디일까요?",
    options: ["0", "1", "2"],
    answer: 1,
    why: "0부터 세면 ED가 1에 있습니다. 3바이트를 기대했지만 ED 95 뒤에서 입력이 끝났습니다.",
  },
  {
    title: "유효하지 않은 값",
    codec: "hex",
    source: "61 F4 90 80 80",
    size: 3,
    question: "마지막 네 바이트를 유니코드 문자로 읽을 수 있을까요?",
    options: ["가능", "아직 1바이트 필요", "허용 범위 밖"],
    answer: 2,
    why: "F4 뒤의 첫 후속 바이트는 80부터 8F까지입니다. 90은 유니코드 범위를 넘습니다.",
  },
  {
    title: "가장 긴 줄",
    codec: "hex",
    source: "61 62 0D 0A 63 0D 64",
    size: 3,
    question: "줄 끝을 제외하고 가장 긴 줄은 몇 바이트일까요?",
    options: ["2", "3", "4"],
    answer: 1,
    why: "첫 줄의 CRLF는 제외합니다. 다음 줄의 CR 뒤에는 d가 있어 이 CR을 본문으로 세고 전체 길이는 3입니다.",
  },
  {
    title: "빈 입력",
    codec: "utf8",
    source: "",
    size: 4,
    question: "빈 입력을 전달했을 때의 논리적 줄 수는 얼마일까요?",
    options: ["0", "1", "측정 불가"],
    answer: 0,
    why: "읽을 바이트가 없으면 LF와 남은 본문도 없습니다. 0바이트 입력과 LF 한 개는 다른 값입니다.",
  },
];
export function input(codec: Lesson["codec"], source: string) {
  if (codec === "utf8") {
    const bytes = new TextEncoder().encode(source);
    expect(bytes.length <= 256, "실습은 256바이트까지입니다. 긴 데이터는 파일 검사를 이용하세요.");
    return bytes;
  }
  const words = source.trim() ? source.trim().split(/\s+/) : [];
  expect(
    words.length <= 256 && words.every((w) => /^[0-9a-f]{2}$/i.test(w)),
    "두 자리 16진수 바이트를 공백으로 구분하세요. 최대 256개입니다.",
  );
  return Uint8Array.from(words, (x) => parseInt(x, 16));
}
export interface Frame {
  start: number;
  end: number;
  data: Local;
  pending: number;
}
export function frames(scan: Engine, bytes: Uint8Array, size: number): Frame[] {
  expect(Number.isInteger(size) && size >= 1 && size <= 64, "조각 크기는 1~64바이트 정수입니다.");
  scan.reset();
  const result: Frame[] = [{ start: 0, end: 0, data: scan.read(), pending: 0 }];
  for (let i = 0; i < bytes.length; i += size) {
    const end = Math.min(i + size, bytes.length);
    scan.feed(bytes.subarray(i, end));
    result.push({ start: i, end, data: scan.read(), pending: scan.waiting() });
  }
  return result;
}
export const hex = (n: number) => n.toString(16).padStart(2, "0").toUpperCase();
export const literal = (n: number) =>
  n === 10
    ? "LF"
    : n === 13
      ? "CR"
      : n === 0
        ? "NUL"
        : n === 32
          ? "SP"
          : n === 9
            ? "TAB"
            : n > 32 && n < 127
              ? String.fromCharCode(n)
              : "·";
