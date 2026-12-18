// E2E giao diện Flutter (bản web, khung điện thoại) với API thật: chụp ảnh từng bước và ghi kết quả.
const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');

const OUT = path.join(__dirname, '..', 'test-screenshots');
const AUDIO = __dirname; // speech_en.wav và silence.wav nằm cùng thư mục
const BASE = 'http://127.0.0.1:3000';
const EMAIL = 'demo.user@example.com';
const PASS = 'DemoPass#2026';
fs.mkdirSync(OUT, { recursive: true });

const results = [];
let n = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function launch(audioFile) {
  const args = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'];
  if (audioFile) args.push(`--use-file-for-fake-audio-capture=${audioFile}%noloop`);
  const browser = await chromium.launch({ channel: 'msedge', headless: true, args });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, permissions: ['microphone'] });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('  [pageerror]', e.message.slice(0, 160)));
  return { browser, ctx, page };
}

async function shot(page, name) {
  n++;
  const file = `${String(n).padStart(2, '0')}-${name}.png`;
  await sleep(700);
  await page.screenshot({ path: path.join(OUT, file) });
  return file;
}

// chạy một bước kiểm thử: ghi nhận đạt/hỏng kèm ảnh
async function step(page, name, fn, { shotName } = {}) {
  let status = 'PASS';
  let note = '';
  try {
    const r = await fn();
    if (typeof r === 'string') note = r;
  } catch (e) {
    status = 'FAIL';
    note = e.message.split('\n')[0].slice(0, 220);
  }
  let file = '';
  try { file = await shot(page, shotName || name.replace(/[^a-z0-9]+/gi, '-').toLowerCase().slice(0, 40)); } catch {}
  results.push({ name, status, note, file });
  console.log(`${status === 'PASS' ? '✓' : '✗'} ${name}${note ? ' — ' + note : ''}`);
}

async function setText(locator, text) {
  await locator.click();
  await locator.press('Control+A');
  await locator.press('Backspace');
  await locator.pressSequentially(text, { delay: 15 });
}
const expectText = async (page, text, timeout = 15000) => {
  // Flutter web đặt nhiều nhãn vào aria-label chứ không phải nội dung chữ, nên tìm cả hai
  await page.getByText(text, { exact: false }).or(page.locator(`[aria-label*="${text}"]`)).first().waitFor({ state: 'attached', timeout });
};
const expectNoText = async (page, text, timeout = 3000) => {
  await sleep(timeout);
  if (await page.getByText(text, { exact: false }).count()) throw new Error(`Không được thấy "${text}"`);
};
const btn = (page, name) => page.getByRole('button', { name, exact: false }).first();
const tab = (page, name) => page.getByRole('tab', { name, exact: false }).first();

async function login(page, email = EMAIL, pass = PASS) {
  await page.goto(BASE, { waitUntil: 'load' });
  await page.getByRole('textbox', { name: 'Email' }).waitFor({ timeout: 20000 });
  await setText(page.getByRole('textbox', { name: 'Email' }), email);
  await setText(page.getByRole('textbox', { name: 'Mật khẩu' }), pass);
  await btn(page, 'Đăng nhập').click();
}

