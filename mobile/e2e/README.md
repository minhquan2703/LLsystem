# Kiểm thử đầu-cuối (Playwright + Edge) cho bản web của ứng dụng Flutter

Chạy với **API thật** (cổng 8080) và hai tài khoản thử `demo.user@example.com` / `demo.admin@example.com` (mật khẩu `DemoPass#2026`, **tự tạo rồi xóa sau khi test**: chèn vào bảng `users` với `password` là bcrypt cost 10, `isActive=true`).
Bước chấm bài nói và chấm từ vựng gọi Gemini thật (giọng nói tổng hợp, không phải giọng người).

```
cd mobile && flutter build web --release
python -m http.server 3000 --directory build/web --bind 127.0.0.1     # phục vụ bản web
cd e2e && npm i playwright-core                                         # dùng kênh Edge có sẵn (channel: 'msedge')
powershell -File make_audio.ps1                                         # (tùy chọn) tạo lại speech_en.wav
node e2e.js          # phần đăng nhập + luyện nói (bước 1–17), ảnh vào ../test-screenshots/
node e2e_vocab.js    # phần từ vựng + hồ sơ + đăng xuất (bước 18–34), nối tiếp kết quả của e2e.js
node api_edge.js     # trường hợp biên của API (không gọi Gemini); lưu ý giới hạn đăng nhập 5 lần/phút/IP
```
Ghi chú: đăng nhập bị giới hạn 5 lần/phút/IP nên đừng chạy các script dồn dập. Bản web dùng cây trợ năng (đã bật ở `main.dart`) để Playwright tìm phần tử theo vai trò/nhãn; ô nhập của Flutter cần `click` rồi `pressSequentially`, không dùng `fill` lặp lại.
