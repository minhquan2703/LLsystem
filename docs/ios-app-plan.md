# LLsystem iOS — Kế hoạch xây dựng app native

> Lập 2026-09-04. App iOS native (Swift + SwiftUI), dùng lại backend NestJS hiện có.
> Android hoãn — xem mục "Không làm trong plan này".

---

## 1. Mục tiêu & phạm vi

**Mục tiêu kép:**
1. Công cụ tự luyện IELTS dùng hằng ngày trên iPhone 12 Pro Max (dogfooding).
2. Portfolio iOS khớp JD tuyển dụng TPHCM (Swift, SwiftUI, MVVM, async/await, SwiftData, REST, Git).

**Phạm vi port (theo thứ tự ưu tiên):**

| Tính năng | Port? | Lý do |
|---|---|---|
| Auth (login/register/refresh) | ✅ Giai đoạn 1 | Bắt buộc, mọi API khác cần token |
| Speaking Coach | ✅ Giai đoạn 2 | **Tính năng lõi** — mic nằm sẵn trên điện thoại, luyện được mọi lúc |
| Vocab Practice | ✅ Giai đoạn 3 | Phiên ngắn, hợp mobile |
| Progress chart | ✅ Giai đoạn 4 | Swift Charts native, không cần thư viện ngoài |
| SRS tiếng Trung / Quiz / Words / Admin | ❌ | Đã đóng theo pivot English-first |

**Nguyên tắc:** backend giữ nguyên, iOS chỉ là client mới. Không sửa API trừ khi plan ghi rõ.

---

## 2. ⚠️ BLOCKER phải giải quyết trước tiên

### 2.1 Cần máy Mac — không thể tránh
Xcode **chỉ chạy trên macOS**. Không có cách chính thống nào build/chạy app iOS native từ Windows.
(Khác với React Native + Expo EAS Build — build cloud được. Nhưng ta đã chọn Swift native.)

Các lựa chọn:

| Cách | Chi phí | Ghi chú |
|---|---|---|
| **Mac mini M4** (khuyến nghị) | ~14–17 triệu | Rẻ nhất trong dòng Mac, thừa sức cho Xcode |
| MacBook Air M-series cũ | ~10–15 triệu | Máy cũ, kiểm tra còn hỗ trợ macOS mới |
| Cloud Mac (MacinCloud, Scaleway) | ~$20–30/tháng | Dev qua remote desktop, độ trễ khó chịu; hợp dùng thử trước khi mua |
| GitHub Actions macOS runner | Free (repo public) | **Chỉ build CI**, không dev/debug tương tác được |

### 2.2 Cài app lên iPhone thật

| Cách | Chi phí | Hạn chế |
|---|---|---|
| Apple ID free | 0đ | App **hết hạn sau 7 ngày**, phải cắm cáp re-sign lại; tối đa 3 app |
| Apple Developer Program | $99/năm | Provisioning 1 năm, có TestFlight, cài OTA |

→ Giai đoạn học/dev dùng Apple ID free là đủ. Chỉ mua $99 khi muốn dùng thật hằng ngày mà không phải cắm máy mỗi tuần.

### 2.3 Backend phải chạy được trên máy hiện tại
Máy này (`F:\LLsystem`) là **clone mới**: chưa có `backend-official/.env`, chưa `npm install`.

Trước khi động vào iOS:
```bash
cd backend-official && npm install
cp .env.example .env   # rồi điền: PORT, DB_*, JWT_*, SUPABASE_*, GEMINI_*, PROSODY_SERVICE_URL
npm run dev
```
Kiểm tra `GET http://localhost:<PORT>/api/v1/speaking/questions` trả về data.

### 2.4 iPhone gọi được backend trên máy Windows
Hai cái bẫy kinh điển:

1. **`localhost` trên iPhone là chính iPhone**, không phải PC → phải dùng IP LAN của PC:
   ```powershell
   ipconfig   # lấy IPv4 Address, vd 192.168.1.15
   ```
   Base URL iOS: `http://192.168.1.15:<PORT>/api/v1`
   Mở firewall Windows cho port đó (inbound rule), PC và iPhone cùng Wi-Fi.

