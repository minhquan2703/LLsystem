import 'dart:async';

import 'package:llsystem_mobile/data/repositories/listening_repository.dart';
import 'package:llsystem_mobile/data/services/difficulty_store.dart';
import 'package:llsystem_mobile/data/services/segment_audio_player.dart';
import 'package:llsystem_mobile/domain/models/listening.dart';
import 'package:llsystem_mobile/utils/result.dart';

Map<String, dynamic> segmentJson(
  int idx, {
  bool finished = false,
  Map<String, dynamic>? pending,
  Map<String, dynamic>? result,
  double? accuracy,
  bool firstTryPerfect = false,
  bool revealed = false,
  int attempts = 0,
  String? speaker,
}) => {
  'idx': idx,
  'speaker': speaker,
  'wordCount': 6,
  'durationMs': 3000,
  'attempts': attempts,
  'finished': finished,
  'revealed': revealed,
  'accuracy': accuracy,
  'firstTryPerfect': firstTryPerfect,
  'pending': pending,
  'result': result,
};

Map<String, dynamic> sessionJson({
  int id = 11,
  String mode = 'revise',
  String status = 'in_progress',
  int currentIdx = 0,
  List<Map<String, dynamic>>? segments,
}) => {
  'session': {'id': id, 'lessonId': 5, 'mode': mode, 'status': status, 'currentIdx': currentIdx},
  'lesson': {'id': 5, 'title': 'Bài thử nghiệm', 'section': 1},
  'segments': segments ?? [segmentJson(0), segmentJson(1), segmentJson(2)],
  'progress': {'finished': 0, 'total': 3, 'completed': false},
};

Map<String, dynamic> outcomeJson({
  int attemptNo = 1,
  double accuracy = 1,
  bool isPerfect = true,
  bool isFinal = true,
  bool revealed = false,
  bool completed = false,
  int finished = 1,
  int? nextIdx = 1,
  List<Map<String, dynamic>>? marks,
  String expectedText = 'I want to hire a car.',
}) => {
  'attemptNo': attemptNo,
  'accuracy': accuracy,
  'correct': isPerfect ? 6 : 4,
  'total': 6,
  'isPerfect': isPerfect,
  'final': isFinal,
  'revealed': revealed,
  'canRetry': !isFinal,
  'mode': 'revise',
  'marks': isFinal ? null : (marks ?? [
    {'kind': 'ok', 'text': 'I'},
    {'kind': 'gap'},
    {'kind': 'wrong', 'text': 'buy'},
  ]),
  'reveal': isFinal
      ? {
          'expectedText': expectedText,
          'diff': [
            {'op': 'match', 'expected': 'I', 'typed': 'I', 'unit': 0, 'tags': <String>[]},
            {'op': 'missing', 'expected': 'to', 'unit': 2, 'tags': ['function_word'], 'ax': ['short_word']},
          ],
          'unitStatus': ['ok', 'ok', 'wrong', 'ok', 'ok', 'ok'],
        }
      : null,
  'progress': {'finished': finished, 'total': 3, 'completed': completed, 'nextIdx': completed ? null : nextIdx},
};

Map<String, dynamic> summaryJson() => {
  'session': {'id': 11, 'lessonId': 5},
  'lesson': {'title': 'Bài thử nghiệm'},
  'summary': {
    'overallAccuracy': 0.9,
    'firstTryAccuracy': 0.8,
    'totalWords': 18,
    'correctWords': 16,
    'segmentCount': 3,
    'perfectFirstTry': 2,
    'perfectAfterRetry': 1,
    'revealedCount': 0,
    'totalReplays': 4,
    'totalHints': 0,
    'totalTimeMs': 65000,
    'opCounts': {'match': 16, 'missing': 2},
    'errorTags': [
      {'tag': 'function_word', 'count': 2},
    ],
    'acoustic': [
      {'tag': 'short_word', 'exposures': 8, 'misses': 2, 'missRate': 0.25},
    ],
    'topMistakes': [
      {'word': 'to', 'count': 2},
    ],
    'segments': [
      {
        'idx': 0,
        'text': 'I want to hire a car.',
        'accuracy': 0.8,
        'attempts': 2,
        'revealed': false,
        'unitStatus': ['ok', 'ok', 'wrong', 'ok', 'ok', 'ok'],
        'diff': [
          {'op': 'missing', 'expected': 'to', 'tags': <String>[]},
        ],
      },
    ],
  },
};

Map<String, dynamic> gapSegmentJson(int idx) => {
  ...segmentJson(idx),
  'names': ['Jamie'],
  'parts': [
    {'t': 'text', 'text': 'My'},
    {'t': 'blank', 'i': 0, 'unit': 1, 'pre': '', 'post': ''},
    {'t': 'text', 'text': 'is'},
    {'t': 'text', 'text': 'Jamie.'},
    {'t': 'masked'},
    {'t': 'blank', 'i': 1, 'unit': 5, 'pre': '"', 'post': '?'},
  ],
};

