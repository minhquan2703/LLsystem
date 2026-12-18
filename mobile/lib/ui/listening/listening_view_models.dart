import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../data/repositories/listening_repository.dart';
import '../../data/services/segment_audio_player.dart';
import '../../domain/models/listening.dart';
import '../../providers.dart';
import '../../utils/result.dart';
import '../core/loadable.dart';

class ListeningHomeData {
  const ListeningHomeData({required this.lessons, this.profile});

  final List<LessonItem> lessons;
  final ListeningProfile? profile;
}

class ListeningHomeState {
  const ListeningHomeState({
    this.data = const Loadable.initial(),
    this.section,
    this.query = '',
  });

  final Loadable<ListeningHomeData> data;
  final int? section;
  final String query;

  List<LessonItem> get visibleLessons {
    final lessons = data.data?.lessons ?? const <LessonItem>[];
    final keyword = query.trim().toLowerCase();
    return [
      for (final lesson in lessons)
        if ((section == null || lesson.section == section) &&
            (keyword.isEmpty || lesson.title.toLowerCase().contains(keyword)))
          lesson,
    ];
  }

  LessonItem? get resumable {
    final lessons = data.data?.lessons ?? const <LessonItem>[];
    for (final lesson in lessons) {
      if (lesson.progress.inProgress) return lesson;
    }
    return null;
  }

  ListeningHomeState copyWith({
    Loadable<ListeningHomeData>? data,
    int? section,
    bool clearSection = false,
    String? query,
  }) => ListeningHomeState(
    data: data ?? this.data,
    section: clearSection ? null : (section ?? this.section),
    query: query ?? this.query,
  );
}

class ListeningHomeViewModel extends Notifier<ListeningHomeState> {
  @override
  ListeningHomeState build() {
    Future.microtask(load);
    return const ListeningHomeState();
  }

  Future<void> load() async {
    final repo = ref.read(listeningRepositoryProvider);
    state = state.copyWith(data: state.data.toLoading());
    final results = await Future.wait([repo.lessons(), repo.profile()]);
    final lessons = results[0] as Result<List<LessonItem>>;
    final profile = results[1] as Result<ListeningProfile>;
    if (lessons case Err(:final failure)) {
      state = state.copyWith(data: Loadable(failure: failure));
      return;
    }
    state = state.copyWith(
      data: Loadable(
        data: ListeningHomeData(
          lessons: (lessons as Ok<List<LessonItem>>).value,
          profile: switch (profile) {
            Ok(:final value) when value.segmentsFinished > 0 => value,
            _ => null,
          },
        ),
      ),
    );
  }

  void selectSection(int? section) {
    state = section == null ? state.copyWith(clearSection: true) : state.copyWith(section: section);
  }

  void setQuery(String query) => state = state.copyWith(query: query);
}

final listeningHomeViewModelProvider =
    NotifierProvider.autoDispose<ListeningHomeViewModel, ListeningHomeState>(ListeningHomeViewModel.new);

sealed class DictationPanel {
  const DictationPanel();
}

class MarksPanel extends DictationPanel {
  const MarksPanel({required this.marks, required this.attemptNo});

  final List<Mark> marks;
  final int attemptNo;
}

class FinalPanel extends DictationPanel {
  const FinalPanel({
    required this.accuracy,
    required this.isPerfect,
    required this.revealed,
    required this.expectedText,
    required this.diff,
    required this.unitStatus,
  });

  final double accuracy;
  final bool isPerfect;
  final bool revealed;
  final String expectedText;
  final List<DiffEntry> diff;
  final List<UnitStatus> unitStatus;
}

const List<double> kPlaybackRates = [0.75, 1, 1.25];

class DictationState {
  const DictationState({
    this.session = const Loadable.initial(),
    this.idx = 0,
    this.typed = '',
    this.answers = const [],
    this.panels = const {},
    this.busy = false,
    this.hints = const {},
    this.summary,
    this.audio = const PlayerSnapshot(),
    this.audioFailed = false,
    this.audioLoading = false,
    this.plays = 0,
    this.rate = 1,
    this.autoAdvance = true,
    this.message,
    this.messageSeq = 0,
    this.summaryLoading = false,
  });

  final Loadable<SessionState> session;
  final int idx;
  final String typed;
  final List<String> answers;
  final Map<int, DictationPanel> panels;
  final bool busy;
  final Map<int, String> hints;
  final SummaryData? summary;
  final PlayerSnapshot audio;
  final bool audioFailed;
  final bool audioLoading;
  final int plays;
  final double rate;
  final bool autoAdvance;
  final String? message;
  final int messageSeq;
  final bool summaryLoading;

