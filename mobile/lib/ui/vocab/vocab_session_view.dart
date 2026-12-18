import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../domain/models/vocab.dart';
import '../core/widgets.dart';
import 'vocab_view_models.dart';

/// Làm một phiên: từng nghĩa một, tự lưu nháp.
class VocabSessionView extends ConsumerStatefulWidget {
  const VocabSessionView({super.key, required this.sessionId});

  final int sessionId;

  @override
  ConsumerState<VocabSessionView> createState() => _VocabSessionViewState();
}

class _VocabSessionViewState extends ConsumerState<VocabSessionView> {
  final _synonym = TextEditingController();
  final _example = TextEditingController();
  int _shownIndex = -1;

  @override
  void dispose() {
    _synonym.dispose();
    _example.dispose();
    super.dispose();
  }

  /// Đồng bộ ô nhập với nghĩa đang hiển thị khi chuyển nghĩa hoặc khi nháp vừa tải về.
  void _syncControllers(SessionState state) {
    if (state.answers.isEmpty) return;
    if (_shownIndex != state.index) {
      _shownIndex = state.index;
      _example.text = state.answers[state.index].example;
      _synonym.clear();
    }
  }

  void _addSynonym(SessionViewModel vm) {
    vm.addSynonym(_synonym.text);
    _synonym.clear();
  }

  Future<void> _submit(SessionViewModel vm, SessionState state) async {
    final blank = state.answers.where((a) => a.isEmpty).length;
    if (blank > 0) {
      final ok = await showDialog<bool>(
        context: context,
        builder: (context) => AlertDialog(
          title: const Text('Nộp bài?'),
          content: Text(
            'Còn $blank nghĩa chưa điền gì. Các nghĩa này sẽ được tính là chưa làm.',
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context, false),
              child: const Text('Làm tiếp'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(context, true),
              child: const Text('Vẫn nộp'),
            ),
          ],
        ),
      );
      if (ok != true) return;
    }
    await vm.submit();
  }

  @override
  Widget build(BuildContext context) {
    final provider = sessionViewModelProvider(widget.sessionId);
    final state = ref.watch(provider);
    final vm = ref.read(provider.notifier);

    ref.listen(provider.select((s) => s.outcome), (_, outcome) {
      if (outcome != null) {
        ref.invalidate(vocabHomeViewModelProvider);
        context.pushReplacement(
          '/vocab/result/${widget.sessionId}',
          extra: outcome,
        );
      }
    });

    _syncControllers(state);

    return PopScope(
      canPop: !state.submitting,
      child: Scaffold(
        appBar: AppBar(
          title: Text(
            state.session.data == null
                ? 'Phiên luyện'
                : 'Phiên ${state.session.data!.index}',
          ),
        ),
        body: LoadableBody<VocabSession>(
          state: state.session,
          onRetry: vm.load,
          builder: (session) {
            if (session.senses.isEmpty) {
              return const ErrorView(message: 'Phiên này không có từ nào');
            }
            final sense = session.senses[state.index];
            final answer = state.answers[state.index];
            final last = state.index == session.senses.length - 1;
            return Column(
              children: [
                LinearProgressIndicator(
                  value: (state.index + 1) / session.senses.length,
                ),
                Expanded(
                  child: ListView(
                    padding: const EdgeInsets.all(20),
                    children: [
                      Text(
                        'Từ ${state.index + 1}/${session.senses.length}',
                        style: Theme.of(context).textTheme.bodySmall,
                      ),
                      const SizedBox(height: 4),
                      Row(
                        crossAxisAlignment: CrossAxisAlignment.baseline,
                        textBaseline: TextBaseline.alphabetic,
                        children: [
                          Flexible(
                            child: Text(
                              sense.lemma,
                              style: Theme.of(context).textTheme.headlineMedium,
                            ),
                          ),
                          const SizedBox(width: 8),
                          if (sense.pos.isNotEmpty)
                            Text(
                              sense.pos,
                              style: Theme.of(context).textTheme.bodyMedium,
                            ),
                        ],
                      ),
                      const SizedBox(height: 8),
                      Text(sense.glossEn),
                      if (sense.glossVi.isNotEmpty)
                        Text(
                          sense.glossVi,
                          style: Theme.of(context).textTheme.bodySmall,
                        ),
                      const SectionTitle('Từ đồng nghĩa'),
                      Wrap(
                        spacing: 8,
                        children: [
                          for (final s in answer.synonyms)
                            InputChip(
                              label: Text(s),
                              onDeleted: () => vm.removeSynonym(s),
                            ),
                        ],
                      ),
                      TextField(
                        controller: _synonym,
                        enabled: !state.submitting,
                        textInputAction: TextInputAction.done,
                        onSubmitted: (_) => _addSynonym(vm),
                        decoration: InputDecoration(
                          labelText: 'Nhập từ đồng nghĩa rồi nhấn Enter',
                          border: const OutlineInputBorder(),
                          suffixIcon: IconButton(
                            tooltip: 'Thêm từ đồng nghĩa',
                            icon: const Icon(Icons.add),
                            onPressed: () => _addSynonym(vm),
                          ),
                        ),
                      ),
                      const SectionTitle('Câu ví dụ'),
                      if (sense.exampleEn.isNotEmpty)
                        Text(
                          'Gợi ý: ${sense.exampleEn}',
                          style: Theme.of(context).textTheme.bodySmall,
                        ),
                      const SizedBox(height: 8),
                      TextField(
                        controller: _example,
                        enabled: !state.submitting,
                        maxLines: 3,
                        maxLength: 300,
                        onChanged: vm.setExample,
                        decoration: InputDecoration(
                          labelText: 'Đặt câu có chứa "${sense.lemma}"',
                          border: const OutlineInputBorder(),
                        ),
                      ),
                      if (state.failure != null)
                        Padding(
                          padding: const EdgeInsets.only(top: 8),
                          child: Text(
                            state.failure!.message,
                            style: TextStyle(
                              color: Theme.of(context).colorScheme.error,
                            ),
                          ),
                        ),
                    ],
                  ),
                ),
                SafeArea(
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(20, 8, 20, 12),
                    child: Row(
                      children: [
                        OutlinedButton(
                          onPressed: state.index == 0 || state.submitting
                              ? null
                              : () => vm.goTo(state.index - 1),
                          child: const Text('Trước'),
                        ),
                        const Spacer(),
                        if (last)
                          FilledButton(
                            onPressed: state.submitting
                                ? null
                                : () => _submit(vm, state),
                            child: Text(
                              state.submitting ? 'Đang nộp...' : 'Nộp bài',
                            ),
                          )
                        else
                          FilledButton(
                            onPressed: () => vm.goTo(state.index + 1),
                            child: const Text('Tiếp'),
                          ),
                      ],
                    ),
                  ),
                ),
              ],
            );
          },
        ),
      ),
    );
  }
}