2. **App Transport Security chặn HTTP thường.** Thêm vào `Info.plist` (chỉ dùng khi dev):
   ```xml
   <key>NSAppTransportSecurity</key>
   <dict>
       <key>NSAllowsLocalNetworking</key>
       <true/>
   </dict>
   ```
   Kèm `NSLocalNetworkUsageDescription`. Khi deploy thật thì dùng HTTPS và bỏ exception này.

---

## 3. Stack & kiến trúc

- **Ngôn ngữ:** Swift 5.9+ · **UI:** SwiftUI · **Target:** iOS 17.0+ (dùng được macro `@Observable`)
- **Kiến trúc:** MVVM (không Clean Architecture — đã chốt bỏ)
- **Concurrency:** `async/await` (không dùng Combine)
- **Persistence:** SwiftData (cache offline) + **Keychain** (token — tuyệt đối không để trong UserDefaults)
- **Chart:** Swift Charts (built-in)
- **Dependency ngoài:** không có. Toàn bộ dùng framework hệ thống.

### Cấu trúc thư mục
```
LLsystemiOS/
├── App/
│   ├── LLsystemApp.swift          // @main, inject AppState
│   └── AppState.swift             // @Observable: trạng thái đăng nhập toàn cục
├── Core/
│   ├── Networking/
│   │   ├── APIClient.swift        // async/await, tự refresh token khi 401
│   │   ├── APIResponse.swift      // envelope { statusCode, message, data }
│   │   ├── APIError.swift         // map AppErrorCode của backend
│   │   └── APIConfig.swift        // baseURL đọc từ xcconfig
│   ├── Storage/
│   │   ├── KeychainStore.swift    // wrapper Security framework
│   │   └── TokenStore.swift       // lưu/đọc access + refresh token
│   └── Audio/
│       ├── AudioRecorder.swift    // AVAudioRecorder → m4a
│       └── SpeechAnalyzer.swift   // tính speechRatio/pause (port từ web)
├── Features/
│   ├── Auth/{Models,ViewModels,Views}/
│   ├── Speaking/{Models,ViewModels,Views}/
│   └── VocabPractice/{Models,ViewModels,Views}/
└── Resources/
```

**Quy ước MVVM:**
- `View` chỉ render + bind, không gọi API trực tiếp.
- `ViewModel` là `@Observable final class`, giữ state + gọi service, không import SwiftUI.
- `Model` là `struct: Codable`, khớp 1-1 với JSON backend.

---

## 4. Hợp đồng API (đã verify trong code, 2026-09-04)

**Base URL:** `http://<host>:<PORT>/api/v1` — global prefix set ở `main.ts:14`.

**Mọi response đều bọc envelope** (`core/transform.interceptor.ts`):
```json
{ "statusCode": 200, "message": "...", "data": <payload thật> }
```
→ iOS cần generic wrapper:
```swift
struct APIResponse<T: Decodable>: Decodable {
    let statusCode: Int
    let message: String?
    let data: T
}
```

**Auth:**
| Method | Path | Body | Trả về |
|---|---|---|---|
| POST | `/auth/login` | `{ "username": "<email>", "password": "..." }` | `{ user: {email,_id,name,role}, access_token, refresh_token }` |
| POST | `/auth/register` | `CreateAuthDto` | — |
| POST | `/auth/check-code` | `{ _id, code }` | kích hoạt tài khoản |
| POST | `/auth/refresh` | header `Authorization: Bearer <refresh_token>` | `{ access_token, refresh_token }` |
| GET | `/auth/profile` | — | thông tin user |
| POST | `/auth/logout` | — | — |

⚠️ Field đăng nhập tên là **`username`** nhưng giá trị là **email** (`local.strategy.ts`).
Access token gửi qua header `Authorization: Bearer <access_token>`.

