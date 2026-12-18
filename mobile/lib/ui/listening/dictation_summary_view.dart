import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../data/services/segment_audio_player.dart';
import '../../domain/models/listening.dart';
import '../core/status_colors.dart';
import 'listening_texts.dart';


class DictationSummaryView extends StatelessWidget {
  const DictationSummaryView({
    super.key,
    required this.data,
    required this.audio,
    required this.busy,
    required this.onRestart,
    required this.onPlayFull,
  });

  final SummaryData data;
  final PlayerSnapshot audio;
  final bool busy;
  final Future<void> Function() onRestart;
  final Future<void> Function() onPlayFull;

  @override
  Widget build(BuildContext context) {
    final summary = data.summary;
    final percent = (summary.overallAccuracy * 100).round();
    final tone = percent >= 85 ? const Color(0xFF16A34A) : (percent >= 60 ? const Color(0xFFF59E0B) : const Color(0xFFEF4444));
    final textTheme = Theme.of(context).textTheme;
    final totalErrors =
        (summary.opCounts['spelling'] ?? 0) + (summary.opCounts['homophone'] ?? 0) + (summary.opCounts['substitution'] ?? 0) + (summary.opCounts['missing'] ?? 0);
    final acoustic = summary.acoustic.where((stat) => stat.exposures >= 5).toList();

    return ListView(
      key: const Key('dictation-summary'),
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 32),
      children: [
        Text(data.lessonTitle, style: textTheme.titleMedium),
        const SizedBox(height: 16),
        Row(
          children: [
            SizedBox(
              width: 120,
              height: 120,
              child: Stack(
                alignment: Alignment.center,
                children: [
                  SizedBox.expand(
                    child: CircularProgressIndicator(
                      value: summary.overallAccuracy.clamp(0, 1).toDouble(),
                      strokeWidth: 10,
                      color: tone,
                      backgroundColor: Theme.of(context).dividerColor,
                    ),
                  ),
                  Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text('$percent%', key: const Key('summary-accuracy'), style: TextStyle(fontSize: 28, fontWeight: FontWeight.w700, color: tone)),
                      Text('chính xác', style: textTheme.bodySmall),
                    ],
                  ),
                ],
              ),
            ),
            const SizedBox(width: 20),
            Expanded(
              child: Wrap(
                runSpacing: 10,
                spacing: 18,
                children: [
                  _Stat('Đúng ngay lần đầu', '${summary.perfectFirstTry}/${summary.segmentCount}'),
                  _Stat('Đúng sau khi sửa', '${summary.perfectAfterRetry}'),
                  _Stat('Xem đáp án', '${summary.revealedCount}'),
                  _Stat('Lần nghe lại', '${summary.totalReplays}'),
                  _Stat('Thời gian', formatTotalTime(summary.totalTimeMs)),
                  _Stat('Từ đúng', '${summary.correctWords}/${summary.totalWords}'),
                ],
              ),
            ),
          ],
        ),
        const SizedBox(height: 16),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            FilledButton.icon(
              key: const Key('summary-restart'),
              onPressed: busy ? null : onRestart,
              icon: const Icon(Icons.refresh),
              label: const Text('Làm lại bài này'),
            ),
            OutlinedButton(onPressed: () => context.go('/?tab=1'), child: const Text('Bài khác')),
            OutlinedButton.icon(
              onPressed: onPlayFull,
              icon: Icon(audio.playing ? Icons.graphic_eq : Icons.volume_up_outlined),
              label: const Text('Nghe cả bài'),
            ),
          ],
        ),
        const SizedBox(height: 20),
        Text('Vì sao bạn nghe sót?', style: textTheme.titleMedium),
        const SizedBox(height: 4),
        Text('Tỉ lệ sót của bạn theo từng đặc điểm âm thanh của từ trong bài này.', style: textTheme.bodySmall),
        const SizedBox(height: 8),
        if (acoustic.isEmpty)
          const Text('Chưa đủ dữ liệu để phân tích đặc điểm âm thanh (cần ít nhất 5 từ mỗi nhóm).')
        else
          for (final stat in acoustic)
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Expanded(child: Text(acousticLabel(stat.tag), style: const TextStyle(fontWeight: FontWeight.w600))),
                      Text('${stat.misses}/${stat.exposures} · ${(stat.missRate * 100).round()}%', style: textTheme.bodySmall),
                    ],
                  ),
                  const SizedBox(height: 4),
                  LinearProgressIndicator(
                    value: stat.missRate.clamp(0, 1).toDouble(),
                    minHeight: 8,
                    borderRadius: BorderRadius.circular(4),
                    color: const Color(0xFFF59E0B),
                  ),
                  const SizedBox(height: 2),
                  Text(acousticHint(stat.tag), style: textTheme.bodySmall),
                ],
              ),
            ),
        if (totalErrors > 0) ...[
          const SizedBox(height: 12),
          Text('Các loại lỗi', style: textTheme.titleMedium),
          const SizedBox(height: 4),
          if ((summary.opCounts['missing'] ?? 0) > 0) Text('• Sót từ: ${summary.opCounts['missing']} lần'),
          if ((summary.opCounts['substitution'] ?? 0) > 0) Text('• Nghe nhầm thành từ khác: ${summary.opCounts['substitution']} lần'),
          if ((summary.opCounts['spelling'] ?? 0) > 0) Text('• Nghe đúng nhưng sai chính tả: ${summary.opCounts['spelling']} lần'),
          if ((summary.opCounts['homophone'] ?? 0) > 0) Text('• Nhầm từ đồng âm: ${summary.opCounts['homophone']} lần'),
          for (final tag in summary.errorTags) Text('• ${tagSummary(tag.key, tag.count)}'),
        ],
        if (summary.topMistakes.isNotEmpty) ...[
          const SizedBox(height: 16),
          Text('Những từ bạn hay sót', style: textTheme.titleMedium),
          const SizedBox(height: 6),
          Wrap(
            spacing: 6,
            runSpacing: 6,
            children: [
              for (final item in summary.topMistakes)
                Chip(
                  visualDensity: VisualDensity.compact,
                  label: Text(item.count > 1 ? '${item.key} ×${item.count}' : item.key),
                ),
            ],
          ),
        ],
        const SizedBox(height: 16),
        Text('Toàn bộ bài', style: textTheme.titleMedium),
        for (final segment in summary.segments) _TranscriptTile(segment: segment),
      ],
    );
  }
}

