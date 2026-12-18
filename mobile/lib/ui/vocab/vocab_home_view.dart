import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../domain/models/vocab.dart';
import '../core/widgets.dart';
import 'vocab_view_models.dart';

/// Tab "Từ vựng": bắt đầu lượt luyện hoặc tiếp tục lượt đang mở.
class VocabHomeView extends ConsumerStatefulWidget {
  const VocabHomeView({super.key});

  @override
  ConsumerState<VocabHomeView> createState() => _VocabHomeViewState();
}

class _VocabHomeViewState extends ConsumerState<VocabHomeView> {
  String? _topic; // null = ngẫu nhiên
  int _sessions = 3;

  static const _sessionChoices = [1, 3, 5, 10];

  Future<void> _start() async {
    final session = await ref
        .read(vocabHomeViewModelProvider.notifier)
        .start(topic: _topic, sessionCount: _sessions);
    if (session != null && mounted) {
      context.push('/vocab/session/${session.id}');
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(vocabHomeViewModelProvider);
    final vm = ref.read(vocabHomeViewModelProvider.notifier);
    return LoadableBody<VocabHomeData>(
      state: state.data,
      onRetry: vm.load,
      builder: (data) {
        final active = data.activeRun;
        return RefreshIndicator(
          onRefresh: vm.load,
          child: ListView(
            padding: const EdgeInsets.all(20),
            children: [
              if (active != null)
                _ActiveRunCard(
                  run: active,
                  busy: state.busy,
                  onFinish: vm.finishEarly,
                )
              else ...[
                Text(
                  'Luyện từ vựng theo nghĩa',
                  style: Theme.of(context).textTheme.titleLarge,
                ),
                const SizedBox(height: 20),
                DropdownButtonFormField<String?>(
                  initialValue: _topic,
                  decoration: const InputDecoration(
                    labelText: 'Chủ đề',
                    border: OutlineInputBorder(),
                  ),
                  items: [
                    const DropdownMenuItem<String?>(
                      value: null,
                      child: Text('Ngẫu nhiên'),
                    ),
                    for (final t in data.topics)
                      DropdownMenuItem<String?>(
                        value: t,
                        child: Text(_capitalize(t)),
                      ),
                  ],
                  onChanged: (v) => setState(() => _topic = v),
                ),
                const SizedBox(height: 12),
                DropdownButtonFormField<int>(
                  initialValue: _sessions,
                  decoration: const InputDecoration(
                    labelText: 'Số phiên',
                    border: OutlineInputBorder(),
                  ),
                  items: [
                    for (final n in _sessionChoices)
                      DropdownMenuItem(
                        value: n,
                        child: Text('$n phiên'),
                      ),
                  ],
                  onChanged: (v) => setState(() => _sessions = v ?? _sessions),
                ),
                const SizedBox(height: 20),
                FilledButton(
                  onPressed: state.busy ? null : _start,
                  child: Padding(
                    padding: const EdgeInsets.symmetric(vertical: 12),
                    child: Text(
                      state.busy ? 'Đang tạo phiên...' : 'Bắt đầu luyện tập',
                    ),
                  ),
                ),
              ],
              if (state.message != null) ...[
                const SizedBox(height: 12),
                Text(
                  state.message!,
                  style: TextStyle(color: Theme.of(context).colorScheme.error),
                ),
              ],
            ],
          ),
        );
      },
    );
  }
}

String _capitalize(String s) =>
    s.isEmpty ? s : '${s[0].toUpperCase()}${s.substring(1)}';

class _ActiveRunCard extends StatelessWidget {
  const _ActiveRunCard({
    required this.run,
    required this.busy,
    required this.onFinish,
  });

  final ActiveRun run;
  final bool busy;
  final Future<void> Function() onFinish;

  @override
  Widget build(BuildContext context) {
    final r = run.run;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Bạn đang có một lượt luyện dở',
              style: Theme.of(context).textTheme.titleMedium,
            ),
            const SizedBox(height: 8),
            Text(
              'Chủ đề: ${_capitalize(r.topic)} · Đã xong ${r.completedSessions}/${r.sessionCount} phiên',
            ),
            const SizedBox(height: 16),
            FilledButton(
              onPressed: busy
                  ? null
                  : () => context.push('/vocab/session/${run.session.id}'),
              child: Text('Tiếp tục phiên ${run.session.index}'),
            ),
            const SizedBox(height: 8),
            OutlinedButton(
              onPressed: busy
                  ? null
                  : () async {
                      final ok = await showDialog<bool>(
                        context: context,
                        builder: (context) => AlertDialog(
                          title: const Text('Kết thúc lượt luyện?'),
                          content: const Text(
                            'Các phiên chưa làm sẽ bị bỏ qua.',
                          ),
                          actions: [
                            TextButton(
                              onPressed: () => Navigator.pop(context, false),
                              child: const Text('Hủy'),
                            ),
                            FilledButton(
                              onPressed: () => Navigator.pop(context, true),
                              child: const Text('Kết thúc'),
                            ),
                          ],
                        ),
                      );
                      if (ok == true) await onFinish();
                    },
              child: const Text('Kết thúc lượt này'),
            ),
          ],
        ),
      ),
    );
  }
}
