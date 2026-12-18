import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:llsystem_mobile/app.dart';
import 'package:llsystem_mobile/data/repositories/auth_repository.dart';
import 'package:llsystem_mobile/data/repositories/personalization_repository.dart';
import 'package:llsystem_mobile/domain/models/profile.dart';
import 'package:llsystem_mobile/providers.dart';
import 'package:llsystem_mobile/utils/result.dart';

import '../fakes.dart';

class _FakePersonalization implements PersonalizationRepository {
  @override
  Future<Result<LearningProfile>> profile() async => const Ok(LearningProfile(speaking: [], vocabTopics: []));
  @override
  Future<Result<Recommendations>> recommendations() async => const Ok(Recommendations());
}

Widget _app(AuthRepository auth) => ProviderScope(
      overrides: [
        authRepositoryProvider.overrideWithValue(auth),
        speakingRepositoryProvider.overrideWithValue(FakeSpeakingRepository()),
        vocabRepositoryProvider.overrideWithValue(FakeVocabRepository()),
        personalizationRepositoryProvider.overrideWithValue(_FakePersonalization()),
      ],
      child: const LLsystemApp(),
    );

void main() {
  testWidgets('chưa đăng nhập thì thấy màn hình đăng nhập; bỏ trống thì báo lỗi từng ô', (tester) async {
    await tester.pumpWidget(_app(FakeAuthRepository()));
    await tester.pumpAndSettle();
    expect(find.text('Đăng nhập'), findsOneWidget);

    await tester.tap(find.byType(FilledButton));
    await tester.pump();
    expect(find.text('Nhập email hợp lệ'), findsOneWidget);
    expect(find.text('Nhập mật khẩu'), findsOneWidget);
  });

  testWidgets('sai mật khẩu hiện thông báo của máy chủ và không vào ứng dụng', (tester) async {
    final auth = FakeAuthRepository(loginResult: const Err(Failure(FailureKind.unauthorized, 'Email hoặc mật khẩu không đúng')));
    await tester.pumpWidget(_app(auth));
    await tester.pumpAndSettle();

    await tester.enterText(find.widgetWithText(TextFormField, 'Email'), 'a@b.com');
    await tester.enterText(find.widgetWithText(TextFormField, 'Mật khẩu'), 'sai');
    await tester.tap(find.byType(FilledButton));
    await tester.pumpAndSettle();
    expect(find.text('Email hoặc mật khẩu không đúng'), findsOneWidget);
    expect(find.byType(NavigationBar), findsNothing);
  });

  testWidgets('đăng nhập đúng thì vào khung chính với ba tab', (tester) async {
    final auth = FakeAuthRepository();
    await tester.pumpWidget(_app(auth));
    await tester.pumpAndSettle();

    await tester.enterText(find.widgetWithText(TextFormField, 'Email'), '  tester@example.com ');
    await tester.enterText(find.widgetWithText(TextFormField, 'Mật khẩu'), 'matkhau');
    await tester.tap(find.byType(FilledButton));
    await tester.pumpAndSettle();

    expect(find.byType(NavigationBar), findsOneWidget);
    expect(find.text('Từ vựng'), findsWidgets);
    expect(find.text('Do you work or are you a student?'), findsOneWidget);

    await tester.tap(find.byTooltip('Đăng xuất'));
    await tester.pumpAndSettle();
    expect(auth.logoutCalls, 1);
    expect(find.byType(NavigationBar), findsNothing);
  });
}
