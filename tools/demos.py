"""Run the original hello through yeoul with two intentionally paced endpoints."""

import math
import subprocess
import tempfile
import time
from pathlib import Path


def interval(i):
    base = 17 + math.cos(i / 6) * 3 + math.sin(i / 3) * 1.5
    if 32 <= i < 42 or 75 <= i < 80:
        base *= 2.5
    return base / 1000


def run():
    hello = subprocess.check_output(["./hello"])
    if len(hello) != 40:
        raise ValueError("Build the unmodified hello.c with make first.")
    block = hello * 2048
    count = 112
    args = ["./yeoul", "--expect", str(len(block) * count), "--report"]
    with tempfile.TemporaryFile() as data:
        with subprocess.Popen(
            [*args, "examples/producer.json"], stdin=subprocess.PIPE, stdout=data
        ) as p:
            for i in range(count):
                time.sleep(interval(i))
                p.stdin.write(block)
                p.stdin.flush()
            p.stdin.close()
            if p.wait(timeout=5):
                raise RuntimeError("producer example failed")
        data.seek(0)
        with subprocess.Popen(
            [*args, "examples/consumer.json"], stdin=data, stdout=subprocess.PIPE
        ) as p:
            for i in range(count):
                time.sleep(0.65 * interval(i))
                if p.stdout.read(len(block)) != block:
                    raise RuntimeError("transmitted bytes differ")
            if p.stdout.read(1) or p.wait(timeout=5):
                raise RuntimeError("consumer example failed")


if __name__ == "__main__":
    for name in ("producer", "consumer"):
        path = Path("examples") / (name + ".json")
        if path.exists():
            raise SystemExit(f"Move {path} aside before creating a new run.")
    run()
