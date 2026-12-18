/// Phiên đăng nhập hiện tại. Bất biến.
class AuthSession {
  const AuthSession({
    required this.accessToken,
    required this.refreshToken,
    required this.name,
    required this.email,
    required this.role,
  });

  final String accessToken;
  final String refreshToken;
  final String name;
  final String email;
  final String role;

  AuthSession copyWithTokens({
    required String accessToken,
    required String refreshToken,
  }) => AuthSession(
    accessToken: accessToken,
    refreshToken: refreshToken,
    name: name,
    email: email,
    role: role,
  );
}
