import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:llsystem_mobile/data/services/api_client.dart';
import 'package:llsystem_mobile/data/services/token_storage.dart';
import 'package:llsystem_mobile/domain/models/auth_session.dart';
import 'package:llsystem_mobile/utils/result.dart';

class _MemoryStorage implements TokenStorage {
  AuthSession? stored;
  @override
  Future<AuthSession?> read() async => stored;
  @override
  Future<void> write(AuthSession session) async => stored = session;
  @override
  Future<void> clear() async => stored = null;
}

http.Response _json(Object body, [int status = 200]) =>
    http.Response(jsonEncode(body), status, headers: {'content-type': 'application/json; charset=utf-8'});

const _session = AuthSession(accessToken: 'old', refreshToken: 'refresh', name: 'N', email: 'e@x.com', role: 'USER');

void main() {
  ApiClient build(MockClientHandler handler, {void Function()? onExpired, _MemoryStorage? storage}) =>
      ApiClient(baseUrl: 'http://api', storage: storage ?? _MemoryStorage(), httpClient: MockClient(handler), onSessionExpired: onExpired);

  test('bóc lớp bọc { statusCode, message, data } và gắn token', () async {
    String? auth;
    final api = build((req) async {
      auth = req.headers['Authorization'];
      expect(req.url.toString(), 'http://api/api/v1/speaking/questions?part=2');
      return _json({'statusCode': 200, 'message': 'ok', 'data': [1, 2]});
    })..setSession(_session);
    final result = await api.get('/speaking/questions', query: {'part': '2'});
    expect((result as Ok).value, [1, 2]);
    expect(auth, 'Bearer old');
  });

  test('dịch mã lỗi của máy chủ sang tiếng Việt và phân loại', () async {
    final api = build((_) async => _json({'statusCode': 400, 'message': 'SPEAKING_AUDIO_SILENT'}, 400));
    final result = await api.post('/speaking/attempts', body: {});
    final failure = (result as Err).failure;
    expect(failure.kind, FailureKind.validation);
    expect(failure.code, 'SPEAKING_AUDIO_SILENT');
    expect(failure.message, contains('micro'));
  });

  test('lỗi kiểm tra dữ liệu dạng danh sách được nối thành một câu', () async {
    final api = build((_) async => _json({'statusCode': 400, 'message': ['a phải là số', 'b không được rỗng']}, 400));
    final failure = ((await api.post('/x', body: {})) as Err).failure;
    expect(failure.message, 'a phải là số; b không được rỗng');
  });

  test('429 và 5xx có thông báo riêng', () async {
    final api429 = build((_) async => _json({'statusCode': 429, 'message': 'ThrottlerException'}, 429));
    expect((((await api429.get('/x')) as Err).failure).kind, FailureKind.rateLimited);
    final api500 = build((_) async => _json({'statusCode': 500}, 500));
    expect((((await api500.get('/x')) as Err).failure).kind, FailureKind.server);
  });

  test('lỗi mạng và hết thời gian được dịch', () async {
    final offline = build((_) async => throw http.ClientException('socket'));
    expect((((await offline.get('/x')) as Err).failure).kind, FailureKind.network);
  });

  test('401: làm mới token rồi gọi lại đúng một lần', () async {
    var calls = 0;
    var refreshCalls = 0;
    final storage = _MemoryStorage();
    final api = build((req) async {
      if (req.url.path.endsWith('/auth/refresh')) {
        refreshCalls++;
        expect(jsonDecode(req.body), {'refresh_token': 'refresh'});
        expect(req.headers.containsKey('Authorization'), isFalse);
        return _json({'statusCode': 201, 'data': {'access_token': 'new', 'refresh_token': 'refresh2'}}, 201);
      }
      calls++;
      return req.headers['Authorization'] == 'Bearer new' ? _json({'statusCode': 200, 'data': 'ok'}) : _json({'statusCode': 401}, 401);
    }, storage: storage)
      ..setSession(_session);

    //hai yêu cầu cùng gặp 401: chỉ làm mới một lần
    final results = await Future.wait([api.get('/a'), api.get('/b')]);
    expect(results.every((r) => r is Ok), isTrue);
    expect(refreshCalls, 1);
    expect(calls, 4);
    expect(storage.stored?.accessToken, 'new');
    expect(api.session?.refreshToken, 'refresh2');
  });

  test('401 mà làm mới cũng thất bại thì báo hết phiên', () async {
    var expired = 0;
    final api = build((_) async => _json({'statusCode': 401}, 401), onExpired: () => expired++)..setSession(_session);
    final result = await api.get('/a');
    expect((result as Err).failure.kind, FailureKind.unauthorized);
    expect(expired, 1);
  });

  test('đăng nhập sai (401 khi không có phiên) không kích hoạt làm mới', () async {
    var calls = 0;
    final api = build((_) async {
      calls++;
      return _json({'statusCode': 401, 'message': 'Unauthorized'}, 401);
    });
    final result = await api.post('/auth/login', auth: false, body: {});
    expect((result as Err).failure.kind, FailureKind.unauthorized);
    expect(calls, 1);
  });
}
