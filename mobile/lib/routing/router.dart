import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../domain/models/speaking.dart';
import '../domain/models/vocab.dart';
import '../ui/auth/auth_controller.dart';
import '../ui/auth/login_view.dart';
import '../ui/core/widgets.dart';
import '../ui/home/home_shell.dart';
import '../ui/listening/dictation_view.dart';
import '../ui/speaking/attempt_view.dart';
import '../ui/speaking/record_view.dart';
import '../ui/vocab/vocab_result_view.dart';
import '../ui/vocab/vocab_session_view.dart';

/// Router phụ thuộc trạng thái đăng nhập: chưa đăng nhập thì chỉ vào được /login.
final routerProvider = Provider<GoRouter>((ref) {
  //để push() cũng cập nhật địa chỉ trình duyệt: tải lại trang hoặc mở liên kết sâu thì quay lại đúng màn hình
  GoRouter.optionURLReflectsImperativeAPIs = true;
  final refresh = ValueNotifier<int>(0);
  ref.listen(authControllerProvider, (_, _) => refresh.value++);
  ref.onDispose(refresh.dispose);

  return GoRouter(
    refreshListenable: refresh,
    initialLocation: '/',
    redirect: (context, state) {
      final auth = ref.read(authControllerProvider);
      final location = state.matchedLocation;
      final atLogin = location == '/login';
      final atSplash = location == '/splash';
      switch (auth.status) {
        //đang khôi phục phiên: chờ ở màn hình chờ nhưng nhớ nơi người dùng định vào (tải lại trang, liên kết sâu)
        case AuthStatus.restoring:
          return atSplash
              ? null
              : Uri(
                  path: '/splash',
                  queryParameters: {'from': state.uri.toString()},
                ).toString();
        case AuthStatus.signedOut:
          if (atLogin) return null;
          return Uri(
            path: '/login',
            queryParameters: {'from': state.uri.toString()},
          ).toString();
        case AuthStatus.signedIn:
          if (!atLogin && !atSplash) return null;
          return _safeReturnPath(state.uri.queryParameters['from']);
      }
    },
    routes: [
      GoRoute(
        path: '/splash',
        builder: (_, _) => const Scaffold(body: LoadingView()),
      ),
      GoRoute(path: '/login', builder: (_, _) => const LoginView()),
      GoRoute(
        path: '/',
        builder: (_, state) => HomeShell(initialTab: int.tryParse(state.uri.queryParameters['tab'] ?? '') ?? 0),
      ),
      GoRoute(
        path: '/speaking/record',
        //câu hỏi được truyền qua extra nên mất khi tải lại trang: quay về màn hình chính thay vì lỗi
        redirect: (_, state) => state.extra is SpeakingQuestion ? null : '/',
        builder: (_, state) =>
            RecordView(question: state.extra! as SpeakingQuestion),
      ),
      GoRoute(
        path: '/speaking/attempt/:id',
        builder: (_, state) => AttemptView(
          id: int.parse(state.pathParameters['id']!),
          initial: state.extra as SpeakingAttempt?,
        ),
      ),
      GoRoute(
        path: '/listening/:lessonId',
        redirect: (_, state) {
          final id = int.tryParse(state.pathParameters['lessonId'] ?? '');
          return id == null || id < 1 ? '/?tab=1' : null;
        },
        builder: (_, state) => DictationView(lessonId: int.parse(state.pathParameters['lessonId']!)),
      ),
      GoRoute(
        path: '/vocab/session/:id',
        builder: (_, state) =>
            VocabSessionView(sessionId: int.parse(state.pathParameters['id']!)),
      ),
      GoRoute(
        path: '/vocab/result/:id',
        builder: (_, state) => VocabResultView(
          sessionId: int.parse(state.pathParameters['id']!),
          outcome:
              state.extra as SubmitOutcome? ??
              const SubmitOutcome(runComplete: true),
        ),
      ),
    ],
    errorBuilder: (_, state) => Scaffold(
      body: ErrorView(message: 'Không tìm thấy trang: ${state.uri}'),
    ),
  );
});

/// Chỉ cho quay lại các đường dẫn nội bộ hợp lệ (không phải trang đăng nhập/chờ).
String _safeReturnPath(String? from) {
  if (from == null || !from.startsWith('/') || from.startsWith('//')) {
    return '/';
  }
  if (from.startsWith('/login') || from.startsWith('/splash')) return '/';
  return from;
}
