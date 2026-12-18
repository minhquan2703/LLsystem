# LLsystem Mobile (Flutter)

Ứng dụng di động tối giản cho luồng luyện tập chính của LLsystem. Dùng chung giao diện REST của máy chủ NestJS (`../backend-official`). Giao diện cố tình đơn giản (Material 3 mặc định, không hiệu ứng) để ưu tiên chức năng chạy đúng.

## Chức năng
| Nhóm | Có |
|---|---|
| Tài khoản | Đăng nhập, tự làm mới token khi hết hạn, đăng xuất, giữ phiên giữa các lần mở |
| Luyện nói | Danh sách câu hỏi Part 1–3, ghi âm (micro), chấm 4 tiêu chí bằng Gemini, kết quả + góp ý, lịch sử, điểm theo tuần, xóa lượt (vuốt sang trái) |
| Từ vựng | Chọn chủ đề/số phiên, phiên 4 nghĩa (từ đồng nghĩa + câu ví dụ), tự lưu nháp và khôi phục, nộp bài, kết quả chấm nền (thăm dò), tiếp tục / kết thúc lượt dở |
| Nghe chép | Danh sách bài, nghe từng câu (tốc độ, nghe lại), hai cấp **điền từ** (mặc định) và **chép cả câu**, gợi ý, xem đáp án, tổng kết |
| Hồ sơ | Điểm yếu theo tiêu chí IELTS và chủ đề từ, gợi ý luyện tập tiếp theo |

Chưa làm: đăng ký tài khoản (cần xác thực email), quản trị, chế độ offline.

