# Chạy LLSYSTEM qua IIS Express

Bấm shortcut **Start LLSYSTEM** trên Desktop (trỏ tới `iis\llsystem.bat`) để mở menu quản lý, giống shortcut Start VINABOOK. Chọn `1` để chạy tất cả, rồi mở http://localhost:8610/.

## Các thành phần

| Thành phần | Cổng | Ghi chú |
|---|---|---|
| IIS Express (gateway) | 8610 | Ứng dụng ASP.NET Core nhỏ dùng YARP, chạy trong IIS Express qua ASP.NET Core Module. Chuyển `/api/v1/*` sang Nest và mọi đường dẫn khác sang Next.js |
| Web Next.js (production) | 3000 | `next start` |
| Backend NestJS | 8080 | `node dist/main` |
| PostgreSQL di động | 5433 | Chỉ dùng ở chế độ offline. Cài trong `.local\pg`, dữ liệu ở `.local\pg\data` |

Nest và Next.js không chạy trực tiếp trong IIS được, nên IIS Express đóng vai cổng vào: trình duyệt chỉ nói chuyện với IIS, IIS chuyển tiếp tới hai tiến trình Node.

## Menu

1. Start: Postgres → Backend → Web → IIS Express
2. Stop: dừng tất cả, kể cả Postgres
3. Restart
4. Status: cổng nào đang chạy, kiểm tra `/gateway/health`
5. Mở trình duyệt
6. Build lại tất cả (backend, web, gateway). Làm bước này sau khi sửa mã
7. Tạo tài khoản thử và nạp bài nghe chép
8. Chạy test (unit và tích hợp)
9. Xem log gần nhất (`.local\logs`)

Chạy không qua menu: `powershell -File iis\llsystem-manager.ps1 -Action start|stop|restart|status|build|seed|test|logs|open`.

## Tài khoản thử

Chế độ Supabase: dùng tài khoản thật. Chế độ offline: `dev@llsystem.local` / `Dev@2026` (tạo bằng menu `7`).

## Cơ sở dữ liệu và lưu trữ audio

Mặc định chạy bằng **Supabase** theo `backend-official\.env`: bảng nằm trong Postgres của Supabase, audio nghe chép nằm trong bucket **private** `listening-private` (link nghe có chữ ký, hết hạn sau 1 giờ, truy cập công khai bị chặn). Menu `4` (Status) hiện chế độ đang dùng.

Nếu Supabase không dùng được (hết hạn, mất mạng), chạy offline bằng Postgres di động: chép `.local\dev.local.env` thành `.local\dev.env` rồi chọn Restart. Khi có file `dev.env`, menu tự bật Postgres cục bộ (cổng 5433) và lưu audio trên đĩa (`.local\listening-storage`). Xóa file đó là quay lại Supabase. Dữ liệu hai chế độ tách biệt, nên sau khi đổi chế độ cần menu `7` để nạp bài vào nơi mới.

Menu `7` ở chế độ Supabase chỉ nạp bài, không tạo tài khoản: đăng nhập bằng tài khoản thật của bạn. Ở chế độ offline nó tạo thêm `dev@llsystem.local` / `Dev@2026`.

## Cài lại môi trường từ đầu

Cần Windows, Node 20, .NET SDK 8 trở lên, IIS Express (có sẵn nếu đã cài Visual Studio).

1. `cd backend-official && npm install`, `cd frontend && npm install`.
2. Postgres di động (không cần quyền admin):
   - `python -m venv .local\pg\.venv`, rồi `.local\pg\.venv\Scripts\pip install pgserver`.
   - `.local\pg\.venv\Lib\site-packages\pgserver\pginstall\bin\initdb.exe -D .local\pg\data -U postgres --auth=trust -E UTF8 --locale=C`.
   - Tạo `.local\init-db.sql` chứa hàm `uuid_generate_v4()` bọc quanh `gen_random_uuid()` (bản Postgres này không có extension `uuid-ossp`).
3. Tạo `.local\dev.env` như phần trên.
4. Menu `6` để build, `1` để chạy, `7` để nạp dữ liệu.

## Nạp thêm bài nghe chép

1. Đặt audio vào `listening-private\audio\`.
2. Gõ audioscript thô vào `listening-private\transcripts-raw\c<sách>-t<test>-s<section>.txt`, mỗi lượt nói một dòng `Tên: lời nói` (bài độc thoại thì viết theo đoạn văn).
   - Cách đọc số, tên đánh vần: `875934[eight seven five nine three four]`.
   - Chỗ audio có quãng nghỉ giữa bài (người dẫn xen vào): đặt `||` trước câu đầu tiên sau quãng nghỉ. Thiếu dấu này, câu ở hai bên quãng nghỉ có thể bị gộp và cắt sai.
3. Sinh JSON: `prosody-service\.venv\Scripts\python.exe prosody-service\raw_to_script.py --raw listening-private\transcripts-raw --out listening-private\transcripts --book <sách>` (tên chủ đề từng bài nằm trong `TOPICS` của `raw_to_script.py`).
4. Dựng bài (căn chỉnh câu vào audio, cắt clip, tính đặc trưng âm học từng từ): `prosody-service\.venv\Scripts\python.exe prosody-service\build_all.py`. Bài đã có `lesson.json` được bỏ qua; muốn dựng lại một bài thì xóa file đó. Xem kết quả ở `listening-private\build\<bài>\qa.txt`.
5. Nạp vào cơ sở dữ liệu: menu `7` hoặc `npm run seed:listening` trong `backend-official` (chạy lại nhiều lần không tạo trùng).

`listening-private\`, `.local\` đều nằm trong `.gitignore`, không đưa lên git.

## Kiểm thử tự động

- Backend: `npx jest src/modules/listening` (unit) và `npx jest --config ./test/jest-int.json test/listening --runInBand --forceExit` (tích hợp, cần Postgres chạy).
- Trình duyệt qua IIS: xem `frontend\e2e\README.md`.
- Mobile: `cd mobile && flutter test`.
