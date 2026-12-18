import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../domain/models/listening.dart';
import '../core/loadable.dart';
import '../core/widgets.dart';
import 'dictation_gaps.dart';
import 'dictation_summary_view.dart';
import '../core/status_colors.dart';
import 'listening_texts.dart';
import 'listening_view_models.dart';


class DictationView extends ConsumerStatefulWidget {
  const DictationView({super.key, required this.lessonId});

  final int lessonId;

  @override
  ConsumerState<DictationView> createState() => _DictationViewState();
}

class _DictationViewState extends ConsumerState<DictationView> {
  final TextEditingController _controller = TextEditingController();
  final FocusNode _focus = FocusNode();

  @override
  void dispose() {
    _controller.dispose();
    _focus.dispose();
    super.dispose();
  }

  void _syncController(String typed) {
    if (_controller.text == typed) return;
    _controller.value = TextEditingValue(text: typed, selection: TextSelection.collapsed(offset: typed.length));
  }

  @override
  Widget build(BuildContext context) {
    final provider = dictationViewModelProvider(widget.lessonId);
    final state = ref.watch(provider);
    final vm = ref.read(provider.notifier);

    ref.listen(provider, (previous, next) {
      if (next.messageSeq != previous?.messageSeq && next.message != null) {
        showSnack(context, next.message!);
        vm.clearMessage();
      }
      final nextPanel = next.panel;
      final previousPanel = previous?.panel;
      final retryJustAppeared =
          nextPanel is MarksPanel &&
          (previousPanel is! MarksPanel || previousPanel.attemptNo != nextPanel.attemptNo) &&
          previous?.idx == next.idx;
      if (retryJustAppeared) {
        _focus.requestFocus();
      }
      if (previous?.idx != next.idx && (next.current?.finished ?? true) == false) {
        _syncController(next.typed);
        _focus.requestFocus();
      } else if (previous?.session.data == null && next.session.data != null) {
        _syncController(next.typed);
      } else if (next.typed.isEmpty && _controller.text.isNotEmpty && previous?.idx != next.idx) {
        _syncController('');
      }
    });

    final session = state.session.data;
    final title = session?.lessonTitle ?? 'Nghe chép';

    return Scaffold(
      appBar: AppBar(
        title: Text(title, maxLines: 1, overflow: TextOverflow.ellipsis),
        actions: [
          if (session != null && state.summary == null)
            PopupMenuButton<DictationMode>(
              tooltip: 'Cách xem đáp án',
              icon: const Icon(Icons.tune),
              initialValue: session.mode,
              onSelected: vm.changeMode,
              itemBuilder: (_) => const [
                PopupMenuItem(value: DictationMode.revise, child: Text('Sửa trước rồi xem đáp án')),
                PopupMenuItem(value: DictationMode.immediate, child: Text('Xem đáp án ngay')),
              ],
            ),
        ],
      ),
      body: SafeArea(
        child: switch ((state.session, state.summary)) {
          (_, final SummaryData summary) => DictationSummaryView(
            data: summary,
            audio: state.audio,
            busy: state.busy,
            onRestart: vm.restartLesson,
            onPlayFull: vm.playFullAudio,
          ),
          (final Loadable<SessionState> loadable, _) when loadable.data == null =>
            loadable.failure != null
                ? ErrorView(message: loadable.failure!.message, onRetry: vm.bootstrap)
                : const LoadingView(),
          _ => _Practice(state: state, vm: vm, controller: _controller, focus: _focus),
        },
      ),
    );
  }
}

class _Practice extends StatelessWidget {
  const _Practice({required this.state, required this.vm, required this.controller, required this.focus});

  final DictationState state;
  final DictationViewModel vm;
  final TextEditingController controller;
  final FocusNode focus;

