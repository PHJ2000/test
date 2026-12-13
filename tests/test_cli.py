"""End-to-end UNIX tests. Only synthetic streams and temporary directories."""

import json
import os
import pty
import random
import stat
import subprocess as sp
import tempfile
import time
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PROGRAM = Path(os.environ.get("YEOUL", ROOT / "yeoul")).resolve()


def expected(data):
    rows = data.split(b"\n")
    try:
        scalars = str(len(data.decode()))
        utf8, error = "ok", None
    except UnicodeDecodeError as exc:
        scalars = None
        utf8 = "truncated" if exc.reason == "unexpected end of data" else "invalid"
        error = str(exc.start)
    crlf = data.count(b"\r\n")
    tail = len(rows[-1])
    return {
        "lf": str(data.count(b"\n")),
        "crlf": str(crlf),
        "cr": str(data.count(b"\r") - crlf),
        "nul": str(data.count(b"\0")),
        "tail": str(tail),
        "longest": str(max([tail] + [len(row.removesuffix(b"\r")) for row in rows[:-1]])),
        "records": str(len(rows) - 1 + int(tail > 0)),
        "scalars": scalars,
        "utf8": utf8,
        "error": error,
    }


class Cli(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.folder = Path(tmp.name)
        self.report = self.folder / "흐름 기록.json"

    def call(self, *args, code=0, data=b"", **kwargs):
        cp = sp.run(
            [PROGRAM, *args],
            check=False,
            input=data,
            timeout=15,
            stdout=kwargs.pop("stdout", sp.PIPE),
            stderr=kwargs.pop("stderr", sp.PIPE),
            **kwargs,
        )
        self.assertEqual(cp.returncode, code, cp.stderr)
        return cp

    def read(self, path=None):
        d = json.loads((path or self.report).read_bytes())
        self.assertEqual(d["schema"], "yeoul/1")
        self.assertTrue(0 < len(d["points"]) <= 384)
        before = [0] * 5
        for i, row in enumerate(d["points"]):
            p = list(map(int, row))
            delta = [a - b for a, b in zip(p, before, strict=True)]
            self.assertGreaterEqual(min(delta), 0)
            if i:
                self.assertGreater(delta[0], 0)
            self.assertLessEqual(delta[2], delta[1])
            self.assertLessEqual(delta[3] + delta[4], delta[0])
            before = p
        self.assertEqual(
            d["points"][-1],
            [
                d["elapsed"],
                d["bytes"],
                d["text"]["lf"] if d["text"] else "0",
                d["reading"],
                d["writing"],
            ],
        )
        return d

    def check_data(self, data, block=65536):
        out = self.call("--report", self.report, "--block", str(block), data=data)
        self.assertEqual((out.stdout, out.stderr), (data, b""))
        d = self.read()
        self.assertEqual(d["text"], expected(data))
        self.assertEqual(d["bytes"], str(len(data)))
        self.assertEqual((d["result"], d["block"], d["kind"]), ("ok", block, "pipe"))
        self.assertEqual((d["input"], d["output"]), ("pipe", "pipe"))
        self.report.unlink()

    def test_original(self):
        data = sp.check_output([ROOT / "hello"])
        self.assertEqual(data, b"Hello, Introduction to UNIX Programming\n")
        self.check_data(data)
        cp = self.call("--stats", "--expect", "40", data=data)
        self.assertIn(b"40 B / 40 B", cp.stderr)
        self.assertEqual(cp.stdout, data)

    def test_empty(self):
        self.check_data(b"")
        cp = self.call("--inspect", "--expect", "0")
        self.assertEqual(cp.stdout, b"")
        self.assertIn(b"0 records", cp.stderr)

    def test_boundary(self):
        data = "초록과 파랑\r\n\r\n🍊e\u0301\r\r\n끝\r".encode()
        for n in [1, 2, 3, 4, 7, 31, 64, 65536, 1048576]:
            self.check_data(data, n)
        self.check_data(b"x" * 65535 + b"\r\n" + b"y" * 65534 + "산".encode())
        self.check_data(b"\r\r\r\n\n\n\0\0")

    def test_invalid_utf8(self):
        for prefix in [b"", b"123\r\n", "가나다".encode()]:
            for tail in [
                b"\xed\xa0\x80",
                b"\xf0\x8f\x80\x80",
                b"\xf5",
                b"\xe0\xa0",
                b"\xc0",
                b"\xc4\n",
                b"\xe0\x9f",
                b"\xf4\x90",
                b"\xff",
            ]:
                self.check_data(prefix + tail, 1)

    def test_randomized(self):
        rng = random.Random(421)
        for i in range(int(os.environ.get("YEOUL_CASES", "80"))):
            n = rng.randrange(360)
            data = (
                rng.randbytes(n)
                if i % 2
                else "".join(rng.choices("글🍺😃가AB\0\x7f\r\r\n\n! aéㄱ", k=n)).encode()
            )
            self.check_data(data, rng.randint(1, 900))

    def test_long(self):
        self.check_data(b"x" * (4 * 1024 * 1024 - 2) + b"\r\n\0")
        self.check_data(bytes(range(256)) * 280)

    def test_mismatch(self):
        out = self.call("--report", self.report, "--expect", "0009", data=b"012", code=3)
        self.assertIn(b"mismatch", out.stderr)
        self.assertEqual(out.stdout, b"012")
        d = self.read()
        self.assertEqual((d["expected"], d["result"]), ("9", "mismatch"))
        self.call("--expect", str(2**64 - 1), data=b"", code=3)

    def test_fast(self):
        out = self.call("--fast", "--stats", "--report", self.report, data=b"yy\n\0")
        self.assertNotIn(b"LF", out.stderr)
        self.assertEqual(out.stdout, b"yy\n\0")
        d = self.read()
        self.assertIsNone(d["text"])
        self.assertEqual(d["bytes"], "4")

    def test_inspect(self):
        cp = self.call("--inspect", "--report", self.report, data=b"sensitive-data\n")
        self.assertEqual((cp.stdout, cp.stderr), (b"", b""))
        d = self.read()
        self.assertEqual(
            [d[k] for k in ["kind", "output", "writes", "writing"]], ["inspect", "none", "0", "0"]
        )
        text = self.report.read_text()
        self.assertNotIn("sensitive", text)
        self.assertNotIn(self.folder.name, text)
        self.assertEqual(stat.S_IMODE(self.report.stat().st_mode) & 0o077, 0)

    def test_help(self):
        self.assertIn(b"--inspect", self.call("--help").stdout)
        self.assertIn(b"1.0.0", self.call("--version").stdout)
        for arg in [
            "--block 0",
            "--block",
            "--block 1048577",
            "--expect -1",
            "--expect +0",
            "--expect 1a",
            "--expect 18446744073709551616",
            "--report",
            "--report -",
            "--help foo",
            "--inspect --allow-tty",
            "--block 4 --block 9",
            "--report a --report b",
            "--expect 9 --expect 7",
            "--typo",
        ]:
            self.assertEqual(self.call(*arg.split(), code=2, data=b"x").stdout, b"")

    def test_refuse_overwrite(self):
        self.report.write_bytes(b"mine")
        target = self.folder / "second"
        target.symlink_to(self.report)
        dangling = self.folder / "dangling"
        dangling.symlink_to(self.folder / "nothing")
        for path in [self.report, target, dangling, self.folder / "missing" / "x", self.folder]:
            cp = self.call("--report", path, code=4, data=b"x")
            self.assertEqual(cp.stdout, b"")
        self.assertEqual(self.report.read_bytes(), b"mine")
        self.assertFalse(dangling.exists())

    def test_race(self):
        self.assertEqual(list(self.folder.iterdir()), [])
        with sp.Popen(
            [PROGRAM, "--report", self.report], stdin=sp.PIPE, stdout=sp.PIPE, stderr=sp.PIPE
        ) as proc:
            proc.stdin.write(b"data")
            proc.stdin.flush()
            self.assertEqual(proc.stdout.read(4), b"data")
            self.report.write_bytes(b"mine")
            _, error = proc.communicate(timeout=5)
            self.assertEqual(proc.returncode, 4, error)
        self.assertEqual(self.report.read_bytes(), b"mine")
        self.assertEqual(list(self.folder.iterdir()), [self.report])

    def test_terminal(self):
        master, slave = pty.openpty()
        try:
            self.call(data=b"x", stdout=slave, code=2)
            self.call("--allow-tty", data=b"yes", stdout=slave)
            self.assertEqual(os.read(master, 3), b"yes")
        finally:
            os.close(master)
            os.close(slave)

    def test_redirects(self):
        cp = self.call("--stats", stderr=sp.STDOUT, code=2, data=b"input")
        self.assertEqual(cp.stdout, b"")
        data = self.folder / "in"
        data.write_bytes(b"x")
        with data.open("rb") as src, data.open("ab") as dst:
            cp = sp.run([PROGRAM], check=False, stdin=src, stdout=dst, stderr=sp.PIPE, timeout=3)
            self.assertEqual(cp.returncode, 2)
        self.assertEqual(data.read_bytes(), b"x")

    @unittest.skipUnless(Path("/dev/full").exists(), "Linux full device")
    def test_output_error(self):
        with open("/dev/full", "wb") as out:
            self.call("--report", self.report, data=b"no space", stdout=out, code=1)
        d = self.read()
        self.assertEqual((d["result"], d["bytes"]), ("output_error", "0"))

    def test_input_error(self):
        src = os.open(self.folder, os.O_RDONLY)
        try:
            cp = sp.run(
                [PROGRAM, "--report", self.report],
                check=False,
                stdin=src,
                capture_output=True,
                timeout=4,
            )
            self.assertEqual((cp.returncode, cp.stdout), (1, b""))
        finally:
            os.close(src)
        self.assertEqual(self.read()["result"], "input_error")

    def test_closed_reader(self):
        reader, writer = os.pipe()
        os.close(reader)
        try:
            self.call("--report", self.report, data=b"x" * 8192, stdout=writer, code=141)
        finally:
            os.close(writer)
        d = self.read()
        self.assertEqual([d["result"], d["bytes"]], ["closed", "0"])

    def test_nonblocking(self):
        data = random.Random(3).randbytes(1_500_000)
        reader, writer = os.pipe()
        os.set_blocking(writer, False)
        try:
            with tempfile.TemporaryFile() as f:
                f.write(data)
                f.seek(0)
                with sp.Popen(
                    [PROGRAM, "--block", "1048576", "--report", self.report],
                    stdin=f,
                    stdout=writer,
                    stderr=sp.PIPE,
                ) as proc:
                    os.close(writer)
                    writer = -1
                    time.sleep(0.06)
                    with os.fdopen(reader, "rb", closefd=False) as src:
                        self.assertEqual(src.read(), data)
                    self.assertEqual(proc.wait(timeout=10), 0)
        finally:
            if writer != -1:
                os.close(writer)
            os.close(reader)
        d = self.read()
        self.assertEqual(d["text"], expected(data))
        self.assertEqual(d["input"], "file")
        self.assertGreaterEqual(int(d["writes"]), 2)

    def test_nonblocking_input_and_progress(self):
        reader, writer = os.pipe()
        os.set_blocking(reader, False)
        try:
            with sp.Popen(
                [PROGRAM, "--progress", "--report", self.report],
                stdin=reader,
                stdout=sp.PIPE,
                stderr=sp.PIPE,
            ) as proc:
                os.write(writer, b"ok")
                self.assertEqual(proc.stdout.read(2), b"ok")
                time.sleep(1.05)
                os.write(writer, b"fine")
                os.close(writer)
                writer = -1
                out, status = proc.communicate(timeout=4)
            self.assertEqual(out, b"fine")
            self.assertIn(b"running", status)
            self.assertEqual(proc.returncode, 0)
        finally:
            if writer != -1:
                os.close(writer)
            os.close(reader)
        d = self.read()
        self.assertGreater(int(d["reading"]), 900_000_000)
        self.assertGreaterEqual(len(d["points"]), 2)
