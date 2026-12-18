/// Một nghĩa của một từ tiếng Anh.
class VocabSense {
  const VocabSense({
    required this.id,
    required this.lemma,
    required this.pos,
    required this.glossEn,
    required this.glossVi,
    required this.exampleEn,
    required this.topics,
  });

  final int id;
  final String lemma;
  final String pos;
  final String glossEn;
  final String glossVi;
  final String exampleEn;
  final List<String> topics;

  factory VocabSense.fromJson(Map<String, dynamic> json) => VocabSense(
    id: json['id'] as int,
    lemma: '${(json['word'] as Map<String, dynamic>?)?['lemma'] ?? ''}',
    pos: '${json['pos'] ?? ''}',
    glossEn: '${json['glossEn'] ?? ''}',
    glossVi: '${json['glossVi'] ?? ''}',
    exampleEn: '${json['exampleEn'] ?? ''}',
    topics: [
      for (final t in (json['contextTags'] as List<dynamic>? ?? const [])) '$t',
    ],
  );
}

/// Câu trả lời của người học cho một nghĩa (cũng là bản nháp).
class SenseAnswer {
  const SenseAnswer({
    required this.senseId,
    this.synonyms = const [],
    this.example = '',
  });

  final int senseId;
  final List<String> synonyms;
  final String example;

  bool get isEmpty => synonyms.isEmpty && example.trim().isEmpty;

  SenseAnswer copyWith({List<String>? synonyms, String? example}) =>
      SenseAnswer(
        senseId: senseId,
        synonyms: synonyms ?? this.synonyms,
        example: example ?? this.example,
      );

  Map<String, dynamic> toJson() => {
    'senseId': senseId,
    'synonymsInput': synonyms,
    'exampleInput': example,
  };

  factory SenseAnswer.fromJson(Map<String, dynamic> json) => SenseAnswer(
    senseId: json['senseId'] as int,
    synonyms: [
      for (final s in (json['synonymsInput'] as List<dynamic>? ?? const []))
        '$s',
    ],
    example: '${json['exampleInput'] ?? ''}',
  );
}

class VocabRun {
  const VocabRun({
    required this.id,
    required this.topic,
    required this.sessionCount,
    required this.completedSessions,
    required this.completed,
  });

  final int id;
  final String topic;
  final int sessionCount;
  final int completedSessions;
  final bool completed;

  factory VocabRun.fromJson(Map<String, dynamic> json) => VocabRun(
    id: json['id'] as int,
    topic: '${json['targetTopic'] ?? ''}',
    sessionCount: (json['sessionCount'] as num?)?.toInt() ?? 0,
    completedSessions: (json['completedSessions'] as num?)?.toInt() ?? 0,
    completed: json['completedAt'] != null,
  );
}

/// Một phiên luyện (4 nghĩa) kèm bản nháp nếu có.
class VocabSession {
  const VocabSession({
    required this.id,
    required this.index,
    required this.senses,
    required this.drafts,
    required this.currentIndex,
  });

  final int id;
  final int index;
  final List<VocabSense> senses;
  final List<SenseAnswer> drafts;
  final int currentIndex;

  factory VocabSession.fromJson(
    Map<String, dynamic> session,
    List<dynamic> senses,
  ) {
    final parsed = [
      for (final s in senses) VocabSense.fromJson(s as Map<String, dynamic>),
    ];
    final ids = [
      for (final id in (session['senseIds'] as List<dynamic>? ?? const []))
        id as int,
    ];
    //giữ đúng thứ tự nghĩa của phiên
    final ordered = [for (final id in ids) ...parsed.where((s) => s.id == id)];
    return VocabSession(
      id: session['id'] as int,
      index: (session['sessionIndex'] as num?)?.toInt() ?? 1,
      senses: ordered.isEmpty ? parsed : ordered,
      drafts: [
        for (final d in (session['draftAnswers'] as List<dynamic>? ?? const []))
          SenseAnswer.fromJson(d as Map<String, dynamic>),
      ],
      currentIndex: (session['currentSenseIndex'] as num?)?.toInt() ?? 0,
    );
  }
}

/// Lượt luyện đang mở cùng phiên cần làm tiếp.
class ActiveRun {
  const ActiveRun({required this.run, required this.session});

  final VocabRun run;
  final VocabSession session;
}

class SubmitOutcome {
  const SubmitOutcome({required this.runComplete, this.nextSessionId});

  final bool runComplete;
  final int? nextSessionId;
}

class FeedbackDetail {
  const FeedbackDetail({
    required this.grammarOk,
    required this.usesSenseOk,
    required this.improvement,
  });

  final bool grammarOk;
  final bool usesSenseOk;
  final String improvement;

  factory FeedbackDetail.fromJson(Map<String, dynamic> json) => FeedbackDetail(
    grammarOk: json['isGrammaticallyCorrect'] == true,
    usesSenseOk: json['usesSenseCorrectly'] == true,
    improvement: '${json['improvement'] ?? ''}',
  );
}

class AttemptResult {
  const AttemptResult({
    required this.senseId,
    required this.lemma,
    required this.glossEn,
    required this.synonyms,
    required this.synonymScore,
    required this.example,
    required this.exampleBand,
    required this.feedback,
    required this.resolved,
  });

  final int senseId;
  final String lemma;
  final String glossEn;
  final List<String> synonyms;
  final double? synonymScore;
  final String example;
  final double? exampleBand;
  final FeedbackDetail? feedback;
  final bool resolved;

  factory AttemptResult.fromJson(Map<String, dynamic> json) {
    final sense = json['sense'] as Map<String, dynamic>? ?? const {};
    final fb = json['exampleFeedback'];
    return AttemptResult(
      senseId: json['senseId'] as int,
      lemma: '${(sense['word'] as Map<String, dynamic>?)?['lemma'] ?? ''}',
      glossEn: '${sense['glossEn'] ?? ''}',
      synonyms: [
        for (final s in (json['synonymsInput'] as List<dynamic>? ?? const []))
          '$s',
      ],
      synonymScore: (json['synonymScore'] as num?)?.toDouble(),
      example: '${json['exampleInput'] ?? ''}',
      exampleBand: (json['exampleBand'] as num?)?.toDouble(),
      feedback: fb is Map<String, dynamic> ? FeedbackDetail.fromJson(fb) : null,
      resolved: json['resolved'] == true,
    );
  }
}

class SessionResult {
  const SessionResult({required this.note, required this.attempts});

  final String note;
  final List<AttemptResult> attempts;

  /// Gemini chấm nền nên kết quả có thể chưa xong.
  bool get pending => attempts.any((a) => !a.resolved);

  factory SessionResult.fromJson(Map<String, dynamic> json) => SessionResult(
    note: '${(json['session'] as Map<String, dynamic>?)?['geminiNote'] ?? ''}',
    attempts: [
      for (final a in (json['attempts'] as List<dynamic>? ?? const []))
        AttemptResult.fromJson(a as Map<String, dynamic>),
    ],
  );
}
