import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../domain/models/listening.dart';
import '../core/widgets.dart';
import 'listening_texts.dart';
import 'listening_view_models.dart';

class ListeningHomeView extends ConsumerWidget {
  const ListeningHomeView({super.key});

  Future<void> _open(BuildContext context, WidgetRef ref, LessonItem lesson) async {
    await context.push('/listening/${lesson.id}');
    ref.read(listeningHomeViewModelProvider.notifier).load();
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final state = ref.watch(listeningHomeViewModelProvider);
    final vm = ref.read(listeningHomeViewModelProvider.notifier);
    return LoadableBody<ListeningHomeData>(
      state: state.data,
      onRetry: vm.load,
      builder: (data) {
        final lessons = state.visibleLessons;
        final resumable = state.resumable;
        return RefreshIndicator(
          onRefresh: vm.load,
          child: ListView(
            padding: const EdgeInsets.all(20),
            children: [
              if (resumable != null) ...[
                const SizedBox(height: 16),
                _ResumeCard(lesson: resumable, onTap: () => _open(context, ref, resumable)),
              ],
              if (data.profile != null) _ProfileCard(profile: data.profile!),
              const SizedBox(height: 16),
              SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: Row(
                  children: [
                    Padding(
                      padding: const EdgeInsets.only(right: 8),
                      child: ChoiceChip(
                        label: const Text('Tất cả'),
                        selected: state.section == null,
                        onSelected: (_) => vm.selectSection(null),
                      ),
                    ),
                    for (final section in const [1, 2, 3, 4])
                      Padding(
                        padding: const EdgeInsets.only(right: 8),
                        child: ChoiceChip(
                          label: Text('Section $section'),
                          selected: state.section == section,
                          onSelected: (_) => vm.selectSection(section),
                        ),
                      ),
                  ],
                ),
              ),
              const SizedBox(height: 12),
              TextField(
                decoration: const InputDecoration(
                  prefixIcon: Icon(Icons.search),
                  hintText: 'Tìm bài...',
                  border: OutlineInputBorder(),
                  isDense: true,
                ),
                maxLength: 80,
                buildCounter: (_, {required currentLength, required isFocused, maxLength}) => null,
                onChanged: vm.setQuery,
              ),
              const SizedBox(height: 8),
              if (data.lessons.isEmpty)
                const Padding(padding: EdgeInsets.all(32), child: Center(child: Text('Chưa có bài nghe chép nào')))
              else if (lessons.isEmpty)
                const Padding(padding: EdgeInsets.all(32), child: Center(child: Text('Không có bài phù hợp')))
              else
                for (final lesson in lessons) _LessonTile(lesson: lesson, onTap: () => _open(context, ref, lesson)),
            ],
          ),
        );
      },
    );
  }
}

class _ResumeCard extends StatelessWidget {
  const _ResumeCard({required this.lesson, required this.onTap});

  final LessonItem lesson;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Material(
      color: scheme.primaryContainer,
      borderRadius: BorderRadius.circular(12),
      child: InkWell(
        borderRadius: BorderRadius.circular(12),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Tiếp tục bài đang làm', style: TextStyle(fontWeight: FontWeight.w600, color: scheme.onPrimaryContainer)),
                    const SizedBox(height: 2),
                    Text(
                      lesson.title,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(color: scheme.onPrimaryContainer),
                    ),
                  ],
                ),
              ),
              Text('${lesson.progress.finished}/${lesson.segmentCount} câu →', style: TextStyle(color: scheme.onPrimaryContainer)),
            ],
          ),
        ),
      ),
    );
  }
}

class _ProfileCard extends StatelessWidget {
  const _ProfileCard({required this.profile});

  final ListeningProfile profile;

  @override
  Widget build(BuildContext context) {
    final insights = profile.insights.take(3).toList();
    return Padding(
      padding: const EdgeInsets.only(top: 16),
      child: DecoratedBox(
        decoration: BoxDecoration(
          border: Border.all(color: Theme.of(context).dividerColor),
          borderRadius: BorderRadius.circular(12),
        ),
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Hồ sơ nghe của bạn', style: Theme.of(context).textTheme.titleMedium),
              const SizedBox(height: 4),
              Text(
                '${profile.sessionsCompleted} bài đã xong · ${profile.wordsHeard} từ đã nghe · đúng ${(profile.overallAccuracy * 100).round()}%',
                style: Theme.of(context).textTheme.bodySmall,
              ),
              const SizedBox(height: 8),
              if (insights.isEmpty)
                const Text('Chưa đủ dữ liệu để chỉ ra điểm yếu. Làm thêm vài bài nữa nhé.')
              else
                for (final insight in insights)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 4),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [const Text('• '), Expanded(child: Text(insightText(insight)))],
                    ),
                  ),
              if (profile.topMistakes.isNotEmpty) ...[
                const SizedBox(height: 8),
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: [
                    for (final item in profile.topMistakes.take(8))
                      Chip(
                        visualDensity: VisualDensity.compact,
                        label: Text(item.count > 1 ? '${item.key} ×${item.count}' : item.key),
                      ),
                  ],
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

class _LessonTile extends StatelessWidget {
  const _LessonTile({required this.lesson, required this.onTap});

  final LessonItem lesson;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final progress = lesson.progress;
    final badge = progress.completed && progress.lastAccuracy != null
        ? 'Xong · ${(progress.lastAccuracy! * 100).round()}%'
        : progress.inProgress
        ? '${progress.finished}/${lesson.segmentCount} câu'
        : null;
    return ListTile(
      contentPadding: EdgeInsets.zero,
      onTap: onTap,
      title: Text(lesson.title, maxLines: 2, overflow: TextOverflow.ellipsis),
      subtitle: Text(
        'Section ${lesson.section} · ${lesson.segmentCount} câu · ${lesson.wordCount} từ · ${formatMinutes(lesson.durationMs)}',
      ),
      trailing: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        crossAxisAlignment: CrossAxisAlignment.end,
        children: [
          if (badge != null) Text(badge, style: Theme.of(context).textTheme.labelMedium),
          Text(
            progress.inProgress
                ? 'Làm tiếp'
                : progress.completed
                ? 'Làm lại'
                : 'Bắt đầu',
            style: TextStyle(color: Theme.of(context).colorScheme.primary, fontWeight: FontWeight.w600),
          ),
        ],
      ),
    );
  }
}
