import 'package:shared_preferences/shared_preferences.dart';

import '../../domain/models/listening.dart';

abstract interface class DifficultyStore {
  Future<Difficulty?> read();
  Future<void> write(Difficulty difficulty);
}

class PrefsDifficultyStore implements DifficultyStore {
  static const _key = 'listening.difficulty';

  @override
  Future<Difficulty?> read() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      return Difficulty.values.asNameMap()[prefs.getString(_key)];
    } on Exception {
      return null;
    }
  }

  @override
  Future<void> write(Difficulty difficulty) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(_key, difficulty.name);
    } on Exception {
      return;
    }
  }
}
