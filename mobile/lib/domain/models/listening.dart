enum DictationMode {
  immediate('immediate'),
  revise('revise');

  const DictationMode(this.wire);

  final String wire;

  static DictationMode parse(Object? value) =>
      value == 'immediate' ? DictationMode.immediate : DictationMode.revise;
}

enum Difficulty {
  gap('gap'),
  full('full');

  const Difficulty(this.wire);

  final String wire;

  static Difficulty parse(Object? value) =>
      value == 'gap' ? Difficulty.gap : Difficulty.full;
}

enum DiffOp {
  match,
  spelling,
  homophone,
  substitution,
  missing,
  extra;

  static DiffOp parse(Object? value) => DiffOp.values.firstWhere(
    (op) => op.name == value,
    orElse: () => DiffOp.substitution,
  );
}

enum MarkKind {
  ok,
  near,
  wrong,
  extra,
  gap;

  static MarkKind parse(Object? value) => MarkKind.values.firstWhere(
    (kind) => kind.name == value,
    orElse: () => MarkKind.wrong,
  );
}

enum UnitStatus {
  ok,
  near,
  wrong;

  static UnitStatus parse(Object? value) => UnitStatus.values.firstWhere(
    (status) => status.name == value,
    orElse: () => UnitStatus.ok,
  );
}

List<String> _strings(Object? value) => [
  for (final item in (value as List<dynamic>? ?? const [])) '$item',
];

double _number(Object? value) => (value as num?)?.toDouble() ?? 0;

int _integer(Object? value) => (value as num?)?.toInt() ?? 0;

class LessonProgress {
  const LessonProgress({
    required this.status,
    this.sessionId,
    this.finished = 0,
    this.bestAccuracy,
    this.lastAccuracy,
    this.completedCount = 0,
  });

  final String status;
  final int? sessionId;
  final int finished;
  final double? bestAccuracy;
  final double? lastAccuracy;
  final int completedCount;

  bool get isNew => status == 'new';
  bool get inProgress => status == 'in_progress';
  bool get completed => status == 'completed';

  factory LessonProgress.fromJson(Map<String, dynamic> json) => LessonProgress(
    status: '${json['status'] ?? 'new'}',
    sessionId: (json['sessionId'] as num?)?.toInt(),
    finished: _integer(json['finished']),
    bestAccuracy: (json['bestAccuracy'] as num?)?.toDouble(),
    lastAccuracy: (json['lastAccuracy'] as num?)?.toDouble(),
    completedCount: _integer(json['completedCount']),
  );
}

class LessonItem {
  const LessonItem({
    required this.id,
    required this.title,
    required this.section,
    required this.durationMs,
    required this.segmentCount,
    required this.wordCount,
    required this.progress,
    this.level,
  });

  final int id;
  final String title;
  final int section;
  final String? level;
  final int durationMs;
  final int segmentCount;
  final int wordCount;
  final LessonProgress progress;

  factory LessonItem.fromJson(Map<String, dynamic> json) => LessonItem(
    id: _integer(json['id']),
    title: '${json['title'] ?? ''}',
    section: _integer(json['section']),
    level: json['level'] as String?,
    durationMs: _integer(json['durationMs']),
    segmentCount: _integer(json['segmentCount']),
    wordCount: _integer(json['wordCount']),
    progress: LessonProgress.fromJson(
      json['progress'] as Map<String, dynamic>? ?? const {},
    ),
  );
}

class DiffEntry {
  const DiffEntry({
    required this.op,
    this.expected,
    this.typed,
    this.unit,
    this.tags = const [],
    this.acoustic = const [],
  });

  final DiffOp op;
  final String? expected;
  final String? typed;
  final int? unit;
  final List<String> tags;
  final List<String> acoustic;

  factory DiffEntry.fromJson(Map<String, dynamic> json) => DiffEntry(
    op: DiffOp.parse(json['op']),
    expected: json['expected'] as String?,
    typed: json['typed'] as String?,
    unit: (json['unit'] as num?)?.toInt(),
    tags: _strings(json['tags']),
    acoustic: _strings(json['ax']),
  );
}

