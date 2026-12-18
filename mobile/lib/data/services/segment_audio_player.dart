import 'dart:async';

import 'package:just_audio/just_audio.dart';

class PlayerSnapshot {
  const PlayerSnapshot({
    this.position = Duration.zero,
    this.duration = Duration.zero,
    this.playing = false,
    this.loading = false,
    this.completed = false,
    this.failed = false,
  });

  final Duration position;
  final Duration duration;
  final bool playing;
  final bool loading;
  final bool completed;
  final bool failed;
}

abstract interface class SegmentAudioPlayer {
  Stream<PlayerSnapshot> get snapshots;
  Future<bool> load(String url);
  Future<void> play();
  Future<void> pause();
  Future<void> seek(Duration position);
  Future<void> setSpeed(double speed);
  Future<void> dispose();
}

class JustAudioSegmentPlayer implements SegmentAudioPlayer {
  JustAudioSegmentPlayer() {
    _subscriptions.addAll([
      _player.playerStateStream.listen((_) => _emit()),
      _player.positionStream.listen((_) => _emit()),
      _player.durationStream.listen((_) => _emit()),
    ]);
  }

  final AudioPlayer _player = AudioPlayer();
  final StreamController<PlayerSnapshot> _controller = StreamController<PlayerSnapshot>.broadcast();
  final List<StreamSubscription<Object?>> _subscriptions = [];
  bool _failed = false;

  @override
  Stream<PlayerSnapshot> get snapshots => _controller.stream;

  void _emit() {
    final state = _player.playerState;
    final processing = state.processingState;
    _controller.add(
      PlayerSnapshot(
        position: _player.position,
        duration: _player.duration ?? Duration.zero,
        playing: state.playing && processing != ProcessingState.completed,
        loading: processing == ProcessingState.loading || processing == ProcessingState.buffering,
        completed: processing == ProcessingState.completed,
        failed: _failed,
      ),
    );
  }

  @override
  Future<bool> load(String url) async {
    _failed = false;
    try {
      await _player.stop();
      await _player.setUrl(url);
      _emit();
      return true;
    } catch (_) {
      _failed = true;
      _emit();
      return false;
    }
  }

  @override
  Future<void> play() async {
    if (_player.processingState == ProcessingState.completed) {
      await _player.seek(Duration.zero);
    }
    unawaited(_player.play());
  }

  @override
  Future<void> pause() => _player.pause();

  @override
  Future<void> seek(Duration position) => _player.seek(position);

  @override
  Future<void> setSpeed(double speed) => _player.setSpeed(speed);

  @override
  Future<void> dispose() async {
    for (final subscription in _subscriptions) {
      await subscription.cancel();
    }
    await _controller.close();
    await _player.dispose();
  }
}
