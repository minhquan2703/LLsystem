const { chromium } = require('playwright-core');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const API = process.env.API_URL || 'http://localhost:8080';
const PORT = process.env.WEB_PORT || '3100';
const BASE = `http://127.0.0.1:${PORT}`;
const EMAIL = process.env.E2E_EMAIL || 'dev@llsystem.local';
const PASSWORD = process.env.E2E_PASSWORD || 'Dev@2026';
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const OUT = path.join(__dirname, '..', 'test-screenshots', 'listening');
const TRANSCRIPT = path.resolve(__dirname, '..', '..', 'listening-private', 'transcripts', 'c10-t1-s1.json');
const LESSON_TITLE = 'Self-drive tours';

fs.mkdirSync(OUT, { recursive: true });

const sentences = JSON.parse(fs.readFileSync(TRANSCRIPT, 'utf8')).parts.flatMap((part) => part.segments.map((segment) => segment.text));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const results = [];
let counter = 0;

const api = async (token, method, url, body) => {
    const res = await fetch(`${API}/api/v1${url}`, {
        method,
        headers: { 'content-type': 'application/json', Authorization: `Bearer ${token}` },
        body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, body: await res.json() };
};

const shot = async (page, name) => {
    counter += 1;
    await sleep(600);
    await page.screenshot({ path: path.join(OUT, `${String(counter).padStart(2, '0')}-${name}.png`) });
};

const step = async (page, name, action, shotName) => {
    let status = 'PASS';
    let note = '';
    try {
        await action();
    } catch (error) {
        status = 'FAIL';
        note = String(error.message || error).split('\n')[0].slice(0, 200);
    }
    try {
        await shot(page, shotName || name.replace(/[^a-z0-9]+/gi, '-').toLowerCase().slice(0, 40));
    } catch (error) {
        note += ' (không chụp được ảnh)';
    }
    results.push({ name, status, note });
    console.log(`${status === 'PASS' ? 'ok  ' : 'FAIL'} ${name}${note ? ` — ${note}` : ''}`);
};

const appears = (page, text, timeout = 20000) =>
    page.getByText(text, { exact: false }).or(page.locator(`[aria-label*="${text}"]`)).first().waitFor({ state: 'attached', timeout });

const gone = async (page, text) => {
    await sleep(1500);
    if (await page.getByText(text, { exact: false }).count()) throw new Error(`Không được thấy "${text}"`);
};

const button = (page, name) => page.getByRole('button', { name, exact: false }).first();

const press = async (page, name) => {
    const target = button(page, name);
    await target.waitFor({ state: 'attached', timeout: 20000 });
    const box = await target.boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
};

const typeInto = async (locator, text) => {
    const page = locator.page();
    const focused = await page.evaluate(() => Boolean(document.activeElement && document.activeElement.tagName === 'TEXTAREA'));
    if (!focused) {
        const box = await locator.boundingBox();
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        await sleep(300);
    }
    await page.keyboard.press('Control+A');
    await page.keyboard.press('Backspace');
    await page.keyboard.type(text, { delay: 8 });
};

(async () => {
    const server = spawn('python', ['-m', 'http.server', PORT, '--directory', path.join(__dirname, '..', 'build', 'web'), '--bind', '127.0.0.1'], { stdio: 'ignore' });
    await sleep(1500);
    const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--autoplay-policy=no-user-gesture-required'] });
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    const page = await context.newPage();
    page.on('pageerror', (error) => console.log('  [pageerror]', error.message.slice(0, 160)));

    const login = await fetch(`${API}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: EMAIL, password: PASSWORD }),
    });
    const token = (await login.json()).data.access_token;
    const lessons = await api(token, 'GET', '/listening/lessons');
    const lesson = lessons.body.data.find((item) => item.title.includes(LESSON_TITLE));
    await api(token, 'POST', `/listening/lessons/${lesson.id}/sessions/restart`, {});

    await page.goto(BASE, { waitUntil: 'load' });
    await step(page, 'Đăng nhập vào ứng dụng', async () => {
        await page.getByRole('textbox', { name: 'Email' }).waitFor({ timeout: 25000 });
        await typeInto(page.getByRole('textbox', { name: 'Email' }), EMAIL);
        await typeInto(page.getByRole('textbox', { name: 'Mật khẩu' }), PASSWORD);
        await press(page, 'Đăng nhập');
        await appears(page, 'Luyện nói IELTS');
    });

    await step(page, 'Tab Nghe chép hiện bài Cambridge', async () => {
        await page.getByRole('tab', { name: 'Nghe', exact: false }).first().click();
        await appears(page, 'Nghe chép chính tả');
        await appears(page, LESSON_TITLE);
    }, 'tab-listening');

    await step(page, 'Mở bài: mặc định điền từ, đổi sang chép cả câu', async () => {
        await page.getByText(LESSON_TITLE, { exact: false }).first().click();
        await appears(page, 'chỗ trống');
        await press(page, 'Chép cả câu');
        await appears(page, `Câu 1/${sentences.length}`);
        await appears(page, 'Khoảng 13 từ');
    }, 'practice-start');

    await step(page, 'Nộp thiếu từ: dấu sửa, đáp án không lộ', async () => {
        await typeInto(page.getByRole('textbox').first(), 'good morning world tours my name is jammy how can i help');
        await press(page, 'Nộp');
        await appears(page, 'Chưa đúng, nghe lại');
        await appears(page, '▢');
        await gone(page, 'help you?');
    }, 'marks');

    await step(page, 'Sửa lại đúng: hoàn thành câu với 100%', async () => {
        await typeInto(page.getByRole('textbox').first(), sentences[0]);
        await press(page, 'Nộp lại');
        await appears(page, '100%');
        await appears(page, 'Câu tiếp');
    }, 'final');

    await step(page, 'Tự chuyển sang câu 2', async () => {
        await appears(page, `Câu 2/${sentences.length}`, 15000);
    });

    await step(page, 'Gợi ý hiện chữ cái đầu', async () => {
        await press(page, 'Gợi ý');
        await appears(page, '··');
    }, 'hint');

    await step(page, 'Xem đáp án', async () => {
        await press(page, /^Xem đáp án$/);
        await appears(page, 'Đã xem đáp án');
        await appears(page, 'ĐÁP ÁN');
    }, 'reveal');

    await step(page, 'Chuyển sang xem đáp án ngay rồi nộp sai', async () => {
        await press(page, 'Câu tiếp');
        await appears(page, `Câu 3/${sentences.length}`);
        await press(page, 'Cách xem đáp án');
        const item = page.getByRole('menuitem', { name: 'Xem đáp án ngay' }).or(page.locator('[aria-label*="Xem đáp án ngay"]')).first();
        await item.waitFor({ state: 'attached', timeout: 15000 });
        const itemBox = await item.boundingBox();
        await page.mouse.click(itemBox.x + itemBox.width / 2, itemBox.y + itemBox.height / 2);
        await sleep(600);
        await typeInto(page.getByRole('textbox').first(), 'of course could i have');
        await press(page, 'Nộp');
        await appears(page, 'ĐÁP ÁN');
    }, 'immediate');

    await step(page, 'Hoàn thành các câu còn lại bằng API rồi tải lại để tiếp tục câu cuối', async () => {
        const state = await api(token, 'GET', `/listening/sessions/${(await api(token, 'POST', `/listening/lessons/${lesson.id}/sessions`, {})).body.data.session.id}`);
        const sessionId = state.body.data.session.id;
        for (let idx = 0; idx < sentences.length - 1; idx += 1) {
            if (!state.body.data.segments[idx].finished) {
                const res = await api(token, 'POST', `/listening/sessions/${sessionId}/segments/${idx}/attempts`, { typedText: sentences[idx] });
                if (![200, 201, 409].includes(res.status)) throw new Error(`API nộp câu ${idx + 1} trả ${res.status}`);
            }
        }
        await api(token, 'PATCH', `/listening/sessions/${sessionId}`, { currentIdx: sentences.length - 1 });
        await page.reload({ waitUntil: 'load' });
        await appears(page, `Câu ${sentences.length}/${sentences.length}`, 30000);
    }, 'resume-last');

    await step(page, 'Nộp câu cuối: chuyển sang màn tổng kết', async () => {
        await typeInto(page.getByRole('textbox').first(), sentences[sentences.length - 1]);
        await press(page, 'Nộp');
        await appears(page, '100%');
        await appears(page, 'Vì sao bạn nghe sót?', 25000);
        await appears(page, 'Làm lại bài này');
    }, 'summary');

    await step(page, 'Làm lại bài: về câu 1 với tiến độ trống', async () => {
        await press(page, 'Làm lại bài này');
        await appears(page, `Câu 1/${sentences.length}`, 20000);
        await appears(page, 'Đã xong 0');
    }, 'restarted');

    await step(page, 'Đổi sang điền từ: có ô trống, xem đáp án được', async () => {
        await sleep(3000);
        await press(page, 'Điền từ');
        await appears(page, 'chỗ trống');
        await appears(page, 'World Tours');
        await press(page, /^Xem đáp án$/);
        await appears(page, 'ĐÁP ÁN');
    }, 'gap');

    await api(token, 'POST', `/listening/lessons/${lesson.id}/sessions/restart`, {});
    await browser.close();
    server.kill();

    const failed = results.filter((item) => item.status === 'FAIL');
    console.log(`\n${results.length - failed.length}/${results.length} bước đạt`);
    if (failed.length) process.exit(1);
})().catch((error) => {
    console.error(error);
    process.exit(1);
});