class Mark {
  const Mark({required this.kind, this.text});

  final MarkKind kind;
  final String? text;

  factory Mark.fromJson(Map<String, dynamic> json) =>
      Mark(kind: MarkKind.parse(json['kind']), text: json['text'] as String?);
}

class RevealPayload {
  const RevealPayload({
    required this.expectedText,
    required this.diff,
    required this.unitStatus,
  });

  final String expectedText;
  final List<DiffEntry> diff;
  final List<UnitStatus> unitStatus;

  factory RevealPayload.fromJson(Map<String, dynamic> json) => RevealPayload(
    expectedText: '${json['expectedText'] ?? ''}',
    diff: [
      for (final entry in (json['diff'] as List<dynamic>? ?? const []))
        DiffEntry.fromJson(entry as Map<String, dynamic>),
    ],
    unitStatus: [
      for (final status in (json['unitStatus'] as List<dynamic>? ?? const []))
        UnitStatus.parse(status),
    ],
  );
}

enum GapPartKind { text, masked, blank }

class GapPart {
  const GapPart({required this.kind, this.text = '', this.index = 0, this.unit = 0, this.pre = '', this.post = ''});

  final GapPartKind kind;
  final String text;
  final int index;
  final int unit;
  final String pre;
  final String post;

  factory GapPart.fromJson(Map<String, dynamic> json) => GapPart(
    kind: GapPartKind.values.firstWhere(
      (kind) => kind.name == json['t'],
      orElse: () => GapPartKind.text,
    ),
    text: '${json['text'] ?? ''}',
    index: _integer(json['i']),
    unit: _integer(json['unit']),
    pre: '${json['pre'] ?? ''}',
    post: '${json['post'] ?? ''}',
  );
}

class PendingAttempt {
  const PendingAttempt({
    required this.marks,
    required this.typedText,
    this.difficulty = Difficulty.full,
    this.answers = const [],
  });

  final List<Mark> marks;
  final String typedText;
  final Difficulty difficulty;
  final List<String> answers;
}

class FinalResult {
  const FinalResult({
    required this.expectedText,
    required this.diff,
    required this.unitStatus,
    required this.correct,
    required this.total,
    required this.typedText,
  });

  final String expectedText;
  final List<DiffEntry> diff;
  final List<UnitStatus> unitStatus;
  final int correct;
  final int total;
  final String typedText;
}

class SegmentView {
  const SegmentView({
    required this.idx,
    required this.wordCount,
    required this.durationMs,
    this.speaker,
    this.attempts = 0,
    this.finished = false,
    this.revealed = false,
    this.accuracy,
    this.firstTryPerfect = false,
    this.pending,
    this.result,
    this.parts = const [],
    this.names = const [],
  });

  final List<GapPart> parts;
  final List<String> names;
  int get blankCount => parts.where((part) => part.kind == GapPartKind.blank).length;

  final int idx;
  final String? speaker;
  final int wordCount;
  final int durationMs;
  final int attempts;
  final bool finished;
  final bool revealed;
  final double? accuracy;
  final bool firstTryPerfect;
  final PendingAttempt? pending;
  final FinalResult? result;

  SegmentView copyWith({
    int? attempts,
    bool? finished,
    bool? revealed,
    double? accuracy,
    bool? firstTryPerfect,
    PendingAttempt? pending,
    bool clearPending = false,
    FinalResult? result,
  }) => SegmentView(
    idx: idx,
    speaker: speaker,
    wordCount: wordCount,
    durationMs: durationMs,
    attempts: attempts ?? this.attempts,
    finished: finished ?? this.finished,
    revealed: revealed ?? this.revealed,
    accuracy: accuracy ?? this.accuracy,
    firstTryPerfect: firstTryPerfect ?? this.firstTryPerfect,
    pending: clearPending ? null : (pending ?? this.pending),
    result: result ?? this.result,
    parts: parts,
    names: names,
  );

