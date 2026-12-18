import 'dart:async';

import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:path_provider/path_provider.dart';
import 'package:record/record.dart';

import '../../domain/models/speaking.dart';
import 'audio_bytes_reader.dart';

class RecorderException implements Exception {
  RecorderException(this.message);
  final String message;
  @override
  String toString() => message;
}

/// Bao gói việc ghi âm để lớp giao diện không phụ thuộc trực tiếp vào plugin (dễ thay bằng bản giả khi kiểm thử).
abstract interface class AudioRecorderService {
  Future<void> start();
  Future<RecordedAudio> stop();

  /// Hủy bản ghi đang chạy (ví dụ người dùng rời màn hình).
  Future<void> cancel();
  Future<void> dispose();
}

class RecordAudioRecorderService implements AudioRecorderService {
  RecordAudioRecorderService() : _recorder = AudioRecorder();

  final AudioRecorder _recorder;
  StreamSubscription<Amplitude>? _amplitudeSub;
  final Stopwatch _clock = Stopwatch();
  int _samples = 0;
  int _loud = 0;
  String _mimeType = 'audio/wav';

  /// Dưới ngưỡng này (dB) coi là im lặng.
  static const double _silenceDb = -45;

  @override
  Future<void> start() async {
    if (!await _recorder.hasPermission()) {
      throw RecorderException(
        'Chưa được cấp quyền dùng micro. Hãy cho phép micro trong cài đặt rồi thử lại.',
      );
    }
    //WAV mono 16 kHz được Gemini hỗ trợ và có trên mọi nền tảng; trình duyệt không hỗ trợ thì dùng Opus
    var encoder = AudioEncoder.wav;
    if (!await _recorder.isEncoderSupported(encoder)) {
      encoder = AudioEncoder.opus;
    }
    _mimeType = encoder == AudioEncoder.wav ? 'audio/wav' : 'audio/webm';

    _samples = 0;
    _loud = 0;
    try {
      await _recorder.start(
        RecordConfig(encoder: encoder, sampleRate: 16000, numChannels: 1),
        path: await _tempPath(),
      );
    } catch (e) {
      throw RecorderException('Không bắt đầu ghi âm được: $e');
    }
    _clock
      ..reset()
      ..start();
    _amplitudeSub = _recorder
        .onAmplitudeChanged(const Duration(milliseconds: 200))
        .listen((amp) {
          _samples++;
          if (amp.current > _silenceDb) _loud++;
        });
  }

  @override
  Future<RecordedAudio> stop() async {
    _clock.stop();
    await _amplitudeSub?.cancel();
    _amplitudeSub = null;
    final path = await _recorder.stop();
    if (path == null) throw RecorderException('Không lấy được bản ghi âm');
    final bytes = await readRecordedBytes(path);
    return RecordedAudio(
      bytes: bytes,
      mimeType: _mimeType,
      durationSeconds: _clock.elapsedMilliseconds / 1000,
      speechRatio: _samples == 0 ? 0 : _loud / _samples,
    );
  }

  @override
  Future<void> cancel() async {
    _clock.stop();
    await _amplitudeSub?.cancel();
    _amplitudeSub = null;
    if (await _recorder.isRecording()) await _recorder.cancel();
  }

  @override
  Future<void> dispose() async {
    await cancel();
    await _recorder.dispose();
  }

  /// Trên web plugin bỏ qua đường dẫn; trên thiết bị cần một tệp tạm trong thư mục tạm của ứng dụng.
  Future<String> _tempPath() async {
    final name = 'llsystem_${DateTime.now().millisecondsSinceEpoch}.wav';
    if (kIsWeb) return name;
    final dir = await getTemporaryDirectory();
    return '${dir.path}/$name';
  }
}
