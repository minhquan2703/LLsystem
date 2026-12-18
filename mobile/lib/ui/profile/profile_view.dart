import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../domain/models/profile.dart';
import '../core/widgets.dart';
import 'profile_view_model.dart';

const _criterionLabels = {
  'fluency': 'Trôi chảy',
  'lexical': 'Từ vựng',
  'grammar': 'Ngữ pháp',
  'pronunciation': 'Phát âm',
};

/// Tab "Hồ sơ": điểm yếu và gợi ý luyện tập tiếp theo.
class ProfileView extends ConsumerWidget {
  const ProfileView({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final state = ref.watch(profileViewModelProvider);
    final vm = ref.read(profileViewModelProvider.notifier);
    return LoadableBody<ProfileData>(
      state: state,
      onRetry: vm.load,
      builder: (data) {
        final p = data.profile;
        final r = data.recommendations;
        return RefreshIndicator(
          onRefresh: vm.load,
          child: ListView(
            padding: const EdgeInsets.all(20),
            children: [
              Text(
                'Gợi ý luyện tập tiếp theo',
                style: Theme.of(context).textTheme.titleMedium,
              ),
              const SizedBox(height: 8),
              if (p.isEmpty && r.dueCount == 0)
                const Text(
                  'Hãy hoàn thành vài lượt luyện nói hoặc phiên từ vựng để hệ thống đưa ra gợi ý.',
                )
              else ...[
                if (r.speakingCriterion != null)
                  Text(
                    '• Luyện nói: yếu nhất là ${_criterionLabels[r.speakingCriterion] ?? r.speakingCriterion}, nên luyện Part ${r.suggestedPart}.',
                  ),
                if (r.vocabTopic != null)
                  Text('• Từ vựng: chủ đề yếu nhất là ${r.vocabTopic}.'),
                if (r.dueCount > 0)
                  Text('• Có ${r.dueCount} nghĩa đến hạn ôn.'),
              ],
              const SectionTitle('Kỹ năng nói theo tiêu chí'),
              if (p.speaking.isEmpty)
                const Text('Chưa có dữ liệu')
              else
                for (final e in p.speaking)
                  _Bar(entry: e, label: _criterionLabels[e.key] ?? e.key),
              const SectionTitle('Từ vựng theo chủ đề'),
              if (p.vocabTopics.isEmpty)
                const Text('Chưa có dữ liệu')
              else
                for (final e in p.vocabTopics.take(8))
                  _Bar(entry: e, label: e.key),
            ],
          ),
        );
      },
    );
  }
}

class _Bar extends StatelessWidget {
  const _Bar({required this.entry, required this.label});

  final WeaknessEntry entry;
  final String label;

  @override
  Widget build(BuildContext context) {
    final pct = (entry.score * 100).round();
    final color = entry.score < 0.5
        ? Colors.red
        : (entry.score < 0.7 ? Colors.orange : Colors.green);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(child: Text(label)),
              Text(
                '$pct% · ${entry.observations} lần${entry.reliable ? '' : ' · ít dữ liệu'}',
                style: Theme.of(context).textTheme.bodySmall,
              ),
            ],
          ),
          const SizedBox(height: 4),
          LinearProgressIndicator(value: entry.score.clamp(0, 1), color: color),
        ],
      ),
    );
  }
}
