import 'package:material_ui/material_ui.dart';

import '../../utils/result.dart';
import 'loadable.dart';

class LoadingView extends StatelessWidget {
  const LoadingView({super.key, this.label});

  final String? label;

  @override
  Widget build(BuildContext context) => Center(
    child: Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        const CircularProgressIndicator(),
        if (label != null) ...[const SizedBox(height: 16), Text(label!)],
      ],
    ),
  );
}

class ErrorView extends StatelessWidget {
  const ErrorView({super.key, required this.message, this.onRetry});

  final String message;
  final VoidCallback? onRetry;

  @override
  Widget build(BuildContext context) => Center(
    child: Padding(
      padding: const EdgeInsets.all(24),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(
            Icons.error_outline,
            color: Theme.of(context).colorScheme.error,
            size: 40,
          ),
          const SizedBox(height: 12),
          Text(message, textAlign: TextAlign.center),
          if (onRetry != null) ...[
            const SizedBox(height: 16),
            OutlinedButton(onPressed: onRetry, child: const Text('Thử lại')),
          ],
        ],
      ),
    ),
  );
}

/// Hiển thị [Loadable]: đang tải lần đầu → vòng quay; lỗi mà chưa có dữ liệu → thông báo + thử lại.
class LoadableBody<T> extends StatelessWidget {
  const LoadableBody({
    super.key,
    required this.state,
    required this.builder,
    this.onRetry,
    this.emptyMessage,
  });

  final Loadable<T> state;
  final Widget Function(T data) builder;
  final VoidCallback? onRetry;
  final String? emptyMessage;

  @override
  Widget build(BuildContext context) {
    final data = state.data;
    if (data != null) return builder(data);
    if (state.failure != null) {
      return ErrorView(message: state.failure!.message, onRetry: onRetry);
    }
    return const LoadingView();
  }
}

void showSnack(BuildContext context, String message) {
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(message)));
}

String failureText(Failure? failure) => failure?.message ?? 'Đã có lỗi xảy ra';

/// Dòng "nhãn: giá trị" gọn.
class LabeledText extends StatelessWidget {
  const LabeledText(this.label, this.value, {super.key});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) => Text.rich(
    TextSpan(
      children: [
        TextSpan(
          text: '$label: ',
          style: const TextStyle(fontWeight: FontWeight.w600),
        ),
        TextSpan(text: value),
      ],
    ),
  );
}

/// Tiêu đề nhóm nội dung.
class SectionTitle extends StatelessWidget {
  const SectionTitle(this.text, {super.key});

  final String text;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(top: 16, bottom: 6),
    child: Text(text, style: Theme.of(context).textTheme.titleMedium),
  );
}
