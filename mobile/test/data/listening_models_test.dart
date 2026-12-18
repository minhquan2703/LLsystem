import 'package:flutter_test/flutter_test.dart';
import 'package:llsystem_mobile/domain/models/listening.dart';

import '../listening_fakes.dart';

void main() {
  group('Mô hình nghe chép', () {
    test('phiên: đọc đủ trường, câu đang dở và câu đã xong', () {
      final state = SessionState.fromJson(
        sessionJson(
          mode: 'immediate',
          currentIdx: 1,
          segments: [
            segmentJson(0, finished: true, accuracy: 0.8, attempts: 2, result: {
              'expectedText': 'Good morning.',
              'diff': [
                {'op': 'spelling', 'expected': 'morning', 'typed': 'mornin', 'unit': 1, 'tags': <String>[]},
              ],
              'unitStatus': ['ok', 'near'],
              'correct': 1,
              'total': 2,
              'typedText': 'good mornin',
            }),
            segmentJson(1, pending: {
              'marks': [
                {'kind': 'near', 'text': 'mornin'},
              ],
              'typedText': 'good mornin',
            }),
          ],
        ),
      );
      expect(state.mode, DictationMode.immediate);
      expect(state.currentIdx, 1);
      expect(state.segments[0].result?.diff.single.op, DiffOp.spelling);
      expect(state.segments[0].result?.unitStatus, [UnitStatus.ok, UnitStatus.near]);
      expect(state.segments[1].pending?.marks.single.kind, MarkKind.near);
      expect(state.finishedCount, 1);
    });

    test('kết quả nộp: có dấu sửa khi chưa xong, có đáp án khi xong', () {
      final retry = DictationOutcome.fromJson(outcomeJson(isFinal: false, isPerfect: false, accuracy: 0.5));
      expect(retry.isFinal, isFalse);
      expect(retry.reveal, isNull);
      expect(retry.marks?.map((m) => m.kind), [MarkKind.ok, MarkKind.gap, MarkKind.wrong]);

      final done = DictationOutcome.fromJson(outcomeJson());
      expect(done.isFinal, isTrue);
      expect(done.marks, isNull);
      expect(done.reveal?.expectedText, 'I want to hire a car.');
      expect(done.reveal?.diff.last.acoustic, ['short_word']);
      expect(done.reveal?.diff.last.tags, ['function_word']);
      expect(done.nextIdx, 1);
    });

    test('hoàn thành: không còn câu kế tiếp', () {
      final outcome = DictationOutcome.fromJson(outcomeJson(completed: true, finished: 3));
      expect(outcome.completed, isTrue);
      expect(outcome.nextIdx, isNull);
    });

    test('tổng kết đọc đủ thống kê âm học và lỗi', () {
      final data = SummaryData.fromJson(summaryJson());
      expect(data.summary.overallAccuracy, 0.9);
      expect(data.summary.perfectFirstTry, 2);
      expect(data.summary.acoustic.single.tag, 'short_word');
      expect(data.summary.acoustic.single.missRate, 0.25);
      expect(data.summary.errorTags.single.key, 'function_word');
      expect(data.summary.topMistakes.single.key, 'to');
      expect(data.summary.segments.single.diff.single.op, DiffOp.missing);
    });

    test('giá trị lạ không làm hỏng việc đọc', () {
      expect(DiffOp.parse('???'), DiffOp.substitution);
      expect(MarkKind.parse(null), MarkKind.wrong);
      expect(UnitStatus.parse(7), UnitStatus.ok);
      expect(DictationMode.parse('bất kỳ'), DictationMode.revise);
      final lesson = LessonItem.fromJson({'id': 1, 'title': 'x', 'section': 1, 'durationMs': 1, 'segmentCount': 1, 'wordCount': 1});
      expect(lesson.progress.isNew, isTrue);
    });

    test('telemetry kẹp giá trị vào khoảng máy chủ chấp nhận', () {
      final json = const AttemptTelemetry(replayCount: 5000, hintsUsed: -3, durationMs: 99999999, playbackRate: 9).toJson();
      expect(json['replayCount'], 1000);
      expect(json['hintsUsed'], 0);
      expect(json['durationMs'], 3600000);
      expect(json['playbackRate'], 3);
    });

    test('hồ sơ nghe đọc được gợi ý', () {
      final profile = ListeningProfile.fromJson({
        'sessionsCompleted': 2,
        'segmentsFinished': 6,
        'wordsHeard': 120,
        'overallAccuracy': 0.82,
        'insights': [
          {
            'code': 'acoustic.short_word',
            'params': {'missRate': 70, 'baseline': 30, 'exposures': 20, 'misses': 14},
          },
        ],
        'topMistakes': [
          {'word': 'of', 'count': 3},
        ],
      });
      expect(profile.insights.single.code, 'acoustic.short_word');
      expect(profile.insights.single.params['missRate'], 70);
      expect(profile.topMistakes.single.count, 3);
    });
  });
}
