import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;

import '../../config/app_config.dart';
import '../../domain/models/auth_session.dart';
import '../../utils/result.dart';
import 'error_messages.dart';
import 'token_storage.dart';

/// Gọi giao diện REST của máy chủ NestJS. Máy chủ bọc dữ liệu dạng { statusCode, message, data }.
///
/// Trách nhiệm (và chỉ những việc này): gắn token, đặt thời hạn chờ, bóc lớp bọc,
/// dịch lỗi sang [Failure], và tự làm mới token một lần khi gặp 401.
class ApiClient {
  ApiClient({
    required this.baseUrl,
    required this._storage,
    http.Client? httpClient,
    this.onSessionExpired,
  }) : _http = httpClient ?? http.Client();

  final String baseUrl;
  final TokenStorage _storage;
  final http.Client _http;

  /// Gọi khi không làm mới được token: giao diện phải đưa người dùng về màn hình đăng nhập.
  final void Function()? onSessionExpired;

  AuthSession? _session;
  Future<bool>? _refreshing;

  AuthSession? get session => _session;

  void setSession(AuthSession? session) => _session = session;

  Future<Result<dynamic>> get(
    String path, {
    Map<String, String>? query,
    bool auth = true,
  }) => _send('GET', path, query: query, auth: auth);

  Future<Result<dynamic>> post(
    String path, {
    Object? body,
    bool auth = true,
    Duration? timeout,
  }) => _send('POST', path, body: body, auth: auth, timeout: timeout);

  Future<Result<dynamic>> patch(String path, {Object? body}) =>
      _send('PATCH', path, body: body);

  Future<Result<dynamic>> delete(String path) => _send('DELETE', path);

  Future<Result<dynamic>> _send(
    String method,
    String path, {
    Map<String, String>? query,
    Object? body,
    bool auth = true,
    Duration? timeout,
    bool retried = false,
  }) async {
    final uri = Uri.parse('$baseUrl/api/v1$path')
        .replace(queryParameters: query?.isEmpty ?? true ? null : query);
    final token = auth ? _session?.accessToken : null;
    final headers = {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      if (token != null) 'Authorization': 'Bearer $token',
    };

    try {
      final request = http.Request(method, uri)..headers.addAll(headers);
      if (body != null) request.body = jsonEncode(body);
      final streamed = await _http
          .send(request)
          .timeout(timeout ?? AppConfig.defaultTimeout);
      final response = await http.Response.fromStream(streamed)
          .timeout(timeout ?? AppConfig.defaultTimeout);

      if (response.statusCode == 401 && auth && !retried && _session != null) {
        if (await _refreshToken()) {
          return await _send(
            method,
            path,
            query: query,
            body: body,
            auth: auth,
            timeout: timeout,
            retried: true,
          );
        }
        onSessionExpired?.call();
        return const Err(
          Failure(
            FailureKind.unauthorized,
            'Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại',
          ),
        );
      }
      return _parse(response);
    } on TimeoutException {
      return const Err(
        Failure(
          FailureKind.network,
          'Máy chủ phản hồi quá lâu, vui lòng thử lại',
        ),
      );
    } on http.ClientException {
      return const Err(
        Failure(
          FailureKind.network,
          'Không kết nối được máy chủ, hãy kiểm tra mạng',
        ),
      );
    } on FormatException {
      return const Err(
        Failure(FailureKind.server, 'Phản hồi từ máy chủ không hợp lệ'),
      );
    }
  }

  /// Làm mới token; nhiều yêu cầu cùng gặp 401 chỉ gọi làm mới một lần.
  Future<bool> _refreshToken() =>
      _refreshing ??= _doRefresh().whenComplete(() => _refreshing = null);

  Future<bool> _doRefresh() async {
    final current = _session;
    if (current == null) return false;
    //máy chủ đọc refresh token từ thân yêu cầu (không phải header Authorization)
    final result = await _send(
      'POST',
      '/auth/refresh',
      auth: false,
      body: {'refresh_token': current.refreshToken},
      retried: true,
    );
    switch (result) {
      case Ok(:final value):
        final data = value as Map<String, dynamic>;
        final access = data['access_token'] as String?;
        final refresh = data['refresh_token'] as String?;
        if (access == null || refresh == null) return false;
        _session = current.copyWithTokens(
          accessToken: access,
          refreshToken: refresh,
        );
        await _storage.write(_session!);
        return true;
      case Err():
        return false;
    }
  }

  Result<dynamic> _parse(http.Response response) {
    final decoded = response.body.isEmpty
        ? null
        : jsonDecode(utf8.decode(response.bodyBytes));
    final map = decoded is Map<String, dynamic>
        ? decoded
        : const <String, dynamic>{};
    final status = response.statusCode;
    if (status >= 200 && status < 300) {
      return Ok(map.containsKey('data') ? map['data'] : decoded);
    }

    final rawMessage = map['message'];
    final message = rawMessage is List
        ? rawMessage.join('; ')
        : '${rawMessage ?? ''}';
    final code = kServerErrorMessages.containsKey(message) ? message : null;
    final text = code != null
        ? kServerErrorMessages[code]!
        : _defaultMessage(status, message);
    final kind = switch (status) {
      401 || 403 => FailureKind.unauthorized,
      400 || 422 => FailureKind.validation,
      404 => FailureKind.notFound,
      429 => FailureKind.rateLimited,
      >= 500 => FailureKind.server,
      _ => FailureKind.unknown,
    };
    return Err(Failure(kind, text, code: code));
  }

  String _defaultMessage(int status, String serverMessage) => switch (status) {
    401 => 'Bạn chưa đăng nhập hoặc phiên đã hết hạn',
    403 => 'Bạn không có quyền thực hiện thao tác này',
    404 => 'Không tìm thấy dữ liệu',
    429 => 'Bạn thao tác quá nhanh, hãy đợi một lát rồi thử lại',
    >= 500 => 'Máy chủ đang gặp sự cố, vui lòng thử lại sau',
    _ => serverMessage.isNotEmpty ? serverMessage : 'Yêu cầu không hợp lệ',
  };

  void close() => _http.close();
}