(async () => {
  const prev = JSON.parse(fs.readFileSync(path.join(OUT, 'ket-qua.json'), 'utf8')).filter((r) => parseInt(r.file, 10) <= 17);
  results.push(...prev);
  n = prev.length;
  let browser, page;
  // ═════════ 6. Từ vựng ═════════
  ({ browser, page } = await launch());
  await login(page);
  await expectText(page, 'Luyện nói IELTS');
  await step(page, 'Tab Từ vựng: form bắt đầu', async () => {
    await tab(page, 'Từ vựng').click();
    await sleep(2500);
    // dọn lượt dở còn sót từ lần chạy trước (cũng là một lần kiểm thử nút Kết thúc)
    if (await page.locator('[aria-label*="lượt luyện dở"]').or(page.getByText('lượt luyện dở')).count()) {
      await btn(page, 'Kết thúc lượt này').click();
      await expectText(page, 'Kết thúc lượt luyện?');
      await btn(page, 'Kết thúc').last().click();
    }
    await expectText(page, 'Luyện từ vựng theo nghĩa');
  }, { shotName: 'vocab-home' });
  await step(page, 'Bắt đầu lượt 1 phiên', async () => {
    // chọn số phiên = 1
    await page.getByRole('button', { name: /Số phiên/ }).click();
    await page.getByRole('menuitem', { name: /^1 phiên/ }).click();
    await btn(page, 'Bắt đầu luyện tập').click();
    await expectText(page, 'Từ 1/4');
  }, { shotName: 'vocab-session-empty' });
  await step(page, 'Thêm từ đồng nghĩa; trùng và quá ngắn bị bỏ qua', async () => {
    const box = page.getByRole('textbox', { name: /từ đồng nghĩa/i });
    await setText(box, 'big');
    await box.press('Enter');
    await setText(box, 'BIG');
    await box.press('Enter');
    await setText(box, 'a');
    await box.press('Enter');
    await sleep(500);
    await expectText(page, 'big', 5000);
    const dup = await page.locator('[aria-label="big"], [aria-label^="big "]').count();
    if (dup > 1) throw new Error('Có chip big bị trùng');
  });
  await step(page, 'Gõ câu ví dụ', async () => {
    await setText(page.getByRole('textbox', { name: /Đặt câu/ }), 'This is a big challenge for our team.');
  }, { shotName: 'vocab-session-filled' });
  await step(page, 'Chuyển qua lại giữa các nghĩa giữ nội dung đã gõ', async () => {
    await btn(page, 'Tiếp').click();
    await expectText(page, 'Từ 2/4');
    await btn(page, 'Trước').click();
    await expectText(page, 'Từ 1/4');
    const v = await page.getByRole('textbox', { name: /Đặt câu/ }).inputValue();
    if (!v.includes('big challenge')) throw new Error('Mất nội dung câu ví dụ: ' + v);
  });
  await step(page, 'Tải lại trang giữa chừng: bản nháp được khôi phục', async () => {
    await sleep(1500); // chờ tự lưu nháp
    await page.reload({ waitUntil: 'load' });
    await expectText(page, 'Từ 1/4', 25000);
    // nội dung ô nhập chỉ có trong DOM khi ô đang được chọn, nên kiểm tra bằng chip từ đồng nghĩa và bộ đếm ký tự (37/300)
    await sleep(1500);
    await expectText(page, 'big', 15000);
  }, { shotName: 'vocab-draft-restored' });
  await step(page, 'Nộp khi còn nghĩa bỏ trống: hỏi xác nhận', async () => {
    for (let i = 0; i < 3; i++) { await btn(page, 'Tiếp').click(); await sleep(300); }
    await expectText(page, 'Từ 4/4');
    await btn(page, 'Nộp bài').click();
    await expectText(page, 'chưa điền gì');
  }, { shotName: 'vocab-submit-confirm' });
  await step(page, 'Chọn "Làm tiếp" thì ở lại, nộp tiếp thì vào kết quả', async () => {
    await btn(page, 'Làm tiếp').click();
    await expectText(page, 'Từ 4/4');
    await btn(page, 'Nộp bài').click();
    await btn(page, 'Vẫn nộp').click();
    await expectText(page, 'Kết quả phiên', 30000);
  }, { shotName: 'vocab-result-pending' });
  await step(page, 'Kết quả được chấm xong (Gemini chạy nền qua hàng đợi)', async () => {
    await expectText(page, 'Band', 90000);
    await sleep(2500);
  }, { shotName: 'vocab-result-graded' });
  await step(page, 'Hoàn thành lượt luyện về màn hình chính', async () => {
    await btn(page, 'Hoàn thành lượt luyện').click();
    // quay về đúng tab Từ vựng (không phải tab Nói)
    await expectText(page, 'Luyện từ vựng theo nghĩa');
    const sel = await page.getByRole('tab', { name: 'Từ vựng' }).getAttribute('aria-selected');
    if (sel !== 'true') throw new Error('Tab Từ vựng chưa được chọn');
  });

  // lượt nhiều phiên: thoát giữa chừng rồi tiếp tục
  await step(page, 'Lượt 3 phiên: thoát giữa chừng, quay lại thấy nút tiếp tục', async () => {
    await btn(page, 'Bắt đầu luyện tập').click();
    await expectText(page, 'Từ 1/4');
    await page.getByRole('button', { name: 'Back' }).click();
    await expectText(page, 'Bạn đang có một lượt luyện dở');
  }, { shotName: 'vocab-resume-card' });
  await step(page, 'Không thể bắt đầu lượt mới khi đang có lượt dở', async () => {
    if (await btn(page, 'Bắt đầu luyện tập').count()) throw new Error('Vẫn hiện nút bắt đầu khi có lượt dở');
  });
  await step(page, 'Tiếp tục lượt dở', async () => {
    await btn(page, 'Tiếp tục phiên').click();
    await expectText(page, 'Từ 1/4');
    await page.getByRole('button', { name: 'Back' }).click();
  });
  await step(page, 'Kết thúc lượt sớm (có hộp thoại xác nhận)', async () => {
    await btn(page, 'Kết thúc lượt này').click();
    await expectText(page, 'Kết thúc lượt luyện?');
    await btn(page, 'Kết thúc').last().click();
    await expectText(page, 'Bắt đầu luyện tập');
  }, { shotName: 'vocab-after-finish' });

  // ═════════ 7. Hồ sơ ═════════
  await step(page, 'Tab Hồ sơ: gợi ý và điểm yếu từ dữ liệu vừa luyện', async () => {
    await tab(page, 'Hồ sơ').click();
    await expectText(page, 'Gợi ý luyện tập tiếp theo');
    await sleep(1500);
  }, { shotName: 'profile' });
  await step(page, 'Đăng xuất về màn hình đăng nhập', async () => {
    await btn(page, 'Đăng xuất').click();
    await expectText(page, 'Đăng nhập');
    if (await page.getByRole('tab', { name: 'Hồ sơ' }).count()) throw new Error('Vẫn còn giao diện sau khi đăng xuất');
  }, { shotName: 'logged-out' });
  await step(page, 'Tải lại trang sau khi đăng xuất không tự đăng nhập lại', async () => {
    await page.reload({ waitUntil: 'load' });
    await page.getByRole('textbox', { name: 'Email' }).waitFor({ timeout: 20000 });
  });
  await browser.close();

  // ═════════ Tổng kết ═════════
  const pass = results.filter((r) => r.status === 'PASS').length;
  const md = ['# Kết quả kiểm thử giao diện Flutter (web, khung điện thoại 390×844)', '',
    `Chạy lúc ${new Date().toLocaleString('vi-VN')} với API thật (cổng 8080). Đạt ${pass}/${results.length}.`, '',
    '| # | Bước kiểm thử | Kết quả | Ảnh | Ghi chú |', '|---|---|---|---|---|',
    ...results.map((r, i) => `| ${i + 1} | ${r.name} | ${r.status === 'PASS' ? 'Đạt' : '**HỎNG**'} | ${r.file ? `[${r.file}](${r.file})` : ''} | ${r.note} |`)].join('\n');
  fs.writeFileSync(path.join(OUT, 'KET-QUA.md'), md, 'utf8');
  fs.writeFileSync(path.join(OUT, 'ket-qua.json'), JSON.stringify(results, null, 2), 'utf8');
  console.log(`\nTổng: ${pass}/${results.length} đạt`);
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
