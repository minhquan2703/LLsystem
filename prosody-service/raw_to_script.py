import argparse
import json
import re
from pathlib import Path

from script_tools import parse_raw, to_segments, words

TOPICS = {
    (1, 2): "Fitness club tour (LP Clubs)",
    (1, 3): "Global Design Competition",
    (1, 4): "The spirit bear",
    (2, 1): "Transport survey",
    (2, 2): "Brackenside Pool and Central Park Playground",
    (2, 3): "Thor Heyerdahl presentation",
    (2, 4): "The future of management",
    (3, 1): "Early Learning Childcare Centre",
    (3, 2): "Dolphin Conservation Trust",
    (3, 3): "Theatre report and year abroad",
    (3, 4): "Self-regulatory focus theory",
    (4, 1): "Painting and fixing the flat",
    (4, 2): "Manham Port visitor guide",
    (4, 3): "Work placement advice",
    (4, 4): "Nanotechnology",
}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--raw", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--book", default="10")
    args = parser.parse_args()
    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)
    for path in sorted(Path(args.raw).glob(f"c{args.book}-t*-s*.txt")):
        match = re.match(rf"c{args.book}-t(\d)-s(\d)\.txt", path.name)
        test, section = int(match.group(1)), int(match.group(2))
        segments = to_segments(parse_raw(path.read_text(encoding="utf-8")))
        topic = TOPICS.get((test, section))
        title = f"Cambridge {args.book} · Test {test} · Section {section}" + (f" — {topic}" if topic else "")
        script = {
            "key": f"cambridge-{args.book}-test-{test}-section-{section}",
            "title": title,
            "section": section,
            "level": "band-5-6",
            "source": f"cambridge-{args.book}",
            "license": "internal-use-only",
            "audio": f"audio/IELTS {args.book} Test {test} Section {section}.mp3",
            "parts": [{"note": "all", "segments": segments}],
        }
        target = out_dir / f"c{args.book}-t{test}-s{section}.json"
        target.write_text(json.dumps(script, ensure_ascii=False, indent=2), encoding="utf-8")
        total = sum(words(s["text"]) for s in segments)
        lengths = [words(s["text"]) for s in segments]
        print(f"{target.name}: {len(segments)} đoạn, {total} từ, ngắn nhất {min(lengths)}, dài nhất {max(lengths)}")


if __name__ == "__main__":
    main()