## Kiến trúc
Theo [hướng dẫn kiến trúc ứng dụng chính thức của Flutter](https://docs.flutter.dev/app-architecture) (MVVM, phân lớp, luồng dữ liệu một chiều):

```
lib/
  main.dart, app.dart, providers.dart      điểm vào và đồ thị phụ thuộc (Riverpod)
  config/                                  địa chỉ API (--dart-define=API_BASE_URL)
  routing/router.dart                      go_router, chuyển hướng theo trạng thái đăng nhập
  domain/models/                           mô hình bất biến, tự parse JSON an toàn
  data/
    services/                              ApiClient (HTTP, token, lỗi), TokenStorage, AudioRecorderService
    repositories/                          giao diện + cài đặt; nguồn sự thật của từng loại dữ liệu
  ui/<tính năng>/                          *_view.dart (widget) + *_view_model.dart (Notifier của Riverpod)
  utils/result.dart                        Result<T> = Ok | Err(Failure) thay cho ném ngoại lệ qua các lớp
test/                                      fake repository + kiểm thử từng lớp
```

Quyết định chính và lý do:
- **MVVM + Repository + Service (chính thức của Flutter)**: View không có logic nghiệp vụ; ViewModel giữ trạng thái và gọi repository; repository che nguồn dữ liệu; service bọc một nguồn (HTTP, micro, bộ nhớ).
- **Riverpod** quản lý trạng thái và DI: kiểm tra lúc biên dịch, không cần `BuildContext`, ghi đè bằng bản giả khi test. Các bài so sánh 2025–2026 đều khuyến nghị cho dự án mới; **GetX** bị tránh vì kiến trúc dễ lệch chuẩn và ít được cộng đồng/đội Flutter ủng hộ. (Đề cương ban đầu ghi GetX; đã đổi và ghi rõ trong báo cáo.)
- **go_router** cho điều hướng khai báo + chuyển hướng theo đăng nhập.
- **Result<T>** buộc giao diện xử lý cả nhánh lỗi; lỗi máy chủ được dịch sang tiếng Việt ở một chỗ (`error_messages.dart`).
- Không dùng sinh mã (freezed/build_runner) để giảm phụ thuộc; mô hình viết tay, bất biến.
- Token lưu bằng `shared_preferences` (đủ cho bản chạy thử). **Khi phát hành thật phải chuyển sang `flutter_secure_storage`.**

## Chạy
Yêu cầu: Flutter SDK (đã dùng 3.50 / Dart 3.14), máy chủ NestJS đang chạy (mặc định cổng 8080).

```
cd mobile
flutter pub get
flutter run -d chrome                                        # web (đã kiểm thử đầy đủ)
flutter run --dart-define=API_BASE_URL=http://10.0.2.2:8080  # máy ảo Android (10.0.2.2 = máy tính chủ)
flutter run --dart-define=API_BASE_URL=http://<IP-máy-tính>:8080   # thiết bị thật cùng mạng
```
Địa chỉ mặc định: web/iOS giả lập `http://localhost:8080`, Android giả lập `http://10.0.2.2:8080`.

Build web để kiểm thử: `flutter build web --release` rồi phục vụ `build/web` bằng một máy chủ tĩnh. Lưu ý web dùng router kiểu hash.

## Build và chạy trên Android (máy Windows)
SDK cài bằng bộ công cụ dòng lệnh, không cần Android Studio: `sdkmanager "platform-tools" "emulator" "platforms;android-36" "build-tools;36.0.0" "system-images;android-36;google_apis;x86_64"`, rồi `flutter config --android-sdk <thư mục SDK>` và `flutter doctor --android-licenses`. Cần JDK 17.
```
avdmanager create avd -n llsystem_pixel -k "system-images;android-36;google_apis;x86_64" -d pixel_7
emulator -avd llsystem_pixel
cd mobile; flutter build apk --debug
adb install -r build/app/outputs/flutter-apk/app-debug.apk
```
Máy ảo gọi máy chủ trên máy tính qua `10.0.2.2:8080` (mặc định của app). Lần build đầu tải NDK và Gradle nên mất khá lâu.

Lỗi đã gặp: nếu thư mục dự án và pub cache nằm khác ổ đĩa (ví dụ dự án ở F:, pub cache ở C:) thì biên dịch Kotlin báo `Could not close incremental caches`. Đã sửa bằng `kotlin.incremental=false` trong `android/gradle.properties`.

## Kiểm thử
```
flutter analyze          # không có cảnh báo
flutter test             # 67 ca (2026-12-10): ApiClient, mô hình, ViewModel (ghi âm, từ vựng, nghe chép gồm cấp điền từ), màn hình đăng nhập và nghe chép
```
Kiểm thử giao diện đầu-cuối (Playwright điều khiển bản web khung 390×844, API thật, giọng nói tổng hợp bằng Windows SAPI) và ảnh từng bước nằm ở `test-screenshots/` (xem `KET-QUA.md`).

## Trạng thái nền tảng
- **Web**: build và kiểm thử đầy đủ.
- **Android**: đã build APK debug và chạy trên máy ảo Android 16 (API 36, x86_64) trên máy PC (2026-12-09): đăng nhập, danh sách bài nghe, mở bài, phát âm thanh, chế độ tối đều chạy. Chưa thử trên điện thoại Android thật; chưa thử ghi âm bằng micro (máy ảo không có micro thật); chưa chạy bộ kiểm thử đầu-cuối trên Android.
- **iOS**: thư mục `ios/` đã sinh nhưng **chưa build** (cần máy Mac với Xcode). Đã khai báo quyền `NSMicrophoneUsageDescription`.
- Quyền Android: `INTERNET` + `RECORD_AUDIO`; bản debug cho phép `http://` (`android/app/src/debug/AndroidManifest.xml`), bản release thì không, nên bản phát hành phải gọi API qua HTTPS.
- Windows/macOS/Linux desktop: không nhắm tới.

## Việc còn lại
- Chạy thử trên điện thoại Android thật và build iOS.
- Đăng ký tài khoản, quên mật khẩu.
- Chuyển lưu token sang `flutter_secure_storage`.
- Hiển thị lỗi mạng bằng banner toàn cục và hàng đợi gửi lại khi offline.
