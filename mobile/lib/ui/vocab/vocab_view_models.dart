import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../data/repositories/vocab_repository.dart';
import '../../domain/models/vocab.dart';
import '../../providers.dart';
import '../../utils/result.dart';
import '../core/loadable.dart';

// ───────────────────────── Màn hình chính của từ vựng ─────────────────────────

class VocabHomeData {
  const VocabHomeData({required this.topics, this.activeRun});

  final List<String> topics;
  final ActiveRun? activeRun;
}

class VocabHomeState {
  const VocabHomeState({
    this.data = const Loadable.initial(),
    this.busy = false,
    this.message,
  });

  final Loadable<VocabHomeData> data;

  /// Đang bắt đầu / kết thúc một lượt.
  final bool busy;
  final String? message;

  VocabHomeState copyWith({
    Loadable<VocabHomeData>? data,
    bool? busy,
    String? message,
    bool clearMessage = false,
  }) => VocabHomeState(
    data: data ?? this.data,
    busy: busy ?? this.busy,
    message: clearMessage ? null : (message ?? this.message),
  );
}

class VocabHomeViewModel extends Notifier<VocabHomeState> {
  @override
  VocabHomeState build() {
    Future.microtask(load);
    return const VocabHomeState();
  }

  Future<void> load() async {
    final repo = ref.read(vocabRepositoryProvider);
    state = state.copyWith(data: state.data.toLoading(), clearMessage: true);
    final results = await Future.wait([repo.topics(), repo.activeRun()]);
    final topics = results[0] as Result<List<String>>;
    final active = results[1] as Result<ActiveRun?>;
    if (topics case Err(:final failure)) {
      state = state.copyWith(data: Loadable(failure: failure));
      return;
    }
    if (active case Err(:final failure)) {
      state = state.copyWith(data: Loadable(failure: failure));
      return;
    }
    state = state.copyWith(
      data: Loadable(
        data: VocabHomeData(
          topics: (topics as Ok<List<String>>).value,
          activeRun: (active as Ok<ActiveRun?>).value,
        ),
      ),
    );
  }

  /// Bắt đầu lượt mới; trả về phiên đầu tiên hoặc null nếu lỗi (thông báo nằm trong state).
  Future<VocabSession?> start({
    String? topic,
    required int sessionCount,
  }) async {
    if (state.busy) return null;
    state = state.copyWith(busy: true, clearMessage: true);
    final result = await ref
        .read(vocabRepositoryProvider)
        .startRun(topic: topic, sessionCount: sessionCount);
    switch (result) {
      case Ok(:final value):
        state = state.copyWith(busy: false);
        unawaited(load());
        return value.session;
      case Err(:final failure):
        state = state.copyWith(busy: false, message: failure.message);
        //đã có lượt đang mở (ví dụ mở từ thiết bị khác): tải lại để hiện nút tiếp tục
        if (failure.code == 'VOCAB_RUN_ALREADY_ACTIVE') unawaited(load());
        return null;
    }
  }

  Future<void> finishEarly() async {
    if (state.busy) return;
    state = state.copyWith(busy: true, clearMessage: true);
    final result = await ref.read(vocabRepositoryProvider).finishRunEarly();
    state = state.copyWith(
      busy: false,
      message: result is Err<void> ? result.failure.message : null,
    );
    await load();
  }
}

final vocabHomeViewModelProvider =
    NotifierProvider<VocabHomeViewModel, VocabHomeState>(
      VocabHomeViewModel.new,
    );

// ───────────────────────── Làm một phiên ─────────────────────────

class SessionState {
  const SessionState({
    this.session = const Loadable.initial(),
    this.answers = const [],
    this.index = 0,
    this.submitting = false,
    this.failure,
    this.outcome,
  });

  final Loadable<VocabSession> session;
  final List<SenseAnswer> answers;
  final int index;
  final bool submitting;
  final Failure? failure;
  final SubmitOutcome? outcome;

  SessionState copyWith({
    Loadable<VocabSession>? session,
    List<SenseAnswer>? answers,
    int? index,
    bool? submitting,
    Failure? failure,
    bool clearFailure = false,
    SubmitOutcome? outcome,
  }) => SessionState(
    session: session ?? this.session,
    answers: answers ?? this.answers,
    index: index ?? this.index,
    submitting: submitting ?? this.submitting,
    failure: clearFailure ? null : (failure ?? this.failure),
    outcome: outcome ?? this.outcome,
  );
}

class SessionViewModel extends Notifier<SessionState> {
  SessionViewModel(this.sessionId);

  final int sessionId;

  Timer? _debounce;
  bool _dirty = false;

  //Riverpod cấm dùng ref/state trong callback giải phóng, nên giữ sẵn repository và bản chụp nháp mới nhất
  late final VocabRepository _repo;
  List<SenseAnswer> _snapshot = const [];
  int _snapshotIndex = 0;

