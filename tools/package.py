"""Package only listed sources, examples and checksummed runtime files."""

import argparse
import gzip
import hashlib
import io
import tarfile
from pathlib import Path

VERSION = "1.0.0"


def sources():
    names = [
        "README.md",
        "hello.c",
        "Makefile",
        "Yeoul.html",
        "include/scan.h",
        "include/yeoul.h",
        "src/main.c",
        "src/scan.c",
        "src/bridge.c",
        "src/options.c",
        "src/io.c",
        "src/history.c",
        "src/report.c",
        "web/assets/OFL.txt",
        "web/assets/PretendardVariable.woff2",
        "web/assets/scan.wasm",
        "examples/producer.json",
        "examples/consumer.json",
        "docs/yeoul.1",
        "docs/report.md",
        "docs/trace.png",
        "docs/lab.png",
        "tests/counters.c",
        "tests/test_cli.py",
        "tests/engine.test.mjs",
        "tests/model.test.mjs",
        "tests/browser.mjs",
        "tools/demos.py",
        "tools/build.mjs",
        "tools/package.py",
        "tsconfig.json",
        "package.json",
        "package-lock.json",
        "web/model.ts",
        "web/globals.d.ts",
        "web/style.css",
        "web/main.ts",
        "web/ui.ts",
        "web/worker.ts",
        "web/engine.ts",
        "web/analysis.ts",
        "web/commands.ts",
        "web/graph.ts",
        "web/lab.ts",
        "web/readout.ts",
        "web/workshop.ts",
    ]
    return {name: Path(name).read_bytes() for name in names}


def bundle(contents, suffix):
    root = Path("dist")
    root.mkdir(exist_ok=True)
    target = root / f"Yeoul-{VERSION}{suffix}.tar.gz"
    manifest = "".join(
        hashlib.sha256(data).hexdigest() + "  " + name + "\n"
        for name, data in sorted(contents.items())
    )
    files = {**contents, "SHA256SUMS.txt": manifest.encode()}
    with (
        target.open("wb") as file,
        gzip.GzipFile(filename="", mode="wb", fileobj=file, mtime=0) as gz,
        tarfile.open(mode="w", fileobj=gz, format=tarfile.USTAR_FORMAT) as tar,
    ):
        for name, data in sorted(files.items()):
            member = tarfile.TarInfo("Yeoul/" + name)
            member.size = len(data)
            member.mode = 0o755 if name in ("yeoul", "hello") else 0o644
            member.mtime = 946684800
            tar.addfile(member, io.BytesIO(data))
    print(target, hashlib.sha256(target.read_bytes()).hexdigest())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--linux-dir",
        type=Path,
        help="Directory with tested static musl x86-64 builds of yeoul and hello",
    )
    parser.add_argument(
        "--musl-notice", type=Path, help="musl copyright and license notice for this build"
    )
    args = parser.parse_args()
    if bool(args.linux_dir) != bool(args.musl_notice):
        parser.error("use --linux-dir and --musl-notice together")
    items = sources()
    bundle(items, "-source")
    if args.linux_dir:
        for name in ("yeoul", "hello"):
            data = (args.linux_dir / name).read_bytes()
            if not data.startswith(b"\x7fELF\x02\x01") or data[18:20] != b">\x00":
                raise SystemExit("Expected a 64-bit x86 ELF executable")
            items[name] = data
        items["docs/MUSL-NOTICE.txt"] = args.musl_notice.read_bytes()
        bundle(items, "-linux-x86_64")


if __name__ == "__main__":
    main()
