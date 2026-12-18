import '../../domain/models/listening.dart';

String acousticLabel(String tag) => switch (tag) {
  'short_word' => 'Từ đọc rất nhanh',
  'weak_energy' => 'Từ đọc nhỏ, không nhấn',
  'linked_speech' => 'Từ bị nối âm với từ bên cạnh',
  'final_stop' => 'Từ kết thúc bằng âm t, d, k, p, b, g',
  _ => tag,
};

String acousticHint(String tag) => switch (tag) {
  'short_word' => 'Người bản xứ nuốt các từ ngắn. Hãy luyện nghe cả cụm thay vì từng từ.',
  'weak_energy' => 'Từ không nhấn thường bị đọc yếu đi. Hãy nghe nhịp của cả câu.',
  'linked_speech' => 'Âm cuối nối với nguyên âm của từ sau nên nghe như một từ dài.',
  'final_stop' => 'Âm cuối thường bị nuốt hoặc đọc rất nhẹ. Hãy chú ý đuôi từ.',
  _ => '',
};

String acousticReason(String tag) => switch (tag) {
  'short_word' => 'Từ này được đọc rất nhanh',
  'weak_energy' => 'Từ này được đọc nhỏ, không nhấn',
  'linked_speech' => 'Từ này được nối âm với từ kề nó',
  'final_stop' => 'Từ này kết thúc bằng phụ âm bật hơi nhẹ',
  _ => '',
};

String tagSummary(String tag, int count) => switch (tag) {
  'article' => 'Sót hoặc nhầm mạo từ: $count lần',
  'function_word' => 'Sót hoặc nhầm từ chức năng: $count lần',
  'inflection_s' => 'Sai đuôi -s/-es: $count lần',
  'inflection_ed' => 'Sai đuôi -ed: $count lần',
  'number' => 'Sai số hoặc ngày tháng: $count lần',
  'proper_noun' => 'Sai tên riêng: $count lần',
  'spelled_letters' => 'Sai khi nghe đánh vần từng chữ cái: $count lần',
  _ => '$tag: $count lần',
};

String tagShort(String tag) => switch (tag) {
  'article' => 'mạo từ',
  'function_word' => 'từ chức năng',
  'inflection_s' => 'đuôi -s',
  'inflection_ed' => 'đuôi -ed',
  'number' => 'số',
  'proper_noun' => 'tên riêng',
  'spelled_letters' => 'đánh vần',
  _ => tag,
};

String opMeaning(DiffOp op) => switch (op) {
  DiffOp.missing => 'Bạn bỏ sót từ này',
  DiffOp.extra => 'Từ thừa',
  DiffOp.spelling => 'Sai chính tả',
  DiffOp.homophone => 'Từ đồng âm, nghe đúng nhưng viết sai từ',
  DiffOp.substitution => 'Nghe nhầm thành từ khác',
  DiffOp.match => '',
};

String insightText(ListeningInsight insight) {
  final params = insight.params;
  final miss = params['missRate'];
  final share = params['share'];
  switch (insight.code) {
    case 'acoustic.short_word':
      return 'Bạn sót $miss% các từ đọc rất nhanh.';
    case 'acoustic.weak_energy':
      return 'Bạn sót $miss% các từ đọc nhỏ, không nhấn.';
    case 'acoustic.linked_speech':
      return 'Bạn sót $miss% các từ bị nối âm.';
    case 'acoustic.final_stop':
      return 'Bạn sót $miss% các từ kết thúc bằng âm bật.';
    case 'tag.article':
      return 'Mạo từ chiếm $share% số lỗi của bạn.';
    case 'tag.function_word':
      return 'Từ chức năng chiếm $share% số lỗi của bạn.';
    case 'tag.inflection_s':
      return 'Đuôi -s/-es chiếm $share% số lỗi của bạn.';
    case 'tag.inflection_ed':
      return 'Đuôi -ed chiếm $share% số lỗi của bạn.';
    case 'tag.number':
      return 'Số và ngày tháng chiếm $share% số lỗi của bạn.';
    case 'tag.proper_noun':
      return 'Tên riêng chiếm $share% số lỗi của bạn.';
    case 'tag.spelled_letters':
      return 'Phần đánh vần chiếm $share% số lỗi của bạn.';
    case 'op.spelling':
      return '$share% lỗi là nghe đúng nhưng viết sai chính tả. Hãy ôn chính tả các từ hay sai.';
    case 'op.homophone':
      return '$share% lỗi là nhầm từ đồng âm. Chú ý ngữ cảnh của câu.';
    default:
      return insight.code;
  }
}

String formatMinutes(int durationMs) {
  final minutes = (durationMs / 60000).round();
  return '${minutes < 1 ? 1 : minutes} phút';
}

String formatClock(Duration duration) {
  final total = duration.inSeconds;
  return '${total ~/ 60}:${(total % 60).toString().padLeft(2, '0')}';
}

String formatTotalTime(int totalMs) {
  final seconds = (totalMs / 1000).round();
  final minutes = seconds ~/ 60;
  final rest = seconds % 60;
  return minutes > 0 ? '$minutes:${rest.toString().padLeft(2, '0')}' : '${rest}s';
}