  SegmentView? get current {
    final data = session.data;
    if (data == null || idx < 0 || idx >= data.segments.length) return null;
    return data.segments[idx];
  }

  DictationPanel? get panel => panels[idx];

  bool get isGap => session.data?.difficulty == Difficulty.gap;

  bool get canSubmit => isGap ? answers.any((answer) => answer.trim().isNotEmpty) : typed.trim().isNotEmpty;

  DictationState copyWith({
    Loadable<SessionState>? session,
    int? idx,
    String? typed,
    List<String>? answers,
    Map<int, DictationPanel>? panels,
    bool? busy,
    Map<int, String>? hints,
    SummaryData? summary,
    bool clearSummary = false,
    PlayerSnapshot? audio,
    bool? audioFailed,
    bool? audioLoading,
    int? plays,
    double? rate,
    bool? autoAdvance,
    String? message,
    bool clearMessage = false,
    bool? summaryLoading,
  }) => DictationState(
    session: session ?? this.session,
    idx: idx ?? this.idx,
    typed: typed ?? this.typed,
    answers: answers ?? this.answers,
    panels: panels ?? this.panels,
    busy: busy ?? this.busy,
    hints: hints ?? this.hints,
    summary: clearSummary ? null : (summary ?? this.summary),
    audio: audio ?? this.audio,
    audioFailed: audioFailed ?? this.audioFailed,
    audioLoading: audioLoading ?? this.audioLoading,
    plays: plays ?? this.plays,
    rate: rate ?? this.rate,
    autoAdvance: autoAdvance ?? this.autoAdvance,
    message: clearMessage ? null : (message ?? this.message),
    messageSeq: message != null ? messageSeq + 1 : messageSeq,
    summaryLoading: summaryLoading ?? this.summaryLoading,
  );
}

class _CachedUrl {
  const _CachedUrl(this.url, this.expiresAt);

  final String url;
  final DateTime expiresAt;
}

class DictationViewModel extends Notifier<DictationState> {
  DictationViewModel(this.lessonId);

  final int lessonId;

  static const Duration advanceDelay = Duration(milliseconds: 1300);
  static const Duration summaryDelay = Duration(milliseconds: 1600);
  static const Duration urlTtl = Duration(minutes: 50);

  late ListeningRepository _repo;
  late SegmentAudioPlayer _player;
  StreamSubscription<PlayerSnapshot>? _subscription;
  Timer? _advanceTimer;
  Timer? _summaryTimer;
  final Map<int, _CachedUrl> _urls = {};
  final Map<int, List<String>> _drafts = {};
  int _loadToken = 0;
  DateTime _segmentStartedAt = DateTime.now();
  int _sentReplays = 0;
  int _hintsUsed = 0;
  int _sentHints = 0;

  @override
  DictationState build() {
    _repo = ref.watch(listeningRepositoryProvider);
    _player = ref.watch(segmentAudioPlayerProvider);
    _subscription = _player.snapshots.listen(
      (snapshot) => state = state.copyWith(audio: snapshot),
    );
    ref.onDispose(() {
      _subscription?.cancel();
      _advanceTimer?.cancel();
      _summaryTimer?.cancel();
    });
    Future.microtask(bootstrap);
    return const DictationState();
  }

  Map<int, DictationPanel> _panelsFrom(List<SegmentView> segments, Difficulty difficulty) {
    final panels = <int, DictationPanel>{};
    for (final segment in segments) {
      final result = segment.result;
      final pending = segment.pending;
      if (result != null) {
        panels[segment.idx] = FinalPanel(
          accuracy: segment.accuracy ?? 0,
          isPerfect: (segment.accuracy ?? 0) >= 1 && result.diff.every((entry) => entry.op != DiffOp.extra),
          revealed: segment.revealed,
          expectedText: result.expectedText,
          diff: result.diff,
          unitStatus: result.unitStatus,
        );
      } else if (pending != null && pending.difficulty == difficulty) {
        panels[segment.idx] = MarksPanel(marks: pending.marks, attemptNo: segment.attempts);
      }
    }
    return panels;
  }

  Future<void> bootstrap() async {
    state = state.copyWith(session: const Loadable.initial(), clearSummary: true);
    final difficulty = await ref.read(difficultyStoreProvider).read() ?? Difficulty.gap;
    final result = await _repo.startSession(lessonId, difficulty: difficulty);
    await _adopt(result);
  }

