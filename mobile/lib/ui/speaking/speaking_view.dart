import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../domain/models/speaking.dart';
import '../core/widgets.dart';
import 'speaking_view_models.dart';

/// Tab "Nói": hai thẻ con là luyện tập và lịch sử.
class SpeakingView extends StatelessWidget {
  const SpeakingView({super.key});

  @override
  Widget build(BuildContext context) {
    return const DefaultTabController(
      length: 2,
      child: Column(
        children: [
          TabBar(
            tabs: [
              Tab(text: 'Luyện tập'),
              Tab(text: 'Lịch sử'),
            ],
          ),
          Expanded(
            child: TabBarView(children: [_QuestionsTab(), _HistoryTab()]),
          ),
        ],
      ),
    );
  }
}

class _QuestionsTab extends ConsumerWidget {
  const _QuestionsTab();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final state = ref.watch(questionsViewModelProvider);
    final vm = ref.read(questionsViewModelProvider.notifier);
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.all(12),
          child: SegmentedButton<int>(
            segments: const [
              ButtonSegment(value: 1, label: Text('Part 1')),
              ButtonSegment(value: 2, label: Text('Part 2')),
              ButtonSegment(value: 3, label: Text('Part 3')),
            ],
            selected: {state.part},
            onSelectionChanged: (s) => vm.load(s.first),
          ),
        ),
        Expanded(
          child: LoadableBody<List<SpeakingQuestion>>(
            state: state.questions,
            onRetry: vm.reload,
            builder: (questions) {
              if (questions.isEmpty) {
                return const Center(
                  child: Text('Chưa có câu hỏi cho Part này'),
                );
              }
              return RefreshIndicator(
                onRefresh: vm.reload,
                child: ListView.separated(
                  itemCount: questions.length,
                  separatorBuilder: (_, _) => const Divider(height: 1),
                  itemBuilder: (context, i) {
                    final q = questions[i];
                    return ListTile(
                      title: Text(q.text),
                      subtitle: Text(q.topic),
                      trailing: const Icon(Icons.chevron_right),
                      onTap: () => context.push('/speaking/record', extra: q),
                    );
                  },
                ),
              );
            },
          ),
        ),
      ],
    );
  }
}

class _HistoryTab extends ConsumerWidget {
  const _HistoryTab();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final state = ref.watch(historyViewModelProvider);
    final vm = ref.read(historyViewModelProvider.notifier);
    return LoadableBody<List<SpeakingAttempt>>(
      state: state.attempts,
      onRetry: vm.refresh,
      builder: (attempts) {
        final weeks = state.progress.data ?? const <WeeklyProgress>[];
        if (attempts.isEmpty) {
          return RefreshIndicator(
            onRefresh: vm.refresh,
            child: ListView(
              children: const [
                SizedBox(height: 120),
                Center(child: Text('Chưa có lượt luyện nào')),
              ],
            ),
          );
        }
        return RefreshIndicator(
          onRefresh: vm.refresh,
          child: ListView(
            children: [
              if (weeks.isNotEmpty) _ProgressSummary(weeks: weeks),
              for (final a in attempts)
                Dismissible(
                  key: ValueKey('attempt-${a.id}'),
                  direction: DismissDirection.endToStart,
                  background: Container(
                    color: Theme.of(context).colorScheme.errorContainer,
                    alignment: Alignment.centerRight,
                    padding: const EdgeInsets.only(right: 20),
                    child: const Icon(Icons.delete_outline),
                  ),
                  confirmDismiss: (_) => _confirmDelete(context),
                  onDismissed: (_) async {
                    final failure = await vm.delete(a.id);
                    if (failure != null && context.mounted) {
                      showSnack(context, failure.message);
                    }
                  },
                  child: ListTile(
                    title: Text(
                      a.questionText,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                    ),
                    subtitle: Text(
                      'Part ${a.part} · ${_formatDate(a.createdAt)}',
                    ),
                    trailing: Text(
                      a.bandOverall.toStringAsFixed(1),
                      style: Theme.of(context).textTheme.titleLarge,
                    ),
                    onTap: () =>
                        context.push('/speaking/attempt/${a.id}', extra: a),
                  ),
                ),
            ],
          ),
        );
      },
    );
  }

  Future<bool> _confirmDelete(BuildContext context) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Xóa lượt luyện?'),
        content: const Text('Bản ghi âm và kết quả sẽ bị xóa vĩnh viễn.'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Hủy'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Xóa'),
          ),
        ],
      ),
    );
    return ok ?? false;
  }
}

String _formatDate(DateTime d) =>
    '${d.day.toString().padLeft(2, '0')}/${d.month.toString().padLeft(2, '0')}/${d.year} ${d.hour.toString().padLeft(2, '0')}:${d.minute.toString().padLeft(2, '0')}';

class _ProgressSummary extends StatelessWidget {
  const _ProgressSummary({required this.weeks});

  final List<WeeklyProgress> weeks;

  @override
  Widget build(BuildContext context) {
    final recent = weeks.length > 6 ? weeks.sublist(weeks.length - 6) : weeks;
    return Card(
      margin: const EdgeInsets.all(12),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Điểm trung bình theo tuần',
              style: Theme.of(context).textTheme.titleSmall,
            ),
            const SizedBox(height: 8),
            for (final w in recent)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 2),
                child: Row(
                  children: [
                    SizedBox(
                      width: 92,
                      child: Text(
                        w.weekStart,
                        style: Theme.of(context).textTheme.bodySmall,
                      ),
                    ),
                    Expanded(
                      child: LinearProgressIndicator(
                        value: (w.avgOverall / 9).clamp(0, 1),
                      ),
                    ),
                    SizedBox(
                      width: 64,
                      child: Text(
                        '  ${w.avgOverall.toStringAsFixed(1)} (${w.attemptCount})',
                        style: Theme.of(context).textTheme.bodySmall,
                      ),
                    ),
                  ],
                ),
              ),
          ],
        ),
      ),
    );
  }
}
