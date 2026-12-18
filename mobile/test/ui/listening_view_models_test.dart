import 'package:fake_async/fake_async.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:llsystem_mobile/domain/models/listening.dart';
import 'package:llsystem_mobile/providers.dart';
import 'package:llsystem_mobile/ui/listening/listening_view_models.dart';
import 'package:llsystem_mobile/utils/result.dart';

import '../listening_fakes.dart';

class _Harness {
  _Harness({FakeListeningRepository? repo, FakeSegmentAudioPlayer? player})
    : repo = repo ?? FakeListeningRepository(),
      player = player ?? FakeSegmentAudioPlayer() {
    container = ProviderContainer(
      overrides: [
        listeningRepositoryProvider.overrideWithValue(this.repo),
        segmentAudioPlayerProvider.overrideWithValue(this.player),
        difficultyStoreProvider.overrideWithValue(store),
      ],
    );
    container.listen(dictationViewModelProvider(5), (_, _) {});
  }

  final FakeListeningRepository repo;
  final FakeSegmentAudioPlayer player;
  final FakeDifficultyStore store = FakeDifficultyStore();
  late final ProviderContainer container;

  DictationState get state => container.read(dictationViewModelProvider(5));
  DictationViewModel get vm => container.read(dictationViewModelProvider(5).notifier);

  Future<void> settle() => pumpEventQueue(times: 40);

  void dispose() => container.dispose();
}

Future<_Harness> _started({FakeListeningRepository? repo, FakeSegmentAudioPlayer? player}) async {
  final harness = _Harness(repo: repo, player: player);
  addTearDown(harness.dispose);
  await harness.settle();
  return harness;
}

