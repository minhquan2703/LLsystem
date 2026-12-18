/// Câu hỏi IELTS Speaking.
class SpeakingQuestion {
  const SpeakingQuestion({
    required this.id,
    required this.part,
    required this.topic,
    required this.text,
    this.cuePoints = const [],
  });

  final int id;
  final int part;
  final String topic;
  final String text;
  final List<String> cuePoints;

  factory SpeakingQuestion.fromJson(Map<String, dynamic> json) =>
      SpeakingQuestion(
        id: json['id'] as int,
        part: json['part'] as int,
        topic: (json['topic'] ?? '') as String,
        text: (json['questionText'] ?? '') as String,
        cuePoints: [
          for (final p in (json['cueCardPoints'] as List<dynamic>? ?? const []))
            '$p',
        ],
      );
}

class Correction {
  const Correction({
    required this.quote,
    required this.issue,
    required this.suggestion,
  });

  final String quote;
  final String issue;
  final String suggestion;

  factory Correction.fromJson(Map<String, dynamic> json) => Correction(
    quote: '${json['quote'] ?? ''}',
    issue: '${json['issue'] ?? ''}',
    suggestion: '${json['suggestion'] ?? ''}',
  );
}

class VocabSuggestion {
  const VocabSuggestion({required this.original, required this.better});

  final String original;
  final String better;

  factory VocabSuggestion.fromJson(Map<String, dynamic> json) =>
      VocabSuggestion(
        original: '${json['original'] ?? ''}',
        better: '${json['better'] ?? ''}',
      );
}

class SpeakingFeedback {
  const SpeakingFeedback({
    this.corrections = const [],
    this.vocabularySuggestions = const [],
    this.pronunciationNotes = const [],
    this.strengths = const [],
    this.improvements = const [],
    this.modelAnswer = '',
  });

  final List<Correction> corrections;
  final List<VocabSuggestion> vocabularySuggestions;
  final List<String> pronunciationNotes;
  final List<String> strengths;
  final List<String> improvements;
  final String modelAnswer;

  static List<String> _strings(Object? value) => [
    for (final v in (value as List<dynamic>? ?? const [])) '$v',
  ];

  factory SpeakingFeedback.fromJson(Map<String, dynamic> json) =>
      SpeakingFeedback(
        corrections: [
          for (final c in (json['corrections'] as List<dynamic>? ?? const []))
            Correction.fromJson(c as Map<String, dynamic>),
        ],
        vocabularySuggestions: [
          for (final v
              in (json['vocabularySuggestions'] as List<dynamic>? ?? const []))
            VocabSuggestion.fromJson(v as Map<String, dynamic>),
        ],
        pronunciationNotes: _strings(json['pronunciationNotes']),
        strengths: _strings(json['strengths']),
        improvements: _strings(json['improvements']),
        modelAnswer: '${json['modelAnswer'] ?? ''}',
      );
}

class SpeakingMetrics {
  const SpeakingMetrics({
    this.wordCount = 0,
    this.wordsPerMinute = 0,
    this.fillerWordCount = 0,
    this.pauseCount = 0,
  });

  final int wordCount;
  final int wordsPerMinute;
  final int fillerWordCount;
  final int pauseCount;

  factory SpeakingMetrics.fromJson(Map<String, dynamic> json) =>
      SpeakingMetrics(
        wordCount: (json['wordCount'] as num?)?.toInt() ?? 0,
        wordsPerMinute: (json['wordsPerMinute'] as num?)?.toInt() ?? 0,
        fillerWordCount: (json['fillerWordCount'] as num?)?.toInt() ?? 0,
        pauseCount: (json['pauseCount'] as num?)?.toInt() ?? 0,
      );
}

/// Một lượt luyện nói đã được chấm.
class SpeakingAttempt {
  const SpeakingAttempt({
    required this.id,
    required this.part,
    required this.questionText,
    required this.durationSeconds,
    required this.transcript,
    required this.bandFluency,
    required this.bandLexical,
    required this.bandGrammar,
    required this.bandPronunciation,
    required this.bandOverall,
    required this.feedback,
    required this.metrics,
    required this.createdAt,
  });

  final int id;
  final int part;
  final String questionText;
  final double durationSeconds;
  final String transcript;
  final double bandFluency;
  final double bandLexical;
  final double bandGrammar;
  final double bandPronunciation;
  final double bandOverall;
  final SpeakingFeedback feedback;
  final SpeakingMetrics metrics;
  final DateTime createdAt;

  factory SpeakingAttempt.fromJson(Map<String, dynamic> json) {
    final question = json['question'] as Map<String, dynamic>? ?? const {};
    double d(String key) => (json[key] as num?)?.toDouble() ?? 0;
    return SpeakingAttempt(
      id: json['id'] as int,
      part: (question['part'] as num?)?.toInt() ?? 1,
      questionText: '${question['questionText'] ?? ''}',
      durationSeconds: d('durationSeconds'),
      transcript: '${json['transcript'] ?? ''}',
      bandFluency: d('bandFluency'),
      bandLexical: d('bandLexical'),
      bandGrammar: d('bandGrammar'),
      bandPronunciation: d('bandPronunciation'),
      bandOverall: d('bandOverall'),
      feedback: SpeakingFeedback.fromJson(
        json['feedback'] as Map<String, dynamic>? ?? const {},
      ),
      metrics: SpeakingMetrics.fromJson(
        json['metrics'] as Map<String, dynamic>? ?? const {},
      ),
      createdAt:
          DateTime.tryParse('${json['createdAt']}')?.toLocal() ??
          DateTime.fromMillisecondsSinceEpoch(0),
    );
  }
}

/// Điểm trung bình của một tuần.
class WeeklyProgress {
  const WeeklyProgress({
    required this.weekStart,
    required this.avgOverall,
    required this.attemptCount,
  });

  final String weekStart;
  final double avgOverall;
  final int attemptCount;

  factory WeeklyProgress.fromJson(Map<String, dynamic> json) => WeeklyProgress(
    weekStart: '${json['weekStart']}',
    avgOverall: (json['avgOverall'] as num?)?.toDouble() ?? 0,
    attemptCount: (json['attemptCount'] as num?)?.toInt() ?? 0,
  );
}

/// Bản ghi âm đã dừng, sẵn sàng gửi.
class RecordedAudio {
  const RecordedAudio({
    required this.bytes,
    required this.mimeType,
    required this.durationSeconds,
    required this.speechRatio,
  });

  final List<int> bytes;
  final String mimeType;
  final double durationSeconds;

  /// Tỉ lệ thời gian có tiếng (0–1) đo từ mức âm lượng trong lúc ghi.
  final double speechRatio;
}
