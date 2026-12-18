import 'dart:convert';

import '../../domain/models/speaking.dart';
import '../../config/app_config.dart';
import '../../utils/result.dart';
import '../services/api_client.dart';

abstract interface class SpeakingRepository {
  Future<Result<List<SpeakingQuestion>>> questions({int? part});
  Future<Result<SpeakingAttempt>> submit({
    required int questionId,
    required RecordedAudio audio,
  });
  Future<Result<List<SpeakingAttempt>>> history();
  Future<Result<SpeakingAttempt>> attempt(int id);
  Future<Result<List<WeeklyProgress>>> progress({int weeks = 12});
  Future<Result<void>> delete(int id);
}

class SpeakingRepositoryImpl implements SpeakingRepository {
  SpeakingRepositoryImpl(this._api);

  final ApiClient _api;

  List<Map<String, dynamic>> _list(dynamic data) => [
    for (final e in (data as List<dynamic>)) e as Map<String, dynamic>,
  ];

  @override
  Future<Result<List<SpeakingQuestion>>> questions({int? part}) async {
    final result = await _api.get(
      '/speaking/questions',
      query: {if (part != null) 'part': '$part'},
    );
    return result.map(
      (data) => [for (final q in _list(data)) SpeakingQuestion.fromJson(q)],
    );
  }

  @override
  Future<Result<SpeakingAttempt>> submit({
    required int questionId,
    required RecordedAudio audio,
  }) async {
    final result = await _api.post(
      '/speaking/attempts',
      timeout: AppConfig.gradingTimeout,
      body: {
        'questionId': questionId,
        'audioBase64': base64Encode(audio.bytes),
        'mimeType': audio.mimeType,
        'durationSeconds': double.parse(
          audio.durationSeconds.toStringAsFixed(1),
        ),
        'speechRatio': double.parse(
          audio.speechRatio.clamp(0, 1).toStringAsFixed(2),
        ),
      },
    );
    return result.map(
      (data) => SpeakingAttempt.fromJson(data as Map<String, dynamic>),
    );
  }

  @override
  Future<Result<List<SpeakingAttempt>>> history() async {
    final result = await _api.get('/speaking/attempts');
    return result.map(
      (data) => [for (final a in _list(data)) SpeakingAttempt.fromJson(a)],
    );
  }

  @override
  Future<Result<SpeakingAttempt>> attempt(int id) async {
    final result = await _api.get('/speaking/attempts/$id');
    return result.map(
      (data) => SpeakingAttempt.fromJson(data as Map<String, dynamic>),
    );
  }

  @override
  Future<Result<List<WeeklyProgress>>> progress({int weeks = 12}) async {
    final result = await _api.get(
      '/speaking/progress',
      query: {'weeks': '$weeks'},
    );
    return result.map(
      (data) => [for (final w in _list(data)) WeeklyProgress.fromJson(w)],
    );
  }

  @override
  Future<Result<void>> delete(int id) async {
    final result = await _api.delete('/speaking/attempts/$id');
    return result.map((_) {});
  }
}