  @override
  Widget build(BuildContext context) {
    final session = state.session.data!;
    final current = state.current;
    if (current == null) return const ErrorView(message: 'Bài này chưa có câu nào');
    final panel = state.panel;
    final finished = current.finished && panel is FinalPanel;
    final speaker = current.speaker != null && current.speaker!.toLowerCase() != 'both' ? current.speaker : null;
    final typedWords = state.typed.trim().isEmpty ? 0 : state.typed.trim().split(RegExp(r'\s+')).length;
    final isGap = state.isGap;

    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
      children: [
        Center(
          child: SegmentedButton<Difficulty>(
            key: const Key('dictation-difficulty'),
            showSelectedIcon: false,
            segments: const [
              ButtonSegment(value: Difficulty.gap, label: Text('Điền từ')),
              ButtonSegment(value: Difficulty.full, label: Text('Chép cả câu')),
            ],
            selected: {session.difficulty},
            onSelectionChanged: state.busy ? null : (selection) => vm.changeDifficulty(selection.first),
          ),
        ),
        const SizedBox(height: 12),
        _Rail(session: session, currentIdx: state.idx, onTap: vm.goTo),
        const SizedBox(height: 6),
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text('Câu ${state.idx + 1}/${session.segments.length}', style: Theme.of(context).textTheme.bodySmall),
            Text('Đã xong ${session.finishedCount}', style: Theme.of(context).textTheme.bodySmall),
          ],
        ),
        const SizedBox(height: 12),
        _Player(state: state, vm: vm, durationMs: current.durationMs),
        const SizedBox(height: 12),
        Row(
          children: [
            if (speaker != null)
              Padding(
                padding: const EdgeInsets.only(right: 8),
                child: Chip(visualDensity: VisualDensity.compact, label: Text(speaker)),
              ),
            Text(
              isGap ? '${current.blankCount} chỗ trống' : 'Khoảng ${current.wordCount} từ',
              style: Theme.of(context).textTheme.bodySmall,
            ),
          ],
        ),
        if (!isGap && !finished && current.names.isNotEmpty)
          Padding(
            padding: const EdgeInsets.only(top: 4),
            child: Text('Tên cho sẵn: ${current.names.join(', ')}', style: Theme.of(context).textTheme.bodySmall),
          ),
        const SizedBox(height: 8),
        if (!finished) ...[
          if (!isGap && state.hints[state.idx] != null)
            Container(
              width: double.infinity,
              margin: const EdgeInsets.only(bottom: 8),
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: StatusColors.of(context).near.withValues(alpha: 0.12),
                borderRadius: BorderRadius.circular(8),
              ),
              child: Text(state.hints[state.idx]!, style: const TextStyle(fontFamily: 'monospace', fontSize: 15)),
            ),
          if (isGap)
            GapSentence(
              key: ValueKey('${session.sessionId}-${state.idx}'),
              parts: current.parts,
              values: state.answers,
              marks: panel is MarksPanel ? panel.marks : null,
              hint: state.hints[state.idx],
              onChanged: vm.setAnswer,
              onSubmit: vm.submit,
            )
          else ...[
            CallbackShortcuts(
              bindings: {const SingleActivator(LogicalKeyboardKey.enter): vm.submit},
              child: TextField(
                key: const Key('dictation-input'),
                controller: controller,
                focusNode: focus,
                minLines: 3,
                maxLines: 6,
                maxLength: 2000,
                autocorrect: false,
                enableSuggestions: false,
                textCapitalization: TextCapitalization.none,
                keyboardType: TextInputType.multiline,
                textInputAction: TextInputAction.done,
                onChanged: vm.setTyped,
                onSubmitted: (_) => vm.submit(),
                buildCounter: (_, {required currentLength, required isFocused, maxLength}) => null,
                style: const TextStyle(fontSize: 17),
                decoration: const InputDecoration(border: OutlineInputBorder(), hintText: 'Gõ những gì bạn nghe được...'),
              ),
            ),
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text('Đã gõ $typedWords từ', style: Theme.of(context).textTheme.bodySmall),
                  if (panel is MarksPanel) Text('Lần ${panel.attemptNo + 1}', style: Theme.of(context).textTheme.bodySmall),
                ],
              ),
            ),
          ],
          if (panel is MarksPanel) _MarksBlock(panel: panel, showWords: !isGap),
          const SizedBox(height: 12),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              FilledButton(
                key: const Key('dictation-submit'),
                onPressed: state.busy || !state.canSubmit ? null : vm.submit,
                child: state.busy
                    ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
                    : Text(panel is MarksPanel ? 'Nộp lại' : 'Nộp'),
              ),
              OutlinedButton.icon(
                key: const Key('dictation-hint'),
                onPressed: state.busy ? null : vm.hint,
                icon: const Icon(Icons.lightbulb_outline),
                label: const Text('Gợi ý'),
              ),
              TextButton.icon(
                key: const Key('dictation-reveal'),
                onPressed: state.busy ? null : vm.reveal,
                icon: const Icon(Icons.visibility_outlined),
                label: const Text('Xem đáp án'),
              ),
            ],
          ),
        ],
        if (finished) _FinalBlock(panel: panel, current: current, state: state, vm: vm),
      ],
    );
  }
}

