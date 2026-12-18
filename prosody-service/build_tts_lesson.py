"""Build dictation lessons from our own scripts with Piper voices.

Output has the same layout as build_lesson.py, so seed-listening.ts can upload it.
Needs: pip install piper-tts lameenc numpy
"""
import argparse
import json
import re
from pathlib import Path

import lameenc
import numpy as np
from piper import PiperVoice
from piper.download_voices import download_voice

ROOT = Path(__file__).resolve().parent.parent
SCRIPTS = ROOT / "backend-official" / "data" / "listening"
OUT = ROOT / ".local" / "listening-original"
VOICE_DIR = ROOT / ".local" / "tts-voices"

#licences are taken from the MODEL_CARD of each voice
VOICES = {
    "cori": ("en_GB-cori-high", "public-domain"),
    "northern": ("en_GB-northern_english_male-medium", "CC-BY-SA-4.0"),
    "ljspeech": ("en_US-ljspeech-high", "public-domain"),
    "norman": ("en_US-norman-medium", "public-domain"),
}
ACCENTS = {"gb": "British", "us": "American"}
FUNCTION_WORDS = set(
    "a an the and or but if so than that this these those of to in on at by for from with about is are was were be "
    "been am do does did have has had will would can could shall should may might must i you he she it we they me "
    "him her us them my your his its our their there here not no too very just also then when where who which what "
    "how why because while until some any each".split()
)
VOWELS = "aeiouɑɐɒæəɘɚɛɜɝɞɪɨɔɵɤʊʉʌyøœ"
PAUSE_S = 0.45
BITRATE = 64


def load_voice(name, cache):
    if name not in cache:
        model = VOICES[name][0]
        path = VOICE_DIR / f"{model}.onnx"
        if not path.exists():
            VOICE_DIR.mkdir(parents=True, exist_ok=True)
            download_voice(model, VOICE_DIR)
        cache[name] = PiperVoice.load(path)
    return cache[name]


def parse(path):
    head, lines = {}, []
    for raw in path.read_text(encoding="utf-8").splitlines():
        if not raw.strip():
            continue
        spoken = re.match(r"^([AB])\|\s*(.+)$", raw)
        if spoken:
            lines.append((spoken.group(1), spoken.group(2).strip()))
        else:
            key, _, value = raw.partition(":")
            head[key.strip()] = value.strip()
    speakers = {}
    for item in head["voices"].split(","):
        letter, rest = item.strip().split("=")
        label, voice = rest.split(":")
        speakers[letter] = (label, voice)
    return head, speakers, lines


def say(voice, text):
    pcm = np.concatenate([chunk.audio_float_array for chunk in voice.synthesize(text)])
    #trim the silence Piper leaves around a sentence
    loud = np.flatnonzero(np.abs(pcm) > 0.01)
    rate = voice.config.sample_rate
    if len(loud):
        pad = int(rate * 0.08)
        pcm = pcm[max(0, loud[0] - pad): loud[-1] + pad]
    return pcm, rate


def mp3(pcm, rate):
    encoder = lameenc.Encoder()
    encoder.set_bit_rate(BITRATE)
    encoder.set_in_sample_rate(rate)
    encoder.set_channels(1)
    encoder.set_quality(2)
    data = (np.clip(pcm, -1, 1) * 32767).astype(np.int16)
    return bytes(encoder.encode(data.tobytes()) + encoder.flush())


def phones_of(voice, word):
    symbols = [s for sentence in voice.phonemize(word) for s in sentence]
    return [s for s in symbols if s.isalpha() and s not in "ˈˌːˑ"]


def word_features(voice, text, pcm, rate):
    #timings are estimated: each word gets a share of the sentence by its number of sounds
    tokens = text.split()
    phones = [phones_of(voice, token.strip(".,?!;:")) for token in tokens]
    weights = np.array([max(1, len(p)) for p in phones], dtype=float)
    edges = np.concatenate([[0.0], np.cumsum(weights) / weights.sum()]) * len(pcm) / rate
    level = lambda a: 20 * np.log10(max(float(np.sqrt(np.mean(a ** 2))) if len(a) else 0.0, 1e-6))
    mean_db = level(pcm)
    words = []
    for i, token in enumerate(tokens):
        start, end = edges[i], edges[i + 1]
        last = phones[i][-1] if phones[i] else ""
        following = phones[i + 1][0] if i + 1 < len(tokens) and phones[i + 1] else ""
        words.append({
            "t": token,
            "start": int(round(start * 1000)),
            "end": int(round(end * 1000)),
            "durMs": int(round((end - start) * 1000)),
            "gapAfterMs": 0,
            "rmsRelDb": round(level(pcm[int(start * rate): int(end * rate)]) - mean_db, 1),
            "f0RelSt": None,
            "cls": "function" if token.lower().strip(".,?!;:") in FUNCTION_WORDS else "content",
            "nPhones": len(phones[i]),
            "finalStop": bool(last) and last in "ptkbdgɡʔ",
            "linkedNext": bool(last) and last not in VOWELS and bool(following) and following in VOWELS
            and not token.endswith((".", ",", "?", "!")),
            "lastPhone": last,
        })
    return words


def build(path, cache):
    head, speakers, lines = parse(path)
    key = path.stem
    out = OUT / "build" / key
    (out / "clips").mkdir(parents=True, exist_ok=True)
    segments, full, cursor, rate = [], [], 0.0, None
    for idx, (letter, text) in enumerate(lines):
        label, voice_name = speakers[letter]
        voice = load_voice(voice_name, cache)
        pcm, voice_rate = say(voice, text)
        if rate is None:
            rate = voice_rate
        assert voice_rate == rate, "voices in one lesson must share a sample rate"
        clip = f"clips/{idx + 1:03d}.mp3"
        (out / clip).write_bytes(mp3(pcm, rate))
        seconds = len(pcm) / rate
        segments.append({
            "idx": idx, "part": 0, "speaker": label, "text": text,
            "startMs": int(round(cursor * 1000)), "endMs": int(round((cursor + seconds) * 1000)),
            "clip": clip, "confidence": 1.0, "words": word_features(voice, text, pcm, rate),
        })
        pause = np.zeros(int(rate * PAUSE_S), dtype=pcm.dtype)
        full += [pcm, pause]
        cursor += seconds + PAUSE_S
    (out / "full.mp3").write_bytes(mp3(np.concatenate(full), rate))
    licences = {VOICES[v][1] for _, v in speakers.values()}
    shared = "CC-BY-SA-4.0" if "CC-BY-SA-4.0" in licences else "public-domain"
    lesson = {
        "key": key,
        "title": f"{head['title']} ({ACCENTS[head['accent']]})",
        "section": int(head["section"]),
        "level": head["level"],
        "source": "llsystem-original",
        "license": f"original text, TTS voice {shared}",
        "fullAudio": "full.mp3",
        "fullDurationMs": int(round(cursor * 1000)),
        "segments": segments,
    }
    (out / "lesson.json").write_text(json.dumps(lesson, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{key}: {len(segments)} sentences, {cursor:.0f}s")
    return key, [n.strip() for n in head.get("names", "").split(",") if n.strip()]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--only", help="build one lesson key")
    args = parser.parse_args()
    cache, names = {}, {}
    names_file = OUT / "names.json"
    if names_file.exists():
        names = json.loads(names_file.read_text(encoding="utf-8"))
    for path in sorted(SCRIPTS.glob("*.txt")):
        if args.only and path.stem != args.only:
            continue
        key, lesson_names = build(path, cache)
        names[key] = lesson_names
    names_file.write_text(json.dumps(names, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