Map<String, dynamic> gapSessionJson() {
  final json = sessionJson(segments: [gapSegmentJson(0), gapSegmentJson(1)]);
  (json['session'] as Map<String, dynamic>)['difficulty'] = 'gap';
  return json;
}

class FakeDifficultyStore implements DifficultyStore {
  FakeDifficultyStore([this.value]);

  Difficulty? value;

  @override
  Future<Difficulty?> read() async => value;

  @override
  Future<void> write(Difficulty difficulty) async => value = difficulty;
}

class FakeListeningRepository implements ListeningRepository {
  Result<SessionState> startResult = Ok(SessionState.fromJson(sessionJson()));
  Result<SessionState>? restartResult;
  final List<Result<DictationOutcome>> submitQueue = [];
  Result<DictationOutcome>? revealResult;
  Result<SummaryData> summaryResult = Ok(SummaryData.fromJson(summaryJson()));
  Result<void> updateResult = const Ok(null);
  Result<String> hintResult = const Ok('I w··· t· h··· a c··.');
  final List<Result<AudioLink>> audioQueue = [];
  final List<AttemptTelemetry> submitTelemetry = [];
  final List<String> submittedTexts = [];
  final List<int> audioRequests = [];
  final List<int?> currentIdxUpdates = [];
  final List<DictationMode?> modeUpdates = [];
  final List<Difficulty?> startDifficulties = [];
  final List<List<String>?> submittedAnswers = [];
  int hintCalls = 0;
  int summaryCalls = 0;
  int restartCalls = 0;
  int startCalls = 0;

  @override
  Future<Result<List<LessonItem>>> lessons({int? section, String? query}) async => const Ok([]);

  @override
  Future<Result<SessionState>> startSession(int lessonId, {DictationMode? mode, Difficulty? difficulty}) async {
    startDifficulties.add(difficulty);
    startCalls++;
    return startResult;
  }

  @override
  Future<Result<SessionState>> restartLesson(int lessonId, {DictationMode? mode, Difficulty? difficulty}) async {
    restartCalls++;
    return restartResult ?? Ok(SessionState.fromJson(sessionJson(id: 12)));
  }

  @override
  Future<Result<void>> updateSession(int sessionId, {DictationMode? mode, int? currentIdx}) async {
    modeUpdates.add(mode);
    currentIdxUpdates.add(currentIdx);
    return updateResult;
  }

  @override
  Future<Result<AudioLink>> segmentAudio(int sessionId, int idx) async {
    audioRequests.add(idx);
    if (audioQueue.isNotEmpty) return audioQueue.removeAt(0);
    return Ok(AudioLink(url: 'http://localhost/audio/$idx.mp3', durationMs: 3000));
  }

  @override
  Future<Result<AudioLink>> fullAudio(int sessionId) async => const Ok(AudioLink(url: 'http://localhost/full.mp3', durationMs: 60000));

  @override
  Future<Result<String>> hint(int sessionId, int idx) async {
    hintCalls++;
    return hintResult;
  }

  @override
  Future<Result<DictationOutcome>> submit(int sessionId, int idx, String typedText, AttemptTelemetry telemetry, {List<String>? answers}) async {
    submittedAnswers.add(answers);
    submittedTexts.add(typedText);
    submitTelemetry.add(telemetry);
    if (submitQueue.isEmpty) return Ok(DictationOutcome.fromJson(outcomeJson()));
    return submitQueue.removeAt(0);
  }

  @override
  Future<Result<DictationOutcome>> reveal(int sessionId, int idx, String typedText, AttemptTelemetry telemetry, {List<String>? answers}) async {
    submitTelemetry.add(telemetry);
    return revealResult ?? Ok(DictationOutcome.fromJson(outcomeJson(accuracy: 0, isPerfect: false, revealed: true)));
  }

  @override
  Future<Result<SummaryData>> summary(int sessionId) async {
    summaryCalls++;
    return summaryResult;
  }

  @override
  Future<Result<ListeningProfile>> profile() async => const Err(Failure(FailureKind.notFound, 'không có'));
}

class FakeSegmentAudioPlayer implements SegmentAudioPlayer {
  final StreamController<PlayerSnapshot> _controller = StreamController<PlayerSnapshot>.broadcast();
  final List<String> loadedUrls = [];
  final List<bool> loadResults = [];
  final List<Duration> seeks = [];
  final List<double> speeds = [];
  int playCalls = 0;
  int pauseCalls = 0;

  @override
  Stream<PlayerSnapshot> get snapshots => _controller.stream;

  void emit(PlayerSnapshot snapshot) => _controller.add(snapshot);

  @override
  Future<bool> load(String url) async {
    loadedUrls.add(url);
    return loadResults.isEmpty ? true : loadResults.removeAt(0);
  }

  @override
  Future<void> play() async => playCalls++;

  @override
  Future<void> pause() async => pauseCalls++;

  @override
  Future<void> seek(Duration position) async => seeks.add(position);

  @override
  Future<void> setSpeed(double speed) async => speeds.add(speed);

  @override
  Future<void> dispose() async {
    await _controller.close();
  }
}