  factory SegmentView.fromJson(Map<String, dynamic> json) {
    final pending = json['pending'] as Map<String, dynamic>?;
    final result = json['result'] as Map<String, dynamic>?;
    return SegmentView(
      idx: _integer(json['idx']),
      speaker: json['speaker'] as String?,
      wordCount: _integer(json['wordCount']),
      durationMs: _integer(json['durationMs']),
      attempts: _integer(json['attempts']),
      finished: json['finished'] == true,
      revealed: json['revealed'] == true,
      accuracy: (json['accuracy'] as num?)?.toDouble(),
      firstTryPerfect: json['firstTryPerfect'] == true,
      parts: [
        for (final part in (json['parts'] as List<dynamic>? ?? const []))
          GapPart.fromJson(part as Map<String, dynamic>),
      ],
      names: _strings(json['names']),
      pending: pending == null
          ? null
          : PendingAttempt(
              marks: [
                for (final mark in (pending['marks'] as List<dynamic>? ?? const []))
                  Mark.fromJson(mark as Map<String, dynamic>),
              ],
              typedText: '${pending['typedText'] ?? ''}',
              difficulty: Difficulty.parse(pending['difficulty']),
              answers: _strings(pending['answers']),
            ),
      result: result == null
          ? null
          : FinalResult(
              expectedText: '${result['expectedText'] ?? ''}',
              diff: [
                for (final entry in (result['diff'] as List<dynamic>? ?? const []))
                  DiffEntry.fromJson(entry as Map<String, dynamic>),
              ],
              unitStatus: [
                for (final status in (result['unitStatus'] as List<dynamic>? ?? const []))
                  UnitStatus.parse(status),
              ],
              correct: _integer(result['correct']),
              total: _integer(result['total']),
              typedText: '${result['typedText'] ?? ''}',
            ),
    );
  }
}

class SessionState {
  const SessionState({
    required this.sessionId,
    required this.lessonId,
    required this.lessonTitle,
    required this.mode,
    required this.completed,
    required this.currentIdx,
    required this.segments,
    this.difficulty = Difficulty.full,
  });

  final Difficulty difficulty;
  final int sessionId;
  final int lessonId;
  final String lessonTitle;
  final DictationMode mode;
  final bool completed;
  final int currentIdx;
  final List<SegmentView> segments;

  int get finishedCount => segments.where((s) => s.finished).length;

  SessionState copyWith({
    DictationMode? mode,
    bool? completed,
    int? currentIdx,
    List<SegmentView>? segments,
  }) => SessionState(
    sessionId: sessionId,
    lessonId: lessonId,
    lessonTitle: lessonTitle,
    mode: mode ?? this.mode,
    difficulty: difficulty,
    completed: completed ?? this.completed,
    currentIdx: currentIdx ?? this.currentIdx,
    segments: segments ?? this.segments,
  );

  factory SessionState.fromJson(Map<String, dynamic> json) {
    final session = json['session'] as Map<String, dynamic>;
    final lesson = json['lesson'] as Map<String, dynamic>;
    return SessionState(
      sessionId: _integer(session['id']),
      lessonId: _integer(session['lessonId']),
      lessonTitle: '${lesson['title'] ?? ''}',
      mode: DictationMode.parse(session['mode']),
      difficulty: Difficulty.parse(session['difficulty']),
      completed: session['status'] == 'completed',
      currentIdx: _integer(session['currentIdx']),
      segments: [
        for (final segment in (json['segments'] as List<dynamic>? ?? const []))
          SegmentView.fromJson(segment as Map<String, dynamic>),
      ],
    );
  }
}

class AttemptTelemetry {
  const AttemptTelemetry({
    this.replayCount = 0,
    this.hintsUsed = 0,
    this.durationMs = 0,
    this.playbackRate = 1,
  });

  final int replayCount;
  final int hintsUsed;
  final int durationMs;
  final double playbackRate;

  Map<String, dynamic> toJson() => {
    'replayCount': replayCount.clamp(0, 1000),
    'hintsUsed': hintsUsed.clamp(0, 100),
    'durationMs': durationMs.clamp(0, 3600000),
    'playbackRate': playbackRate.clamp(0.25, 3),
  };
}

