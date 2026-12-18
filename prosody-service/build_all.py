import argparse
import json
import os
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", default=str(HERE.parent / "listening-private"))
    parser.add_argument("--logs", default=str(HERE.parent / ".local" / "logs" / "build"))
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args()
    root = Path(args.root)
    logs = Path(args.logs)
    logs.mkdir(parents=True, exist_ok=True)
    env = {**os.environ, "PYTHONIOENCODING": "utf-8", "PYTHONUNBUFFERED": "1"}
    scripts = sorted((root / "transcripts").glob("*.json"))
    failed = []
    for position, script in enumerate(scripts, start=1):
        key = json.loads(script.read_text(encoding="utf-8"))["key"]
        lesson_file = root / "build" / key / "lesson.json"
        if lesson_file.exists() and not args.force:
            print(f"[{position}/{len(scripts)}] bỏ qua {key} (đã dựng)", flush=True)
            continue
        started = time.time()
        print(f"[{position}/{len(scripts)}] đang dựng {key}", flush=True)
        with open(logs / f"{key}.log", "w", encoding="utf-8") as handle:
            code = subprocess.call(
                [sys.executable, str(HERE / "build_lesson.py"), "--script", str(script), "--root", str(root), "--out", str(root / "build")],
                stdout=handle,
                stderr=subprocess.STDOUT,
                env=env,
                cwd=str(HERE),
            )
        qa = root / "build" / key / "qa.txt"
        summary = qa.read_text(encoding="utf-8").splitlines()[0] if qa.exists() else "không có qa.txt"
        print(f"    xong sau {int(time.time() - started)}s, mã thoát {code}: {summary}", flush=True)
        if code != 0:
            failed.append(key)
    print(f"HOÀN TẤT, lỗi: {failed}", flush=True)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
