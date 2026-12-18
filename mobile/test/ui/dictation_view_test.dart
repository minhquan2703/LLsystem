import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:llsystem_mobile/domain/models/listening.dart';
import 'package:llsystem_mobile/providers.dart';
import 'package:llsystem_mobile/ui/listening/dictation_view.dart';
import 'package:llsystem_mobile/utils/result.dart';
import 'package:material_ui/material_ui.dart';

import '../listening_fakes.dart';

Widget _app(FakeListeningRepository repo, FakeSegmentAudioPlayer player) => ProviderScope(
  overrides: [
    difficultyStoreProvider.overrideWithValue(FakeDifficultyStore()),
    listeningRepositoryProvider.overrideWithValue(repo),
    segmentAudioPlayerProvider.overrideWithValue(player),
  ],
  child: MaterialApp.router(
    routerConfig: GoRouter(
      routes: [
        GoRoute(path: '/', builder: (_, _) => const DictationView(lessonId: 5)),
      ],
    ),
  ),
);

void _bigScreen(WidgetTester tester) {
  tester.view.physicalSize = const Size(900, 2200);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
}

void main() {
  testWidgets('gõ sai → thấy dấu sửa không lộ đáp án → gõ đúng → thấy điểm và đáp án', (tester) async {
    _bigScreen(tester);
    final repo = FakeListeningRepository()
      ..submitQueue.addAll([
        Ok(DictationOutcome.fromJson(outcomeJson(isPerfect: false, isFinal: false, accuracy: 0.5))),
        Ok(DictationOutcome.fromJson(outcomeJson(attemptNo: 2))),
      ]);
    await tester.pumpWidget(_app(repo, FakeSegmentAudioPlayer()));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));

    expect(find.byKey(const Key('dictation-input')), findsOneWidget);
    expect(find.text('Câu 1/3'), findsOneWidget);

    final submit = find.byKey(const Key('dictation-submit'));
    expect(tester.widget<FilledButton>(submit).onPressed, isNull);

    await tester.enterText(find.byKey(const Key('dictation-input')), 'I want hire car');
    await tester.pump();
    expect(tester.widget<FilledButton>(submit).onPressed, isNotNull);
    await tester.tap(submit);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));

    expect(find.byKey(const Key('dictation-marks')), findsOneWidget);
    expect(find.text('▢'), findsOneWidget);
    expect(find.text('Nộp lại'), findsOneWidget);
    expect(find.textContaining('hire a car'), findsNothing);

    await tester.enterText(find.byKey(const Key('dictation-input')), 'I want to hire a car');
    await tester.pump();
    await tester.tap(find.byKey(const Key('dictation-submit')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));

    expect(find.byKey(const Key('dictation-score')), findsOneWidget);
    expect(find.text('100%'), findsOneWidget);
    expect(find.byKey(const Key('dictation-diff')), findsOneWidget);
    expect(find.byKey(const Key('dictation-next')), findsOneWidget);
    expect(find.byKey(const Key('dictation-input')), findsNothing);

    await tester.pump(const Duration(seconds: 2));
    expect(find.text('Câu 2/3'), findsOneWidget);
  });

  testWidgets('nút gợi ý hiện chữ cái đầu; xem đáp án đưa ra kết quả', (tester) async {
    _bigScreen(tester);
    final repo = FakeListeningRepository();
    await tester.pumpWidget(_app(repo, FakeSegmentAudioPlayer()));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));

    await tester.tap(find.byKey(const Key('dictation-hint')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));
    expect(find.text('I w··· t· h··· a c··.'), findsOneWidget);

    await tester.tap(find.byKey(const Key('dictation-reveal')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));
    expect(find.text('0%'), findsOneWidget);
    expect(find.text('Đã xem đáp án'), findsOneWidget);
  });

  testWidgets('xong câu cuối thì chuyển sang màn tổng kết', (tester) async {
    _bigScreen(tester);
    final repo = FakeListeningRepository()
      ..submitQueue.add(Ok(DictationOutcome.fromJson(outcomeJson(completed: true, finished: 3))));
    await tester.pumpWidget(_app(repo, FakeSegmentAudioPlayer()));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));

    await tester.enterText(find.byKey(const Key('dictation-input')), 'I want to hire a car');
    await tester.pump();
    await tester.tap(find.byKey(const Key('dictation-submit')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));
    await tester.pump(const Duration(seconds: 2));
    await tester.pump(const Duration(milliseconds: 50));

    expect(find.byKey(const Key('dictation-summary')), findsOneWidget);
    expect(find.text('90%'), findsOneWidget);
    expect(find.text('Vì sao bạn nghe sót?'), findsOneWidget);
    expect(find.textContaining('Từ đọc rất nhanh'), findsOneWidget);
    expect(find.byKey(const Key('summary-restart')), findsOneWidget);
  });

  testWidgets('lỗi mở phiên hiện thông báo và nút thử lại', (tester) async {
    _bigScreen(tester);
    final repo = FakeListeningRepository()
      ..startResult = const Err(Failure(FailureKind.notFound, 'Không tìm thấy bài nghe chép này'));
    await tester.pumpWidget(_app(repo, FakeSegmentAudioPlayer()));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));

    expect(find.text('Không tìm thấy bài nghe chép này'), findsOneWidget);
    expect(find.text('Thử lại'), findsOneWidget);
    repo.startResult = Ok(SessionState.fromJson(sessionJson()));
    await tester.tap(find.text('Thử lại'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));
    expect(find.byKey(const Key('dictation-input')), findsOneWidget);
  });

  testWidgets('điền từ: tên cho sẵn hiện, tên đánh vần bị che, gợi ý vào ô, nộp xong tô dấu', (tester) async {
    _bigScreen(tester);
    final repo = FakeListeningRepository()
      ..startResult = Ok(SessionState.fromJson(gapSessionJson()))
      ..hintResult = const Ok('M· n··· i· J···· x y···.')
      ..submitQueue.add(Ok(DictationOutcome.fromJson(outcomeJson(isPerfect: false, isFinal: false, accuracy: 0.5))));
    await tester.pumpWidget(_app(repo, FakeSegmentAudioPlayer()));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));

    expect(find.byKey(const Key('gap-sentence')), findsOneWidget);
    expect(find.byKey(const Key('dictation-input')), findsNothing);
    expect(find.text('Jamie.'), findsOneWidget);
    expect(find.text('•••'), findsOneWidget);
    expect(find.text('2 chỗ trống'), findsOneWidget);

    await tester.tap(find.byKey(const Key('dictation-hint')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));
    expect(find.text('n···'), findsOneWidget);

    await tester.enterText(find.byKey(const Key('gap-0')), 'name');
    await tester.pump();
    await tester.tap(find.byKey(const Key('dictation-submit')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));

    expect(repo.submittedAnswers.single, ['name', '']);
    expect(find.text('Nộp lại'), findsOneWidget);
    expect(find.byKey(const Key('dictation-marks')), findsNothing);
    final field = tester.widget<TextField>(find.byKey(const Key('gap-0')));
    expect(field.decoration?.filled, isTrue);
  });
}
