import 'package:material_ui/material_ui.dart';

import '../../domain/models/listening.dart';
import '../core/status_colors.dart';

final _edgePunctuation = RegExp(r'^[^A-Za-z0-9À-ÿ]+|[^A-Za-z0-9À-ÿ·]+$');

String? hintForUnit(String? hint, int unit) {
  final words = hint?.split(' ');
  if (words == null || unit < 0 || unit >= words.length) return null;
  return words[unit].replaceAll(_edgePunctuation, '');
}

class GapSentence extends StatefulWidget {
  const GapSentence({
    super.key,
    required this.parts,
    required this.values,
    required this.onChanged,
    required this.onSubmit,
    this.marks,
    this.hint,
  });

  final List<GapPart> parts;
  final List<String> values;
  final List<Mark>? marks;
  final String? hint;
  final void Function(int index, String value) onChanged;
  final VoidCallback onSubmit;

  @override
  State<GapSentence> createState() => _GapSentenceState();
}

class _GapSentenceState extends State<GapSentence> {
  final List<TextEditingController> _controllers = [];
  final List<FocusNode> _nodes = [];

  @override
  void initState() {
    super.initState();
    _sync();
  }

  @override
  void didUpdateWidget(GapSentence oldWidget) {
    super.didUpdateWidget(oldWidget);
    _sync();
  }

  void _sync() {
    while (_controllers.length < widget.values.length) {
      _controllers.add(TextEditingController());
      _nodes.add(FocusNode());
    }
    for (var i = 0; i < widget.values.length; i++) {
      final value = widget.values[i];
      if (_controllers[i].text == value) continue;
      _controllers[i].value = TextEditingValue(text: value, selection: TextSelection.collapsed(offset: value.length));
    }
  }

  @override
  void dispose() {
    for (final controller in _controllers) {
      controller.dispose();
    }
    for (final node in _nodes) {
      node.dispose();
    }
    super.dispose();
  }

  Color? _markColor(BuildContext context, int index) {
    final marks = widget.marks;
    if (marks == null || index >= marks.length) return null;
    final colors = StatusColors.of(context);
    return switch (marks[index].kind) {
      MarkKind.ok => colors.ok,
      MarkKind.near => colors.near,
      _ => colors.bad,
    };
  }

  Widget _blank(BuildContext context, GapPart part) {
    final index = part.index;
    if (index >= widget.values.length) return const SizedBox.shrink();
    final placeholder = hintForUnit(widget.hint, part.unit);
    final length = widget.values[index].length > (placeholder?.length ?? 0)
        ? widget.values[index].length
        : (placeholder?.length ?? 0);
    final color = _markColor(context, index);
    final scheme = Theme.of(context).colorScheme;
    final isLast = index == widget.values.length - 1;
    return SizedBox(
      width: (length.clamp(5, 18) + 1) * 11.0,
      child: TextField(
        key: Key('gap-$index'),
        controller: _controllers[index],
        focusNode: _nodes[index],
        autocorrect: false,
        enableSuggestions: false,
        textCapitalization: TextCapitalization.none,
        textAlign: TextAlign.center,
        textInputAction: isLast ? TextInputAction.done : TextInputAction.next,
        maxLength: 80,
        buildCounter: (_, {required currentLength, required isFocused, maxLength}) => null,
        style: const TextStyle(fontSize: 17),
        onChanged: (value) => widget.onChanged(index, value),
        onSubmitted: (_) => isLast ? widget.onSubmit() : _nodes[index + 1].requestFocus(),
        decoration: InputDecoration(
          isDense: true,
          hintText: placeholder,
          filled: color != null,
          fillColor: color?.withValues(alpha: 0.14),
          contentPadding: const EdgeInsets.symmetric(horizontal: 4, vertical: 8),
          enabledBorder: UnderlineInputBorder(borderSide: BorderSide(color: color ?? scheme.outline, width: 2)),
          focusedBorder: UnderlineInputBorder(borderSide: BorderSide(color: color ?? scheme.primary, width: 2)),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    const style = TextStyle(fontSize: 17);
    return Wrap(
      key: const Key('gap-sentence'),
      spacing: 5,
      runSpacing: 10,
      crossAxisAlignment: WrapCrossAlignment.center,
      children: [
        for (final part in widget.parts)
          switch (part.kind) {
            GapPartKind.text => Text(part.text, style: style),
            GapPartKind.masked => Tooltip(
              message: 'Tên này được đánh vần ngay sau đó',
              child: Text('•••', style: style.copyWith(color: StatusColors.of(context).muted)),
            ),
            GapPartKind.blank => Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (part.pre.isNotEmpty) Text(part.pre, style: style),
                _blank(context, part),
                if (part.post.isNotEmpty) Text(part.post, style: style),
              ],
            ),
          },
      ],
    );
  }
}
