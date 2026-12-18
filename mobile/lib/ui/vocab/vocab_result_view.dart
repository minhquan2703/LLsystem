import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../domain/models/vocab.dart';
import '../core/widgets.dart';
import 'vocab_view_models.dart';

/// Kết quả một phiên; chờ Gemini chấm xong rồi mới hiện điểm.
class VocabResultView extends ConsumerWidget {
  const VocabResultView({
    super.key,
    required this.sessionId,
    required this.outcome,
  });

  final int sessionId;
  final SubmitOutcome outcome;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final provider = resultViewModelProvider(sessionId);
    final state = ref.watch(provider);
    final vm = ref.read(provider.notifier);
    return Scaffold(
      appBar: AppBar(title: const Text('Kết quả phiên')),
      body: Column(
        children: [
          Expanded(
            child: LoadableBody<SessionResult>(
              state: state.result,
              onRetry: () => vm.poll(restart: true),
              builder: (result) => ListView(
                padding: const EdgeInsets.all(20),
                children: [
                  if (result.pending && !state.gaveUp)
                    const Padding(
                      padding: EdgeInsets.only(bottom: 16),
                      child: Row(
                        children: [
                          SizedBox.square(
                            dimension: 18,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          ),
                          SizedBox(width: 12),
                          Expanded(
                            child: Text(
                              'Đang chấm bài, điểm sẽ hiện trong giây lát...',
                            ),
                          ),
                        ],
                      ),
                    ),
                  if (state.gaveUp)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 16),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text('Việc chấm đang lâu hơn bình thường.'),
                          TextButton(
                            onPressed: () => vm.poll(restart: true),
                            child: const Text('Kiểm tra lại'),
                          ),
                        ],
                      ),
                    ),
                  if (state.result.failure != null)
                    Text(
                      state.result.failure!.message,
                      style: TextStyle(
                        color: Theme.of(context).colorScheme.error,
                      ),
                    ),
                  if (result.note.isNotEmpty)
                    Card(
                      child: Padding(
                        padding: const EdgeInsets.all(12),
                        child: Text(result.note),
                      ),
                    ),
                  for (final a in result.attempts) _AttemptCard(attempt: a),
                ],
              ),
            ),
          ),
          SafeArea(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(20, 8, 20, 12),
              child: SizedBox(
                width: double.infinity,
                child: outcome.runComplete || outcome.nextSessionId == null
                    ? FilledButton(
                        onPressed: () => context.go('/?tab=2'),
                        child: const Text('Hoàn thành lượt luyện'),
                      )
                    : FilledButton(
                        onPressed: () => context.pushReplacement(
                          '/vocab/session/${outcome.nextSessionId}',
                        ),
                        child: const Text('Phiên tiếp theo'),
                      ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _AttemptCard extends StatelessWidget {
  const _AttemptCard({required this.attempt});

  final AttemptResult attempt;

  @override
  Widget build(BuildContext context) {
    final a = attempt;
    final fb = a.feedback;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    a.lemma,
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                ),
                if (a.resolved && a.exampleBand != null)
                  Text(
                    'Band ${a.exampleBand!.toStringAsFixed(1)}',
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                if (!a.resolved)
                  const SizedBox.square(
                    dimension: 16,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  ),
              ],
            ),
            Text(a.glossEn, style: Theme.of(context).textTheme.bodySmall),
            const SizedBox(height: 8),
            LabeledText(
              'Từ đồng nghĩa',
              a.synonyms.isEmpty ? 'Chưa điền' : a.synonyms.join(', '),
            ),
            if (a.resolved && a.synonymScore != null)
              LabeledText(
                'Điểm đồng nghĩa',
                a.synonymScore!.toStringAsFixed(0),
              ),
            if (a.example.isNotEmpty) ...[
              const SizedBox(height: 4),
              LabeledText('Câu của bạn', a.example),
            ],
            if (a.resolved && fb != null) ...[
              const SizedBox(height: 4),
              Text(
                '${fb.grammarOk ? '✓' : '✗'} Ngữ pháp   ${fb.usesSenseOk ? '✓' : '✗'} Dùng đúng nghĩa',
              ),
              if (fb.improvement.isNotEmpty) Text(fb.improvement),
            ],
          ],
        ),
      ),
    );
  }
}
