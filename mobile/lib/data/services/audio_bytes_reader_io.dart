import 'dart:io';

Future<List<int>> readRecordedBytes(String path) async {
  final file = File(path);
  final bytes = await file.readAsBytes();
  //xóa tệp tạm sau khi đọc để không đầy bộ nhớ máy
  try {
    await file.delete();
  } on FileSystemException {
    // không xóa được tệp tạm thì bỏ qua
  }
  return bytes;
}