  Future<void> restartLesson() async {
    final data = state.session.data;
    if (data == null || state.busy) return;
    state = state.copyWith(busy: true, clearSummary: true);
    final result = await _repo.restartLesson(lessonId, difficulty: data.difficulty);
    _drafts.clear();
    await _adopt(result);
    state = state.copyWith(busy: false);
  }

  Future<void> changeDifficulty(Difficulty difficulty) async {
    final data = state.session.data;
    if (data == null || state.busy || data.difficulty == difficulty) return;
    state = state.copyWith(busy: true, clearMessage: true);
    final result = await _repo.startSession(lessonId, difficulty: difficulty);
    switch (result) {
      case Err(:final failure):
        state = state.copyWith(busy: false, message: failure.message);
      case Ok():
        await ref.read(difficultyStoreProvider).write(difficulty);
        await _adopt(result, at: state.idx);
        state = state.copyWith(busy: false);
    }
  }

  Future<void> _adopt(Result<SessionState> result, {int? at}) async {
    switch (result) {
      case Err(:final failure):
        state = state.copyWith(session: Loadable(failure: failure));
      case Ok(:final value):
        _urls.clear();
        state = state.copyWith(
          session: Loadable(data: value),
          panels: _panelsFrom(value.segments, value.difficulty),
          hints: const {},
          clearSummary: true,
        );
        final start = value.segments.isEmpty ? 0 : (at ?? value.currentIdx).clamp(0, value.segments.length - 1);
        await _enter(start);
    }
  }

  Future<String?> _resolveUrl(int idx, {bool force = false}) async {
    final cached = _urls[idx];
    if (!force && cached != null && cached.expiresAt.isAfter(DateTime.now())) return cached.url;
    final data = state.session.data;
    if (data == null) return null;
    final result = await _repo.segmentAudio(data.sessionId, idx);
    switch (result) {
      case Ok(:final value):
        _urls[idx] = _CachedUrl(value.url, DateTime.now().add(urlTtl));
        return value.url;
      case Err():
        return null;
    }
  }

  Future<void> _enter(int idx) async {
    final data = state.session.data;
    if (data == null || idx < 0 || idx >= data.segments.length) return;
    _advanceTimer?.cancel();
    final token = ++_loadToken;
    final segment = data.segments[idx];
    _segmentStartedAt = DateTime.now();
    _sentReplays = 0;
    _hintsUsed = 0;
    _sentHints = 0;
    state = state.copyWith(
      idx: idx,
      typed: segment.finished || segment.pending?.difficulty != Difficulty.full ? '' : segment.pending!.typedText,
      answers: _answersFor(segment),
      plays: 0,
      audioFailed: false,
      audioLoading: true,
    );
    var url = await _resolveUrl(idx);
    if (token != _loadToken) return;
    var loaded = url != null && await _player.load(url);
    if (token != _loadToken) return;
    if (!loaded) {
      url = await _resolveUrl(idx, force: true);
      if (token != _loadToken) return;
      loaded = url != null && await _player.load(url);
      if (token != _loadToken) return;
    }
    if (!loaded) {
      state = state.copyWith(audioFailed: true, audioLoading: false);
      return;
    }
    await _player.setSpeed(state.rate);
    state = state.copyWith(audioLoading: false);
    if (!segment.finished) await _startFromBeginning();
    final upcoming = data.segments.indexWhere((s) => s.idx > idx && !s.finished);
    if (upcoming >= 0) unawaited(_resolveUrl(upcoming));
  }

  List<String> _answersFor(SegmentView segment) {
    if (segment.finished) return const [];
    final pending = segment.pending;
    final saved = _drafts[segment.idx] ??
        (pending?.difficulty == Difficulty.gap ? pending!.answers : const <String>[]);
    return [for (var i = 0; i < segment.blankCount; i++) i < saved.length ? saved[i] : ''];
  }

  void setAnswer(int index, String value) {
    if (index < 0 || index >= state.answers.length || state.answers[index] == value) return;
    _advanceTimer?.cancel();
    final answers = [...state.answers]..[index] = value;
    _drafts[state.idx] = answers;
    state = state.copyWith(answers: answers);
  }

  Future<void> _startFromBeginning() async {
    await _player.seek(Duration.zero);
    await _player.play();
    state = state.copyWith(plays: state.plays + 1);
  }

  Future<void> retryAudio() => _enter(state.idx);

