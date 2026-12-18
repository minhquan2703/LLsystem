# Plan: Nghe chép chính tả (Dictation) — English/IELTS

> Lập: 2026-11-30. **Trạng thái 2026-12-02: ĐÃ CODE và kiểm thử đủ web, mobile, backend, cơ sở dữ liệu** (xem mục "Đã triển khai" ngay bên dưới). Phần còn lại của tài liệu là kế hoạch ban đầu, giữ để tham khảo.

## Đã triển khai (2026-12-02)

- **Dữ liệu (2026-12-03):** đủ 16 bài Cambridge 10 (Test 1 đến 4, mỗi test 4 Section), 537 câu, dùng nội bộ theo quyết định ở mục 1b-2. Dựng bằng `prosody-service/build_lesson.py` (cả loạt: `build_all.py`): nhận diện âm vị trên cả file audio, dò vị trí từng câu của audioscript, căn chỉnh mịn bằng forced alignment, tính đặc trưng âm học từng từ (độ dài, độ to, F0, khoảng lặng, nối âm, âm cuối), cắt clip. Không câu nào căn thất bại; 2 câu dưới ngưỡng tin cậy 0,55 đã đối chiếu bằng chuỗi âm vị, khớp lời. Điểm tin cậy không bắt được lỗi gõ nhỏ trong audioscript, nên vẫn cần người nghe rà.
- **Backend** (`backend-official/src/modules/listening/`): 4 bảng (`listening_lessons`, `listening_segments`, `dictation_sessions`, `dictation_attempts`), 14 endpoint dưới `/api/v1/listening`. Bộ chấm là hàm thuần (`dictation-grader.ts`), tổng hợp thống kê và hồ sơ nghe ở `listening-stats.ts`. Chống gửi trùng (cửa sổ 3 giây, khóa dòng phiên), giới hạn tần suất, link audio có chữ ký và hết hạn, đáp án không bao giờ lộ trước khi cho xem.
- **Điểm mới (mục 1c, Tầng 1):** mỗi từ đáp án mang cờ âm học (`short_word`, `weak_energy`, `linked_speech`, `final_stop`); tổng kết cuối bài và hồ sơ nghe tính tỉ lệ sót theo từng cờ, sinh nhận xét khi tỉ lệ sót cao hơn mức chung đủ ngưỡng. Tầng 2 và 3 chưa làm.
- **Web:** `/listening` (danh sách, lọc, tìm, hồ sơ nghe) và `/listening/[lessonId]` (luyện, tổng kết). i18n vi, en, zh. Phím tắt: Ctrl nghe lại, Enter nộp hoặc câu tiếp, Alt+←, Alt+↑/↓, Alt+H, Alt+R.
- **Mobile Flutter:** tab "Nghe chép" và màn luyện, tổng kết theo kiến trúc MVVM sẵn có; phát audio bằng `just_audio`.
- **Chạy và kiểm thử:** shortcut Start LLSYSTEM (IIS Express làm cổng, xem `iis/README.md`). Kiểm thử: 126 unit backend, 47 tích hợp trên cơ sở dữ liệu thật, 20 bước trình duyệt thật qua IIS, 62 test Flutter.
- **Điều chưa làm:** nghe rà thủ công 15 bài mới, chế độ điền chỗ trống, đẩy từ sai vào SRS, shadowing nối với Speaking, kiểm thử trên Android/iOS thật.
- **Môi trường:** đã chuyển sang Supabase (DB và bucket private) sau khi project được khôi phục; chế độ offline bằng Postgres di động và audio trên đĩa vẫn giữ làm phương án dự phòng.

## Cấp điền từ (2026-12-08)

App Flutter có cấp này từ 2026-12-10, đã chạy thử trên máy ảo Android (gợi ý, chấm từng ô, đổi cấp, xem đáp án).

