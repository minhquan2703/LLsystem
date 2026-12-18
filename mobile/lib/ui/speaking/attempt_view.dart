import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../domain/models/speaking.dart';
import '../core/widgets.dart';
import 'speaking_view_models.dart';

/// Kết quả chấm một lượt luyện nói. [initial] có sẵn khi vừa chấm xong hoặc mở từ lịch sử.
class AttemptView extends ConsumerWidget {
  const AttemptView({super.key, required this.id, this.initial});

  final int id;
  final SpeakingAttempt? initial;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return Scaffold(
      appBar: AppBar(title: const Text('Kết quả')),
      body: initial != null
          ? _Body(attempt: initial!)
          : LoadableBody<SpeakingAttempt>(
              state: ref.watch(attemptViewModelProvider(id)),
              onRetry: ref.read(attemptViewModelProvider(id).notifier).load,
              builder: (a) => _Body(attempt: a),
            ),
    );
  }
}

class _Body extends StatelessWidget {
  const _Body({required this.attempt});

  final SpeakingAttempt attempt;

  @override
  Widget build(BuildContext context) {
    final a = attempt;
    final f = a.feedback;
    final text = Theme.of(context).textTheme;
    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        Text(a.questionText, style: text.titleMedium),
        const SizedBox(height: 16),
        Center(
          child: Column(
            children: [
              Text(a.bandOverall.toStringAsFixed(1), style: text.displayMedium),
              const Text('Band tổng'),
            ],
          ),
        ),
        const SizedBox(height: 12),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          alignment: WrapAlignment.center,
          children: [
            _BandChip('Fluency', a.bandFluency),
            _BandChip('Lexical', a.bandLexical),
            _BandChip('Grammar', a.bandGrammar),
            _BandChip('Pronunciation', a.bandPronunciation),
          ],
        ),
        const SectionTitle('Chỉ số'),
        Text(
          '${a.metrics.wordCount} từ · ${a.metrics.wordsPerMinute} từ/phút · ${a.metrics.fillerWordCount} từ đệm · ${a.durationSeconds.round()} giây',
        ),
        const SectionTitle('Bản chép lời'),
        SelectableText(a.transcript.isEmpty ? '(trống)' : a.transcript),
        if (f.corrections.isNotEmpty) ...[
          const SectionTitle('Cần sửa'),
          for (final c in f.corrections)
            Card(
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      '"${c.quote}"',
                      style: const TextStyle(fontStyle: FontStyle.italic),
                    ),
                    const SizedBox(height: 4),
                    Text(c.issue),
                    const SizedBox(height: 4),
                    Text(
                      '→ ${c.suggestion}',
                      style: TextStyle(
                        color: Theme.of(context).colorScheme.primary,
                      ),
                    ),
                  ],
                ),
              ),
            ),
        ],
        if (f.vocabularySuggestions.isNotEmpty) ...[
          const SectionTitle('Gợi ý từ vựng'),
          for (final v in f.vocabularySuggestions)
            Text('• ${v.original} → ${v.better}'),
        ],
        if (f.pronunciationNotes.isNotEmpty) ...[
          const SectionTitle('Phát âm'),
          for (final n in f.pronunciationNotes) Text('• $n'),
        ],
        if (f.strengths.isNotEmpty) ...[
          const SectionTitle('Điểm mạnh'),
          for (final s in f.strengths) Text('• $s'),
        ],
        if (f.improvements.isNotEmpty) ...[
          const SectionTitle('Nên cải thiện'),
          for (final s in f.improvements) Text('• $s'),
        ],
        if (f.modelAnswer.isNotEmpty) ...[
          const SectionTitle('Câu trả lời mẫu'),
          SelectableText(f.modelAnswer),
        ],
      ],
    );
  }
}

class _BandChip extends StatelessWidget {
  const _BandChip(this.label, this.band);

  final String label;
  final double band;

  @override
  Widget build(BuildContext context) =>
      Chip(label: Text('$label ${band.toStringAsFixed(1)}'));
}
