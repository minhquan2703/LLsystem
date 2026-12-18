// Đọc byte của bản ghi âm vừa dừng: trên web [path] là địa chỉ blob của trình duyệt, trên thiết bị là đường dẫn tệp.
export 'audio_bytes_reader_io.dart'
    if (dart.library.js_interop) 'audio_bytes_reader_web.dart';