**Speaking** (`speaking.controller.ts`):
| Method | Path | Ghi chú |
|---|---|---|
| GET | `/speaking/questions?part=1\|2\|3` | part optional |
| POST | `/speaking/attempts` | throttle 10 req/60s |
| GET | `/speaking/attempts` | lịch sử |
| GET | `/speaking/attempts/:id` | **không throttle** — dùng để poll prosody |
| GET | `/speaking/progress?weeks=12` | dữ liệu chart |
| DELETE | `/speaking/attempts/:id` | xoá attempt |

Body `POST /speaking/attempts` (`submit-speaking-attempt.dto.ts` — validator `whitelist + forbidNonWhitelisted`, **thừa field là lỗi 400**):
```json
{
  "questionId": 1,
  "audioBase64": "...",
  "mimeType": "audio/mp4",
  "durationSeconds": 45.2,
  "pauseCount": 3,
  "totalPauseSeconds": 4.5,
  "longPauseCount": 1,
  "speechRatio": 0.62
}
```
Ràng buộc: `durationSeconds` 3–200 · `speechRatio` 0–1 · `mimeType` phải khớp `^audio/` · body limit 12MB.

**Vocab Practice** (`vocab-practice.controller.ts`):
```
POST   /vocab-practice/runs                    startRun
PATCH  /vocab-practice/runs/finish             kết thúc sớm
POST   /vocab-practice/runs/:id/resume         tiếp tục run bỏ dở
GET    /vocab-practice/runs/active             run đang chạy + session hiện tại
PATCH  /vocab-practice/sessions/:id/draft      lưu nháp
GET    /vocab-practice/sessions/:id            chi tiết session
POST   /vocab-practice/sessions/:id/submit     nộp bài
GET    /vocab-practice/sessions/:id/result     kết quả (có thể pending)
GET    /vocab-practice/history                 15 run gần nhất
```

---

## 5. Các giai đoạn

### Giai đoạn 0 — Môi trường
1. Có máy Mac (mục 2.1), cài Xcode từ App Store.
2. Backend chạy được + seed data (mục 2.3).
3. iPhone gọi được API qua IP LAN (mục 2.4) — test bằng Safari trên iPhone mở `http://<ip>:<port>/api/v1/speaking/questions`.

**Checkpoint:** Safari trên iPhone thấy JSON câu hỏi speaking.

---

### Giai đoạn 1 — Khung dự án + Networking + Auth

1. Tạo Xcode project (App, SwiftUI, Swift, iOS 17.0+), dựng cây thư mục mục 3.
2. `APIConfig.swift` — baseURL đọc từ build setting, không hard-code trong source.
3. `APIResponse<T>` + `APIError` (map các mã trong `backend-official/src/common/errors.enum.ts`).
4. `KeychainStore` + `TokenStore` — lưu access/refresh token vào Keychain.
5. `APIClient`:
   - `func request<T: Decodable>(_ endpoint: Endpoint) async throws -> T`
   - Tự gắn `Authorization: Bearer`.
   - **Gặp 401 → gọi `/auth/refresh` → retry đúng 1 lần → vẫn fail thì logout.**
   - Dùng `actor` hoặc khoá để tránh nhiều request refresh song song cùng lúc.
6. `LoginView` + `LoginViewModel` (nhớ: field gửi lên tên `username`, giá trị là email).
7. `AppState` quyết định hiển thị LoginView hay MainTabView; đọc token từ Keychain lúc khởi động.

**Checkpoint:** Đăng nhập thành công trên iPhone thật; kill app rồi mở lại vẫn giữ đăng nhập; đổi token hết hạn thấy tự refresh.

---

### Giai đoạn 2 — Speaking Coach (tính năng lõi)

1. **Models** — `SpeakingQuestion`, `SpeakingAttempt`, `SpeakingFeedback`, `SpeakingMetrics`, `SpeakingProsody`
   (copy nguyên cấu trúc từ `speaking-attempt.entity.ts` dòng 4–83; chú ý nhiều field nullable).
   `createdAt` là ISO8601 → set `decoder.dateDecodingStrategy = .iso8601`.