- Hai cấp: điền từ và chép cả câu. Cấp chọn đáp án và đánh dấu từ đang học: hoãn.
- Chỗ trống tính một lần cho mỗi phiên và lưu ở `dictation_sessions.blanks`.
- Trọng số chọn từ và tỷ lệ ẩn 50% là do đặt tay, chưa được kiểm chứng bằng người học.

## 1. Mục tiêu

User nghe một bài listening, chia thành từng câu (segment), nghe lại bao nhiêu lần tùy thích rồi gõ lại chính xác từng từ. Hệ thống chấm từng từ (đúng / sai chính tả / thiếu / thừa), thống kê loại lỗi hay mắc, đẩy từ sai vào ôn tập.

Liên hệ IELTS: phần Listening chủ yếu là gap-fill và rất hay bắt lỗi chính tả (tên riêng, số, ngày tháng, đuôi -s/-ed). Dictation luyện đúng kỹ năng đó.

## 1b. Quyết định đã duyệt (2026-12-01)

- **Xem đáp án = tùy chọn của user** (lưu theo user, đổi được ngay trong màn luyện):
  - `Xem ngay`: nộp lần 1 hiện đáp án + tô màu luôn.
  - `Sửa trước` (mặc định): lần 1 chỉ đánh dấu vị trí sai, cho sửa; lần sau mới hiện đáp án.
  - Luôn có nút "Xem đáp án" để bỏ qua bất cứ lúc nào; câu đó ghi nhận `revealed = true`.
  - Thống kê tách riêng "đúng ngay lần 1" để 2 chế độ vẫn so sánh được.
- **Sai chính tả = sai hoàn toàn** (không có nửa điểm); chỉ phân loại riêng (`spelling`) để thống kê.
- **Web trước, Flutter sau.**

## 1b-2. Quyết định nguồn dữ liệu MVP (2026-12-02)

User chốt: **dùng audio sách Cambridge IELTS làm MVP** vì đồ án chỉ báo cáo nội bộ (trường + giáo viên), phi thương mại, xong thì bỏ. Ràng buộc đi kèm:
- Audio + transcript đặt ở `listening-private/` (đã `.gitignore`), **không commit, không đẩy GitHub**, không đưa vào phụ lục báo cáo công khai.
- Lưu trữ khi chạy: bucket **private** + signed URL (KHÔNG dùng bucket public như `speaking-audio`).
- Không lấy audio từ web đăng lại không phép; chỉ dùng file user có từ sách đã mua.
- Thiết kế **không phụ thuộc nguồn** (`source`, `license` trên lesson) để sau này thay bằng TTS/VOA/OpenLearn mà không đổi code.
- Audio Cambridge là bản ghi cả bài (Section 1–4, có hướng dẫn và khoảng nghỉ) → cần cắt theo câu bằng forced alignment với transcript (dùng `prosody-service`). Giọng người thật nên hợp với tính năng chẩn đoán nghe (mục 1c).
- Nếu sau này đưa lên mạng công khai: **phải gỡ toàn bộ dữ liệu Cambridge** và thay bằng nguồn tự sinh/giấy phép mở (mục 2).

## 1c. Điểm mới (đã duyệt 2026-12-02): chẩn đoán "vì sao nghe sót"

Dictation thuần thì app nào cũng có. Điểm khác biệt: gắn **đặc trưng âm học cho từng từ** (độ dài ms, độ to tương đối, có nhấn hay không, có nối âm với từ sau không, âm cuối là phụ âm tắc không, từ chức năng hay từ nội dung) bằng `prosody-service` (đã trả mốc thời gian từ + âm vị, F0, nPVI). Đối chiếu với lỗi của user để ra chẩn đoán kiểu "sót 78% từ chức năng < 150 ms", "mất -s/-ed khi từ sau bắt đầu bằng nguyên âm".

