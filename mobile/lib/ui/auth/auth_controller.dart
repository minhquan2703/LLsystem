import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../domain/models/auth_session.dart';
import '../../providers.dart';
import '../../utils/result.dart';

enum AuthStatus { restoring, signedOut, signedIn }

class AuthState {
  const AuthState(this.status, {this.session});

  final AuthStatus status;
  final AuthSession? session;
}

/// Trạng thái đăng nhập toàn ứng dụng; router lắng nghe để chuyển màn hình.
class AuthController extends Notifier<AuthState> {
  @override
  AuthState build() {
    Future.microtask(_restore);
    return const AuthState(AuthStatus.restoring);
  }

  Future<void> _restore() async {
    final session = await ref.read(authRepositoryProvider).restore();
    state = session == null
        ? const AuthState(AuthStatus.signedOut)
        : AuthState(AuthStatus.signedIn, session: session);
  }

  /// Trả về lỗi để màn hình đăng nhập hiển thị; null nếu thành công.
  Future<Failure?> login(String email, String password) async {
    final result = await ref
        .read(authRepositoryProvider)
        .login(email, password);
    switch (result) {
      case Ok(:final value):
        state = AuthState(AuthStatus.signedIn, session: value);
        return null;
      case Err(:final failure):
        return failure;
    }
  }

  Future<void> logout() async {
    await ref.read(authRepositoryProvider).logout();
    state = const AuthState(AuthStatus.signedOut);
  }

  /// Gọi khi không làm mới được token.
  void expire() {
    if (state.status == AuthStatus.signedIn) {
      ref.read(authRepositoryProvider).logout();
      state = const AuthState(AuthStatus.signedOut);
    }
  }
}

final authControllerProvider = NotifierProvider<AuthController, AuthState>(
  AuthController.new,
);
