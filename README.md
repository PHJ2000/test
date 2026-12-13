# 여울 · UNIX 파이프를 따라가는 도구

한 줄의 C 프로그램에서 시작해 큰 파일이 파이프를 통과하는 과정까지 살펴보세요. `yeoul`은 두 명령 사이에서 바이트를 그대로 전달하며 양과 시간을 잽니다. `Yeoul.html`은 측정 기록을 나란히 비교하고, 로컬 파일을 읽어 줄 끝과 UTF-8 상태를 보여 줍니다.

[오프라인 분석기 다운로드](https://raw.githubusercontent.com/PHJ2000/test/product/ready-20261212/Yeoul.html) · [처음의 hello.c](hello.c) · [기록 형식](docs/report.md) · [터미널 설명서](docs/yeoul.1)

![입력이 간헐적으로 도착한 실측 예제에서 전송량과 처리 시간을 보여 주는 여울](docs/trace.png)

## 브라우저에서 먼저 살펴보기

`Yeoul.html`을 저장한 후 최신 브라우저로 여세요. GitHub에서는 **Download raw file**을 사용합니다. 인터넷 연결이나 계정은 필요 없습니다.

1. **흐름 분석**에서 그래프를 누르거나 아래 슬라이더를 방향키로 움직이세요. 속도와 누적량을 전환하고, 아래쪽 표에서 각 측정점의 원래 값을 확인합니다.
2. **예제 선택 → 두 예제 비교**로 같은 8.75 MiB를 보내는 두 실험을 비교하세요. 하나는 쓰기 전에 보내는 쪽을, 다른 하나는 읽기 전에 받는 쪽을 일정한 패턴으로 지연시켰습니다. 화면의 속도는 이 예제 환경에서 나온 값입니다.
3. **파일 검사**에 파일 하나를 놓으면 1 MiB씩 읽어 별도 스레드에서 분석합니다. 최대 16 GiB입니다. **기록 JSON 받기**로 저장 후 다른 파일을 검사하고 **비교하기**에서 먼저 저장한 JSON을 선택하세요.
4. **바이트 실습**에서는 UTF-8과 16진수 입력을 최대 256바이트까지 바꿔 볼 수 있습니다. 한 번에 읽는 크기를 바꾸고 재생해 보세요. 원래 예제에 대한 문제 10개가 있습니다.
5. **명령 만들기**에서 터미널 명령을 조립하고 복사하세요. 실행은 로컬 터미널에서 합니다.

이 탭을 닫거나 새로고침하면 기록과 실습 진도가 사라집니다. 브라우저가 WebAssembly나 작업 스레드를 차단하면 파일 검사는 CLI에서 하세요. 측정 JSON 열기는 WebAssembly 없이도 동작합니다.

![여울에서 원본 프로그램의 출력을 조각으로 읽는 모습](docs/lab.png)

## 40바이트로 첫 실험

소스에서는 C17 컴파일러와 Make가 필요합니다. Linux x86-64용 실행판을 받았다면 압축을 풀고 `Yeoul` 폴더에서 첫 줄을 건너뛰세요.

```sh
make
./hello | ./yeoul --stats --report first.json --expect 40 | wc -c
```

마지막 명령이 `40`을 출력합니다. 터미널의 요약 줄에는 `40 B`와 `1 LF`가 함께 표시됩니다. **기록 열기**로 `first.json`을 선택하면 줄 끝을 뺀 본문 39바이트와 전체 40바이트를 대조할 수 있습니다. 다시 실행할 때는 새 기록 이름을 쓰세요.

```sh
./yeoul --inspect --stats < hello.c
printf 'a\nb' | ./yeoul --block 1 --report lines.json | wc -l
./yeoul --inspect --progress --fast --report scan.json < sample.txt
```

세 번째 예제의 `sample.txt`는 웹의 **명령 만들기**에서 받을 수 있습니다. 두 번째 예제에서 LF는 하나, 논리적 줄은 두 개입니다. 파이프 단계별 상태는 Bash에서 명령 직후 `echo "${PIPESTATUS[@]}"`로 확인하세요. 다음 명령의 성공만으로 전체 단계를 확인할 수는 없습니다.

## 전송할 때

| 옵션 | 동작 |
| --- | --- |
| 옵션 없음 | 표준 입력을 표준 출력에 복사합니다. |
| `--inspect` | 읽기만 수행합니다. 보고서 경로가 없으면 요약을 표시합니다. |
| `--stats` | 종료 시 표준 오류로 요약합니다. |
| `--progress` | 처리 중 약 1초 간격으로 진행 상황과 마지막 요약을 표시합니다. 막힌 호출은 돌아온 뒤 갱신합니다. |
| `--report FILE` | 새 파일에 기록합니다. 기존 파일이나 링크를 대체하지 않습니다. |
| `--expect N` | EOF에서 크기를 확인합니다. 확인 전에 이미 전달한 데이터는 그대로 남습니다. |
| `--block N` | 읽기 요청의 최대 바이트 수를 지정합니다. 기본 65,536, 범위 1~1,048,576입니다. |
| `--fast` | 본문을 분석하지 않고 양과 시간만 잽니다. |
| `--allow-tty` | 신뢰할 수 있는 텍스트를 터미널에 출력할 때만 씁니다. |
| `--help`, `--version` | 도움말 또는 버전을 봅니다. |

종료 코드는 0 완료, 1 입출력·계수·시계 오류, 2 잘못된 옵션이나 입출력 경로, 3 크기 불일치, 4 기록 실패, 141 수신 쪽 종료입니다. 입출력 오류가 기록 오류보다 우선합니다. 중간에 실패했을 때도 일부 전송 결과와 상태가 저장될 수 있습니다.

### 결과의 의미와 주의점

- 표준 입력·출력은 데이터용이고 표준 오류는 진단용입니다. 전달할 때 `2>&1`로 합치지 마세요. 같은 일반 파일을 입력과 출력에 동시에 지정하면 셸이 먼저 내용을 비울 수 있습니다.
- 전송량은 [write](https://man7.org/linux/man-pages/man2/write.2.html)가 받아들인 양입니다. 다음 프로그램의 소비량이나 디스크에 영구 저장된 양을 보증하지 않습니다. [read](https://man7.org/linux/man-pages/man2/read.2.html)와 쓰기의 짧은 결과는 이어 처리하며, 비차단 채널이 준비되기를 기다릴 때는 [poll](https://man7.org/linux/man-pages/man2/poll.2.html)을 씁니다.
- [단조 시계](https://man7.org/linux/man-pages/man2/clock_gettime.2.html)로 전송 구간을 측정합니다. 읽기와 쓰기에는 해당 호출 중 대기와 스케줄링이 포함됩니다. 도구를 끼우면 버퍼와 처리량 자체가 달라질 수 있습니다. 같은 조건으로 여러 번 재고 필요하면 `--fast`와 비교하세요.
- 글자 검사는 [RFC 3629](https://www.rfc-editor.org/rfc/rfc3629.html#section-4)의 UTF-8 바이트 범위를 따릅니다. 표시 글자 수와 유니코드 코드 포인트 수는 다를 수 있습니다. 줄바꿈과 NUL을 포함한 원본 바이트는 바꾸지 않습니다.
- 기록은 경로, 시각, 본문을 담지 않습니다. 크기와 시간 분포 등의 정보가 평문으로 남으니 공유 전에 검토하세요. 신뢰하는 로컬 폴더에서 사용하세요. 임시 파일을 쓰고 같은 폴더에 하드 링크를 생성할 수 있어야 합니다. 강제 종료 시 기록이 없거나 임시 파일이 남을 수 있습니다.
- JSON에는 최대 384개 측정점을 둡니다. 원래 간격의 CSV는 구간별 기록에서 내려받으세요. 인쇄에는 선택된 구간을 포함한 요약과 비교가 들어갑니다.

## 개발과 배포

```sh
make test
make install PREFIX="$HOME/.local"
man -l docs/yeoul.1
```

설치 대상은 `bin/yeoul`과 `share/man/man1/yeoul.1`입니다. 임시 디렉터리에서 시험하려면 `DESTDIR`도 지정하세요. 테스트는 Python 3.11 이상과 UNIX 환경을 사용합니다. 저장소에는 원본 `hello.c`를 수정 없이 유지했습니다.

```sh
npm ci --ignore-scripts
make check
npx playwright install chromium firefox webkit
AXE=yes npm run browser
ENGINE=firefox npm run browser
ENGINE=webkit npm run browser
make package
```

- 웹 개발에는 Node.js 22.13 이상이 필요합니다. 이미 설치된 Chrome을 쓰려면 `PLAYWRIGHT_CHANNEL=chrome`을 지정하세요. `YEOUL_CASES=1500 make check`로 무작위 대조량을 늘릴 수 있습니다.
- `src/scan.c`는 CLI와 브라우저가 공유합니다. 변경 시 LLVM 21로 `make -B wasm WASM_CC=clang-21 WASM_LD=wasm-ld-21`을 실행하고 `npm run build`로 HTML도 다시 만드세요. 빌드된 WebAssembly는 외부 함수 없이 동작합니다.
- `tools/demos.py`는 실제 두 실험을 생성합니다. 재현하려면 별도 실험 폴더에 `hello`, `yeoul`, `tools/demos.py`를 두고 빈 `examples` 디렉터리를 만드세요. 측정값은 매번 달라집니다.
- `make package`로 `dist/Yeoul-1.0.0-source.tar.gz`를 만듭니다. Linux x86-64에서 musl-gcc로 `make linux`를 실행하고 `YEOUL="$PWD/build/linux/yeoul" make test`로 검증한 후 `python3 tools/package.py --linux-dir build/linux --musl-notice path/to/copyright`로 Linux x86-64 배포판도 만들 수 있습니다. 압축을 푼 폴더에서 `sha256sum -c SHA256SUMS.txt`로 구성 파일을 검사하세요.
- [Pretendard 고지](web/assets/OFL.txt)는 웹에도 포함했습니다. Linux 실행판의 musl 고지는 `docs/MUSL-NOTICE.txt`에 포함됩니다. 저장소 자체에는 별도의 재배포 라이선스를 지정하지 않았습니다.
