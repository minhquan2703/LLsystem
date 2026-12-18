import '../../utils/result.dart';

/// Trạng thái tải dữ liệu bất biến: đang tải / có dữ liệu / lỗi.
/// Giữ lại dữ liệu cũ khi tải lại để giao diện không bị nhấp nháy.
class Loadable<T> {
  const Loadable({this.loading = false, this.data, this.failure});

  const Loadable.initial() : this(loading: true);

  final bool loading;
  final T? data;
  final Failure? failure;

  bool get hasData => data != null;

  Loadable<T> toLoading() => Loadable(loading: true, data: data);

  Loadable<T> withData(T value) => Loadable(data: value);

  Loadable<T> withFailure(Failure f) => Loadable(data: data, failure: f);
}