class DictationOutcome {
  const DictationOutcome({
    required this.attemptNo,
    required this.accuracy,
    required this.correct,
    required this.total,
    required this.isPerfect,
    required this.isFinal,
    required this.revealed,
    required this.mode,
    required this.finished,
    required this.totalSegments,
    required this.completed,
    this.marks,
    this.reveal,
    this.nextIdx,
  });

  final int attemptNo;
  final double accuracy;
  final int correct;
  final int total;
  final bool isPerfect;
  final bool isFinal;
  final bool revealed;
  final DictationMode mode;
  final List<Mark>? marks;
  final RevealPayload? reveal;
  final int finished;
  final int totalSegments;
  final bool completed;
  final int? nextIdx;

  factory DictationOutcome.fromJson(Map<String, dynamic> json) {
    final progress = json['progress'] as Map<String, dynamic>? ?? const {};
    final marks = json['marks'] as List<dynamic>?;
    final reveal = json['reveal'] as Map<String, dynamic>?;
    return DictationOutcome(
      attemptNo: _integer(json['attemptNo']),
      accuracy: _number(json['accuracy']),
      correct: _integer(json['correct']),
      total: _integer(json['total']),
      isPerfect: json['isPerfect'] == true,
      isFinal: json['final'] == true,
      revealed: json['revealed'] == true,
      mode: DictationMode.parse(json['mode']),
      marks: marks == null
          ? null
          : [for (final mark in marks) Mark.fromJson(mark as Map<String, dynamic>)],
      reveal: reveal == null ? null : RevealPayload.fromJson(reveal),
      finished: _integer(progress['finished']),
      totalSegments: _integer(progress['total']),
      completed: progress['completed'] == true,
      nextIdx: (progress['nextIdx'] as num?)?.toInt(),
    );
  }
}

class AudioLink {
  const AudioLink({required this.url, required this.durationMs});

  final String url;
  final int durationMs;

  factory AudioLink.fromJson(Map<String, dynamic> json) => AudioLink(
    url: '${json['url'] ?? ''}',
    durationMs: _integer(json['durationMs']),
  );
}

class AcousticStat {
  const AcousticStat({
    required this.tag,
    required this.exposures,
    required this.misses,
    required this.missRate,
  });

  final String tag;
  final int exposures;
  final int misses;
  final double missRate;

  factory AcousticStat.fromJson(Map<String, dynamic> json) => AcousticStat(
    tag: '${json['tag'] ?? ''}',
    exposures: _integer(json['exposures']),
    misses: _integer(json['misses']),
    missRate: _number(json['missRate']),
  );
}

class TagCount {
  const TagCount({required this.key, required this.count});

  final String key;
  final int count;
}

class SegmentSummary {
  const SegmentSummary({
    required this.idx,
    required this.text,
    required this.accuracy,
    required this.attempts,
    required this.revealed,
    required this.unitStatus,
    required this.diff,
  });

  final int idx;
  final String text;
  final double accuracy;
  final int attempts;
  final bool revealed;
  final List<UnitStatus> unitStatus;
  final List<DiffEntry> diff;

  factory SegmentSummary.fromJson(Map<String, dynamic> json) => SegmentSummary(
    idx: _integer(json['idx']),
    text: '${json['text'] ?? ''}',
    accuracy: _number(json['accuracy']),
    attempts: _integer(json['attempts']),
    revealed: json['revealed'] == true,
    unitStatus: [
      for (final status in (json['unitStatus'] as List<dynamic>? ?? const []))
        UnitStatus.parse(status),
    ],
    diff: [
      for (final entry in (json['diff'] as List<dynamic>? ?? const []))
        DiffEntry.fromJson(entry as Map<String, dynamic>),
    ],
  );
}

class DictationSummary {
  const DictationSummary({
    required this.overallAccuracy,
    required this.totalWords,
    required this.correctWords,
    required this.segmentCount,
    required this.perfectFirstTry,
    required this.perfectAfterRetry,
    required this.revealedCount,
    required this.totalReplays,
    required this.totalTimeMs,
    required this.opCounts,
    required this.errorTags,
    required this.acoustic,
    required this.topMistakes,
    required this.segments,
  });