- **Tầng 1 (MVP, làm ngay):** chẩn đoán lỗi theo đặc trưng âm học + hồ sơ nghe lưu vào `personalization` (mức âm vị hiện chưa có).
- **Tầng 2:** từ hồ sơ tự chọn câu luyện đúng hiện tượng hay sót; đo "ngưỡng tốc độ nghe" bằng cách tự tăng/giảm playbackRate.
- **Tầng 3 (mở rộng):** shadowing — đọc lại câu vừa chép, so bằng pipeline Speaking; kiểm chứng giả thuyết "không nghe ra dạng rút gọn thì cũng không nói ra".
- **Hệ quả thiết kế (bắt buộc từ đầu):** `listening_segments.words` JSONB `[{word,start,end,durMs,rms,stressed,linked,class,...}]` tính 1 lần lúc seed; `dictation_attempts.diff` lưu lỗi theo từng từ kèm loại lỗi.
- **Rủi ro/trung thực:** giả thuyết chưa kiểm chứng (đo trên log thật, số mẫu nhỏ → trình bày là phân tích khám phá); heuristic nhận hiện tượng có thể sai → đánh giá trên tập ví dụ gắn nhãn tay; TTS đọc "sạch" hơn người thật nên tính năng này cần giọng người thật.
- **Điều kiện tiên quyết:** kiểm độ chính xác mốc thời gian từ của `prosody-service` trên audio mẫu trước; nếu không đủ tin cậy thì xem lại hướng.

## 2. Bài toán dữ liệu — giải thế nào

Mỗi bài cần 3 thứ: **audio + transcript chính xác 100% + timestamp từng câu**. Transcript sai là hỏng cả tính năng, vì chấm user theo đáp án sai.

### Kết quả khảo sát nguồn (2026-12-01)

| # | Nguồn | Bản quyền (đã kiểm) | Transcript | Timestamp | Hợp IELTS | Kết luận |
|---|---|---|---|---|---|---|
| 1 | **VOA Learning English** (kho lưu trữ) | Public domain cho nội dung VOA tự sản xuất, ghi nguồn "VOA". **Loại trừ** nội dung AP/Reuters/AFP | Toàn văn trên trang + MP3 64/128 kbps. Gần như nguyên văn nhưng trang không cam kết → phải QA | Không có → forced-align bằng `prosody-service` | Giọng người thật, chậm, giọng Mỹ, độc thoại tin tức/khoa học (giống S2/S4) | **Nguồn chính cho giọng người thật** |
| 2 | **Tự sinh: Gemini script + TTS từng câu** | Mình sở hữu | Đúng tuyệt đối | Có sẵn | Phủ được S1/S3 hội thoại, giọng Anh-Anh | **Nguồn chính cho hội thoại** |
| 3 | LibriSpeech (CC BY 4.0) / Common Voice (CC0) | Mở | Đã chia câu | Có | Ít (sách nói, câu rời) | Bài dễ / khởi động *(chưa kiểm lại đợt này, theo hiểu biết sẵn có)* |
| 4 | Tatoeba | Giấy phép **từng bản ghi** (CC BY / BY-SA / BY-NC / không giấy phép) | Câu ngắn | Không cần | Ít | Chỉ lấy bản ghi CC BY nếu cần câu ngắn |
| 5 | Spoken Wikipedia Corpora | CC BY-SA 4.0, audio theo từng người đọc | Có căn sẵn một phần | Có (một phần) | Đọc bách khoa, dài | Ưu tiên thấp |
| ✗ | Cambridge IELTS, BBC, TED | Có bản quyền / NC-ND | — | — | — | **Không dùng** |
| ✗ | BASE (bài giảng Anh) | Cấm tái sản xuất trong tài liệu giảng dạy | — | — | — | **Không dùng** |
| ✗ | Santa Barbara Corpus | CC BY-ND (cấm phái sinh) | — | — | — | **Không dùng** (cắt clip là phái sinh) |
| ✗ | LDC Fisher / CALLHOME | Giấy phép LDC trả phí | — | — | — | **Không dùng** |

