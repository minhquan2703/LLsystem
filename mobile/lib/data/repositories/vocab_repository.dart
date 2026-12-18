import '../../domain/models/vocab.dart';
import '../../utils/result.dart';
import '../services/api_client.dart';

abstract interface class VocabRepository {
  Future<Result<List<String>>> topics();
  Future<Result<ActiveRun?>> activeRun();
  Future<Result<ActiveRun>> startRun({
    String? topic,
    required int sessionCount,
  });
  Future<Result<void>> finishRunEarly();
  Future<Result<VocabSession>> session(int id);
  Future<Result<void>> saveDraft(
    int sessionId,
    List<SenseAnswer> answers,
    int currentIndex,
  );
  Future<Result<SubmitOutcome>> submit(
    int sessionId,
    List<SenseAnswer> answers,
  );
  Future<Result<SessionResult>> result(int sessionId);
}

class VocabRepositoryImpl implements VocabRepository {
  VocabRepositoryImpl(this._api);

  final ApiClient _api;

  ActiveRun _parseRun(Map<String, dynamic> data) => ActiveRun(
    run: VocabRun.fromJson(data['run'] as Map<String, dynamic>),
    session: VocabSession.fromJson(
      data['session'] as Map<String, dynamic>,
      data['senses'] as List<dynamic>,
    ),
  );

  @override
  Future<Result<List<String>>> topics() async {
    final result = await _api.get('/english-words/topics');
    return result.map(
      (data) => [for (final t in (data as List<dynamic>)) '$t'],
    );
  }

  @override
  Future<Result<ActiveRun?>> activeRun() async {
    final result = await _api.get('/vocab-practice/runs/active');
    return result.map(
      (data) => data == null ? null : _parseRun(data as Map<String, dynamic>),
    );
  }

  @override
  Future<Result<ActiveRun>> startRun({
    String? topic,
    required int sessionCount,
  }) async {
    final result = await _api.post(
      '/vocab-practice/runs',
      body: {
        if (topic != null && topic.isNotEmpty) 'targetTopic': topic,
        'sessionCount': sessionCount,
      },
    );
    return result.map((data) => _parseRun(data as Map<String, dynamic>));
  }

  @override
  Future<Result<void>> finishRunEarly() async =>
      (await _api.patch('/vocab-practice/runs/finish')).map((_) {});

  @override
  Future<Result<VocabSession>> session(int id) async {
    final result = await _api.get('/vocab-practice/sessions/$id');
    return result.map((data) {
      final map = data as Map<String, dynamic>;
      return VocabSession.fromJson(
        map['session'] as Map<String, dynamic>,
        map['senses'] as List<dynamic>,
      );
    });
  }

  @override
  Future<Result<void>> saveDraft(
    int sessionId,
    List<SenseAnswer> answers,
    int currentIndex,
  ) async {
    final result = await _api.patch(
      '/vocab-practice/sessions/$sessionId/draft',
      body: {
        'answers': [for (final a in answers) a.toJson()],
        'currentSenseIndex': currentIndex,
      },
    );
    return result.map((_) {});
  }

  @override
  Future<Result<SubmitOutcome>> submit(
    int sessionId,
    List<SenseAnswer> answers,
  ) async {
    final result = await _api.post(
      '/vocab-practice/sessions/$sessionId/submit',
      body: {
        'attempts': [
          for (final a in answers)
            {
              'senseId': a.senseId,
              'synonymsInput': a.synonyms,
              if (a.example.trim().isNotEmpty) 'exampleInput': a.example.trim(),
            },
        ],
      },
    );
    return result.map((data) {
      final map = data as Map<String, dynamic>;
      return SubmitOutcome(
        runComplete: map['runComplete'] == true,
        nextSessionId: (map['nextSessionId'] as num?)?.toInt(),
      );
    });
  }

  @override
  Future<Result<SessionResult>> result(int sessionId) async {
    final result = await _api.get('/vocab-practice/sessions/$sessionId/result');
    return result.map(
      (data) => SessionResult.fromJson(data as Map<String, dynamic>),
    );
  }
}