  final double overallAccuracy;
  final int totalWords;
  final int correctWords;
  final int segmentCount;
  final int perfectFirstTry;
  final int perfectAfterRetry;
  final int revealedCount;
  final int totalReplays;
  final int totalTimeMs;
  final Map<String, int> opCounts;
  final List<TagCount> errorTags;
  final List<AcousticStat> acoustic;
  final List<TagCount> topMistakes;
  final List<SegmentSummary> segments;

  factory DictationSummary.fromJson(Map<String, dynamic> json) =>
      DictationSummary(
        overallAccuracy: _number(json['overallAccuracy']),
        totalWords: _integer(json['totalWords']),
        correctWords: _integer(json['correctWords']),
        segmentCount: _integer(json['segmentCount']),
        perfectFirstTry: _integer(json['perfectFirstTry']),
        perfectAfterRetry: _integer(json['perfectAfterRetry']),
        revealedCount: _integer(json['revealedCount']),
        totalReplays: _integer(json['totalReplays']),
        totalTimeMs: _integer(json['totalTimeMs']),
        opCounts: {
          for (final entry in (json['opCounts'] as Map<String, dynamic>? ?? const {}).entries)
            entry.key: _integer(entry.value),
        },
        errorTags: [
          for (final item in (json['errorTags'] as List<dynamic>? ?? const []))
            TagCount(
              key: '${(item as Map<String, dynamic>)['tag']}',
              count: _integer(item['count']),
            ),
        ],
        acoustic: [
          for (final item in (json['acoustic'] as List<dynamic>? ?? const []))
            AcousticStat.fromJson(item as Map<String, dynamic>),
        ],
        topMistakes: [
          for (final item in (json['topMistakes'] as List<dynamic>? ?? const []))
            TagCount(
              key: '${(item as Map<String, dynamic>)['word']}',
              count: _integer(item['count']),
            ),
        ],
        segments: [
          for (final item in (json['segments'] as List<dynamic>? ?? const []))
            SegmentSummary.fromJson(item as Map<String, dynamic>),
        ],
      );
}

class SummaryData {
  const SummaryData({
    required this.sessionId,
    required this.lessonTitle,
    required this.summary,
  });

  final int sessionId;
  final String lessonTitle;
  final DictationSummary summary;

  factory SummaryData.fromJson(Map<String, dynamic> json) => SummaryData(
    sessionId: _integer((json['session'] as Map<String, dynamic>)['id']),
    lessonTitle: '${(json['lesson'] as Map<String, dynamic>)['title'] ?? ''}',
    summary: DictationSummary.fromJson(json['summary'] as Map<String, dynamic>),
  );
}

class ListeningInsight {
  const ListeningInsight({required this.code, required this.params});

  final String code;
  final Map<String, Object> params;
}

class ListeningProfile {
  const ListeningProfile({
    required this.sessionsCompleted,
    required this.segmentsFinished,
    required this.wordsHeard,
    required this.overallAccuracy,
    required this.insights,
    required this.topMistakes,
  });

  final int sessionsCompleted;
  final int segmentsFinished;
  final int wordsHeard;
  final double overallAccuracy;
  final List<ListeningInsight> insights;
  final List<TagCount> topMistakes;

  factory ListeningProfile.fromJson(Map<String, dynamic> json) =>
      ListeningProfile(
        sessionsCompleted: _integer(json['sessionsCompleted']),
        segmentsFinished: _integer(json['segmentsFinished']),
        wordsHeard: _integer(json['wordsHeard']),
        overallAccuracy: _number(json['overallAccuracy']),
        insights: [
          for (final item in (json['insights'] as List<dynamic>? ?? const []))
            ListeningInsight(
              code: '${(item as Map<String, dynamic>)['code']}',
              params: {
                for (final entry in (item['params'] as Map<String, dynamic>? ?? const {}).entries)
                  entry.key: entry.value as Object,
              },
            ),
        ],
        topMistakes: [
          for (final item in (json['topMistakes'] as List<dynamic>? ?? const []))
            TagCount(
              key: '${(item as Map<String, dynamic>)['word']}',
              count: _integer(item['count']),
            ),
        ],
      );
}
