class WeaknessEntry {
  const WeaknessEntry({
    required this.key,
    required this.score,
    required this.observations,
    required this.reliable,
  });

  final String key;

  /// 0 = rất yếu, 1 = rất tốt.
  final double score;
  final int observations;
  final bool reliable;

  factory WeaknessEntry.fromJson(Map<String, dynamic> json) => WeaknessEntry(
    key: '${json['key']}',
    score: (json['score'] as num?)?.toDouble() ?? 0,
    observations: (json['observations'] as num?)?.toInt() ?? 0,
    reliable: json['reliable'] == true,
  );
}

class LearningProfile {
  const LearningProfile({required this.speaking, required this.vocabTopics});

  final List<WeaknessEntry> speaking;
  final List<WeaknessEntry> vocabTopics;

  bool get isEmpty => speaking.isEmpty && vocabTopics.isEmpty;

  factory LearningProfile.fromJson(Map<String, dynamic> json) =>
      LearningProfile(
        speaking: [
          for (final e in (json['speaking'] as List<dynamic>? ?? const []))
            WeaknessEntry.fromJson(e as Map<String, dynamic>),
        ],
        vocabTopics: [
          for (final e in (json['vocabTopics'] as List<dynamic>? ?? const []))
            WeaknessEntry.fromJson(e as Map<String, dynamic>),
        ],
      );
}

class Recommendations {
  const Recommendations({
    this.speakingCriterion,
    this.suggestedPart,
    this.vocabTopic,
    this.dueCount = 0,
  });

  final String? speakingCriterion;
  final int? suggestedPart;
  final String? vocabTopic;
  final int dueCount;

  factory Recommendations.fromJson(Map<String, dynamic> json) {
    final speaking = json['speaking'] as Map<String, dynamic>?;
    final vocab = json['vocab'] as Map<String, dynamic>? ?? const {};
    return Recommendations(
      speakingCriterion: speaking?['criterion'] as String?,
      suggestedPart: (speaking?['suggestedPart'] as num?)?.toInt(),
      vocabTopic: vocab['topic'] as String?,
      dueCount: (vocab['dueCount'] as num?)?.toInt() ?? 0,
    );
  }
}
