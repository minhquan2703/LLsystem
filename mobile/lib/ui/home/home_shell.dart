import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../auth/auth_controller.dart';
import '../core/theme_controller.dart';
import '../profile/profile_view.dart';
import '../listening/listening_home_view.dart';
import '../speaking/speaking_view.dart';
import '../vocab/vocab_home_view.dart';

/// Khung chính với bốn tab: luyện nói, nghe chép, từ vựng, hồ sơ.
class HomeShell extends ConsumerStatefulWidget {
  const HomeShell({super.key, this.initialTab = 0});

  /// Tab mở đầu: 0 nói, 1 nghe chép, 2 từ vựng, 3 hồ sơ (ví dụ sau khi xong lượt từ vựng quay về đúng tab từ vựng).
  final int initialTab;

  @override
  ConsumerState<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends ConsumerState<HomeShell> {
  late int _index = widget.initialTab.clamp(0, 3);

  static const _titles = ['Luyện nói IELTS', 'Nghe chép chính tả', 'Từ vựng', 'Hồ sơ học tập'];

  @override
  Widget build(BuildContext context) {
    final session = ref.watch(authControllerProvider).session;
    return Scaffold(
      appBar: AppBar(
        title: Text(_titles[_index]),
        actions: [
          if (session != null)
            Center(
              child: Padding(
                padding: const EdgeInsets.only(right: 4),
                child: Text(
                  session.name,
                  style: Theme.of(context).textTheme.bodySmall,
                ),
              ),
            ),
          IconButton(
            tooltip: Theme.of(context).brightness == Brightness.dark ? 'Giao diện sáng' : 'Giao diện tối',
            icon: Icon(Theme.of(context).brightness == Brightness.dark ? Icons.light_mode_outlined : Icons.dark_mode_outlined),
            onPressed: () => ref.read(themeModeProvider.notifier).toggle(Theme.of(context).brightness),
          ),
          IconButton(
            tooltip: 'Đăng xuất',
            icon: const Icon(Icons.logout),
            onPressed: () => ref.read(authControllerProvider.notifier).logout(),
          ),
        ],
      ),
      //IndexedStack giữ trạng thái từng tab khi chuyển qua lại
      body: IndexedStack(
        index: _index,
        children: const [SpeakingView(), ListeningHomeView(), VocabHomeView(), ProfileView()],
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _index,
        onDestinationSelected: (i) => setState(() => _index = i),
        destinations: const [
          NavigationDestination(
            icon: Icon(Icons.mic_none),
            selectedIcon: Icon(Icons.mic),
            label: 'Nói',
          ),
          NavigationDestination(
            icon: Icon(Icons.headphones_outlined),
            selectedIcon: Icon(Icons.headphones),
            label: 'Nghe',
          ),
          NavigationDestination(
            icon: Icon(Icons.menu_book_outlined),
            selectedIcon: Icon(Icons.menu_book),
            label: 'Từ vựng',
          ),
          NavigationDestination(
            icon: Icon(Icons.insights_outlined),
            selectedIcon: Icon(Icons.insights),
            label: 'Hồ sơ',
          ),
        ],
      ),
    );
  }
}
