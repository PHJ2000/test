import { expect, Invalid, type Local } from "./model";

type Counter = {
  memory: WebAssembly.Memory;
  input: () => number;
  feed: (n: number) => number;
  metric: (id: number) => bigint;
  reset: () => void;
};
export async function engine() {
  const bytes = Uint8Array.from(atob(__WASM__), (s) => s.charCodeAt(0));
  let result: WebAssembly.WebAssemblyInstantiatedSource;
  try {
    result = await WebAssembly.instantiate(bytes, {});
  } catch {
    throw new Invalid(
      "이 브라우저에서 WebAssembly를 실행할 수 없습니다. 다른 브라우저를 사용하거나 CLI로 검사하세요.",
    );
  }
  const api = result.instance.exports as unknown as Counter;
  const input = new Uint8Array(api.memory.buffer, api.input(), 65536);
  const number = (i: number) => BigInt.asUintN(64, api.metric(i));
  return {
    reset() {
      api.reset();
    },
    feed(chunk: Uint8Array) {
      for (let offset = 0; offset < chunk.length; offset += input.length) {
        const piece = chunk.subarray(offset, offset + input.length);
        input.set(piece);
        expect(api.feed(piece.length) === 0, "데이터 길이가 처리 범위를 넘었습니다.");
      }
    },
    waiting() {
      return Number(number(11));
    },
    read(): Local {
      const utf8 = (["ok", "invalid", "truncated"] as const)[Number(number(8))];
      return {
        schema: "yeoul/file/1",
        kind: "file",
        bytes: number(0),
        text: {
          lf: number(1),
          crlf: number(2),
          cr: number(3),
          nul: number(4),
          longest: number(5),
          tail: number(6),
          records: number(7),
          utf8,
          scalars: utf8 === "ok" ? number(9) : null,
          error: utf8 === "ok" ? null : number(10),
        },
      };
    },
  };
}
export type Engine = Awaited<ReturnType<typeof engine>>;
