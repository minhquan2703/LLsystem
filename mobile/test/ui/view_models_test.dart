import 'package:fake_async/fake_async.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:llsystem_mobile/domain/models/vocab.dart';
import 'package:llsystem_mobile/providers.dart';
import 'package:llsystem_mobile/ui/speaking/speaking_view_models.dart';
import 'package:llsystem_mobile/ui/vocab/vocab_view_models.dart';
import 'package:llsystem_mobile/utils/result.dart';

import '../fakes.dart';

ProviderContainer _container({FakeSpeakingRepository? speaking, FakeVocabRepository? vocab, FakeRecorder? recorder}) {
  final container = ProviderContainer(overrides: [
    speakingRepositoryProvider.overrideWithValue(speaking ?? FakeSpeakingRepository()),
    vocabRepositoryProvider.overrideWithValue(vocab ?? FakeVocabRepository()),
    audioRecorderProvider.overrideWithValue(recorder ?? FakeRecorder()),
  ]);
  addTearDown(container.dispose);
  return container;
}

void main() {
  group('RecordViewModel', () {
    test('ghi âm → dừng → gửi thành công thì có kết quả', () async {
      final repo = FakeSpeakingRepository();
      final c = _container(speaking: repo);
      final provider = recordViewModelProvider(sampleQuestion);
      c.listen(provider, (_, _) {});
      await c.read(provider.notifier).start();
      expect(c.read(provider).phase, RecordPhase.recording);
      await c.read(provider.notifier).stopAndSubmit();
      expect(c.read(provider).attempt?.id, 1);
      expect(repo.submitCalls, 1);
    });

    test('bản ghi dưới 3 giây bị từ chối và không gửi lên máy chủ', () async {
      final repo = FakeSpeakingRepository();
      final c = _container(speaking: repo, recorder: FakeRecorder(duration: 1.2));
      final provider = recordViewModelProvider(sampleQuestion);
      c.listen(provider, (_, _) {});
      await c.read(provider.notifier).start();
      await c.read(provider.notifier).stopAndSubmit();
      expect(c.read(provider).failure?.message, contains('quá ngắn'));
      expect(c.read(provider).phase, RecordPhase.idle);
      expect(repo.submitCalls, 0);
    });

    test('lỗi mạng cho phép gửi lại cùng bản ghi', () async {
      final repo = FakeSpeakingRepository()..submitResult = const Err(Failure(FailureKind.network, 'mất mạng'));
      final c = _container(speaking: repo);
      final provider = recordViewModelProvider(sampleQuestion);
      c.listen(provider, (_, _) {});
      await c.read(provider.notifier).start();
      await c.read(provider.notifier).stopAndSubmit();
      expect(c.read(provider).canResend, isTrue);

      repo.submitResult = Ok(sampleAttempt(id: 42));
      await c.read(provider.notifier).resend();
      expect(c.read(provider).attempt?.id, 42);
      expect(repo.submitCalls, 2);
    });

    test('im lặng / không phải tiếng Anh thì bắt ghi lại chứ không gửi lại', () async {
      final repo = FakeSpeakingRepository()
        ..submitResult = const Err(Failure(FailureKind.validation, 'im lặng', code: 'SPEAKING_AUDIO_SILENT'));
      final c = _container(speaking: repo);
      final provider = recordViewModelProvider(sampleQuestion);
      c.listen(provider, (_, _) {});
      await c.read(provider.notifier).start();
      await c.read(provider.notifier).stopAndSubmit();
      expect(c.read(provider).canResend, isFalse);
      await c.read(provider.notifier).resend(); //không có bản ghi chờ: không làm gì
      expect(repo.submitCalls, 1);
    });

    test('recorder (autoDispose) không bị giải phóng giữa lúc đang ghi âm', () async {
      //hồi quy: trước đây chỉ ref.read nên recorder bị hủy ngay trước khi dùng ("Record has not yet been created")
      var disposed = 0;
      final recorder = FakeRecorder();
      final c = ProviderContainer(overrides: [
        speakingRepositoryProvider.overrideWithValue(FakeSpeakingRepository()),
        audioRecorderProvider.overrideWith((ref) {
          ref.onDispose(() => disposed++);
          return recorder;
        }),
      ]);
      addTearDown(c.dispose);
      final provider = recordViewModelProvider(sampleQuestion);
      c.listen(provider, (_, _) {});
      await c.read(provider.notifier).start();
      await Future<void>.delayed(const Duration(milliseconds: 50));
      expect(recorder.started, isTrue);
      expect(disposed, 0);
      await c.read(provider.notifier).stopAndSubmit();
      expect(c.read(provider).attempt, isNotNull);
    });

    test('không có quyền micro thì báo lỗi và quay về trạng thái chờ', () async {
      final c = _container(recorder: FakeRecorder(startError: 'Chưa được cấp quyền dùng micro'));
      final provider = recordViewModelProvider(sampleQuestion);
      c.listen(provider, (_, _) {});
      await c.read(provider.notifier).start();
      expect(c.read(provider).phase, RecordPhase.idle);
      expect(c.read(provider).failure?.message, contains('micro'));
    });
  });

  group('QuestionsViewModel', () {
    test('chọn Part nhanh liên tiếp: chỉ giữ kết quả của lần chọn cuối', () async {
      final repo = FakeSpeakingRepository();
      final c = _container(speaking: repo);
      c.listen(questionsViewModelProvider, (_, _) {});
      final vm = c.read(questionsViewModelProvider.notifier);
      await Future<void>.delayed(Duration.zero);
      final first = vm.load(2);
      final second = vm.load(3);
      await Future.wait([first, second]);
      expect(c.read(questionsViewModelProvider).part, 3);
      expect(c.read(questionsViewModelProvider).questions.hasData, isTrue);
    });
  });

  group('SessionViewModel', () {
    test('khôi phục bản nháp theo từng nghĩa và vị trí đang làm', () async {
      final repo = FakeVocabRepository()
        ..drafts = const [SenseAnswer(senseId: 2, synonyms: ['vital'], example: 'It is significant.')]
        ..currentIndex = 1;
      final c = _container(vocab: repo);
      final provider = sessionViewModelProvider(5);
      c.listen(provider, (_, _) {});
      await Future<void>.delayed(Duration.zero);
      await Future<void>.delayed(Duration.zero);
      final s = c.read(provider);
      expect(s.index, 1);
      expect(s.answers[1].synonyms, ['vital']);
      expect(s.answers[0].isEmpty, isTrue);
    });

    test('từ đồng nghĩa: chuẩn hóa chữ thường, bỏ trùng, bỏ từ quá ngắn', () async {
      final c = _container();
      final provider = sessionViewModelProvider(5);
      c.listen(provider, (_, _) {});
      await Future<void>.delayed(Duration.zero);
      await Future<void>.delayed(Duration.zero);
      final vm = c.read(provider.notifier);
      vm
        ..addSynonym('  Dispute ')
        ..addSynonym('dispute')
        ..addSynonym('a')
        ..addSynonym('   ');
      expect(c.read(provider).answers[0].synonyms, ['dispute']);
      vm.removeSynonym('dispute');
      expect(c.read(provider).answers[0].synonyms, isEmpty);
    });

    test('tự lưu nháp sau 800 ms và gộp nhiều thay đổi thành một lần lưu', () {
      fakeAsync((async) {
        final repo = FakeVocabRepository();
        final c = _container(vocab: repo);
        final provider = sessionViewModelProvider(5);
        c.listen(provider, (_, _) {});
        async.flushMicrotasks();
        final vm = c.read(provider.notifier);
        vm.setExample('a');
        async.elapse(const Duration(milliseconds: 300));
        vm.setExample('ab');
        async.elapse(const Duration(milliseconds: 300));
        vm.setExample('abc');
        expect(repo.savedDrafts, isEmpty);
        async.elapse(const Duration(milliseconds: 900));
        async.flushMicrotasks();
        expect(repo.savedDrafts, hasLength(1));
        expect(repo.savedDrafts.single[0].example, 'abc');
      });
    });

    test('nộp bài thành công thì có kết quả để chuyển màn hình', () async {
      final repo = FakeVocabRepository()..submitResult = const Ok(SubmitOutcome(runComplete: false, nextSessionId: 12));
      final c = _container(vocab: repo);
      final provider = sessionViewModelProvider(5);
      c.listen(provider, (_, _) {});
      await Future<void>.delayed(Duration.zero);
      await Future<void>.delayed(Duration.zero);
      await c.read(provider.notifier).submit();
      expect(c.read(provider).outcome?.nextSessionId, 12);
      expect(c.read(provider).submitting, isFalse);
    });

    test('nộp bài lỗi thì giữ nguyên bài làm và hiện lỗi', () async {
      final repo = FakeVocabRepository()..submitResult = const Err(Failure(FailureKind.network, 'mất mạng'));
      final c = _container(vocab: repo);
      final provider = sessionViewModelProvider(5);
      c.listen(provider, (_, _) {});
      await Future<void>.delayed(Duration.zero);
      await Future<void>.delayed(Duration.zero);
      c.read(provider.notifier).setExample('giữ lại');
      await c.read(provider.notifier).submit();
      final s = c.read(provider);
      expect(s.failure?.message, 'mất mạng');
      expect(s.answers[0].example, 'giữ lại');
      expect(s.outcome, isNull);
    });
  });

  group('ResultViewModel', () {
    SessionResult res(bool resolved) => SessionResult(
          note: resolved ? 'xong' : '',
          attempts: [
            AttemptResult(senseId: 1, lemma: 'a', glossEn: '', synonyms: const [], synonymScore: null, example: '', exampleBand: null, feedback: null, resolved: resolved),
          ],
        );

    test('thăm dò đến khi Gemini chấm xong thì dừng', () {
      fakeAsync((async) {
        final repo = FakeVocabRepository()..results = [res(false), res(false), res(true)];
        final c = _container(vocab: repo);
        final provider = resultViewModelProvider(5);
        c.listen(provider, (_, _) {});
        async.flushMicrotasks();
        expect(c.read(provider).result.data?.pending, isTrue);
        async.elapse(ResultViewModel.interval);
        async.flushMicrotasks();
        async.elapse(ResultViewModel.interval);
        async.flushMicrotasks();
        expect(c.read(provider).result.data?.pending, isFalse);
        final calls = repo.resultCalls;
        async.elapse(const Duration(seconds: 30));
        async.flushMicrotasks();
        expect(repo.resultCalls, calls); //đã dừng thăm dò
      });
    });

    test('chờ quá lâu thì bỏ cuộc và cho kiểm tra lại', () {
      fakeAsync((async) {
        final repo = FakeVocabRepository()..results = [res(false)];
        final c = _container(vocab: repo);
        final provider = resultViewModelProvider(5);
        c.listen(provider, (_, _) {});
        async.flushMicrotasks();
        for (var i = 0; i < ResultViewModel.maxPolls + 2; i++) {
          async.elapse(ResultViewModel.interval);
          async.flushMicrotasks();
        }
        expect(c.read(provider).gaveUp, isTrue);
        expect(repo.resultCalls, ResultViewModel.maxPolls);
      });
    });
  });
}
