import 'package:llsystem_mobile/data/repositories/auth_repository.dart';
import 'package:llsystem_mobile/data/repositories/speaking_repository.dart';
import 'package:llsystem_mobile/data/repositories/vocab_repository.dart';
import 'package:llsystem_mobile/data/services/audio_recorder_service.dart';
import 'package:llsystem_mobile/domain/models/auth_session.dart';
import 'package:llsystem_mobile/domain/models/speaking.dart';
import 'package:llsystem_mobile/domain/models/vocab.dart';
import 'package:llsystem_mobile/utils/result.dart';

const sampleQuestion = SpeakingQuestion(id: 7, part: 1, topic: 'Work', text: 'Do you work or are you a student?');

SpeakingAttempt sampleAttempt({int id = 1}) => SpeakingAttempt(
      id: id,
      part: 1,
      questionText: sampleQuestion.text,
      durationSeconds: 20,
      transcript: 'I work as a developer.',
      bandFluency: 6,
      bandLexical: 5.5,
      bandGrammar: 6,
      bandPronunciation: 6.5,
      bandOverall: 6,
      feedback: const SpeakingFeedback(),
      metrics: const SpeakingMetrics(),
      createdAt: DateTime(2026, 11, 19),
    );

class FakeAuthRepository implements AuthRepository {
  FakeAuthRepository({this.loginResult});

  Result<AuthSession>? loginResult;
  int logoutCalls = 0;
  String? lastEmail;

  @override
  Future<AuthSession?> restore() async => null;

  @override
  Future<Result<AuthSession>> login(String email, String password) async {
    lastEmail = email;
    return loginResult ??
        const Ok(AuthSession(accessToken: 'a', refreshToken: 'r', name: 'Tester', email: 'tester@example.com', role: 'USER'));
  }

  @override
  Future<void> logout() async => logoutCalls++;
}

class FakeRecorder implements AudioRecorderService {
  FakeRecorder({this.duration = 10, this.startError});

  double duration;
  Object? startError;
  bool started = false;
  bool cancelled = false;

  @override
  Future<void> start() async {
    if (startError != null) throw startError!;
    started = true;
  }

  @override
  Future<RecordedAudio> stop() async => RecordedAudio(bytes: const [1, 2, 3], mimeType: 'audio/wav', durationSeconds: duration, speechRatio: 0.6);

  @override
  Future<void> cancel() async => cancelled = true;

  @override
  Future<void> dispose() async {}
}

class FakeSpeakingRepository implements SpeakingRepository {
  Result<SpeakingAttempt> submitResult = Ok(sampleAttempt());
  int submitCalls = 0;
  Result<List<SpeakingQuestion>> questionsResult = const Ok([sampleQuestion]);
  final List<int?> requestedParts = [];

  @override
  Future<Result<List<SpeakingQuestion>>> questions({int? part}) async {
    requestedParts.add(part);
    return questionsResult;
  }

  @override
  Future<Result<SpeakingAttempt>> submit({required int questionId, required RecordedAudio audio}) async {
    submitCalls++;
    return submitResult;
  }

  @override
  Future<Result<List<SpeakingAttempt>>> history() async => Ok([sampleAttempt()]);

  @override
  Future<Result<SpeakingAttempt>> attempt(int id) async => Ok(sampleAttempt(id: id));

  @override
  Future<Result<List<WeeklyProgress>>> progress({int weeks = 12}) async => const Ok([]);

  @override
  Future<Result<void>> delete(int id) async => const Ok(null);
}

const _senses = [
  VocabSense(id: 1, lemma: 'challenge', pos: 'verb', glossEn: 'to dispute', glossVi: '', exampleEn: '', topics: ['education']),
  VocabSense(id: 2, lemma: 'significant', pos: 'adj', glossEn: 'important', glossVi: '', exampleEn: '', topics: ['education']),
];

class FakeVocabRepository implements VocabRepository {
  List<SenseAnswer> drafts = const [];
  int currentIndex = 0;
  final List<List<SenseAnswer>> savedDrafts = [];
  Result<SubmitOutcome> submitResult = const Ok(SubmitOutcome(runComplete: true));
  List<SessionResult> results = [];
  int resultCalls = 0;

  @override
  Future<Result<List<String>>> topics() async => const Ok(['education']);

  @override
  Future<Result<ActiveRun?>> activeRun() async => const Ok(null);

  @override
  Future<Result<ActiveRun>> startRun({String? topic, required int sessionCount}) async => Err(const Failure(FailureKind.unknown, 'không dùng'));

  @override
  Future<Result<void>> finishRunEarly() async => const Ok(null);

  @override
  Future<Result<VocabSession>> session(int id) async =>
      Ok(VocabSession(id: id, index: 1, senses: _senses, drafts: drafts, currentIndex: currentIndex));

  @override
  Future<Result<void>> saveDraft(int sessionId, List<SenseAnswer> answers, int currentIndex) async {
    savedDrafts.add(answers);
    return const Ok(null);
  }

  @override
  Future<Result<SubmitOutcome>> submit(int sessionId, List<SenseAnswer> answers) async => submitResult;

  @override
  Future<Result<SessionResult>> result(int sessionId) async {
    final i = resultCalls < results.length ? resultCalls : results.length - 1;
    resultCalls++;
    return Ok(results[i]);
  }
}
