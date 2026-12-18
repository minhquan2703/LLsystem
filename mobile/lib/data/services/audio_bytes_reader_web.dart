import 'package:http/http.dart' as http;

Future<List<int>> readRecordedBytes(String path) =>
    http.readBytes(Uri.parse(path));
