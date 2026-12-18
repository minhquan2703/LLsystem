/// Kết quả của một thao tác có thể thất bại. Dùng thay cho ném ngoại lệ qua các lớp,
/// để lớp giao diện bắt buộc phải xử lý cả hai nhánh (theo hướng dẫn kiến trúc của Flutter).
sealed class Result<T> {
  const Result();

  /// Chuyển giá trị thành công sang kiểu khác, giữ nguyên lỗi.
  Result<R> map<R>(R Function(T value) transform) => switch (this) {
    Ok<T>(:final value) => Ok(transform(value)),
    Err<T>(:final failure) => Err(failure),
  };

  R when<R>({
    required R Function(T value) ok,
    required R Function(Failure failure) err,
  }) => switch (this) {
    Ok<T>(:final value) => ok(value),
    Err<T>(:final failure) => err(failure),
  };
}

final class Ok<T> extends Result<T> {
  const Ok(this.value);
  final T value;
}

final class Err<T> extends Result<T> {
  const Err(this.failure);
  final Failure failure;
}

enum FailureKind {
  network,
  unauthorized,
  validation,
  notFound,
  rateLimited,
  server,
  unknown,
}

/// Lỗi đã được dịch sang thông điệp người dùng đọc được.
class Failure {
  const Failure(this.kind, this.message, {this.code});

  final FailureKind kind;
  final String message;

  /// Mã lỗi của máy chủ (ví dụ SPEAKING_AUDIO_SILENT) nếu có.
  final String? code;

  @override
  String toString() => 'Failure($kind, $code, $message)';
}
