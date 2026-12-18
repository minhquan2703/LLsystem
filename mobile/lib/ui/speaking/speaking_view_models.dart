import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../data/services/audio_recorder_service.dart';
import '../../domain/models/speaking.dart';
import '../../providers.dart';
import '../../utils/result.dart';
import '../core/loadable.dart';

// ───────────────────────── Danh sách câu hỏi ─────────────────────────

class QuestionsState {
  const QuestionsState({
    this.part = 1,
    this.questions = const Loadable.initial(),
  });

  final int part;
  final Loadable<List<SpeakingQuestion>> questions;

  QuestionsState copyWith({
    int? part,
    Loadable<List<SpeakingQuestion>>? questions,
  }) => QuestionsState(
    part: part ?? this.part,
    questions: questions ?? this.questions,
  );
}

class QuestionsViewModel extends Notifier<QuestionsState> {
  int _request = 0;

  @override
  QuestionsState build() {
    Future.microtask(() => load(1));
    return const QuestionsState();
  }

  Future<void> load(int part) async {
    final request = ++_request;
    state = state.copyWith(part: part, questions: const Loadable.initial());
    final result = await ref
        .read(speakingRepositoryProvider)
        .questions(part: part);
    //bỏ qua kết quả của yêu cầu cũ khi người dùng đã chọn Part khác
    if (request != _request) return;
    state = state.copyWith(
      questions: switch (result) {
        Ok(:final value) => Loadable(data: value),
        Err(:final failure) => Loadable(failure: failure),
      },
    );
  }

  Future<void> reload() => load(state.part);
}

final questionsViewModelProvider =
    NotifierProvider.autoDispose<QuestionsViewModel, QuestionsState>(
      QuestionsViewModel.new,
    );

// ───────────────────────── Ghi âm và gửi bài ─────────────────────────

enum RecordPhase { idle, recording, submitting }

class RecordState {
  const RecordState({
    this.phase = RecordPhase.idle,
    this.elapsedSeconds = 0,
    this.failure,
    this.canResend = false,
    this.attempt,
  });

  final RecordPhase phase;
  final int elapsedSeconds;
  final Failure? failure;

  /// Còn bản ghi chưa gửi được (lỗi mạng...) nên cho gửi lại mà không phải ghi lại.
  final bool canResend;
  final SpeakingAttempt? attempt;

  RecordState copyWith({
    RecordPhase? phase,
    int? elapsedSeconds,
    Failure? failure,
    bool clearFailure = false,
    bool? canResend,
    SpeakingAttempt? attempt,
  }) => RecordState(
    phase: phase ?? this.phase,
    elapsedSeconds: elapsedSeconds ?? this.elapsedSeconds,
    failure: clearFailure ? null : (failure ?? this.failure),
    canResend: canResend ?? this.canResend,
    attempt: attempt ?? this.attempt,
  );
}

class RecordViewModel extends Notifier<RecordState> {
  RecordViewModel(this.question);

  final SpeakingQuestion question;

  /// Backend chỉ nhận 3–200 giây.
  static const int minSeconds = 3;
  static const int maxSeconds = 180;

  Timer? _ticker;
  RecordedAudio? _pending;

  //watch (không phải read) để recorder autoDispose sống đúng bằng vòng đời của ViewModel này;
  //nếu chỉ read thì không ai nghe provider và nó bị giải phóng ngay trước khi dùng
  late AudioRecorderService _recorder;

  @override
  RecordState build() {
    _recorder = ref.watch(audioRecorderProvider);
    ref.onDispose(() => _ticker?.cancel());
    return const RecordState();
  }

  Future<void> start() async {
    if (state.phase != RecordPhase.idle) return;
    _pending = null;
    state = const RecordState(phase: RecordPhase.recording);
    try {
      await _recorder.start();
    } catch (e) {
      state = RecordState(failure: Failure(FailureKind.unknown, '$e'));
      return;
    }
    _ticker = Timer.periodic(const Duration(seconds: 1), (_) {
      final next = state.elapsedSeconds + 1;
      state = state.copyWith(elapsedSeconds: next);
      if (next >= maxSeconds) stopAndSubmit();
    });
  }

  Future<void> stopAndSubmit() async {
    if (state.phase != RecordPhase.recording) return;
    _ticker?.cancel();
    state = state.copyWith(phase: RecordPhase.submitting, clearFailure: true);
    final RecordedAudio audio;
    try {
      audio = await _recorder.stop();
    } catch (e) {
      state = RecordState(failure: Failure(FailureKind.unknown, '$e'));
      return;
    }
    if (audio.durationSeconds < minSeconds) {
      state = const RecordState(
        failure: Failure(
          FailureKind.validation,
          'Bản ghi quá ngắn, hãy ghi ít nhất 3 giây',
        ),
      );
      return;
    }
    _pending = audio;
    await _submit(audio);
  }

