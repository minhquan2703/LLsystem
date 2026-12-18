import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../domain/models/profile.dart';
import '../../providers.dart';
import '../../utils/result.dart';
import '../core/loadable.dart';

class ProfileData {
  const ProfileData({required this.profile, required this.recommendations});

  final LearningProfile profile;
  final Recommendations recommendations;
}

class ProfileViewModel extends Notifier<Loadable<ProfileData>> {
  @override
  Loadable<ProfileData> build() {
    Future.microtask(load);
    return const Loadable.initial();
  }

  Future<void> load() async {
    final repo = ref.read(personalizationRepositoryProvider);
    state = state.toLoading();
    final results = await Future.wait([repo.profile(), repo.recommendations()]);
    final profile = results[0] as Result<LearningProfile>;
    final recs = results[1] as Result<Recommendations>;
    if (profile case Err(:final failure)) {
      state = Loadable(failure: failure);
    } else if (recs case Err(:final failure)) {
      state = Loadable(failure: failure);
    } else {
      state = Loadable(
        data: ProfileData(
          profile: (profile as Ok<LearningProfile>).value,
          recommendations: (recs as Ok<Recommendations>).value,
        ),
      );
    }
  }
}

final profileViewModelProvider =
    NotifierProvider<ProfileViewModel, Loadable<ProfileData>>(
      ProfileViewModel.new,
    );
