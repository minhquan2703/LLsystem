import 'package:material_ui/material_ui.dart';

class StatusColors {
  const StatusColors._({
    required this.ok,
    required this.near,
    required this.bad,
    required this.muted,
  });

  final Color ok;
  final Color near;
  final Color bad;
  final Color muted;

  static const _light = StatusColors._(
    ok: Color(0xFF15803D),
    near: Color(0xFFB45309),
    bad: Color(0xFFB91C1C),
    muted: Color(0xFF757575),
  );

  static const _dark = StatusColors._(
    ok: Color(0xFF4ADE80),
    near: Color(0xFFFBBF24),
    bad: Color(0xFFF87171),
    muted: Color(0xFFA3A3A3),
  );

  static StatusColors of(BuildContext context) =>
      Theme.of(context).brightness == Brightness.dark ? _dark : _light;
}
