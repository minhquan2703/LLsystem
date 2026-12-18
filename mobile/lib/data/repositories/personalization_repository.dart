import '../../domain/models/profile.dart';
import '../../utils/result.dart';
import '../services/api_client.dart';

abstract interface class PersonalizationRepository {
  Future<Result<LearningProfile>> profile();
  Future<Result<Recommendations>> recommendations();
}

class PersonalizationRepositoryImpl implements PersonalizationRepository {
  PersonalizationRepositoryImpl(this._api);

  final ApiClient _api;

  @override
  Future<Result<LearningProfile>> profile() async =>
      (await _api.get('/personalization/profile'))
          .map((d) => LearningProfile.fromJson(d as Map<String, dynamic>));

  @override
  Future<Result<Recommendations>> recommendations() async =>
      (await _api.get('/personalization/recommendations'))
          .map((d) => Recommendations.fromJson(d as Map<String, dynamic>));
}
