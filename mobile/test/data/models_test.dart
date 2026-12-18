import 'package:flutter_test/flutter_test.dart';
import 'package:llsystem_mobile/domain/models/speaking.dart';
import 'package:llsystem_mobile/domain/models/vocab.dart';

void main() {
  test('SpeakingAttempt đọc đủ trường và chịu được trường thiếu', () {
    final full = SpeakingAttempt.fromJson({
      'id': 3,
      'question': {'part': 2, 'questionText': 'Describe a book'},
      'durationSeconds': 61.5,
      'transcript': 'hello',
      'bandFluency': 6,
      'bandLexical': 5.5,
      'bandGrammar': 6,
      'bandPronunciation': 6.5,
      'bandOverall': 6,
      'feedback': {
        'corrections': [{'quote': 'a', 'issue': 'b', 'suggestion': 'c'}],
        'strengths': ['tốt'],
        'modelAnswer': 'm',
      },
      'metrics': {'wordCount': 10, 'wordsPerMinute': 120, 'fillerWordCount': 2},
      'createdAt': '2026-11-19T10:00:00.000Z',
    });
    expect(full.part, 2);
    expect(full.feedback.corrections.single.suggestion, 'c');
    expect(full.metrics.wordsPerMinute, 120);

    final sparse = SpeakingAttempt.fromJson({'id': 4});
    expect(sparse.bandOverall, 0);
    expect(sparse.feedback.corrections, isEmpty);
    expect(sparse.transcript, '');
  });

  test('VocabSession giữ đúng thứ tự nghĩa của phiên và đọc bản nháp', () {
    final session = VocabSession.fromJson(
      {
        'id': 9,
        'sessionIndex': 2,
        'senseIds': [5, 3],
        'currentSenseIndex': 1,
        'draftAnswers': [{'senseId': 3, 'synonymsInput': ['big'], 'exampleInput': 'x'}],
      },
      [
        {'id': 3, 'word': {'lemma': 'large'}, 'glossEn': 'g3'},
        {'id': 5, 'word': {'lemma': 'huge'}, 'glossEn': 'g5'},
      ],
    );
    expect(session.senses.map((s) => s.lemma), ['huge', 'large']);
    expect(session.drafts.single.synonyms, ['big']);
    expect(session.currentIndex, 1);
  });

  test('SessionResult.pending đúng khi còn bài chưa chấm xong', () {
    final result = SessionResult.fromJson({
      'session': {'geminiNote': 'ghi chú'},
      'attempts': [
        {'senseId': 1, 'resolved': true, 'exampleBand': 6.5, 'sense': {'word': {'lemma': 'a'}}},
        {'senseId': 2, 'resolved': false, 'sense': {'word': {'lemma': 'b'}}},
      ],
    });
    expect(result.pending, isTrue);
    expect(result.note, 'ghi chú');
    expect(result.attempts.first.exampleBand, 6.5);
  });

  test('SenseAnswer.isEmpty bỏ qua khoảng trắng', () {
    expect(const SenseAnswer(senseId: 1, example: '   ').isEmpty, isTrue);
    expect(const SenseAnswer(senseId: 1, synonyms: ['a']).isEmpty, isFalse);
  });
}