Ghi chú VOA:
- Bài mới nhất thấy trên các chuyên mục là **03/2025**; sau đó VOA ngừng ra bài. Phần lưu trữ vẫn còn, nhiều năm nội dung, đủ dùng.
- Bài có dòng "reported for the Associated Press… adapted for VOA Learning English" có nguồn gốc từ AP → **bỏ qua**, chỉ lấy bài VOA tự viết (Words and Their Stories, khoa học, sức khỏe, v.v.). Cần lọc tự động theo dòng ghi công cuối bài.
- Đã tải thử 1 file MP3 64 kbps: khoảng 2 MB, khoảng 4,3 phút (ước tính từ bitrate).
- Tiêu chí QA: chạy ASR trên audio, so WER với văn bản; câu lệch thì loại hoặc sửa tay.

Ghi chú TTS:
- Gemini 3.8 Flash TTS: tối đa 2 người nói mỗi request. Theo bài viết bên thứ ba, free tier đến 31/12/2026 → **cần kiểm trang giá chính thức**, nếu đúng thì nên sinh dữ liệu trong tháng 12.
- Kokoro-82M: Apache 2.0, có giọng Anh-Anh (`bf_*`, `bm_*`), chạy CPU local. Chưa xác nhận giấy phép riêng của voicepack.

### Pipeline nguồn A (chi tiết)

```
Gemini (JSON schema)              TTS mỗi câu                 Hậu xử lý                  Lưu
───────────────────────          ─────────────────          ───────────────────        ─────────────────
section, topic, level   ──►      segment[i].text      ──►   đo duration, chuẩn hóa ──►  Supabase bucket
speakers[], segments[]           + voice theo speaker       loudness, ghép full        listening-audio
{speaker, text}                  ──► clip_i.wav/mp3         audio + offset từng câu     + rows trong DB
```

- **Script**: prompt Gemini sinh theo 4 dạng IELTS: S1 hội thoại điền form (tên, số điện thoại, ngày tháng, đánh vần), S2 độc thoại đời sống, S3 thảo luận học thuật 2–3 người, S4 bài giảng. Trả JSON có `speaker` cho từng câu. Thêm ràng buộc: câu dài 6–20 từ, có số/tên riêng (S1), có từ vựng học thuật theo level.
- **Kiểm script tự động** (dùng số để chặn lỗi LLM, giống nguyên tắc ở Speaking): đếm từ/câu, kiểm tra không có ký tự lạ, `franc` = eng, không trùng bài đã có (so khớp n-gram).
- **TTS** (chọn 1, nên spike thử 2 cái đầu):
  1. **Gemini TTS**: đã có API key, hỗ trợ nhiều giọng. Cần kiểm tra lại tên model và quota free hiện tại trên AI Studio trước khi dùng.
  2. **Kokoro-82M** (open-source, Apache 2.0): chạy CPU local, miễn phí, có giọng Anh-Anh và Anh-Mỹ. Viết script Python cạnh `prosody-service/`.
  3. Không dùng `speechSynthesis` của browser (không ra file, giọng khác nhau theo máy) và không dùng `edge-tts` (vi phạm ToS).
- **Vì sao TTS từng câu thay vì cả bài**: timestamp có sẵn ngay khi tạo, không cần forced alignment. Muốn nghe cả bài thì ghép các clip kèm khoảng lặng 300–600ms, offset tính được chính xác.
- **Điểm yếu cần thừa nhận** (ghi vào báo cáo): TTS không có tiếng ồn, không ngập ngừng, không nói chồng lời như đề thật. Giảm bớt bằng cách: chỉnh tốc độ 0.9–1.15x, xen giọng Anh/Úc/Mỹ, (stretch) trộn tiếng ồn nền nhẹ cho bài level cao. Nguồn B bù giọng người thật.

