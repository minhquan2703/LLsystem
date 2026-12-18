# Kiểm thử giao diện nghe chép qua trình duyệt thật

Chạy toàn bộ luồng người dùng (đăng nhập, mở bài, nộp sai/đúng, chế độ xem ngay, phím tắt, tải lại trang, hoàn thành bài, tổng kết, giao diện điện thoại, địa chỉ lỗi) bằng Chrome điều khiển bởi Playwright.

1. Chạy hệ thống bằng shortcut Start LLSYSTEM (menu `1`) và nạp dữ liệu (menu `7`).
2. Cài thư viện điều khiển, không ghi vào `package.json`: `npm i --no-save playwright-core` (trong thư mục `frontend`).
3. `node e2e/listening.e2e.js`

Biến môi trường tùy chọn: `BASE_URL` (mặc định http://localhost:8610), `E2E_EMAIL`, `E2E_PASSWORD`, `CHROME_PATH`, `SHOT_DIR`.

Ảnh chụp từng bước được lưu ở `.local/e2e-screenshots/`. Kịch bản đọc audioscript từ `listening-private/transcripts/c10-t1-s1.json` nên cần có file này.