class _Rail extends StatelessWidget {
  const _Rail({required this.session, required this.currentIdx, required this.onTap});

  final SessionState session;
  final int currentIdx;
  final void Function(int) onTap;

  Color _color(SegmentView segment, BuildContext context) {
    if (!segment.finished) {
      final scheme = Theme.of(context).colorScheme;
      return segment.pending != null ? scheme.primary.withValues(alpha: 0.45) : scheme.outlineVariant;
    }
    if (segment.firstTryPerfect) return const Color(0xFF16A34A);
    if ((segment.accuracy ?? 0) >= 1) return const Color(0xFF65A30D);
    if (segment.revealed) return const Color(0xFFEF4444);
    return const Color(0xFFF59E0B);
  }

  @override
  Widget build(BuildContext context) {
    return Wrap(
      spacing: 3,
      runSpacing: 4,
      children: [
        for (final segment in session.segments)
          Semantics(
            button: true,
            label: 'Câu ${segment.idx + 1}',
            child: InkWell(
              onTap: () => onTap(segment.idx),
              child: Container(
                width: 11,
                height: 14,
                decoration: BoxDecoration(
                  color: _color(segment, context),
                  borderRadius: BorderRadius.circular(3),
                  border: segment.idx == currentIdx
                      ? Border.all(color: Theme.of(context).colorScheme.primary, width: 2)
                      : null,
                ),
              ),
            ),
          ),
      ],
    );
  }
}

class _Player extends StatelessWidget {
  const _Player({required this.state, required this.vm, required this.durationMs});

  final DictationState state;
  final DictationViewModel vm;
  final int durationMs;

