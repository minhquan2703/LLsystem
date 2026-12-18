import 'package:flutter/foundation.dart';

/// Cấu hình chạy. Đổi địa chỉ máy chủ khi build/chạy:
///   flutter run --dart-define=API_BASE_URL=http://192.168.1.10:8080
class AppConfig {
  const AppConfig._();

  static const String _override = String.fromEnvironment('API_BASE_URL');

  /// Máy ảo Android truy cập máy tính chủ qua 10.0.2.2; các nền tảng khác dùng localhost.
  static String get apiBaseUrl {
    if (_override.isNotEmpty) return _override;
    if (!kIsWeb && defaultTargetPlatform == TargetPlatform.android) {
      return 'http://10.0.2.2:8080';
    }
    return 'http://localhost:8080';
  }

  static const Duration defaultTimeout = Duration(seconds: 30);

  /// Chấm bài nói gọi Gemini nên có thể lâu hơn.
  static const Duration gradingTimeout = Duration(seconds: 120);
}
