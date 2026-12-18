import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../domain/models/speaking.dart';
import '../core/widgets.dart';
import 'speaking_view_models.dart';

/// Màn hình ghi âm một câu hỏi rồi gửi chấm.
class RecordView extends ConsumerWidget {
  const RecordView({super.key, required this.question});

  final SpeakingQuestion question;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final provider = recordViewModelProvider(question);
    final state = ref.watch(provider);
    final vm = ref.read(provider.notifier);

    //có kết quả thì sang màn hình kết quả và làm mới lịch sử
    ref.listen(provider.select((s) => s.attempt), (_, attempt) {
      if (attempt != null) {
        ref.invalidate(historyViewModelProvider);
        context.pushReplacement(
          '/speaking/attempt/${attempt.id}',
          extra: attempt,
        );
      }
    });

    final recording = state.phase == RecordPhase.recording;
    final submitting = state.phase == RecordPhase.submitting;
    final seconds = state.elapsedSeconds;
    final clock =
        '${(seconds ~/ 60).toString().padLeft(2, '0')}:${(seconds % 60).toString().padLeft(2, '0')}';

    return PopScope(
      //đang gửi bài thì không cho thoát để khỏi mất kết quả
      canPop: !submitting,
      child: Scaffold(
        appBar: AppBar(title: Text('Part ${question.part}')),
        body: ListView(
          padding: const EdgeInsets.all(20),
          children: [
            Text(question.text, style: Theme.of(context).textTheme.titleLarge),
            const SizedBox(height: 4),
            Text(question.topic, style: Theme.of(context).textTheme.bodySmall),
            if (question.cuePoints.isNotEmpty) ...[
              const SectionTitle('Gợi ý nội dung'),
              for (final p in question.cuePoints) Text('• $p'),
            ],
            const SizedBox(height: 32),
            Center(
              child: Text(
                clock,
                style: Theme.of(context).textTheme.displaySmall,
              ),
            ),
            const SizedBox(height: 8),
            Center(
              child: Text(
                submitting
                    ? 'Đang chấm bài, có thể mất vài chục giây...'
                    : recording
                    ? 'Đang ghi âm... (tối đa ${RecordViewModel.maxSeconds ~/ 60} phút)'
                    : 'Nhấn nút để bắt đầu trả lời (ít nhất ${RecordViewModel.minSeconds} giây)',
                textAlign: TextAlign.center,
              ),
            ),
            const SizedBox(height: 24),
            if (submitting)
              const LoadingView()
            else
              Center(
                child: FilledButton.icon(
                  style: recording
                      ? FilledButton.styleFrom(
                          backgroundColor: Theme.of(context).colorScheme.error,
                        )
                      : null,
                  onPressed: recording ? vm.stopAndSubmit : vm.start,
                  icon: Icon(recording ? Icons.stop : Icons.mic),
                  label: Padding(
                    padding: const EdgeInsets.symmetric(vertical: 12),
                    child: Text(recording ? 'Dừng và gửi' : 'Bắt đầu ghi âm'),
                  ),
                ),
              ),
            if (state.failure != null) ...[
              const SizedBox(height: 20),
              Text(
                state.failure!.message,
                style: TextStyle(color: Theme.of(context).colorScheme.error),
                textAlign: TextAlign.center,
              ),
              if (state.canResend)
                Center(
                  child: Padding(
                    padding: const EdgeInsets.only(top: 8),
                    child: OutlinedButton(
                      onPressed: vm.resend,
                      child: const Text('Gửi lại bản ghi'),
                    ),
                  ),
                ),
            ],
          ],
        ),
      ),
    );
  }
}