2. **Danh sách câu hỏi** — `SpeakingQuestionListView`, lọc theo Part 1/2/3.

3. **AudioRecorder** (`AVAudioRecorder`):
   ```swift
   let settings: [String: Any] = [
       AVFormatIDKey: Int(kAudioFormatMPEG4AAC),
       AVSampleRateKey: 44100,
       AVNumberOfChannelsKey: 1,
       AVEncoderBitRateKey: 64000
   ]
   ```
   - File `.m4a`, gửi `mimeType: "audio/mp4"` → backend map sẵn sang đuôi `m4a` (`storage.service.ts:9`). **Không cần sửa backend.**
   - `AVAudioSession`: category `.playAndRecord`, xin quyền mic, `Info.plist` cần `NSMicrophoneUsageDescription`.
   - Part 2 cần timer: 60s chuẩn bị + tối đa 120s nói.

4. **SpeechAnalyzer** — port thuật toán từ `frontend/src/app/speaking/speaking.audio.ts`, giữ **nguyên hằng số** để số liệu nhất quán giữa web và iOS:
   - Đọc file bằng `AVAudioFile` → `AVAudioPCMBuffer` → mảng Float.
   - Cửa sổ 50ms (`WINDOW_SECONDS = 0.05`), tính RMS mỗi cửa sổ.
   - `speechLevel` = phần tử ở percentile 85 của mảng RMS đã sort.
   - `silenceThreshold = max(0.006, speechLevel * 0.15)`.
   - Chỉ xét từ cửa sổ có tiếng đầu tiên đến cuối cùng (bỏ im lặng đầu/cuối file).
   - Chuỗi im lặng ≥ 0.5s tính 1 pause; ≥ 2s tính thêm long pause.
   - `speechRatio` = số cửa sổ có tiếng / tổng số cửa sổ.
   - **Chặn submit tại client nếu `speechRatio < 0.05`** (server cũng chặn, nhưng chặn sớm đỡ tốn 1 request Gemini).

5. **Submit** — encode base64, POST. Chờ đồng bộ (backend hiện chấm **sync**, mất vài giây) → hiện loading rõ ràng, không để user tưởng treo.

6. **Màn kết quả** — 4 band + overall, transcript, corrections, vocab suggestions, model answer, metrics.

7. **Poll prosody** — sau khi có attempt, nếu `prosodyStatus == "pending"`:
   ```
   lặp tối đa 20 lần, mỗi 3 giây: GET /speaking/attempts/:id
   dừng khi prosodyStatus ∈ {done, failed}
   ```
   Dùng `Task` + `try await Task.sleep`, **huỷ task khi rời màn hình** (`.task {}` tự huỷ).
   Hiện Rhythm card (nPVI trên thang VN 45 ↔ EN 65) + pitch contour khi có dữ liệu.

8. **Lịch sử** + xoá attempt (confirm trước khi xoá).

**Checkpoint:** Ghi âm trên iPhone thật → nhận band score → prosody hiện ra sau vài giây. Đây là mốc quan trọng nhất của cả plan.

---

### Giai đoạn 3 — Vocab Practice

1. Models từ `frontend/src/types/backend.d.ts` (`IVocabPracticeRun`, `IVocabSession`, `IVocabAttempt`, ...).
2. Màn idle: chọn topic + số phiên → `POST /runs`; nếu có active run thì vào thẳng.
3. Màn session: nhập synonym (chip/tag input) + example (TextEditor), điều hướng giữa các sense.
4. **Auto-save draft** — debounce 2000ms (giống web) → `PATCH /sessions/:id/draft`. Dùng `Task` huỷ-và-tạo-lại, không gọi mỗi keystroke.
5. Submit → màn result; Gemini chấm async nên có thể `pending` → poll `/sessions/:id/result`.
6. History + nút "Tiếp tục" cho run có `hasResumableSessions`.

**Checkpoint:** Làm trọn 1 run trên iPhone; thoát app giữa chừng mở lại thấy draft còn nguyên.

---

