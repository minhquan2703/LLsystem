import '../../domain/models/listening.dart';
import '../../utils/result.dart';
import '../services/api_client.dart';

abstract interface class ListeningRepository {
  Future<Result<List<LessonItem>>> lessons({int? section, String? query});
  Future<Result<SessionState>> startSession(int lessonId, {DictationMode? mode, Difficulty? difficulty});
  Future<Result<SessionState>> restartLesson(int lessonId, {DictationMode? mode, Difficulty? difficulty});
  Future<Result<void>> updateSession(int sessionId, {DictationMode? mode, int? currentIdx});
  Future<Result<AudioLink>> segmentAudio(int sessionId, int idx);
  Future<Result<AudioLink>> fullAudio(int sessionId);
  Future<Result<String>> hint(int sessionId, int idx);
  Future<Result<DictationOutcome>> submit(int sessionId, int idx, String typedText, AttemptTelemetry telemetry, {List<String>? answers});
  Future<Result<DictationOutcome>> reveal(int sessionId, int idx, String typedText, AttemptTelemetry telemetry, {List<String>? answers});
  Future<Result<SummaryData>> summary(int sessionId);
  Future<Result<ListeningProfile>> profile();
}

class ListeningRepositoryImpl implements ListeningRepository {
  ListeningRepositoryImpl(this._api);

  final ApiClient _api;

  @override
  Future<Result<List<LessonItem>>> lessons({int? section, String? query}) async {
    final result = await _api.get(
      '/listening/lessons',
      query: {
        if (section != null) 'section': '$section',
        if (query != null && query.trim().isNotEmpty) 'q': query.trim(),
      },
    );
    return result.map(
      (data) => [
        for (final item in (data as List<dynamic>)) LessonItem.fromJson(item as Map<String, dynamic>),
      ],
    );
  }

  @override
  Future<Result<SessionState>> startSession(int lessonId, {DictationMode? mode, Difficulty? difficulty}) async {
    final result = await _api.post(
      '/listening/lessons/$lessonId/sessions',
      body: {'mode': ?mode?.wire, 'difficulty': ?difficulty?.wire},
    );
    return result.map((data) => SessionState.fromJson(data as Map<String, dynamic>));
  }

  @override
  Future<Result<SessionState>> restartLesson(int lessonId, {DictationMode? mode, Difficulty? difficulty}) async {
    final result = await _api.post(
      '/listening/lessons/$lessonId/sessions/restart',
      body: {'mode': ?mode?.wire, 'difficulty': ?difficulty?.wire},
    );
    return result.map((data) => SessionState.fromJson(data as Map<String, dynamic>));
  }

  @override
  Future<Result<void>> updateSession(int sessionId, {DictationMode? mode, int? currentIdx}) async {
    final result = await _api.patch(
      '/listening/sessions/$sessionId',
      body: {
        'mode': ?mode?.wire,
        'currentIdx': ?currentIdx,
      },
    );
    return result.map((_) {});
  }

  @override
  Future<Result<AudioLink>> segmentAudio(int sessionId, int idx) async {
    final result = await _api.get('/listening/sessions/$sessionId/segments/$idx/audio');
    return result.map((data) => AudioLink.fromJson(data as Map<String, dynamic>));
  }

  @override
  Future<Result<AudioLink>> fullAudio(int sessionId) async {
    final result = await _api.get('/listening/sessions/$sessionId/full-audio');
    return result.map((data) => AudioLink.fromJson(data as Map<String, dynamic>));
  }

  @override
  Future<Result<String>> hint(int sessionId, int idx) async {
    final result = await _api.get('/listening/sessions/$sessionId/segments/$idx/hint');
    return result.map((data) => '${(data as Map<String, dynamic>)['hint']}');
  }

  @override
  Future<Result<DictationOutcome>> submit(int sessionId, int idx, String typedText, AttemptTelemetry telemetry, {List<String>? answers}) async {
    final result = await _api.post(
      '/listening/sessions/$sessionId/segments/$idx/attempts',
      body: {
        if (answers == null) 'typedText': typedText else 'answers': answers,
        ...telemetry.toJson(),
      },
    );
    return result.map((data) => DictationOutcome.fromJson(data as Map<String, dynamic>));
  }

  @override
  Future<Result<DictationOutcome>> reveal(int sessionId, int idx, String typedText, AttemptTelemetry telemetry, {List<String>? answers}) async {
    final result = await _api.post(
      '/listening/sessions/$sessionId/segments/$idx/reveal',
      body: {
        if (answers != null) 'answers': answers else if (typedText.trim().isNotEmpty) 'typedText': typedText,
        ...telemetry.toJson(),
      },
    );
    return result.map((data) => DictationOutcome.fromJson(data as Map<String, dynamic>));
  }

  @override
  Future<Result<SummaryData>> summary(int sessionId) async {
    final result = await _api.get('/listening/sessions/$sessionId/summary');
    return result.map((data) => SummaryData.fromJson(data as Map<String, dynamic>));
  }

  @override
  Future<Result<ListeningProfile>> profile() async {
    final result = await _api.get('/listening/profile');
    return result.map((data) => ListeningProfile.fromJson(data as Map<String, dynamic>));
  }
}