  Future<void> resend() async {
    final audio = _pending;
    if (audio == null || state.phase != RecordPhase.idle) return;
    state = state.copyWith(phase: RecordPhase.submitting, clearFailure: true);
    await _submit(audio);
  }

  Future<void> _submit(RecordedAudio audio) async {
    final result = await ref
        .read(speakingRepositoryProvider)
        .submit(questionId: question.id, audio: audio);
    switch (result) {
      case Ok(:final value):
        _pending = null;
        state = RecordState(attempt: value);
      case Err(:final failure):
        //im lặng / sai ngôn ngữ / quá lớn: gửi lại cùng bản ghi vô ích, bắt ghi lại; lỗi mạng hoặc máy chủ thì cho gửi lại
        final retryable =
            failure.kind == FailureKind.network ||
            failure.kind == FailureKind.server ||
            failure.kind == FailureKind.rateLimited ||
            failure.code == 'SPEAKING_GRADING_FAILED' ||
            failure.code == 'SPEAKING_STORAGE_FAILED';
        if (!retryable) _pending = null;
        state = RecordState(failure: failure, canResend: retryable);
    }
  }
}

final recordViewModelProvider = NotifierProvider.autoDispose
    .family<RecordViewModel, RecordState, SpeakingQuestion>(
      RecordViewModel.new,
    );

// ───────────────────────── Lịch sử và tiến độ ─────────────────────────

class HistoryState {
  const HistoryState({
    this.attempts = const Loadable.initial(),
    this.progress = const Loadable.initial(),
  });

  final Loadable<List<SpeakingAttempt>> attempts;
  final Loadable<List<WeeklyProgress>> progress;

  HistoryState copyWith({
    Loadable<List<SpeakingAttempt>>? attempts,
    Loadable<List<WeeklyProgress>>? progress,
  }) => HistoryState(
    attempts: attempts ?? this.attempts,
    progress: progress ?? this.progress,
  );
}

class HistoryViewModel extends Notifier<HistoryState> {
  @override
  HistoryState build() {
    Future.microtask(refresh);
    return const HistoryState();
  }

  Future<void> refresh() async {
    final repo = ref.read(speakingRepositoryProvider);
    state = state.copyWith(
      attempts: state.attempts.toLoading(),
      progress: state.progress.toLoading(),
    );
    final results = await Future.wait([repo.history(), repo.progress()]);
    final history = results[0] as Result<List<SpeakingAttempt>>;
    final progress = results[1] as Result<List<WeeklyProgress>>;
    state = HistoryState(
      attempts: switch (history) {
        Ok(:final value) => Loadable(data: value),
        Err(:final failure) => Loadable(failure: failure),
      },
      progress: switch (progress) {
        Ok(:final value) => Loadable(data: value),
        Err(:final failure) => Loadable(failure: failure),
      },
    );
  }

  /// Xóa một lượt; trả về lỗi nếu thất bại (danh sách được tải lại để khớp máy chủ).
  Future<Failure?> delete(int id) async {
    final current = state.attempts.data;
    if (current != null) {
      state = state.copyWith(
        attempts: Loadable(
          data: [
            for (final a in current)
              if (a.id != id) a,
          ],
        ),
      );
    }
    final result = await ref.read(speakingRepositoryProvider).delete(id);
    switch (result) {
      case Ok():
        unawaited(refresh());
        return null;
      case Err(:final failure):
        unawaited(refresh());
        return failure;
    }
  }
}

final historyViewModelProvider =
    NotifierProvider<HistoryViewModel, HistoryState>(HistoryViewModel.new);

// ───────────────────────── Chi tiết một lượt ─────────────────────────

class AttemptViewModel extends Notifier<Loadable<SpeakingAttempt>> {
  AttemptViewModel(this.id);

  final int id;

  @override
  Loadable<SpeakingAttempt> build() {
    Future.microtask(load);
    return const Loadable.initial();
  }

  Future<void> load() async {
    state = state.toLoading();
    final result = await ref.read(speakingRepositoryProvider).attempt(id);
    state = switch (result) {
      Ok(:final value) => Loadable(data: value),
      Err(:final failure) => Loadable(failure: failure),
    };
  }
}

final attemptViewModelProvider = NotifierProvider.autoDispose
    .family<AttemptViewModel, Loadable<SpeakingAttempt>, int>(
      AttemptViewModel.new,
    );
