import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'config/app_config.dart';
import 'data/repositories/auth_repository.dart';
import 'data/repositories/personalization_repository.dart';
import 'data/repositories/listening_repository.dart';
import 'data/repositories/speaking_repository.dart';
import 'data/repositories/vocab_repository.dart';
import 'data/services/api_client.dart';
import 'data/services/audio_recorder_service.dart';
import 'data/services/difficulty_store.dart';
import 'data/services/segment_audio_player.dart';
import 'data/services/token_storage.dart';
import 'ui/auth/auth_controller.dart';

/// Gốc của đồ thị phụ thuộc. Mọi thứ ở đây đều có thể được ghi đè khi kiểm thử
/// (ProviderScope(overrides: [...])) bằng bản giả, nên lớp giao diện không bao giờ tạo trực tiếp service.
final tokenStorageProvider = Provider<TokenStorage>(
  (ref) => PrefsTokenStorage(),
);

final apiClientProvider = Provider<ApiClient>((ref) {
  final client = ApiClient(
    baseUrl: AppConfig.apiBaseUrl,
    storage: ref.watch(tokenStorageProvider),
    onSessionExpired: () => ref.read(authControllerProvider.notifier).expire(),
  );
  ref.onDispose(client.close);
  return client;
});

final authRepositoryProvider = Provider<AuthRepository>(
  (ref) => AuthRepositoryImpl(
    ref.watch(apiClientProvider),
    ref.watch(tokenStorageProvider),
  ),
);

final speakingRepositoryProvider = Provider<SpeakingRepository>(
  (ref) => SpeakingRepositoryImpl(ref.watch(apiClientProvider)),
);

final vocabRepositoryProvider = Provider<VocabRepository>(
  (ref) => VocabRepositoryImpl(ref.watch(apiClientProvider)),
);

final personalizationRepositoryProvider = Provider<PersonalizationRepository>(
  (ref) => PersonalizationRepositoryImpl(ref.watch(apiClientProvider)),
);

/// Mỗi màn hình ghi âm có một recorder riêng, tự giải phóng khi rời màn hình.
final audioRecorderProvider = Provider.autoDispose<AudioRecorderService>((ref) {
  final recorder = RecordAudioRecorderService();
  ref.onDispose(recorder.dispose);
  return recorder;
});

final listeningRepositoryProvider = Provider<ListeningRepository>(
  (ref) => ListeningRepositoryImpl(ref.watch(apiClientProvider)),
);

final difficultyStoreProvider = Provider<DifficultyStore>(
  (ref) => PrefsDifficultyStore(),
);

final segmentAudioPlayerProvider = Provider.autoDispose<SegmentAudioPlayer>((ref) {
  final player = JustAudioSegmentPlayer();
  ref.onDispose(player.dispose);
  return player;
});