class _Stat extends StatelessWidget {
  const _Stat(this.label, this.value);

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) => SizedBox(
    width: 100,
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label, style: Theme.of(context).textTheme.bodySmall),
        Text(value, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
      ],
    ),
  );
}

class _TranscriptTile extends StatelessWidget {
  const _TranscriptTile({required this.segment});

  final SegmentSummary segment;

  @override
  Widget build(BuildContext context) {
    final units = segment.text.trim().split(RegExp(r'\s+'));
    final percent = (segment.accuracy * 100).round();
    return ExpansionTile(
      tilePadding: EdgeInsets.zero,
      childrenPadding: const EdgeInsets.only(bottom: 10),
      dense: true,
      title: Text.rich(
        TextSpan(
          children: [
            TextSpan(
              text: '$percent%  ',
              style: TextStyle(fontWeight: FontWeight.w700, color: segment.accuracy >= 1 ? StatusColors.of(context).ok : StatusColors.of(context).bad),
            ),
            for (var i = 0; i < units.length; i++)
              TextSpan(
                text: '${units[i]} ',
                style: i < segment.unitStatus.length && segment.unitStatus[i] != UnitStatus.ok
                    ? TextStyle(
                        fontWeight: FontWeight.w700,
                        color: segment.unitStatus[i] == UnitStatus.near ? StatusColors.of(context).near : StatusColors.of(context).bad,
                      )
                    : null,
              ),
          ],
        ),
      ),
      expandedAlignment: Alignment.centerLeft,
      children: [
        Wrap(
          spacing: 6,
          runSpacing: 6,
          children: [
            for (final entry in segment.diff)
              Text(
                switch (entry.op) {
                  DiffOp.match => entry.expected ?? '',
                  DiffOp.missing => '[${entry.expected}]',
                  DiffOp.extra => '~${entry.typed}~',
                  _ => '${entry.typed}→${entry.expected}',
                },
                style: TextStyle(
                  color: switch (entry.op) {
                    DiffOp.match => StatusColors.of(context).ok,
                    DiffOp.spelling => StatusColors.of(context).near,
                    DiffOp.extra => StatusColors.of(context).muted,
                    _ => StatusColors.of(context).bad,
                  },
                ),
              ),
          ],
        ),
        const SizedBox(height: 4),
        Text(
          '${segment.attempts} lần nộp${segment.revealed ? ' · đã xem đáp án' : ''}',
          style: Theme.of(context).textTheme.bodySmall,
        ),
      ],
    );
  }
}
