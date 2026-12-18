import re

SENTENCE_SPLIT = re.compile(r"(?<=[.?!])[\"”’']?\s+(?=[\"“‘'A-Z0-9£$])")
MIN_WORDS = 8
SOFT_MAX_WORDS = 14
HARD_MAX_WORDS = 28
BREAK_MARK = "||"
GLUE_MARK = "&&"
OVERRIDE_RE = re.compile(r"(\S+?)\[([^\]]+)\]")
LABEL_RE = re.compile(r"^([A-Z][A-Za-z.']*(?: [A-Z][A-Za-z.']*){0,2}):\s+(.*)$")
PUNCT = ".,?!;:\"'()[]“”‘’…"


def clean(text):
    text = text.replace("’", "'").replace("‘", "'").replace("“", '"').replace("”", '"')
    text = text.replace(" – ", ", ").replace(" - ", ", ")
    text = re.sub(r"\s+", " ", text)
    text = re.sub(r"\s+([,.?!;:])", r"\1", text)
    return text.strip()


def words(text):
    return len(text.split())


def break_long(sentence):
    if words(sentence) <= HARD_MAX_WORDS:
        return [sentence]
    chunks = []
    current = ""
    for part in re.split(r"(?<=[,;:])\s+", sentence):
        if current and words(current) >= 12:
            chunks.append(current)
            current = part
        else:
            current = f"{current} {part}".strip()
    if current:
        if chunks and words(current) < 6:
            chunks[-1] = f"{chunks[-1]} {current}"
        else:
            chunks.append(current)
    return chunks


def split_sentences(text):
    sentences = [part.strip() for part in SENTENCE_SPLIT.split(clean(text)) if part.strip()]
    return [chunk for sentence in sentences for chunk in break_long(sentence)]


def strip_overrides(text):
    overrides = {}

    def take(match):
        token = match.group(1)
        overrides[token.strip(PUNCT)] = match.group(2).strip()
        return token

    return OVERRIDE_RE.sub(take, text), overrides


def parse_raw(content):
    lines = [line.rstrip() for line in content.splitlines()]
    labelled = [line for line in lines if line.strip() and LABEL_RE.match(line)]
    non_empty = [line for line in lines if line.strip()]
    items = []
    if non_empty and len(labelled) >= 0.5 * len(non_empty):
        for line in non_empty:
            match = LABEL_RE.match(line)
            if match:
                items.append((match.group(1), match.group(2)))
            elif items:
                items[-1] = (items[-1][0], f"{items[-1][1]} {line.strip()}")
    else:
        paragraph = []
        for line in lines + [""]:
            if line.strip():
                paragraph.append(line.strip())
            elif paragraph:
                items.append((None, " ".join(paragraph)))
                paragraph = []
    return items


def to_segments(items):
    sentences = []
    force = False
    for speaker, text in items:
        text, overrides = strip_overrides(text)
        for position, part in enumerate(text.split(BREAK_MARK)):
            force = force or position > 0
            for glued, piece in enumerate(part.split(GLUE_MARK)):
                for index, sentence in enumerate(split_sentences(piece)):
                    sentences.append((speaker, sentence, overrides, force, glued > 0 and index == 0))
                    force = False
    segments = []
    current = None
    for speaker, sentence, overrides, forced, glued in sentences:
        if forced and current is not None:
            segments.append(current)
            current = None
        if current is None:
            current = {"speakers": [speaker], "text": sentence, "overrides": dict(overrides)}
            continue
        count = words(current["text"])
        if not glued and (count >= SOFT_MAX_WORDS or (count >= MIN_WORDS and count + words(sentence) > HARD_MAX_WORDS)):
            segments.append(current)
            current = {"speakers": [speaker], "text": sentence, "overrides": dict(overrides)}
        else:
            current["text"] = f"{current['text']} {sentence}"
            current["speakers"].append(speaker)
            current["overrides"].update(overrides)
    if current is not None:
        segments.append(current)
    result = []
    for segment in segments:
        distinct = {s for s in segment["speakers"] if s}
        speaker = next(iter(distinct)) if len(distinct) == 1 else ("Both" if distinct else None)
        entry = {"speaker": speaker, "text": segment["text"]}
        if segment["overrides"]:
            entry["spoken"] = segment["overrides"]
        result.append(entry)
    return result
