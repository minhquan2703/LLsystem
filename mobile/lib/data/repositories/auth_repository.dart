import '../../domain/models/auth_session.dart';
import '../../utils/result.dart';
import '../services/api_client.dart';
import '../services/token_storage.dart';

/// Nguồn sự thật về phiên đăng nhập.
abstract interface class AuthRepository {
  /// Khôi phục phiên đã lưu (nếu có).
  Future<AuthSession?> restore();
  Future<Result<AuthSession>> login(String email, String password);
  Future<void> logout();
}

class AuthRepositoryImpl implements AuthRepository {
  AuthRepositoryImpl(this._api, this._storage);

  final ApiClient _api;
  final TokenStorage _storage;

  @override
  Future<AuthSession?> restore() async {
    final stored = await _storage.read();
    _api.setSession(stored);
    return stored;
  }

  @override
  Future<Result<AuthSession>> login(String email, String password) async {
    final result = await _api.post(
      '/auth/login',
      auth: false,
      body: {'username': email.trim(), 'password': password},
    );
    switch (result) {
      case Err(:final failure):
        //máy chủ trả 401 chung chung khi sai mật khẩu
        final message = failure.kind == FailureKind.unauthorized
            ? 'Email hoặc mật khẩu không đúng'
            : failure.message;
        return Err(Failure(failure.kind, message, code: failure.code));
      case Ok(:final value):
        final data = value as Map<String, dynamic>;
        final user = data['user'] as Map<String, dynamic>? ?? const {};
        final session = AuthSession(
          accessToken: data['access_token'] as String,
          refreshToken: data['refresh_token'] as String,
          name: '${user['name'] ?? ''}',
          email: '${user['email'] ?? email}',
          role: '${user['role'] ?? 'USER'}',
        );
        _api.setSession(session);
        await _storage.write(session);
        return Ok(session);
    }
  }

  @override
  Future<void> logout() async {
    //báo máy chủ hủy refresh token; lỗi mạng không được cản việc đăng xuất cục bộ
    if (_api.session != null) await _api.post('/auth/logout');
    _api.setSession(null);
    await _storage.clear();
  }
}