  Future<void> togglePlay() async {
    _advanceTimer?.cancel();
    final audio = state.audio;
    if (audio.playing) {
      await _player.pause();
      return;
    }
    if (audio.completed || state.plays == 0) {
      await _startFromBeginning();
      return;
    }
    await _player.play();
  }

  Future<void> replay() async {
    _advanceTimer?.cancel();
    await _startFromBeginning();
  }

  Future<void> skip(Duration delta) async {
    final audio = state.audio;
    final target = audio.position + delta;
    final max = audio.duration == Duration.zero ? target : audio.duration;
    await _player.seek(target < Duration.zero ? Duration.zero : (target > max ? max : target));
    if (!audio.playing && delta.isNegative) await _player.play();
  }

  Future<void> seekTo(Duration position) => _player.seek(position);

  Future<void> setRate(double rate) async {
    state = state.copyWith(rate: rate);
    await _player.setSpeed(rate);
  }

  void setTyped(String value) {
    _advanceTimer?.cancel();
    state = state.copyWith(typed: value);
  }

  void setAutoAdvance(bool value) {
    if (!value) _advanceTimer?.cancel();
    state = state.copyWith(autoAdvance: value);
  }

  void clearMessage() => state = state.copyWith(clearMessage: true);

  AttemptTelemetry _telemetry() {
    final totalReplays = state.plays > 0 ? state.plays - 1 : 0;
    return AttemptTelemetry(
      replayCount: (totalReplays - _sentReplays).clamp(0, 1000),
      hintsUsed: (_hintsUsed - _sentHints).clamp(0, 100),
      durationMs: DateTime.now().difference(_segmentStartedAt).inMilliseconds.clamp(0, 3600000),
      playbackRate: state.rate,
    );
  }

  void _commitTelemetry() {
    _sentReplays = state.plays > 0 ? state.plays - 1 : 0;
    _sentHints = _hintsUsed;
    _segmentStartedAt = DateTime.now();
  }

  Future<void> submit() async {
    final data = state.session.data;
    final current = state.current;
    if (data == null || current == null || state.busy || current.finished) return;
    if (!state.canSubmit) {
      state = state.copyWith(message: 'Hãy gõ những gì bạn nghe được trước khi nộp');
      return;
    }
    final answers = _filledAnswers();
    final text = answers?.join(' | ') ?? state.typed.trim();
    final idx = state.idx;
    state = state.copyWith(busy: true, clearMessage: true);
    final result = await _repo.submit(data.sessionId, idx, text, _telemetry(), answers: answers);
    _handleOutcome(idx, text, answers, result);
  }

  Future<void> reveal() async {
    final data = state.session.data;
    final current = state.current;
    if (data == null || current == null || state.busy || current.finished) return;
    final idx = state.idx;
    state = state.copyWith(busy: true, clearMessage: true);
    final answers = _filledAnswers();
    final text = answers?.join(' | ') ?? state.typed.trim();
    final result = await _repo.reveal(data.sessionId, idx, text, _telemetry(), answers: answers);
    _handleOutcome(idx, text, answers, result);
  }

  List<String>? _filledAnswers() => state.isGap ? [for (final answer in state.answers) answer.trim()] : null;

  void _handleOutcome(int idx, String typed, List<String>? answers, Result<DictationOutcome> result) {
    switch (result) {
      case Err(:final failure):
        state = state.copyWith(busy: false, message: failure.message);
      case Ok(:final value):
        _commitTelemetry();
        _apply(idx, typed, answers, value);
        if (value.completed) {
          _summaryTimer?.cancel();
          _summaryTimer = Timer(summaryDelay, () => unawaited(loadSummary()));
        } else if (value.isFinal && value.isPerfect && state.autoAdvance) {
          _advanceTimer?.cancel();
          _advanceTimer = Timer(advanceDelay, () => unawaited(advance()));
        }
    }
  }

