import argparse
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

import numpy as np
import soundfile as sf
import torch
from num2words import num2words
from torchaudio.functional import forced_align, merge_tokens

import alignment
import rhythm

SAMPLE_RATE = alignment.SAMPLE_RATE
FRAME = alignment.FRAME_SECONDS
CHUNK_SECONDS = 20.0
CONTEXT_SECONDS = 2.0
FINE_PAD_FRAMES = 8
CLIP_PAD_BEFORE = 0.18
CLIP_PAD_AFTER = 0.30
LOW_CONFIDENCE = 0.55
MAX_ONSET_GAP = 0.25
TAIL_PAD = 0.12

LETTER_NAMES = {
    "a": "ay", "b": "bee", "c": "see", "d": "dee", "e": "ee", "f": "eff", "g": "gee", "h": "aitch",
    "i": "eye", "j": "jay", "k": "kay", "l": "el", "m": "em", "n": "en", "o": "oh", "p": "pee",
    "q": "cue", "r": "ar", "s": "ess", "t": "tee", "u": "you", "v": "vee", "w": "double you",
    "x": "ex", "y": "why", "z": "zed",
}
DIGIT_WORDS = ["oh", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"]

FUNCTION_WORDS = set(
    """a an the and or but if so than that this these those of to in on at by for from with about into
    over after before between under as is are was were be been being am do does did have has had will would
    can could shall should may might must i you he she it we they me him her us them my your his its our their
    mine yours hers ours theirs there here not no nor too very just also then when where who whom whose which what
    how why because while until since through during without within upon off up down out some any each every""".split()
)

CURRENCY = {"£": "pounds", "$": "dollars", "€": "euros"}
UNIT_WORDS = {"km": "kilometres", "kg": "kilograms", "cm": "centimetres", "mm": "millimetres", "ok": "okay"}
SPOKEN_CAPS = {"NOT": "not", "STEP": "step"}


def speak_token(token, overrides):
    core = token.strip(".,?!;:\"'()[]“”‘’…")
    if not core:
        return ""
    if core in overrides:
        return overrides[core]
    low = core.lower()

    if core in SPOKEN_CAPS:
        return SPOKEN_CAPS[core]
    if re.fullmatch(r"(?:[A-Za-z0-9]-){2,}[A-Za-z0-9]", core):
        return " ".join(DIGIT_WORDS[int(c)] if c.isdigit() else LETTER_NAMES[c.lower()] for c in core if c != "-")
    time_match = re.fullmatch(r"(\d{1,2}):(\d{2})", core)
    if time_match:
        hour = num2words(int(time_match.group(1)), lang="en_GB")
        minute = int(time_match.group(2))
        return f"{hour} o'clock" if minute == 0 else f"{hour} {num2words(minute, lang='en_GB').replace('-', ' ')}"
    decade = re.fullmatch(r"(\d{4})s", core)
    if decade:
        spoken = num2words(int(decade.group(1)), to="year", lang="en_GB").replace("-", " ").replace(",", "")
        return spoken[:-1] + "ies" if spoken.endswith("y") else spoken + "s"
    plural_acronym = re.fullmatch(r"([A-Z]{2,})s", core)
    if plural_acronym:
        names = [LETTER_NAMES[c.lower()] for c in plural_acronym.group(1)]
        return " ".join(names[:-1] + [names[-1] + "s"])
    if low in UNIT_WORDS:
        return UNIT_WORDS[low]
    if core[0] in CURRENCY and re.fullmatch(r".\d[\d,]*(?:\.\d+)?", core):
        amount = core[1:].replace(",", "")
        return num2words(float(amount) if "." in amount else int(amount), lang="en_GB").replace("-", " ").replace(",", "") + " " + CURRENCY[core[0]]
    if re.fullmatch(r"\d{1,3}(?:,\d{3})+", core):
        return num2words(int(core.replace(",", "")), lang="en_GB").replace("-", " ").replace(",", "")
    if re.fullmatch(r"0\d+|\d{6,}", core):
        return " ".join(DIGIT_WORDS[int(d)] for d in core)
    if re.fullmatch(r"\d+", core):
        return num2words(int(core), lang="en_GB").replace("-", " ").replace(",", "")
    if re.fullmatch(r"\d+(?:st|nd|rd|th)", low):
        return num2words(int(re.sub(r"\D", "", core)), to="ordinal", lang="en_GB").replace("-", " ")
    if re.search(r"\d", core) and re.fullmatch(r"[A-Z0-9]+", core):
        parts = []
        for char in core:
            parts.append(DIGIT_WORDS[int(char)] if char.isdigit() else LETTER_NAMES[char.lower()])
        return " ".join(parts)
    if re.fullmatch(r"[A-Z]{2,}", core):
        return " ".join(LETTER_NAMES[c.lower()] for c in core)
    if "-" in core:
        return " ".join(speak_token(part, overrides) for part in core.split("-") if part)
    return re.sub(r"[^A-Za-z']", " ", core).strip()


def decode_audio(src, workdir):
    import imageio_ffmpeg

    ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
    wav = workdir / "full.wav"
    subprocess.run([ffmpeg, "-y", "-i", str(src), "-ar", str(SAMPLE_RATE), "-ac", "1", "-c:a", "pcm_s16le", str(wav)],
                   check=True, capture_output=True)
    data, sr = sf.read(str(wav), dtype="float32")
    assert sr == SAMPLE_RATE
    return ffmpeg, wav, data


def compute_emission(audio, cache_path=None):
    if cache_path is not None and cache_path.exists():
        payload = torch.load(cache_path)
        return payload["emission"], payload["blank"]
    processor, model = alignment.load_model()
    chunk = int(CHUNK_SECONDS * SAMPLE_RATE)
    ctx = int(CONTEXT_SECONDS * SAMPLE_RATE)
    pieces = []
    start = 0
    total = len(audio)
    while start < total:
        lo = max(0, start - ctx)
        hi = min(total, start + chunk + ctx)
        inputs = processor(audio[lo:hi], sampling_rate=SAMPLE_RATE, return_tensors="pt")
        with torch.no_grad():
            logits = model(inputs.input_values).logits[0]
        log_probs = torch.log_softmax(logits, dim=-1)

        first = int(round((start - lo) / SAMPLE_RATE / FRAME))
        keep = int(round(min(chunk, total - start) / SAMPLE_RATE / FRAME))
        pieces.append(log_probs[first:first + keep])
        start += chunk
        print(f"  emission {min(start, total) / SAMPLE_RATE:6.1f}s / {total / SAMPLE_RATE:.1f}s", flush=True)
    emission = torch.cat(pieces, dim=0)
    blank = model.config.pad_token_id if model.config.pad_token_id is not None else 0
    if cache_path is not None:
        torch.save({"emission": emission, "blank": blank}, cache_path)
    return emission, blank


def greedy_stream(emission, blank):
    ids = emission.argmax(dim=-1).tolist()
    stream = []
    prev = blank
    for frame, token in enumerate(ids):
        if token != blank and token != prev:
            stream.append((token, frame))
        prev = token
    return stream


MATCH, MISMATCH, GAP = 2, -1, -1


def locate(segment_tokens, stream_ids, cursor):
    m = len(segment_tokens)
    stream = np.asarray(stream_ids[cursor:], dtype=np.int32)
    n = len(stream)
    if m == 0 or n == 0:
        return None
    seg = np.asarray(segment_tokens, dtype=np.int32)
    H = np.zeros((m + 1, n + 1), dtype=np.int32)
    H[0, :] = 0
    for i in range(1, m + 1):
        sub = np.where(stream == seg[i - 1], MATCH, MISMATCH)
        diag = H[i - 1, :-1] + sub
        up = H[i - 1, 1:] + GAP
        base = np.empty(n + 1, dtype=np.int32)
        base[0] = H[i - 1, 0] + GAP
        base[1:] = np.maximum(diag, up)

        idx = np.arange(n + 1, dtype=np.int32)
        H[i, :] = np.maximum.accumulate(base - GAP * idx) + GAP * idx
    end_col = int(H[m, 1:].argmax()) + 1
    best = int(H[m, end_col])

    i, j = m, end_col
    while i > 0 and j > 0:
        score = H[i, j]
        if score == H[i - 1, j - 1] + (MATCH if stream[j - 1] == seg[i - 1] else MISMATCH):
            i, j = i - 1, j - 1
        elif score == H[i - 1, j] + GAP:
            i -= 1
        else:
            j -= 1
    start_col = max(j, 0)
    confidence = max(0.0, best) / (MATCH * m)
    return cursor + start_col, cursor + end_col - 1, confidence


def fine_align(emission, blank, token_ids, lo_frame, hi_frame):
    lo = max(0, lo_frame)
    hi = min(emission.shape[0], hi_frame)
    window = emission[lo:hi]

    repeats = sum(1 for a, b in zip(token_ids, token_ids[1:]) if a == b)
    if window.shape[0] < len(token_ids) + repeats + 1:
        return None
    targets = torch.tensor([token_ids], dtype=torch.int32)
    aligned, scores = forced_align(window.unsqueeze(0), targets, blank=blank)
    spans = merge_tokens(aligned[0], scores[0], blank=blank)
    if len(spans) != len(token_ids):
        return None
    return [((lo + s.start) * FRAME, (lo + s.end) * FRAME) for s in spans]


def db(x):
    return 20.0 * np.log10(max(float(x), 1e-6))


def build_pitch(wav_path):
    import parselmouth

    sound = parselmouth.Sound(str(wav_path))
    pitch = sound.to_pitch(time_step=0.01, pitch_floor=70, pitch_ceiling=450)
    times = pitch.xs()
    values = pitch.selected_array["frequency"]
    return times, values


def word_features(audio, pitch, tokens):
    times, f0 = pitch
    for k, tok in enumerate(tokens):
        nxt = tokens[k + 1] if k + 1 < len(tokens) else None
        gap = max(0.0, nxt["start"] - tok["end"]) if nxt else 0.0
        if nxt and gap < MAX_ONSET_GAP:
            tok["extEnd"] = nxt["start"]
        else:
            tok["extEnd"] = tok["end"] + TAIL_PAD
        tok["gap"] = gap

    rms_db = []
    for tok in tokens:
        lo = int(tok["start"] * SAMPLE_RATE)
        hi = max(int(tok["extEnd"] * SAMPLE_RATE), lo + 1)
        a = audio[lo:hi]
        rms_db.append(db(np.sqrt(np.mean(a ** 2))) if len(a) else -80.0)
    mean_db = float(np.mean(rms_db)) if rms_db else 0.0
    semis = []
    for tok in tokens:
        mask = (times >= tok["start"]) & (times <= tok["extEnd"]) & (f0 > 0)
        vals = f0[mask]
        semis.append(12 * np.log2(np.median(vals) / 100.0) if len(vals) >= 2 else None)
    voiced = [x for x in semis if x is not None]
    median_st = float(np.median(voiced)) if voiced else 0.0

    for k, tok in enumerate(tokens):
        nxt = tokens[k + 1] if k + 1 < len(tokens) else None
        phones = tok["phones"]
        last = phones[-1] if phones else ""
        first_next = nxt["phones"][0] if nxt and nxt["phones"] else ""
        last_base = last.strip("ˈˌːˑ̃ʰʷ")
        tok["durMs"] = int(round((tok["extEnd"] - tok["start"]) * 1000))
        tok["gapAfterMs"] = int(round(tok["gap"] * 1000))
        tok["rmsRelDb"] = round(rms_db[k] - mean_db, 1)
        tok["f0RelSt"] = None if semis[k] is None else round(semis[k] - median_st, 1)
        tok["cls"] = "function" if tok["t"].lower().strip(".,?!;:\"'") in FUNCTION_WORDS else "content"
        tok["nPhones"] = len(phones)
        tok["finalStop"] = bool(last_base) and last_base[0] in "ptkbdgʔ"
        tok["linkedNext"] = bool(nxt) and bool(last_base) and (not rhythm._is_vowel(last)) and rhythm._is_vowel(first_next) and tok["gap"] < 0.04
        tok["lastPhone"] = last_base


def split_display_tokens(text):
    return [t for t in re.split(r"\s+", text.strip()) if t]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--script", required=True)
    ap.add_argument("--root", required=True, help="thư mục gốc để tìm file audio (trường 'audio' trong script)")
    ap.add_argument("--out", required=True)
    args = ap.parse_args()

    script = json.loads(Path(args.script).read_text(encoding="utf-8"))
    out_dir = Path(args.out) / script["key"]
    clip_dir = out_dir / "clips"
    clip_dir.mkdir(parents=True, exist_ok=True)
    audio_src = Path(args.root) / script["audio"]
    print(f"[1/6] giải mã {audio_src.name}")
    ffmpeg, wav_path, audio = decode_audio(audio_src, out_dir)
    duration = len(audio) / SAMPLE_RATE
    print(f"      thời lượng {duration:.1f}s")

    print("[2/6] wav2vec2 emission (lần đầu sẽ tải model ~1.2GB)")
    emission, blank = compute_emission(audio, out_dir / "emission.pt")
    processor, _ = alignment.load_model()
    tokenizer = processor.tokenizer

    print("[3/6] giải mã chuỗi âm vị nghe được")
    stream = greedy_stream(emission, blank)
    stream_ids = [t for t, _ in stream]
    print(f"      {len(stream_ids)} âm vị")


    segments = []
    for part_index, part in enumerate(script["parts"]):
        for seg in part["segments"]:
            segments.append({"part": part_index, **seg})

    print("[4/6] neo vị trí + căn chỉnh mịn từng câu")
    pitch = build_pitch(wav_path)
    results = []
    cursor = 0
    for idx, seg in enumerate(segments):
        overrides = seg.get("spoken", {})
        display = split_display_tokens(seg["text"])
        spoken_by_token = [speak_token(t, overrides) for t in display]
        spoken_text = " ".join(s for s in spoken_by_token if s)
        token_ids, phone_symbols, boundaries = alignment._build_targets(spoken_text, tokenizer)
        if len(token_ids) < 2:
            print(f"  ! câu {idx + 1}: không dựng được âm vị mục tiêu")
            results.append({"idx": idx, "ok": False})
            continue
        found = locate(token_ids, stream_ids, cursor)
        if not found:
            print(f"  ! câu {idx + 1}: hết luồng nghe được")
            results.append({"idx": idx, "ok": False})
            continue
        s_idx, e_idx, conf = found
        s_frame, e_frame = stream[s_idx][1], stream[e_idx][1] + 2
        spans = fine_align(emission, blank, token_ids, s_frame - FINE_PAD_FRAMES, e_frame + FINE_PAD_FRAMES)
        if spans is None:
            spans = fine_align(emission, blank, token_ids, s_frame - 3 * FINE_PAD_FRAMES, e_frame + 3 * FINE_PAD_FRAMES)
        if spans is None:
            print(f"  ! câu {idx + 1}: căn chỉnh mịn thất bại (conf {conf:.2f})")
            results.append({"idx": idx, "ok": False})
            continue


        word_spans = []
        for b in boundaries:
            ws, we = b["phoneme_start"], min(b["phoneme_end"], len(spans))
            if ws < we:
                word_spans.append((spans[ws][0], spans[we - 1][1], phone_symbols[ws:we]))
        spoken_words_per_token = [len(s.split()) for s in spoken_by_token]
        tokens = []
        cursor_word = 0
        for t_index, display_token in enumerate(display):
            count = spoken_words_per_token[t_index]
            group = word_spans[cursor_word: cursor_word + count]
            cursor_word += count
            if not group:
                prev = tokens[-1] if tokens else {"start": spans[0][0], "end": spans[0][0]}
                tokens.append({"t": display_token, "start": prev["end"], "end": prev["end"], "phones": []})
                continue
            phones = [p for g in group for p in g[2]]
            tokens.append({"t": display_token, "start": group[0][0], "end": group[-1][1], "phones": phones})
        word_features(audio, pitch, tokens)
        results.append({
            "idx": idx, "ok": True, "confidence": round(conf, 3), "tokens": tokens,
            "firstStart": tokens[0]["start"], "lastEnd": tokens[-1]["end"],
        })
        cursor = e_idx + 1
        flag = "  <-- THẤP" if conf < LOW_CONFIDENCE else ""
        print(f"  câu {idx + 1:2d}  conf {conf:.2f}  {tokens[0]['start']:6.2f}s-{tokens[-1]['end']:6.2f}s{flag}")

    print("[5/6] cắt clip")
    ok_results = [r for r in results if r["ok"]]
    lesson_segments = []
    for pos, r in enumerate(ok_results):
        prev_end = ok_results[pos - 1]["lastEnd"] if pos > 0 else 0.0
        next_start = ok_results[pos + 1]["firstStart"] if pos + 1 < len(ok_results) else duration
        start = max(r["firstStart"] - CLIP_PAD_BEFORE, (prev_end + r["firstStart"]) / 2 if pos > 0 else 0.0)
        end = min(r["lastEnd"] + CLIP_PAD_AFTER, (r["lastEnd"] + next_start) / 2 if pos + 1 < len(ok_results) else duration)
        start, end = max(0.0, start), min(duration, end)
        clip_name = f"{pos + 1:03d}.mp3"
        subprocess.run([ffmpeg, "-y", "-ss", f"{start:.3f}", "-to", f"{end:.3f}", "-i", str(wav_path),
                        "-ac", "1", "-codec:a", "libmp3lame", "-b:a", "64k", str(clip_dir / clip_name)],
                       check=True, capture_output=True)
        seg = segments[r["idx"]]
        words = []
        for tok in r["tokens"]:
            words.append({
                "t": tok["t"],
                "start": int(round((tok["start"] - start) * 1000)),
                "end": int(round((tok["end"] - start) * 1000)),
                "durMs": tok["durMs"], "gapAfterMs": tok["gapAfterMs"], "rmsRelDb": tok["rmsRelDb"],
                "f0RelSt": tok["f0RelSt"], "cls": tok["cls"], "nPhones": tok["nPhones"],
                "finalStop": tok["finalStop"], "linkedNext": tok["linkedNext"], "lastPhone": tok["lastPhone"],
            })
        lesson_segments.append({
            "idx": pos, "part": seg["part"], "speaker": seg.get("speaker"), "text": seg["text"],
            "startMs": int(round(start * 1000)), "endMs": int(round(end * 1000)),
            "clip": f"clips/{clip_name}", "confidence": r["confidence"], "words": words,
        })

    shutil.copyfile(audio_src, out_dir / "full.mp3")
    lesson = {
        "key": script["key"], "title": script["title"], "section": script["section"], "level": script.get("level"),
        "source": script.get("source"), "license": script.get("license"),
        "fullAudio": "full.mp3", "fullDurationMs": int(round(duration * 1000)), "segments": lesson_segments,
    }
    (out_dir / "lesson.json").write_text(json.dumps(lesson, ensure_ascii=False, indent=2), encoding="utf-8")

    print("[6/6] báo cáo QA")
    low = [s for s in lesson_segments if s["confidence"] < LOW_CONFIDENCE]
    failed = [r["idx"] + 1 for r in results if not r["ok"]]
    lines = [f"{script['key']}: {len(lesson_segments)}/{len(segments)} câu căn được, {len(low)} câu độ tin cậy thấp, thất bại: {failed}"]
    for s in lesson_segments:
        mark = "THẤP " if s["confidence"] < LOW_CONFIDENCE else "     "
        lines.append(f"{mark}#{s['idx'] + 1:02d} conf={s['confidence']:.2f} {s['startMs'] / 1000:7.2f}-{s['endMs'] / 1000:7.2f}s  {s['text'][:70]}")
    (out_dir / "qa.txt").write_text("\n".join(lines), encoding="utf-8")
    print("\n".join(lines[:1]))
    print(f"Xong -> {out_dir}")
    if failed:
        sys.exit(2)


if __name__ == "__main__":
    main()