  @override
  Widget build(BuildContext context) {
    final audio = state.audio;
    final duration = audio.duration == Duration.zero ? Duration(milliseconds: durationMs) : audio.duration;
    final maxSeconds = duration.inMilliseconds / 1000;
    final position = (audio.position.inMilliseconds / 1000).clamp(0, maxSeconds <= 0 ? 1 : maxSeconds).toDouble();
    final scheme = Theme.of(context).colorScheme;
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: scheme.surfaceContainerHighest.withValues(alpha: 0.5),
        borderRadius: BorderRadius.circular(14),
      ),
      child: Column(
        children: [
          Row(
            children: [
              IconButton.filled(
                key: const Key('dictation-play'),
                iconSize: 32,
                onPressed: state.audioFailed ? null : vm.togglePlay,
                icon: state.audioLoading
                    ? const SizedBox(width: 24, height: 24, child: CircularProgressIndicator(strokeWidth: 3))
                    : Icon(audio.playing ? Icons.pause : Icons.play_arrow),
              ),
              Expanded(
                child: Column(
                  children: [
                    Slider(
                      value: position,
                      max: maxSeconds <= 0 ? 1 : maxSeconds,
                      onChanged: (value) => vm.seekTo(Duration(milliseconds: (value * 1000).round())),
                    ),
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 16),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Text('${formatClock(audio.position)} / ${formatClock(duration)}', style: Theme.of(context).textTheme.bodySmall),
                          Text(
                            state.plays > 1 ? 'Đã nghe lại ${state.plays - 1} lần' : 'Chưa nghe lại',
                            style: Theme.of(context).textTheme.bodySmall,
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          Row(
            children: [
              TextButton(key: const Key('dictation-back'), onPressed: () => vm.skip(const Duration(seconds: -2)), child: const Text('−2s')),
              IconButton(
                key: const Key('dictation-replay'),
                tooltip: 'Nghe lại từ đầu',
                onPressed: vm.replay,
                icon: const Icon(Icons.replay),
              ),
              const Spacer(),
              for (final rate in kPlaybackRates)
                Padding(
                  padding: const EdgeInsets.only(left: 6),
                  child: ChoiceChip(
                    key: Key('dictation-rate-$rate'),
                    label: Text('$rate×'),
                    selected: state.rate == rate,
                    visualDensity: VisualDensity.compact,
                    onSelected: (_) => vm.setRate(rate),
                  ),
                ),
            ],
          ),
          if (state.audioFailed)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Row(
                children: [
                  Expanded(child: Text('Không tải được audio của câu này.', style: TextStyle(color: scheme.error))),
                  TextButton(onPressed: vm.retryAudio, child: const Text('Thử lại')),
                ],
              ),
            ),
        ],
      ),
    );
  }
}

class _Chip extends StatelessWidget {
  const _Chip({required this.text, required this.color, this.strike = false, this.dashed = false, this.underline = false});

  final String text;
  final Color color;
  final bool strike;
  final bool dashed;
  final bool underline;

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
    decoration: BoxDecoration(
      color: dashed ? null : color.withValues(alpha: 0.14),
      borderRadius: BorderRadius.circular(6),
      border: dashed ? Border.all(color: color, width: 1.5) : null,
    ),
    child: Text(
      text,
      style: TextStyle(
        fontSize: 16,
        color: color,
        decoration: strike ? TextDecoration.lineThrough : (underline ? TextDecoration.underline : null),
        decorationStyle: underline ? TextDecorationStyle.wavy : null,
        decorationColor: color,
      ),
    ),
  );
}

class _MarksBlock extends StatelessWidget {
  const _MarksBlock({required this.panel, required this.showWords});

  final MarksPanel panel;
  final bool showWords;

  @override
  Widget build(BuildContext context) => Container(
    width: double.infinity,
    margin: const EdgeInsets.only(top: 12),
    padding: const EdgeInsets.all(12),
    decoration: BoxDecoration(
      border: Border.all(color: Theme.of(context).dividerColor),
      borderRadius: BorderRadius.circular(12),
    ),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Text('Chưa đúng, nghe lại', style: TextStyle(fontWeight: FontWeight.w600)),
        const SizedBox(height: 8),
        if (showWords) Wrap(
          key: const Key('dictation-marks'),
          spacing: 6,
          runSpacing: 6,
          children: [
            for (final mark in panel.marks)
              switch (mark.kind) {
                MarkKind.ok => _Chip(text: mark.text ?? '', color: StatusColors.of(context).ok),
                MarkKind.near => _Chip(text: mark.text ?? '', color: StatusColors.of(context).near, underline: true),
                MarkKind.wrong => _Chip(text: mark.text ?? '', color: StatusColors.of(context).bad, strike: true),
                MarkKind.extra => _Chip(text: mark.text ?? '', color: StatusColors.of(context).muted, strike: true),
                MarkKind.gap => _Chip(text: '▢', color: StatusColors.of(context).bad, dashed: true),
              },
          ],
        ),
      ],
    ),
  );
}

class _FinalBlock extends StatelessWidget {
  const _FinalBlock({required this.panel, required this.current, required this.state, required this.vm});

  final FinalPanel panel;
  final SegmentView current;
  final DictationState state;
  final DictationViewModel vm;