  void _apply(int idx, String typed, List<String>? answers, DictationOutcome outcome) {
    final data = state.session.data;
    if (data == null) return;
    final reveal = outcome.reveal;
    final panel = outcome.isFinal && reveal != null
        ? FinalPanel(
            accuracy: outcome.accuracy,
            isPerfect: outcome.isPerfect,
            revealed: outcome.revealed,
            expectedText: reveal.expectedText,
            diff: reveal.diff,
            unitStatus: reveal.unitStatus,
          )
        : MarksPanel(marks: outcome.marks ?? const [], attemptNo: outcome.attemptNo) as DictationPanel;
    final segments = [
      for (final segment in data.segments)
        if (segment.idx == idx)
          segment.copyWith(
            attempts: outcome.attemptNo,
            finished: outcome.isFinal,
            revealed: outcome.revealed,
            accuracy: outcome.isFinal ? outcome.accuracy : null,
            firstTryPerfect: segment.firstTryPerfect || (outcome.attemptNo == 1 && outcome.isPerfect),
            pending: outcome.isFinal
                ? null
                : PendingAttempt(
                    marks: outcome.marks ?? const [],
                    typedText: typed,
                    difficulty: data.difficulty,
                    answers: answers ?? const [],
                  ),
            clearPending: outcome.isFinal,
            result: outcome.isFinal && reveal != null
                ? FinalResult(
                    expectedText: reveal.expectedText,
                    diff: reveal.diff,
                    unitStatus: reveal.unitStatus,
                    correct: outcome.correct,
                    total: outcome.total,
                    typedText: typed,
                  )
                : null,
          )
        else
          segment,
    ];
    state = state.copyWith(
      busy: false,
      session: Loadable(data: data.copyWith(segments: segments, completed: outcome.completed ? true : data.completed)),
      panels: {...state.panels, idx: panel},
    );
  }

  Future<void> hint() async {
    final data = state.session.data;
    final current = state.current;
    if (data == null || current == null || state.busy || current.finished) return;
    final idx = state.idx;
    if (state.isGap && state.hints.containsKey(idx)) {
      state = state.copyWith(message: 'Chữ cái đầu đang hiện trong các ô trống');
      return;
    }
    if (!state.hints.containsKey(idx)) {
      final result = await _repo.hint(data.sessionId, idx);
      switch (result) {
        case Err(:final failure):
          state = state.copyWith(message: failure.message);
          return;
        case Ok(:final value):
          state = state.copyWith(hints: {...state.hints, idx: value});
      }
    }
    _hintsUsed += 1;
  }

  Future<void> changeMode(DictationMode mode) async {
    final data = state.session.data;
    if (data == null || data.mode == mode) return;
    final previous = data.mode;
    state = state.copyWith(session: Loadable(data: data.copyWith(mode: mode)));
    final result = await _repo.updateSession(data.sessionId, mode: mode);
    if (result case Err(:final failure)) {
      final latest = state.session.data;
      if (latest != null) state = state.copyWith(session: Loadable(data: latest.copyWith(mode: previous)));
      state = state.copyWith(message: failure.message);
    }
  }

  Future<void> goTo(int target) async {
    final data = state.session.data;
    if (data == null || target < 0 || target >= data.segments.length || target == state.idx) return;
    _advanceTimer?.cancel();
    unawaited(_repo.updateSession(data.sessionId, currentIdx: target));
    await _enter(target);
  }

  int? _nextUnfinished() {
    final data = state.session.data;
    if (data == null) return null;
    final total = data.segments.length;
    for (var step = 1; step <= total; step++) {
      final candidate = (state.idx + step) % total;
      if (!data.segments[candidate].finished) return candidate;
    }
    return null;
  }

  bool get hasNext => _nextUnfinished() != null;

  Future<void> advance() async {
    _advanceTimer?.cancel();
    final target = _nextUnfinished();
    if (target == null) {
      await loadSummary();
      return;
    }
    await goTo(target);
  }

  Future<void> loadSummary() async {
    final data = state.session.data;
    if (data == null || state.summaryLoading) return;
    state = state.copyWith(summaryLoading: true);
    final result = await _repo.summary(data.sessionId);
    switch (result) {
      case Err(:final failure):
        state = state.copyWith(summaryLoading: false, message: failure.message);
      case Ok(:final value):
        await _player.pause();
        state = state.copyWith(summary: value, summaryLoading: false);
    }
  }

  Future<void> playFullAudio() async {
    final data = state.session.data;
    if (data == null) return;
    final result = await _repo.fullAudio(data.sessionId);
    switch (result) {
      case Ok(:final value):
        _loadToken++;
        if (await _player.load(value.url)) {
          await _player.setSpeed(1);
          await _player.play();
        } else {
          state = state.copyWith(message: 'Không phát được audio cả bài');
        }
      case Err(:final failure):
        state = state.copyWith(message: failure.message);
    }
  }
}

final dictationViewModelProvider = NotifierProvider.autoDispose
    .family<DictationViewModel, DictationState, int>(DictationViewModel.new);
