import 'package:shared_preferences/shared_preferences.dart';

import '../../domain/models/auth_session.dart';

/// Nơi lưu phiên đăng nhập giữa các lần mở ứng dụng.
abstract interface class TokenStorage {
  Future<AuthSession?> read();
  Future<void> write(AuthSession session);
  Future<void> clear();
}

/// Cài đặt bằng SharedPreferences (đủ cho bản chạy thử).
/// Khi phát hành thật nên chuyển sang flutter_secure_storage để mã hóa token.
class PrefsTokenStorage implements TokenStorage {
  static const _access = 'auth.access';
  static const _refresh = 'auth.refresh';
  static const _name = 'auth.name';
  static const _email = 'auth.email';
  static const _role = 'auth.role';

  @override
  Future<AuthSession?> read() async {
    final prefs = await SharedPreferences.getInstance();
    final access = prefs.getString(_access);
    final refresh = prefs.getString(_refresh);
    if (access == null || refresh == null) return null;
    return AuthSession(
      accessToken: access,
      refreshToken: refresh,
      name: prefs.getString(_name) ?? '',
      email: prefs.getString(_email) ?? '',
      role: prefs.getString(_role) ?? 'USER',
    );
  }

  @override
  Future<void> write(AuthSession session) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_access, session.accessToken);
    await prefs.setString(_refresh, session.refreshToken);
    await prefs.setString(_name, session.name);
    await prefs.setString(_email, session.email);
    await prefs.setString(_role, session.role);
  }

  @override
  Future<void> clear() async {
    final prefs = await SharedPreferences.getInstance();
    for (final key in [_access, _refresh, _name, _email, _role]) {
      await prefs.remove(key);
    }
  }
}