  @override
  Widget build(BuildContext context) {
    final percent = (panel.accuracy * 100).round();
    final tone = panel.isPerfect ? StatusColors.of(context).ok : (panel.accuracy >= 0.7 ? StatusColors.of(context).near : StatusColors.of(context).bad);
    final verdict = panel.isPerfect
        ? (current.firstTryPerfect ? 'Chính xác ngay lần đầu!' : 'Đúng rồi, bạn đã sửa được!')
        : panel.revealed
        ? 'Đã xem đáp án'
        : panel.accuracy >= 0.7
        ? 'Gần đúng'
        : 'Nghe lại câu này vài lần nữa';
    final units = panel.expectedText.trim().split(RegExp(r'\s+'));
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        border: Border.all(color: Theme.of(context).dividerColor),
        borderRadius: BorderRadius.circular(14),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.baseline,
            textBaseline: TextBaseline.alphabetic,
            children: [
              Text('$percent%', key: const Key('dictation-score'), style: TextStyle(fontSize: 32, fontWeight: FontWeight.w700, color: tone)),
              const SizedBox(width: 12),
              Expanded(child: Text(verdict, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15))),
            ],
          ),
          const SizedBox(height: 10),
          Wrap(
            key: const Key('dictation-diff'),
            spacing: 6,
            runSpacing: 6,
            children: [for (final entry in panel.diff) _DiffToken(entry: entry)],
          ),
          const SizedBox(height: 14),
          Text('ĐÁP ÁN', style: Theme.of(context).textTheme.labelSmall),
          const SizedBox(height: 2),
          Text.rich(
            TextSpan(
              children: [
                for (var i = 0; i < units.length; i++)
                  TextSpan(
                    text: '${units[i]} ',
                    style: i < panel.unitStatus.length && panel.unitStatus[i] != UnitStatus.ok
                        ? TextStyle(
                            fontWeight: FontWeight.w700,
                            color: panel.unitStatus[i] == UnitStatus.near ? StatusColors.of(context).near : StatusColors.of(context).bad,
                            backgroundColor: (panel.unitStatus[i] == UnitStatus.near ? StatusColors.of(context).near : StatusColors.of(context).bad).withValues(alpha: 0.14),
                          )
                        : null,
                  ),
              ],
            ),
            style: const TextStyle(fontSize: 16, height: 1.7),
          ),
          const SizedBox(height: 14),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              FilledButton(
                key: const Key('dictation-next'),
                onPressed: vm.advance,
                child: Text(vm.hasNext ? 'Câu tiếp' : 'Xem kết quả'),
              ),
              OutlinedButton.icon(onPressed: vm.replay, icon: const Icon(Icons.replay), label: const Text('Nghe lại')),
              Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Switch(value: state.autoAdvance, onChanged: vm.setAutoAdvance),
                  const Text('Tự chuyển câu khi đúng'),
                ],
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _DiffToken extends StatelessWidget {
  const _DiffToken({required this.entry});

  final DiffEntry entry;

  @override
  Widget build(BuildContext context) {
    final reasons = [for (final tag in entry.tags) tagShort(tag)].join(' · ');
    final acoustic = [for (final tag in entry.acoustic) acousticReason(tag)].join(' · ');
    final tooltip = [opMeaning(entry.op), reasons, if (entry.op != DiffOp.match) acoustic].where((part) => part.isNotEmpty).join('\n');
    final child = switch (entry.op) {
      DiffOp.match => _Chip(text: entry.expected ?? '', color: StatusColors.of(context).ok),
      DiffOp.missing => _Chip(text: entry.expected ?? '', color: StatusColors.of(context).bad, dashed: true),
      DiffOp.extra => _Chip(text: entry.typed ?? '', color: StatusColors.of(context).muted, strike: true),
      _ => Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          _Chip(text: entry.typed ?? '', color: StatusColors.of(context).muted, strike: true),
          const SizedBox(width: 3),
          _Chip(text: entry.expected ?? '', color: entry.op == DiffOp.spelling ? StatusColors.of(context).near : StatusColors.of(context).bad),
        ],
      ),
    };
    return tooltip.isEmpty ? child : Tooltip(message: tooltip, child: child);
  }
}