### Pipeline nguồn B/C (giai đoạn sau)

Audio dài + transcript → **tận dụng `prosody-service/alignment.py`** (wav2vec2 forced alignment đã có) để lấy timestamp từng từ → cắt câu theo dấu câu trong transcript → người duyệt nghe lại → `status = published`. Phần này cho thấy hạ tầng của Speaking được dùng lại.

## 3. Data model (module mới `listening/`)

```
listening_lessons
  id, title, section (1|2|3|4|null), level (A2..C1 / band), source ('generated'|'voa'|'librispeech'|...),
  license, sourceUrl, fullAudioUrl, durationMs, status ('draft'|'published'), createdAt

listening_segments
  id, lessonId FK, idx, speaker, text (đáp án gốc), startMs, endMs (offset trong full audio),
  clipUrl, wordCount

dictation_attempts            -- 1 lần nộp cho 1 segment
  id, userId, segmentId, typedText, accuracy (0..1),
  diff JSONB [{expected, typed, op: 'match'|'spelling'|'missing'|'extra'|'substitution'}],
  replayCount, playbackRate, hintsUsed, durationMs, createdAt

dictation_sessions (tùy chọn) -- 1 lần làm cả bài, dùng cho resume + tổng điểm
  id, userId, lessonId, currentIdx, status, startedAt, finishedAt
```

Có thể dùng lại pattern draft/resume của vocab-practice cho `dictation_sessions`.

## 4. Chấm điểm: thuật toán xác định, KHÔNG dùng LLM

1. **Chuẩn hóa** cả đáp án và bài gõ: lowercase, bỏ dấu câu, gộp khoảng trắng, nháy cong → nháy thẳng.
2. **Bảng tương đương**: `colour/color`, `15/fifteen`, `don't/do not`, `ok/okay`, `Mr/Mister`… Không tính lỗi nhưng vẫn ghi nhận.
3. **Căn từ (word alignment)**: edit distance (Levenshtein) trên **mảng token**, truy vết ra chuỗi thao tác match / substitute / insert / delete.
4. **Phân loại substitute**: nếu khoảng cách ký tự giữa 2 từ ≤ 1–2 (theo độ dài từ) thì là `spelling`, nếu không thì là `substitution` (nghe nhầm từ).
5. **Gắn nhãn loại lỗi** (đây là phần "insight" cho hội đồng): thiếu mạo từ / từ chức năng (`a, the, of, to`), thiếu đuôi `-s/-ed`, sai số, sai tên riêng, nối âm (gõ 2 từ thành 1).
6. `accuracy = match / số từ đáp án`. Lưu `diff` để vẽ lại UI và làm thống kê.

Lý do không dùng LLM: chấm chính tả cần chạy ra cùng một kết quả mỗi lần, cần giải thích được và chạy ngay tức thì. Gemini không đáp ứng được cả ba yêu cầu này, và nó là bài toán đã có lời giải chuẩn. LLM chỉ dùng ở khâu **tạo dữ liệu**.

## 5. UI / UX (`frontend/src/app/listening/`)

- **Danh sách bài**: lọc theo section, level, nguồn; hiện % hoàn thành.
- **Màn luyện**: phát segment hiện tại; phím tắt (`Ctrl` = nghe lại, `Ctrl+←` = lùi 2s, `Enter` = nộp); tốc độ 0.75 / 1 / 1.25 (`audio.playbackRate`); gợi ý (hiện chữ cái đầu mỗi từ, có tính vào điểm); bộ đếm số lần nghe lại.
- **Sau khi nộp**: diff màu (xanh = đúng, vàng = sai chính tả, đỏ = thiếu, gạch ngang = thừa), cho thử lại hoặc qua câu kế.
- **Cuối bài**: transcript đầy đủ kèm highlight lỗi, nghe lại cả bài, bảng loại lỗi.
- **Chế độ gap-fill** (giai đoạn 5): chỉ ẩn 1–3 từ khóa mỗi câu, giống đề IELTS thật. Dùng lại cùng data và cùng grader.
- **Phát đoạn**: dùng clip riêng từng câu (`clipUrl`) để chính xác. Nếu phát đoạn từ full audio thì `timeupdate` lệch khoảng 250ms, phải tự canh `endMs` bằng `requestAnimationFrame`.

