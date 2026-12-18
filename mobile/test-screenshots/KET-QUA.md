# Kết quả kiểm thử giao diện Flutter (web, khung điện thoại 390×844)

Chạy lúc 04:21:07 19/11/2026 với API thật (cổng 8080). Đạt 34/34.

| # | Bước kiểm thử | Kết quả | Ảnh | Ghi chú |
|---|---|---|---|---|
| 1 | Màn hình đăng nhập | Đạt | [01-m-n-h-nh-ng-nh-p.png](01-m-n-h-nh-ng-nh-p.png) |  |
| 2 | Bỏ trống rồi bấm Đăng nhập: báo lỗi từng ô | Đạt | [02-b-tr-ng-r-i-b-m-ng-nh-p-b-o-l-i-t-ng-.png](02-b-tr-ng-r-i-b-m-ng-nh-p-b-o-l-i-t-ng-.png) |  |
| 3 | Email sai định dạng | Đạt | [03-email-sai-nh-d-ng.png](03-email-sai-nh-d-ng.png) |  |
| 4 | Sai mật khẩu: hiện lỗi, không vào app | Đạt | [04-sai-m-t-kh-u-hi-n-l-i-kh-ng-v-o-app.png](04-sai-m-t-kh-u-hi-n-l-i-kh-ng-v-o-app.png) |  |
| 5 | Đăng nhập đúng: vào màn hình chính | Đạt | [05-speaking-questions-part1.png](05-speaking-questions-part1.png) |  |
| 6 | Chuyển Part 2 và Part 3 liên tục | Đạt | [06-chuy-n-part-2-v-part-3-li-n-t-c.png](06-chuy-n-part-2-v-part-3-li-n-t-c.png) |  |
| 7 | Đổi tab sang Lịch sử rồi quay lại giữ trạng thái | Đạt | [07-history-empty.png](07-history-empty.png) |  |
| 8 | Mở màn hình ghi âm một câu hỏi | Đạt | [08-record-idle.png](08-record-idle.png) |  |
| 9 | Dừng sớm (<3 giây): báo quá ngắn, không gửi | Đạt | [09-d-ng-s-m-3-gi-y-b-o-qu-ng-n-kh-ng-g-i.png](09-d-ng-s-m-3-gi-y-b-o-qu-ng-n-kh-ng-g-i.png) |  |
| 10 | Bấm Quay lại giữa lúc đang ghi âm không treo app | Đạt | [10-back-while-recording.png](10-back-while-recording.png) |  |
| 11 | Im lặng 6 giây: bị từ chối với thông báo dễ hiểu | Đạt | [11-record-silent-rejected.png](11-record-silent-rejected.png) |  |
| 12 | Ghi âm giọng nói thật (~20 giây) | Đạt | [12-recording-real-speech.png](12-recording-real-speech.png) |  |
| 13 | Gửi chấm: hiện trạng thái đang chấm | Đạt | [13-submitting.png](13-submitting.png) |  |
| 14 | Nhận kết quả 4 tiêu chí từ Gemini | Đạt | [14-result-top.png](14-result-top.png) |  |
| 15 | Kết quả có bản chép lời và góp ý | Đạt | [15-result-feedback.png](15-result-feedback.png) |  |
| 16 | Quay lại: lịch sử có lượt vừa chấm | Đạt | [16-history-with-attempt.png](16-history-with-attempt.png) |  |
| 17 | Mở lại chi tiết lượt từ lịch sử | Đạt | [17-history-detail.png](17-history-detail.png) |  |
| 18 | Tab Từ vựng: form bắt đầu | Đạt | [18-vocab-home.png](18-vocab-home.png) |  |
| 19 | Bắt đầu lượt 1 phiên | Đạt | [19-vocab-session-empty.png](19-vocab-session-empty.png) |  |
| 20 | Thêm từ đồng nghĩa; trùng và quá ngắn bị bỏ qua | Đạt | [20-th-m-t-ng-ngh-a-tr-ng-v-qu-ng-n-b-b-qua.png](20-th-m-t-ng-ngh-a-tr-ng-v-qu-ng-n-b-b-qua.png) |  |
| 21 | Gõ câu ví dụ | Đạt | [21-vocab-session-filled.png](21-vocab-session-filled.png) |  |
| 22 | Chuyển qua lại giữa các nghĩa giữ nội dung đã gõ | Đạt | [22-chuy-n-qua-l-i-gi-a-c-c-ngh-a-gi-n-i-dun.png](22-chuy-n-qua-l-i-gi-a-c-c-ngh-a-gi-n-i-dun.png) |  |
| 23 | Tải lại trang giữa chừng: bản nháp được khôi phục | Đạt | [23-vocab-draft-restored.png](23-vocab-draft-restored.png) |  |
| 24 | Nộp khi còn nghĩa bỏ trống: hỏi xác nhận | Đạt | [24-vocab-submit-confirm.png](24-vocab-submit-confirm.png) |  |
| 25 | Chọn "Làm tiếp" thì ở lại, nộp tiếp thì vào kết quả | Đạt | [25-vocab-result-pending.png](25-vocab-result-pending.png) |  |
| 26 | Kết quả được chấm xong (Gemini chạy nền qua hàng đợi) | Đạt | [26-vocab-result-graded.png](26-vocab-result-graded.png) |  |
| 27 | Hoàn thành lượt luyện về màn hình chính | Đạt | [27-ho-n-th-nh-l-t-luy-n-v-m-n-h-nh-ch-nh.png](27-ho-n-th-nh-l-t-luy-n-v-m-n-h-nh-ch-nh.png) |  |
| 28 | Lượt 3 phiên: thoát giữa chừng, quay lại thấy nút tiếp tục | Đạt | [28-vocab-resume-card.png](28-vocab-resume-card.png) |  |
| 29 | Không thể bắt đầu lượt mới khi đang có lượt dở | Đạt | [29-kh-ng-th-b-t-u-l-t-m-i-khi-ang-c-l-t-d-.png](29-kh-ng-th-b-t-u-l-t-m-i-khi-ang-c-l-t-d-.png) |  |
| 30 | Tiếp tục lượt dở | Đạt | [30-ti-p-t-c-l-t-d-.png](30-ti-p-t-c-l-t-d-.png) |  |
| 31 | Kết thúc lượt sớm (có hộp thoại xác nhận) | Đạt | [31-vocab-after-finish.png](31-vocab-after-finish.png) |  |
| 32 | Tab Hồ sơ: gợi ý và điểm yếu từ dữ liệu vừa luyện | Đạt | [32-profile.png](32-profile.png) |  |
| 33 | Đăng xuất về màn hình đăng nhập | Đạt | [33-logged-out.png](33-logged-out.png) |  |
| 34 | Tải lại trang sau khi đăng xuất không tự đăng nhập lại | Đạt | [34-t-i-l-i-trang-sau-khi-ng-xu-t-kh-ng-t-ng.png](34-t-i-l-i-trang-sau-khi-ng-xu-t-kh-ng-t-ng.png) |  |