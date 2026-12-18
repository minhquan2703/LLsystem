# Learning data

All words, questions and listening scripts here were written for LLsystem. Nothing is copied from a dictionary or a course book.

## Files

| Folder | Content | One line is |
|---|---|---|
| `vocab/<topic>.txt` | vocabulary by topic | `lemma|pos|level|tier|glossEn|glossVi|synonyms|example` |
| `speaking/questions.txt` | IELTS style speaking questions | `part|topic|question|cue card points` |
| `listening/<key>.txt` | dictation lessons | `A| sentence` or `B| sentence` |

## Load into the database

Run in `backend-official`. The vocab and speaking seeders only add what is missing, and `--dry-run` writes nothing.

```
npm run seed:vocab
npm run seed:speaking
```

Editing a line that is already in the database does not update it.

Listening lessons need audio first. Run from the repository root:

```
python -m venv .local/tts-venv
.local/tts-venv/Scripts/pip install piper-tts lameenc numpy
.local/tts-venv/Scripts/python prosody-service/build_tts_lesson.py
cd backend-official
npm run seed:listening -- --dir ../../.local/listening-original/build
```

## Voice credits

Audio is made with [Piper](https://github.com/OHF-Voice/piper1-gpl) and voices from [piper-voices](https://huggingface.co/rhasspy/piper-voices).

| Voice | Accent | Licence of the recordings |
|---|---|---|
| en_GB-cori-high | British | public domain (LibriVox) |
| en_GB-northern_english_male-medium | British | CC BY-SA 4.0, [OpenSLR 83](http://www.openslr.org/83/) |
| en_US-ljspeech-high | American | public domain (LJ Speech) |
| en_US-norman-medium | American | public domain (LibriVox) |

Lessons that use the northern English voice must keep this credit.