## 6. Tích hợp với phần đã có

- Từ sai nhiều lần → thêm vào `english-words` / vocab-practice (SRS).
- Dashboard (lane IELTS English): thêm card Listening cạnh Vocab và Speaking.
- **Shadowing** (stretch): sau khi chép xong một câu, bấm "đọc lại" → gửi sang pipeline Speaking/prosody, so nhịp với clip gốc. Tạo được vòng nối Listening → Speaking, là điểm mạnh cho đồ án.
- Storage: bucket `listening-audio` **phải public** (cùng lỗi đã gặp với `speaking-audio`), hoặc làm signed URL luôn (bài tập 2 trong mentor mode).

## 7. Lộ trình

| GĐ | Nội dung | Kết quả kiểm chứng | Ước lượng |
|---|---|---|---|
| **0. Spike dữ liệu** | Script sinh 1 bài S1 + 1 bài S4: Gemini → TTS (thử Gemini TTS và Kokoro) | Tự nghe: giọng đủ tự nhiên? Số/tên đọc đúng? Chi phí/quota? **Chốt TTS** | 1–2 ngày |
| **1. Backend + seed** | Module `listening/` (entities, migration, GET lessons/segments), `npm run seed:listening` sinh 20 bài (5 mỗi section), upload bucket | Gọi API ra bài có clipUrl phát được | 3–4 ngày |
| **2. Grader** | `dictation-grader.ts` hàm thuần + **unit test jest đầy đủ** (tương đương, spelling, missing/extra, số) | Test xanh, phủ các ca biên | 2 ngày |
| **3. Frontend luyện** | Trang danh sách + màn luyện + diff + phím tắt + tốc độ; POST attempt | Làm trọn 1 bài end-to-end | 4–5 ngày |
| **4. Thống kê + SRS** | Phân loại lỗi, trang thống kê, đẩy từ sai vào SRS, card dashboard | Thấy "bạn hay mất đuôi -s" | 3 ngày |
| **5. Mở rộng** | Gap-fill mode, import VOA bằng alignment, i18n vi/en, shadowing | Tùy thời gian | — |

## 8. Rủi ro

- **Chất lượng TTS** đọc số, tên riêng, từ viết tắt: spike ở GĐ0 phải test riêng ("15th of March", "Ms Kowalski", "B-R-O-W-N"). Có thể phải ghi phiên âm riêng cho phần đọc (`ttsText` khác `text`).
- **Transcript ≠ audio** (TTS đọc khác văn bản): kiểm tự động bằng cách cho Whisper/Gemini nghe lại clip, so WER với `text`. Lệch thì regenerate. Đây là bước QA đo được, nên đưa vào báo cáo.
- **Quota Gemini** khi seed hàng loạt: seed theo lô, idempotent (chạy lại không tạo trùng, bỏ qua bài đã có).
- **Bảng tương đương thiếu ca** thì user bị chấm oan. Cho nút "báo chấm sai" và lưu lại để bổ sung bảng.

## 9. Gợi ý bài tập (mentor mode)

Tính năng này có 2 phần hợp làm bài tập tự code (không phải code hộ):
- **Grader (GĐ2)**: Levenshtein trên token + truy vết + phân loại. Luyện thuật toán DP và viết unit test, đúng chỗ đang yếu ở bài 1.
- **Seed idempotent (GĐ1)**: chạy lại không trùng, crash giữa chừng thì chạy tiếp được. Cùng họ vấn đề consistency với bài 1.
