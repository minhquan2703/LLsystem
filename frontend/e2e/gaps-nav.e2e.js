const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright-core');

const BASE = process.env.BASE_URL || 'http://localhost:8610';
const EMAIL = process.env.E2E_EMAIL || 'dev@llsystem.local';
const PASSWORD = process.env.E2E_PASSWORD || 'Dev@2026';
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const SHOTS = process.env.SHOT_DIR || path.resolve(__dirname, '..', '..', '.local', 'e2e-screenshots');
const TRANSCRIPT = path.resolve(__dirname, '..', '..', 'listening-private', 'transcripts', 'c10-t1-s1.json');
fs.mkdirSync(SHOTS, { recursive: true });
const sentences = JSON.parse(fs.readFileSync(TRANSCRIPT, 'utf8')).parts.flatMap((p) => p.segments.map((s) => s.text));

let failed = 0;
let total = 0;
const step = async (name, action) => {
    total += 1;
    try {
        await action();
        console.log(`  ok   ${name}`);
    } catch (error) {
        failed += 1;
        console.log(`  FAIL ${name}\n       ${String(error.message || error).split('\n')[0]}`);
    }
};
const assert = (condition, message) => {
    if (!condition) throw new Error(message);
};

(async () => {
    const login = await (await fetch(`${BASE}/api/v1/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: EMAIL, password: PASSWORD }) })).json();
    const headers = { 'content-type': 'application/json', Authorization: `Bearer ${login.data.access_token}` };
    const api = async (method, url, body) => (await (await fetch(`${BASE}/api/v1/listening/${url}`, { method, headers, body: body ? JSON.stringify(body) : undefined })).json()).data;
    const lesson = (await api('GET', 'lessons')).find((item) => item.key === 'cambridge-10-test-1-section-1');
    const state = await api('POST', `lessons/${lesson.id}/sessions/restart`, { difficulty: 'gap', mode: 'revise' });

    const browser = await chromium.launch({ executablePath: CHROME });
    const page = await browser.newPage({ viewport: { width: 1100, height: 820 } });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
    const where = () => {
        const url = new URL(page.url());
        return url.pathname + url.search;
    };
    const until = async (test, label) => {
        for (let i = 0; i < 60; i += 1) {
            if (await test()) return;
            await page.waitForTimeout(250);
        }
        throw new Error(`${label} (đang ở ${where()})`);
    };
    const shot = (name) => page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
    const answersFor = (idx) => {
        const units = sentences[idx].split(/\s+/);
        return state.segments[idx].parts.filter((part) => part.t === 'blank').map((part) => units[part.unit].replace(/^[^A-Za-z0-9£]+|[^A-Za-z0-9]+$/g, ''));
    };
    const blanks = page.locator('input[aria-label^="Chỗ trống"]');

    await page.goto(`${BASE}/auth/login`);
    await page.fill('form input >> nth=0', EMAIL);
    await page.fill('input[type=password]', PASSWORD);
    await page.keyboard.press('Enter');
    await page.waitForURL((url) => !url.pathname.startsWith('/auth'), { timeout: 30000 });

    await step('trang chủ: một nút Luyện tiếp, không còn nội dung cũ', async () => {
        await page.waitForSelector('button:has-text("Luyện tiếp")');
        const text = await page.locator('body').innerText();
        assert(!/HSK|Tiếng Trung/.test(text), 'vẫn còn nội dung cũ');
        await shot('g1-home');
    });
    await step('Luyện tiếp mở đúng bài, mặc định điền từ, tên riêng hiện sẵn', async () => {
        await page.click('button:has-text("Luyện tiếp")');
        await blanks.first().waitFor({ timeout: 30000 });
        assert((await blanks.count()) === answersFor(0).length, 'số ô khác dữ liệu');
        const text = await page.locator('body').innerText();
        assert(/World Tours/.test(text) && /Jamie/.test(text), 'không thấy tên riêng cho sẵn');
        await shot('g2-gap');
    });
    await step('bấm Gợi ý: chữ cái đầu hiện trong ô, bấm lần nữa có thông báo', async () => {
        await page.click('button:has-text("Gợi ý")');
        await until(async () => /·/.test((await blanks.first().getAttribute('placeholder')) || ''), 'không thấy gợi ý');
        await shot('g3-hint');
        await page.click('button:has-text("Gợi ý")');
        await page.waitForSelector('text=Gợi ý đang hiển thị');
    });
    await step('sai một ô: tô đỏ ô sai, giữ chữ đã gõ, tải lại vẫn còn', async () => {
        const right = answersFor(0);
        for (let i = 0; i < right.length; i += 1) await blanks.nth(i).fill(i === 0 ? 'zzzz' : right[i]);
        await blanks.last().press('Enter');
        await page.waitForSelector('button:has-text("Nộp lại")');
        assert(/gapWrong/.test(await blanks.first().getAttribute('class')), 'ô sai không được tô');
        await shot('g4-marks');
        await page.reload();
        await blanks.first().waitFor({ timeout: 30000 });
        assert((await blanks.first().inputValue()) === 'zzzz', 'mất câu trả lời sau khi tải lại');
    });
    await step('sửa đúng: hoàn thành 100%', async () => {
        await blanks.first().fill(answersFor(0)[0]);
        await blanks.first().press('Enter');
        await page.waitForSelector('text=100%');
    });
    await step('đổi qua lại giữa Chép cả câu và Điền từ', async () => {
        await page.waitForFunction(() => document.body.innerText.includes('Câu 2/'), null, { timeout: 15000 });
        await page.click('text=Chép cả câu');
        await page.waitForSelector('textarea');
        await page.click('.ant-segmented-item:has-text("Điền từ")');
        await blanks.first().waitFor();
    });
    await step('câu đánh vần: tên bị che, phần đánh vần phải điền', async () => {
        await page.locator('[role=list] button').nth(3).click();
        await page.waitForFunction(() => document.body.innerText.includes('Câu 4/'));
        const text = await page.locator('main, body').first().innerText();
        assert(text.includes('•••'), 'tên chưa bị che');
        assert(!/Ardleigh|A-R-D/.test(text), 'lộ đáp án');
        const right = answersFor(3);
        for (let i = 0; i < right.length; i += 1) await blanks.nth(i).fill(right[i].includes('-') ? 'Ardleigh' : right[i]);
        await blanks.last().press('Enter');
        await page.waitForSelector('text=100%');
        await shot('g5-spelled');
    });

    await step('nghe chép: lùi về danh sách, tiến lại vào bài, giữ bộ lọc', async () => {
        await page.goto(`${BASE}/listening`);
        await page.click('button:has-text("Section 2")');
        await until(() => where() === '/listening?section=2', 'bộ lọc không vào địa chỉ');
        await until(async () => (await page.locator('ul li', { hasText: 'Section 1 —' }).count()) === 0, 'danh sách không được lọc');
        await page.click('ul li a >> nth=0');
        await until(() => /^\/listening\/\d+/.test(where()), 'không vào bài');
        await page.waitForSelector('[role=list]', { timeout: 30000 });
        await page.goBack();
        await until(() => where() === '/listening?section=2', 'lùi không về danh sách');
        await page.waitForSelector('button:has-text("Section 2")');
        await page.goForward();
        await until(() => /^\/listening\/\d+/.test(where()), 'tiến không vào lại bài');
    });
    await step('speaking: chọn câu hỏi rồi lùi về danh sách, tiến lại, tải lại giữ nguyên', async () => {
        await page.goto(`${BASE}/speaking`);
        const questions = page.locator('button[class*=questionLink]');
        await questions.first().waitFor({ timeout: 30000 });
        const partOne = await questions.first().innerText();
        await page.click('.ant-segmented-item >> nth=1');
        await until(async () => where() === '/speaking?part=2' && (await questions.first().innerText()) !== partOne, 'đổi Part không đổi danh sách');
        await page.click('.ant-tabs-tab >> nth=1');
        await until(async () => /tab=progress/.test(where()) && (await page.locator('.ant-tabs-tab-active >> nth=0').innerText()) !== '', 'đổi tab thất bại');
        await page.click('.ant-tabs-tab >> nth=0');
        await until(async () => where() === '/speaking?part=2', 'không về tab luyện');
        await page.click('.ant-segmented-item >> nth=0');
        await until(async () => (await questions.first().innerText()) === partOne, 'không về Part 1');
        await page.goto(`${BASE}/speaking`);
        await questions.first().waitFor({ timeout: 30000 });
        const label = await questions.first().innerText();
        await questions.first().click();
        await until(() => /^\/speaking\?q=\d+/.test(where()), 'câu hỏi không vào địa chỉ');
        await page.waitForSelector(`h2:has-text("${label.slice(0, 25).replace(/"/g, '')}")`);
        await page.goBack();
        await until(async () => where() === '/speaking' && (await questions.count()) > 0, 'lùi không về danh sách câu hỏi');
        await page.goForward();
        await until(async () => /q=\d+/.test(where()) && (await page.locator('h2').count()) > 0, 'tiến không mở lại câu hỏi');
        await page.reload();
        await page.waitForSelector(`h2:has-text("${label.slice(0, 25).replace(/"/g, '')}")`, { timeout: 30000 });
    });
    await step('từ vựng: bắt đầu phiên rồi lùi/tiến không mất phiên', async () => {
        await page.goto(`${BASE}/vocab-practice`);
        await page.click('button:has-text("Bắt đầu luyện tập")');
        await until(() => where() === '/vocab-practice?view=session', 'phiên không vào địa chỉ');
        const typed = page.locator('textarea').first();
        await typed.waitFor({ timeout: 30000 });
        await typed.fill('draft kept');
        await page.goBack();
        await page.waitForSelector('button:has-text("Tiếp tục phiên đang làm")');
        await page.goForward();
        await until(async () => (await typed.isVisible()) && (await typed.inputValue()) === 'draft kept', 'mất nội dung đang gõ');
        await shot('g6-vocab');
    });
    await step('điện thoại 390px: ô điền từ không tràn ngang', async () => {
        await page.setViewportSize({ width: 390, height: 780 });
        await page.goto(`${BASE}/listening/${lesson.id}`);
        await blanks.first().waitFor({ timeout: 30000 });
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'tràn ngang');
        await shot('g7-mobile');
    });
    await step('không có lỗi JavaScript hay lỗi console', async () => {
        assert(errors.length === 0, errors.slice(0, 3).join(' || ').slice(0, 300));
    });

    await browser.close();
    console.log(`\n${total - failed}/${total} bước đạt`);
    process.exit(failed ? 1 : 0);
})();