  @override
  SessionState build() {
    _repo = ref.read(vocabRepositoryProvider);
    ref.onDispose(() {
      _debounce?.cancel();
      //thoát màn hình khi còn thay đổi chưa lưu: lưu nốt (không chờ kết quả)
      if (_dirty) {
        _dirty = false;
        unawaited(_repo.saveDraft(sessionId, _snapshot, _snapshotIndex));
      }
    });
    Future.microtask(load);
    return const SessionState();
  }

  Future<void> load() async {
    state = state.copyWith(
      session: state.session.toLoading(),
      clearFailure: true,
    );
    final result = await ref.read(vocabRepositoryProvider).session(sessionId);
    switch (result) {
      case Ok(:final value):
        //khôi phục bản nháp theo senseId; nghĩa chưa có nháp thì rỗng
        final answers = [
          for (final sense in value.senses)
            value.drafts.where((d) => d.senseId == sense.id).firstOrNull ??
                SenseAnswer(senseId: sense.id),
        ];
        final index = value.currentIndex.clamp(
          0,
          value.senses.isEmpty ? 0 : value.senses.length - 1,
        );
        state = state.copyWith(
          session: Loadable(data: value),
          answers: answers,
          index: index,
        );
      case Err(:final failure):
        state = state.copyWith(session: Loadable(failure: failure));
    }
  }

  void goTo(int index) {
    if (index < 0 || index >= state.answers.length) return;
    state = state.copyWith(index: index);
    _scheduleSave();
  }

  void addSynonym(String raw) {
    final word = raw.trim().toLowerCase();
    if (word.length < 2 || state.answers.isEmpty) return;
    final current = state.answers[state.index];
    //không thêm trùng
    if (current.synonyms.contains(word)) return;
    _update(current.copyWith(synonyms: [...current.synonyms, word]));
  }

  void removeSynonym(String word) {
    final current = state.answers[state.index];
    _update(
      current.copyWith(
        synonyms: [
          for (final s in current.synonyms)
            if (s != word) s,
        ],
      ),
    );
  }

  void setExample(String text) =>
      _update(state.answers[state.index].copyWith(example: text));

  void _update(SenseAnswer answer) {
    final answers = [...state.answers]..[state.index] = answer;
    state = state.copyWith(answers: answers, clearFailure: true);
    _scheduleSave();
  }

  void _scheduleSave() {
    _snapshot = state.answers;
    _snapshotIndex = state.index;
    _dirty = true;
    _debounce?.cancel();
    _debounce = Timer(
      const Duration(milliseconds: 800),
      () => unawaited(_saveNow()),
    );
  }

  Future<void> _saveNow() async {
    if (!_dirty) return;
    _dirty = false;
    //lưu nháp là việc phụ: lỗi mạng ở đây không được làm phiền người học
    await _repo.saveDraft(sessionId, state.answers, state.index);
  }

  /// Số nghĩa đã có nội dung.
  int get answeredCount => state.answers.where((a) => !a.isEmpty).length;

  Future<void> submit() async {
    if (state.submitting) return;
    _debounce?.cancel();
    state = state.copyWith(submitting: true, clearFailure: true);
    final result = await ref
        .read(vocabRepositoryProvider)
        .submit(sessionId, state.answers);
    switch (result) {
      case Ok(:final value):
        _dirty = false;
        state = state.copyWith(submitting: false, outcome: value);
      case Err(:final failure):
        state = state.copyWith(submitting: false, failure: failure);
    }
  }
}

final sessionViewModelProvider = NotifierProvider.autoDispose
    .family<SessionViewModel, SessionState, int>(SessionViewModel.new);

// ───────────────────────── Kết quả phiên (chấm nền nên phải chờ) ─────────────────────────

class ResultState {
  const ResultState({
    this.result = const Loadable.initial(),
    this.gaveUp = false,
  });

  final Loadable<SessionResult> result;

  /// Đã chờ quá lâu mà Gemini chưa chấm xong.
  final bool gaveUp;
}

class ResultViewModel extends Notifier<ResultState> {
  ResultViewModel(this.sessionId);

  final int sessionId;

  /// Thăm dò mỗi 2 giây, tối đa 45 giây.
  static const Duration interval = Duration(seconds: 2);
  static const int maxPolls = 22;

  Timer? _timer;
  int _polls = 0;

  @override
  ResultState build() {
    ref.onDispose(() => _timer?.cancel());
    Future.microtask(() => poll());
    return const ResultState();
  }

  Future<void> poll({bool restart = false}) async {
    if (restart) {
      _polls = 0;
      state = ResultState(result: state.result.toLoading());
    }
    _timer?.cancel();
    final result = await ref.read(vocabRepositoryProvider).result(sessionId);
    switch (result) {
      case Ok(:final value):
        _polls++;
        final waiting = value.pending && _polls < maxPolls;
        state = ResultState(
          result: Loadable(data: value),
          gaveUp: value.pending && !waiting,
        );
        if (waiting) _timer = Timer(interval, poll);
      case Err(:final failure):
        state = ResultState(
          result: Loadable(data: state.result.data, failure: failure),
        );
    }
  }
}

final resultViewModelProvider = NotifierProvider.autoDispose
    .family<ResultViewModel, ResultState, int>(ResultViewModel.new);