### Giai đoạn 4 — Offline & Progress (SwiftData + Swift Charts)

1. **SwiftData** — `@Model` cache: danh sách câu hỏi speaking, lịch sử attempt, topic vocab.
   Vai trò: **bản sao đọc offline**, không phải nguồn sự thật. Có mạng thì fetch API rồi ghi đè cache.
   Không cache audio base64 (nặng) — chỉ lưu `audioUrl`.
2. **Progress chart** — `GET /speaking/progress?weeks=12` → Swift Charts `LineMark`, 5 series band.
3. **Compare attempts** — nhóm history theo `questionId` (≥2 lần), so delta band.

**Checkpoint:** Bật chế độ máy bay vẫn xem được lịch sử và câu hỏi đã tải.

---

### Giai đoạn 5 — Hoàn thiện cho portfolio (tuỳ chọn)

- Unit test cho `SpeechAnalyzer` (thuật toán thuần, dễ test — cũng là điểm yếu đã lộ ở bài tập mentor: chưa từng viết test).
- Unit test cho `APIClient` với `URLProtocol` stub.
- CI: GitHub Actions macOS runner chạy `xcodebuild test`.
- App icon, launch screen, dark mode.
- Fastlane (chỉ khi đã mua Developer Program).

---

## 6. Gotcha đã biết (đọc trước khi code)

| # | Vấn đề | Xử lý |
|---|---|---|
| 1 | `localhost` trên iPhone ≠ PC | Dùng IP LAN + mở firewall |
| 2 | ATS chặn HTTP | `NSAllowsLocalNetworking` trong Info.plist (chỉ dev) |
| 3 | Mọi response bọc `{statusCode, message, data}` | Luôn decode qua `APIResponse<T>` |
| 4 | Login dùng field `username` chứa email | Đừng đặt tên field là `email` khi encode |
| 5 | `forbidNonWhitelisted: true` | Gửi thừa field → **400**. Chỉ encode đúng field trong DTO |
| 6 | iOS không ghi được webm | Dùng m4a/AAC + `mimeType: "audio/mp4"` (backend hỗ trợ sẵn) |
| 7 | Bucket `speaking-audio` phải **public** | Nếu đổi Supabase project mới, nhớ set lại public, không thì audio không phát được |
| 8 | Body limit 12MB | 2 phút AAC 64kbps ≈ 1MB base64 → an toàn |
| 9 | `POST /speaking/attempts` throttle 10/60s | Đừng retry tự động khi lỗi |
| 10 | Chấm speaking hiện **sync** | Request có thể mất >10s → tăng `URLSession.timeoutIntervalForRequest` (vd 120s) |
| 11 | Gate tiếng Anh bằng `franc` | Nói tiếng Việt → lỗi `SPEAKING_NOT_ENGLISH`, cần thông báo rõ cho user |
| 12 | Prosody cần Python service chạy | Không chạy thì `prosodyStatus = failed` — app phải hiển thị mềm, không crash |

---

## 7. Không làm trong plan này

- **Android** — hoãn. Xong iOS ổn định rồi tính; lúc đó cân nhắc Kotlin/Compose riêng hoặc chấp nhận viết lại.
- **Clean Architecture** — đã chốt bỏ, dùng MVVM thuần.
- **Chinese SRS / Quiz / Words / Admin panel** — ngoài phạm vi theo pivot English-first.
- **Realtime Commander Mode / ON AIR redesign** — thuộc roadmap web, không port sang iOS giai đoạn này.
- **Sửa backend** — trừ khi phát hiện bug thật; plan này cố ý thiết kế để không cần đổi API.

---

## 8. Trạng thái

| Giai đoạn | Trạng thái |
|---|---|
| 0 — Môi trường | ⬜ Chưa bắt đầu (chờ máy Mac) |
| 1 — Khung + Auth | ⬜ |
| 2 — Speaking Coach | ⬜ |
| 3 — Vocab Practice | ⬜ |
| 4 — Offline + Progress | ⬜ |
| 5 — Portfolio polish | ⬜ |