void main() {
  group('DictationViewModel — khởi động', () {
    test('mở phiên, tải audio câu hiện tại và tự phát một lần', () async {
      final h = await _started();
      expect(h.state.session.data?.sessionId, 11);
      expect(h.state.idx, 0);
      expect(h.repo.audioRequests, [0, 1]);
      expect(h.player.loadedUrls, ['http://localhost/audio/0.mp3']);
      expect(h.player.playCalls, 1);
      expect(h.state.plays, 1);
      expect(h.state.audioFailed, isFalse);
    });

    test('lỗi mở phiên thì báo lỗi và cho thử lại', () async {
      final repo = FakeListeningRepository()..startResult = const Err(Failure(FailureKind.notFound, 'Không tìm thấy bài', code: 'LISTENING_LESSON_NOT_FOUND'));
      final h = await _started(repo: repo);
      expect(h.state.session.data, isNull);
      expect(h.state.session.failure?.code, 'LISTENING_LESSON_NOT_FOUND');

      repo.startResult = Ok(SessionState.fromJson(sessionJson()));
      await h.vm.bootstrap();
      expect(h.state.session.data, isNotNull);
      expect(repo.startCalls, 2);
    });

    test('mở lại phiên đang dở: vào đúng câu, khôi phục bản nháp và dấu sửa', () async {
      final pending = {
        'marks': [
          {'kind': 'ok', 'text': 'I'},
          {'kind': 'gap'},
        ],
        'typedText': 'I want hire car',
      };
      final repo = FakeListeningRepository()
        ..startResult = Ok(
          SessionState.fromJson(
            sessionJson(
              currentIdx: 1,
              segments: [
                segmentJson(0, finished: true, accuracy: 1, firstTryPerfect: true, attempts: 1, result: {
                  'expectedText': 'Good morning.',
                  'diff': <Map<String, dynamic>>[],
                  'unitStatus': ['ok', 'ok'],
                  'correct': 2,
                  'total': 2,
                  'typedText': 'good morning',
                }),
                segmentJson(1, pending: pending, attempts: 1),
                segmentJson(2),
              ],
            ),
          ),
        );
      final h = await _started(repo: repo);
      expect(h.state.idx, 1);
      expect(h.state.typed, 'I want hire car');
      expect(h.state.panels[1], isA<MarksPanel>());
      expect(h.state.panels[0], isA<FinalPanel>());
      expect(h.state.session.data?.finishedCount, 1);
      expect(h.repo.audioRequests.first, 1);
    });

    test('audio lỗi lần đầu thì xin lại URL mới một lần', () async {
      final player = FakeSegmentAudioPlayer()..loadResults.addAll([false, true]);
      final h = await _started(player: player);
      expect(h.repo.audioRequests, [0, 0, 1]);
      expect(h.state.audioFailed, isFalse);
      expect(player.playCalls, 1);
    });

    test('audio lỗi cả hai lần thì đánh dấu lỗi, nút thử lại tải lại', () async {
      final player = FakeSegmentAudioPlayer()..loadResults.addAll([false, false]);
      final h = await _started(player: player);
      expect(h.state.audioFailed, isTrue);
      expect(player.playCalls, 0);
      await h.vm.retryAudio();
      expect(h.state.audioFailed, isFalse);
    });
  });

  group('DictationViewModel — nộp bài', () {
    test('nộp rỗng không gọi máy chủ, chỉ báo nhắc', () async {
      final h = await _started();
      h.vm.setTyped('   ');
      await h.vm.submit();
      expect(h.repo.submittedTexts, isEmpty);
      expect(h.state.message, contains('gõ'));
    });

    test('sai lần đầu → dấu sửa, đúng lần hai → hoàn thành và không tính đúng ngay lần đầu', () async {
      final repo = FakeListeningRepository()
        ..submitQueue.addAll([
          Ok(DictationOutcome.fromJson(outcomeJson(isPerfect: false, isFinal: false, accuracy: 0.6))),
          Ok(DictationOutcome.fromJson(outcomeJson(attemptNo: 2, nextIdx: 1))),
        ]);
      final h = await _started(repo: repo);
      h.vm.setTyped('I want hire car');
      await h.vm.submit();
      expect(h.state.panel, isA<MarksPanel>());
      expect(h.state.current?.finished, isFalse);
      expect(h.state.current?.pending?.typedText, 'I want hire car');
      expect(h.state.busy, isFalse);

      h.vm.setTyped('I want to hire a car');
      await h.vm.submit();
      expect(h.state.panel, isA<FinalPanel>());
      expect((h.state.panel as FinalPanel).isPerfect, isTrue);
      expect(h.state.current?.finished, isTrue);
      expect(h.state.current?.firstTryPerfect, isFalse);
      expect(h.state.current?.pending, isNull);
    });

    test('đúng ngay lần đầu được ghi nhận', () async {
      final h = await _started();
      h.vm.setTyped('I want to hire a car');
      await h.vm.submit();
      expect(h.state.current?.firstTryPerfect, isTrue);
      expect(h.state.current?.accuracy, 1);
    });

    test('lỗi máy chủ giữ nguyên bài gõ và mở khóa nút', () async {
      final repo = FakeListeningRepository()
        ..submitQueue.add(const Err(Failure(FailureKind.network, 'Mất kết nối')));
      final h = await _started(repo: repo);
      h.vm.setTyped('hello world');
      await h.vm.submit();
      expect(h.state.busy, isFalse);
      expect(h.state.typed, 'hello world');
      expect(h.state.message, 'Mất kết nối');
      expect(h.state.current?.finished, isFalse);
    });

    test('nộp liên tiếp khi đang bận bị bỏ qua', () async {
      final h = await _started();
      h.vm.setTyped('hello');
      final first = h.vm.submit();
      final second = h.vm.submit();
      await Future.wait([first, second]);
      expect(h.repo.submittedTexts.length, 1);
    });

    test('xem đáp án đánh dấu câu đã xem', () async {
      final h = await _started();
      await h.vm.reveal();
      final panel = h.state.panel as FinalPanel;
      expect(panel.revealed, isTrue);
      expect(h.state.current?.revealed, isTrue);
      expect(h.state.current?.finished, isTrue);
    });

    test('số lần nghe lại và gợi ý chỉ gửi phần phát sinh thêm', () async {
      final repo = FakeListeningRepository()
        ..submitQueue.addAll([
          Ok(DictationOutcome.fromJson(outcomeJson(isPerfect: false, isFinal: false, accuracy: 0.5))),
          Ok(DictationOutcome.fromJson(outcomeJson(attemptNo: 2))),
        ]);
      final h = await _started(repo: repo);
      await h.vm.replay();
      await h.vm.replay();
      await h.vm.hint();
      h.vm.setTyped('first try');
      await h.vm.submit();
      expect(repo.submitTelemetry[0].replayCount, 2);
      expect(repo.submitTelemetry[0].hintsUsed, 1);

      await h.vm.replay();
      h.vm.setTyped('second try');
      await h.vm.submit();
      expect(repo.submitTelemetry[1].replayCount, 1);
      expect(repo.submitTelemetry[1].hintsUsed, 0);
    });

    test('gợi ý được lưu đệm, chỉ gọi máy chủ một lần cho mỗi câu', () async {
      final h = await _started();
      await h.vm.hint();
      await h.vm.hint();
      expect(h.repo.hintCalls, 1);
      expect(h.state.hints[0], contains('I w'));
    });
  });

  group('DictationViewModel — chuyển câu và hoàn thành', () {
    test('đúng ngay thì tự chuyển câu sau độ trễ nếu bật', () {
      fakeAsync((async) {
        final h = _Harness();
        addTearDown(h.dispose);
        async.flushMicrotasks();
        h.vm.setTyped('I want to hire a car');
        h.vm.submit();
        async.flushMicrotasks();
        expect(h.state.idx, 0);
        async.elapse(DictationViewModel.advanceDelay + const Duration(milliseconds: 50));
        async.flushMicrotasks();
        expect(h.state.idx, 1);
        expect(h.repo.currentIdxUpdates, [1]);
      });
    });

    test('tắt tự chuyển thì ở lại câu hiện tại', () {
      fakeAsync((async) {
        final h = _Harness();
        addTearDown(h.dispose);
        async.flushMicrotasks();
        h.vm.setAutoAdvance(false);
        h.vm.setTyped('I want to hire a car');
        h.vm.submit();
        async.flushMicrotasks();
        async.elapse(const Duration(seconds: 5));
        async.flushMicrotasks();
        expect(h.state.idx, 0);
      });
    });

    test('gõ tiếp hoặc nghe lại hủy việc tự chuyển câu', () {
      fakeAsync((async) {
        final h = _Harness();
        addTearDown(h.dispose);
        async.flushMicrotasks();
        h.vm.setTyped('I want to hire a car');
        h.vm.submit();
        async.flushMicrotasks();
        async.elapse(const Duration(milliseconds: 500));
        h.vm.replay();
        async.elapse(const Duration(seconds: 3));
        async.flushMicrotasks();
        expect(h.state.idx, 0);
      });
    });

    test('câu cuối xong thì tải tổng kết sau độ trễ', () {
      fakeAsync((async) {
        final repo = FakeListeningRepository()
          ..submitQueue.add(Ok(DictationOutcome.fromJson(outcomeJson(completed: true, finished: 3))));
        final h = _Harness(repo: repo);
        addTearDown(h.dispose);
        async.flushMicrotasks();
        h.vm.setTyped('I want to hire a car');
        h.vm.submit();
        async.flushMicrotasks();
        expect(h.state.summary, isNull);
        async.elapse(DictationViewModel.summaryDelay + const Duration(milliseconds: 50));
        async.flushMicrotasks();
        expect(h.state.summary, isNotNull);
        expect(h.state.summary?.summary.perfectFirstTry, 2);
        expect(h.state.session.data?.completed, isTrue);
        expect(h.player.pauseCalls, greaterThan(0));
      });
    });

    test('goTo đổi câu, lưu vị trí và nạp audio mới; chỉ số sai bị bỏ qua', () async {
      final h = await _started();
      await h.vm.goTo(2);
      expect(h.state.idx, 2);
      expect(h.repo.currentIdxUpdates, [2]);
      expect(h.repo.audioRequests.last, 2);
      await h.vm.goTo(99);
      await h.vm.goTo(-1);
      await h.vm.goTo(2);
      expect(h.state.idx, 2);
      expect(h.repo.currentIdxUpdates, [2]);
    });

    test('advance bỏ qua câu đã xong và quay vòng', () async {
      final repo = FakeListeningRepository()
        ..startResult = Ok(
          SessionState.fromJson(
            sessionJson(
              currentIdx: 2,
              segments: [
                segmentJson(0),
                segmentJson(1, finished: true, accuracy: 1, result: {
                  'expectedText': 'x',
                  'diff': <Map<String, dynamic>>[],
                  'unitStatus': <String>[],
                  'correct': 1,
                  'total': 1,
                  'typedText': 'x',
                }),
                segmentJson(2),
              ],
            ),
          ),
        );
      final h = await _started(repo: repo);
      expect(h.state.idx, 2);
      await h.vm.advance();
      expect(h.state.idx, 0);
      await h.vm.advance();
      expect(h.state.idx, 2);
    });

    test('đổi cách xem đáp án: lạc quan, hoàn lại khi máy chủ từ chối', () async {
      final repo = FakeListeningRepository()..updateResult = const Err(Failure(FailureKind.server, 'Lỗi máy chủ'));
      final h = await _started(repo: repo);
      await h.vm.changeMode(DictationMode.immediate);
      expect(h.state.session.data?.mode, DictationMode.revise);
      expect(h.state.message, 'Lỗi máy chủ');

      repo.updateResult = const Ok(null);
      await h.vm.changeMode(DictationMode.immediate);
      expect(h.state.session.data?.mode, DictationMode.immediate);
      expect(repo.modeUpdates, [DictationMode.immediate, DictationMode.immediate]);
    });

    test('làm lại bài mở phiên mới và xóa kết quả cũ', () async {
      final h = await _started();
      h.vm.setTyped('I want to hire a car');
      await h.vm.submit();
      await h.vm.restartLesson();
      expect(h.state.session.data?.sessionId, 12);
      expect(h.state.panels, isEmpty);
      expect(h.state.summary, isNull);
      expect(h.repo.restartCalls, 1);
    });

    test('đổi tốc độ và tua lùi 2 giây', () async {
      final h = await _started();
      await h.vm.setRate(0.75);
      expect(h.state.rate, 0.75);
      expect(h.player.speeds.last, 0.75);
      await h.vm.skip(const Duration(seconds: -2));
      expect(h.player.seeks.last, Duration.zero);
    });
  });

  group('DictationViewModel — cấp điền từ', () {
    FakeListeningRepository gapRepo() => FakeListeningRepository()
      ..startResult = Ok(SessionState.fromJson(gapSessionJson()));

    test('mặc định xin cấp điền từ và tạo đủ ô trống', () async {
      final h = await _started(repo: gapRepo());
      expect(h.repo.startDifficulties, [Difficulty.gap]);
      expect(h.state.isGap, isTrue);
      expect(h.state.answers, ['', '']);
      expect(h.state.canSubmit, isFalse);
    });

    test('nộp gửi từng ô, không gửi câu gõ tự do', () async {
      final repo = gapRepo()
        ..submitQueue.add(Ok(DictationOutcome.fromJson(outcomeJson(isPerfect: false, isFinal: false, accuracy: 0.5))));
      final h = await _started(repo: repo);
      h.vm.setAnswer(0, ' name ');
      expect(h.state.canSubmit, isTrue);
      await h.vm.submit();
      expect(repo.submittedAnswers.single, ['name', '']);
      expect(h.state.panel, isA<MarksPanel>());
      expect(h.state.answers, [' name ', '']);
    });

    test('chữ đang gõ được giữ khi chuyển câu rồi quay lại', () async {
      final h = await _started(repo: gapRepo());
      h.vm.setAnswer(1, 'help');
      await h.vm.goTo(1);
      expect(h.state.answers, ['', '']);
      await h.vm.goTo(0);
      expect(h.state.answers, ['', 'help']);
    });

    test('đổi cấp thì tải lại phiên, giữ câu đang làm và nhớ lựa chọn', () async {
      final repo = gapRepo();
      final h = await _started(repo: repo);
      await h.vm.goTo(1);
      repo.startResult = Ok(SessionState.fromJson(sessionJson()));
      await h.vm.changeDifficulty(Difficulty.full);
      await h.settle();
      expect(repo.startDifficulties.last, Difficulty.full);
      expect(h.state.isGap, isFalse);
      expect(h.state.idx, 1);
      expect(h.store.value, Difficulty.full);
    });
  });
}
