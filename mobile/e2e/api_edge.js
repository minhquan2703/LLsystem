// Kiểm thử các trường hợp biên của API (không gọi Gemini): in mã trạng thái, đánh dấu 5xx là lỗi.
const B = 'http://localhost:8080/api/v1';
const PASS = 'DemoPass#2026';
let bad = 0;
const log = [];
async function call(method, path, { token, body, raw } = {}) {
  const r = await fetch(B + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
  });
  let j = null;
  try { j = await r.json(); } catch {}
  return { status: r.status, j };
}
const check = (name, res, okStatuses) => {
  const msg = res.j?.message;
  const ok = okStatuses.includes(res.status);
  if (!ok || res.status >= 500) bad++;
  const line = `${ok ? '✓' : '✗'} ${name} → ${res.status}${msg ? ' ' + (Array.isArray(msg) ? msg.join('|') : msg) : ''}${ok ? '' : '   (mong đợi ' + okStatuses.join('/') + ')'}`;
  console.log(line);
  log.push(line);
};

(async () => {
  // ── Auth ──
  check('login thiếu trường', await call('POST', '/auth/login', { body: {} }), [400, 401]);
  check('login sai mật khẩu', await call('POST', '/auth/login', { body: { username: 'demo.user@example.com', password: 'sai' } }), [401]);
  check('login email không tồn tại', await call('POST', '/auth/login', { body: { username: 'khong.co@example.com', password: 'x' } }), [401]);
  const login = await call('POST', '/auth/login', { body: { username: 'demo.user@example.com', password: PASS } });
  check('login đúng', login, [201]);
  const t = login.j.data.access_token;
  const refresh = login.j.data.refresh_token;
  const other = (await call('POST', '/auth/login', { body: { username: 'demo.admin@example.com', password: PASS } })).j.data.access_token;
  check('profile không có token', await call('GET', '/auth/profile'), [401]);
  check('profile token rác', await call('GET', '/auth/profile', { token: 'abc.def.ghi' }), [401]);
  check('refresh bằng access token (phải bị từ chối)', await call('POST', '/auth/refresh', { token: t }), [401]);
  check('refresh bằng refresh token', await call('POST', '/auth/refresh', { token: refresh }), [201]);
  check('register thiếu trường', await call('POST', '/auth/register', { body: {} }), [400]);
  check('register email trùng', await call('POST', '/auth/register', { body: { email: 'demo.user@example.com', password: 'abcdef12', name: 'x' } }), [400]);
  check('JSON hỏng', await call('POST', '/auth/login', { raw: '{bad json' }), [400]);

  // ── Speaking ──
  check('questions part=1', await call('GET', '/speaking/questions?part=1', { token: t }), [200]);
  check('questions part=abc (NaN)', await call('GET', '/speaking/questions?part=abc', { token: t }), [200, 400]);
  check('questions part=99', await call('GET', '/speaking/questions?part=99', { token: t }), [200]);
  check('questions part=-1', await call('GET', '/speaking/questions?part=-1', { token: t }), [200, 400]);
  check('attempts/abc', await call('GET', '/speaking/attempts/abc', { token: t }), [400]);
  check('attempts/999999', await call('GET', '/speaking/attempts/999999', { token: t }), [400, 404]);
  check('attempts/99999999999999 (quá lớn)', await call('GET', '/speaking/attempts/99999999999999', { token: t }), [400, 404]);
  check('delete attempt không tồn tại', await call('DELETE', '/speaking/attempts/999999', { token: t }), [400, 404]);
  check('progress weeks=abc', await call('GET', '/speaking/progress?weeks=abc', { token: t }), [200, 400]);
  check('progress weeks=-5', await call('GET', '/speaking/progress?weeks=-5', { token: t }), [200, 400]);
  check('progress weeks=100000', await call('GET', '/speaking/progress?weeks=100000', { token: t }), [200, 400]);
  const base = { questionId: 1, audioBase64: 'AAAA', mimeType: 'audio/wav', durationSeconds: 10 };
  check('submit thiếu audio', await call('POST', '/speaking/attempts', { token: t, body: { questionId: 1 } }), [400]);
  check('submit mime không phải audio', await call('POST', '/speaking/attempts', { token: t, body: { ...base, mimeType: 'text/plain' } }), [400]);
  check('submit duration=1', await call('POST', '/speaking/attempts', { token: t, body: { ...base, durationSeconds: 1 } }), [400]);
  check('submit duration=999', await call('POST', '/speaking/attempts', { token: t, body: { ...base, durationSeconds: 999 } }), [400]);
  check('submit questionId âm', await call('POST', '/speaking/attempts', { token: t, body: { ...base, questionId: -3 } }), [400]);
  check('submit trường thừa', await call('POST', '/speaking/attempts', { token: t, body: { ...base, hack: 1 } }), [400]);
  check('submit speechRatio thấp (client đo im lặng)', await call('POST', '/speaking/attempts', { token: t, body: { ...base, speechRatio: 0.01 } }), [400]);
  check('submit quá lớn (>14M ký tự)', await call('POST', '/speaking/attempts', { token: t, body: { ...base, audioBase64: 'A'.repeat(14_100_000) } }), [400, 413]);
  check('submit câu hỏi không tồn tại', await call('POST', '/speaking/attempts', { token: t, body: { ...base, questionId: 999999 } }), [400]);

  // ── Vocab ──
  check('topics', await call('GET', '/english-words/topics', { token: t }), [200]);
  check('start sessionCount=0', await call('POST', '/vocab-practice/runs', { token: t, body: { sessionCount: 0 } }), [400]);
  check('start sessionCount=31', await call('POST', '/vocab-practice/runs', { token: t, body: { sessionCount: 31 } }), [400]);
  check('start sessionCount="a"', await call('POST', '/vocab-practice/runs', { token: t, body: { sessionCount: 'a' } }), [400]);
  check('start mode lạ', await call('POST', '/vocab-practice/runs', { token: t, body: { mode: 'x' } }), [400]);
  check('start chủ đề không có', await call('POST', '/vocab-practice/runs', { token: t, body: { targetTopic: 'khong-co-chu-de' } }), [400]);
  check('finish khi chưa có lượt', await call('PATCH', '/vocab-practice/runs/finish', { token: t }), [400, 404]);
  const start = await call('POST', '/vocab-practice/runs', { token: t, body: { targetTopic: 'education', sessionCount: 1 } });
  check('start hợp lệ', start, [201]);
  const sid = start.j?.data?.session?.id;
  const senses = start.j?.data?.senses ?? [];
  check('start lần 2 khi đang có lượt', await call('POST', '/vocab-practice/runs', { token: t, body: {} }), [400]);
  check('session của người khác', await call('GET', `/vocab-practice/sessions/${sid}`, { token: other }), [400, 404]);
  check('result của người khác', await call('GET', `/vocab-practice/sessions/${sid}/result`, { token: other }), [400, 404]);
  check('draft của người khác', await call('PATCH', `/vocab-practice/sessions/${sid}/draft`, { token: other, body: { answers: [], currentSenseIndex: 0 } }), [200, 400, 404]);
  check('session id không tồn tại', await call('GET', '/vocab-practice/sessions/999999', { token: t }), [400, 404]);
  check('session id chữ', await call('GET', '/vocab-practice/sessions/abc', { token: t }), [400]);
  check('draft thiếu trường', await call('PATCH', `/vocab-practice/sessions/${sid}/draft`, { token: t, body: {} }), [400]);
  check('draft hợp lệ', await call('PATCH', `/vocab-practice/sessions/${sid}/draft`, { token: t, body: { answers: [{ senseId: senses[0]?.id, synonymsInput: ['x'], exampleInput: 'hello' }], currentSenseIndex: 0 } }), [200]);
  check('draft currentSenseIndex quá lớn', await call('PATCH', `/vocab-practice/sessions/${sid}/draft`, { token: t, body: { answers: [], currentSenseIndex: 9999 } }), [200, 400]);
  check('submit attempts rỗng', await call('POST', `/vocab-practice/sessions/${sid}/submit`, { token: t, body: { attempts: [] } }), [201, 400]);
  check('submit lần 2 cùng phiên', await call('POST', `/vocab-practice/sessions/${sid}/submit`, { token: t, body: { attempts: [] } }), [400]);
  check('draft sau khi nộp', await call('PATCH', `/vocab-practice/sessions/${sid}/draft`, { token: t, body: { answers: [], currentSenseIndex: 0 } }), [200, 400]);
  check('history', await call('GET', '/vocab-practice/history', { token: t }), [200]);

  // ── Cá nhân hóa ──
  check('profile không token', await call('GET', '/personalization/profile'), [401]);
  check('profile', await call('GET', '/personalization/profile', { token: t }), [200]);
  check('recommendations', await call('GET', '/personalization/recommendations', { token: t }), [200]);
  check('endpoint không tồn tại', await call('GET', '/khong-ton-tai', { token: t }), [404]);

  // ── Chống brute-force đăng nhập (5 lần/phút) ──
  let limited = 0;
  for (let i = 0; i < 8; i++) { const r = await call('POST', '/auth/login', { body: { username: 'demo.user@example.com', password: 'sai' + i } }); if (r.status === 429) limited++; }
  console.log(`${limited > 0 ? '✓' : '✗'} brute-force login bị chặn (429) sau vài lần: ${limited}/8`);
  if (!limited) bad++;
  console.log(`\nSố mục lỗi/bất thường: ${bad}`);
})();
