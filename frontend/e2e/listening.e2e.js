const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright-core');

const BASE = process.env.BASE_URL || 'http://localhost:8610';
const EMAIL = process.env.E2E_EMAIL || 'dev@llsystem.local';
const PASSWORD = process.env.E2E_PASSWORD || 'Dev@2026';
const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const SHOTS = process.env.SHOT_DIR || path.resolve(__dirname, '..', '..', '.local', 'e2e-screenshots');
const TRANSCRIPT = path.resolve(__dirname, '..', '..', 'listening-private', 'transcripts', 'c10-t1-s1.json');
const LESSON_TITLE = 'Self-drive tours';

fs.mkdirSync(SHOTS, { recursive: true });

const sentences = JSON.parse(fs.readFileSync(TRANSCRIPT, 'utf8')).parts.flatMap((part) => part.segments.map((segment) => segment.text));
const results = [];
const problems = [];

const assert = (condition, message) => {
    if (!condition) throw new Error(message);
};

const step = async (name, action) => {
    const started = Date.now();
    try {
        await action();
        results.push({ name, ok: true, ms: Date.now() - started });
        console.log(`  ok   ${name}`);
    } catch (error) {
        results.push({ name, ok: false, ms: Date.now() - started, error: String(error.message || error).split('\n')[0] });
        console.log(`  FAIL ${name}\n       ${String(error.message || error).split('\n')[0]}`);
    }
};

const apiToken = async () => {
    const res = await fetch(`${BASE}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: EMAIL, password: PASSWORD }),
    });
    const body = await res.json();
    assert(body.data && body.data.access_token, 'không đăng nhập được bằng API');
    return body.data.access_token;
};

const api = async (token, method, url, body) => {
    const res = await fetch(`${BASE}/api/v1${url}`, {
        method,
        headers: { 'content-type': 'application/json', Authorization: `Bearer ${token}` },
        body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, body: await res.json() };
};

const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });

const counterText = async (page) => (await page.locator('text=/Câu \\d+\\/\\d+/').first().innerText()).trim();
const currentNumber = async (page) => Number((await counterText(page)).match(/Câu (\d+)\//)[1]);

const waitCounter = (page, number) => page.waitForFunction((n) => document.body.innerText.includes(`Câu ${n}/`), number, { timeout: 15000 });

const submitText = async (page, text) => {
    await page.fill('textarea', text);
    await page.keyboard.press('Enter');
};

(async () => {
    const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--autoplay-policy=no-user-gesture-required'] });
    const context = await browser.newContext({ viewport: { width: 1100, height: 900 }, locale: 'vi-VN' });
    const page = await context.newPage();
    page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
    page.on('console', (message) => {
        if (message.type() === 'error' && !/favicon|Failed to load resource: the server responded with a status of (401|404)/.test(message.text())) problems.push(`console: ${message.text()}`);
    });
    const mediaStatuses = [];
    page.on('response', (response) => {
        if (/\/listening\/media|\/object\/sign\/listening-private\//.test(response.url())) mediaStatuses.push(response.status());
    });

    await page.addInitScript(() => window.localStorage.setItem('listening.difficulty', 'full'));
    const token = await apiToken();
    const lessons = await api(token, 'GET', '/listening/lessons');
    const lesson = lessons.body.data.find((item) => item.title.includes(LESSON_TITLE));
    assert(lesson, 'chưa nạp bài Cambridge vào cơ sở dữ liệu');
    await api(token, 'POST', `/listening/lessons/${lesson.id}/sessions/restart`, {});

    await step('chưa đăng nhập vào /listening thì chuyển về trang đăng nhập', async () => {
        const anonymous = await browser.newContext();
        const anonPage = await anonymous.newPage();
        await anonPage.goto(`${BASE}/listening`);
        await anonPage.waitForURL(/auth\/login/);
        await anonymous.close();
    });

    await step('đăng nhập bằng giao diện', async () => {
        await page.goto(`${BASE}/auth/login`);
        await page.fill('#login_username', EMAIL);
        await page.fill('#login_password', PASSWORD);
        await page.click('button[type=submit]');
        await page.waitForURL((url) => !url.pathname.startsWith('/auth/login'), { timeout: 20000 });
    });

    await step('trang chủ có thẻ Nghe chép và thanh điều hướng có liên kết', async () => {
        await page.goto(`${BASE}/`);
        await page.waitForSelector('text=Nghe chép chính tả');
        assert((await page.locator('a[href="/listening"]').count()) >= 1, 'thiếu liên kết /listening');
        await shot(page, '01-dashboard');
    });

    await step('danh sách bài hiện bài Cambridge và bộ lọc hoạt động', async () => {
        await page.goto(`${BASE}/listening`);
        await page.waitForSelector(`text=${LESSON_TITLE}`);
        await shot(page, '02-list');
        await page.click('button:has-text("Section 3")');
        await page.locator('ul li', { hasText: LESSON_TITLE }).first().waitFor({ state: 'detached', timeout: 10000 });
        await page.click('button:has-text("Tất cả")');
        await page.fill('input[placeholder="Tìm bài..."]', 'zzzz-khong-co');
        await page.waitForSelector('text=Không có bài phù hợp');
        await page.fill('input[placeholder="Tìm bài..."]', 'self-drive');
        await page.waitForSelector(`text=${LESSON_TITLE}`);
    });

    await step('mở bài: có ô gõ, thanh tiến độ đủ số câu, audio tải qua liên kết có chữ ký', async () => {
        await page.click('button:has-text("Bắt đầu"), button:has-text("Làm tiếp")');
        await page.waitForSelector('textarea');
        assert((await counterText(page)) === `Câu 1/${sentences.length}`, 'bộ đếm câu không đúng');
        await page.waitForFunction(() => document.body.innerText.includes('Chưa nghe lại') || document.body.innerText.includes('Đã nghe lại'));
        assert((await page.locator('[role=list] button').count()) === sentences.length, 'số vạch tiến độ khác số câu');
        for (let i = 0; i < 40 && !mediaStatuses.some((code) => code === 200 || code === 206); i += 1) await page.waitForTimeout(500);
        assert(mediaStatuses.some((code) => code === 200 || code === 206), `không có phản hồi audio hợp lệ: ${mediaStatuses.join(',')}`);
        await shot(page, '03-practice-start');
    });

    await step('chạm Ctrl để nghe lại tăng bộ đếm; −2s và tốc độ phát hoạt động', async () => {
        await page.waitForTimeout(800);
        await page.keyboard.down('Control');
        await page.keyboard.up('Control');
        await page.waitForSelector('text=/Đã nghe lại \\d+ lần/');
        await page.click('button:has-text("0.75×")');
        assert((await page.locator('button[aria-pressed=true]:has-text("0.75×")').count()) === 1, 'tốc độ 0.75 chưa được chọn');
        await page.click('button:has-text("1×")');
        await page.click('button:has-text("−2s")');
    });

    await step('nộp thiếu từ: hiện dấu sửa, KHÔNG lộ đáp án; sửa lại đúng thì hoàn thành', async () => {
        await submitText(page, 'good morning world tours my name is jammy how can i help');
        await page.waitForSelector('text=Chưa đúng, nghe lại');
        assert((await page.locator('p:text-is("Đáp án")').count()) === 0, 'đáp án bị lộ trước khi cho xem');
        assert((await page.locator('text=▢').count()) >= 1, 'thiếu ô trống đánh dấu từ thiếu');
        await shot(page, '04-marks');
        await submitText(page, sentences[0]);
        await page.waitForSelector('text=/Đúng rồi, bạn đã sửa được/');
        await page.waitForSelector('text=100%');
        await shot(page, '05-final-fixed');
    });

    await step('đúng thì tự chuyển sang câu 2 sau độ trễ', async () => {
        await waitCounter(page, 2);
    });

    await step('đổi sang "Xem đáp án ngay": nộp sai là hiện đáp án luôn', async () => {
        await page.click('label:has-text("Xem đáp án ngay")');
        await page.waitForTimeout(400);
        await submitText(page, 'good morning i want information');
        await page.waitForSelector('p:text-is("Đáp án")');
        const body = await page.locator('body').innerText();
        assert(/self-drive tours/.test(body), 'đáp án không hiện ở chế độ xem ngay');
        await shot(page, '06-immediate');
        await page.keyboard.press('Enter');
        await waitCounter(page, 3);
        await page.click('label:has-text("Sửa trước")');
    });

    await step('gợi ý (Alt+H) và xem đáp án (Alt+R) bằng phím tắt', async () => {
        await page.keyboard.press('Alt+h');
        await page.waitForFunction(() => /[A-Za-z]·+/.test(document.body.innerText), null, { timeout: 15000 });
        await page.fill('textarea', 'of course');
        await page.keyboard.press('Alt+r');
        await page.waitForSelector('text=Đã xem đáp án');
        await shot(page, '07-revealed');
        await page.keyboard.press('Enter');
        await waitCounter(page, 4);
    });

    await step('gõ rỗng không gửi lên máy chủ', async () => {
        await page.fill('textarea', '   ');
        assert(await page.locator('button:has-text("Nộp")').first().isDisabled(), 'nút Nộp không bị khóa khi ô trống');
    });

    await step('tải lại trang vẫn vào đúng câu và nhớ tiến độ', async () => {
        await page.reload();
        await page.waitForSelector('textarea');
        assert((await currentNumber(page)) === 4, 'sau khi tải lại không về câu 4');
        await page.waitForSelector('text=Đã xong 3');
        await shot(page, '08-after-reload');
    });

    await step('bản nháp đang gõ được giữ khi tải lại', async () => {
        await page.fill('textarea', 'draft survives reload');
        await page.waitForTimeout(600);
        await page.reload();
        await page.waitForSelector('textarea');
        assert((await page.inputValue('textarea')) === 'draft survives reload', 'bản nháp bị mất sau khi tải lại');
        await page.fill('textarea', '');
    });

    await step('nhảy sang câu khác bằng thanh tiến độ rồi quay lại', async () => {
        await page.locator('[role=list] button').nth(9).click();
        await waitCounter(page, 10);
        await page.locator('[role=list] button').nth(3).click();
        await waitCounter(page, 4);
        await page.locator('[role=list] button').nth(0).click();
        await waitCounter(page, 1);
        await page.waitForSelector('p:text-is("Đáp án")');
        await page.locator('[role=list] button').nth(3).click();
        await waitCounter(page, 4);
    });

    await step('làm hết các câu còn lại và thấy màn tổng kết', async () => {
        await page.click('label:has-text("Xem đáp án ngay")');
        await page.waitForTimeout(300);
        for (let guard = 0; guard < 40; guard += 1) {
            if (await page.locator('text=Vì sao bạn nghe sót?').count()) break;
            if (!(await page.locator('text=/Câu \\d+\\/\\d+/').count())) {
                await page.waitForTimeout(500);
                continue;
            }
            const number = await currentNumber(page);
            const finishedHere = (await page.locator('button:has-text("Câu tiếp"), button:has-text("Xem kết quả")').count()) > 0;
            if (!finishedHere) {
                const text = number % 7 === 0 ? sentences[number - 1].split(' ').slice(0, -2).join(' ') : sentences[number - 1];
                await submitText(page, text);
                await page.waitForSelector('button:has-text("Câu tiếp"), button:has-text("Xem kết quả")', { timeout: 15000 });
            }
            await page.keyboard.press('Enter');
            await page.waitForTimeout(250);
        }
        await page.waitForSelector('text=Vì sao bạn nghe sót?', { timeout: 20000 });
        await shot(page, '09-summary');
    });

    await step('tổng kết có đủ số liệu, thống kê âm học và toàn văn', async () => {
        const body = await page.locator('body').innerText();
        assert(/Đúng ngay lần đầu/.test(body) && /Lần nghe lại/.test(body), 'thiếu thẻ thống kê');
        assert(/Toàn bộ bài/.test(body), 'thiếu phần toàn văn');
        assert((await page.locator('details').count()) === sentences.length, 'số câu trong toàn văn khác số câu');
        await page.locator('details summary').first().click();
        await page.click('button:has-text("Nghe cả bài")');
        await page.waitForSelector('audio[controls]');
        const src = await page.getAttribute('audio[controls]', 'src');
        const head = await fetch(src, { headers: { Range: 'bytes=0-9' } });
        assert([200, 206].includes(head.status), `audio cả bài trả ${head.status}`);
    });

    await step('danh sách bài hiện "Xong" và hồ sơ nghe có số liệu', async () => {
        await page.goto(`${BASE}/listening`);
        await page.waitForSelector('text=/Xong · \\d+%/');
        await page.waitForSelector('text=Hồ sơ nghe của bạn');
        await shot(page, '10-list-after');
    });

    await step('điện thoại 390px: không tràn ngang ở danh sách, luyện và tổng kết', async () => {
        await api(token, 'POST', `/listening/lessons/${lesson.id}/sessions/restart`, {});
        const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'vi-VN', deviceScaleFactor: 2 });
        await phone.addInitScript(() => window.localStorage.setItem('listening.difficulty', 'full'));
        const mobile = await phone.newPage();
        await mobile.goto(`${BASE}/auth/login`);
        await mobile.fill('#login_username', EMAIL);
        await mobile.fill('#login_password', PASSWORD);
        await mobile.click('button[type=submit]');
        await mobile.waitForURL((url) => !url.pathname.startsWith('/auth/login'), { timeout: 20000 });
        const overflow = async (label) => {
            const wide = await mobile.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
            assert(!wide, `trang bị tràn ngang ở ${label}`);
        };
        await mobile.goto(`${BASE}/listening`);
        await mobile.waitForSelector(`text=${LESSON_TITLE}`);
        await overflow('danh sách');
        await shot(mobile, '11-mobile-list');
        await mobile.click('button:has-text("Bắt đầu"), button:has-text("Làm tiếp")');
        await mobile.waitForSelector('textarea');
        await overflow('màn luyện');
        await shot(mobile, '12-mobile-practice');
        await phone.close();
    });

    await step('địa chỉ không hợp lệ và bài không tồn tại', async () => {
        const bad = await page.goto(`${BASE}/listening/abc`);
        assert(bad.status() === 404, `/listening/abc trả ${bad.status()}`);
        await page.goto(`${BASE}/listening/987654`);
        await page.waitForSelector('text=Không tìm thấy bài nghe chép này');
        await shot(page, '13-lesson-not-found');
    });

    await step('không có lỗi JavaScript hay lỗi console bất thường', async () => {
        assert(problems.length === 0, problems.slice(0, 3).join(' | '));
    });

    await api(token, 'POST', `/listening/lessons/${lesson.id}/sessions/restart`, {});
    await browser.close();

    const failed = results.filter((item) => !item.ok);
    console.log(`\n${results.length - failed.length}/${results.length} bước đạt`);
    if (failed.length) {
        failed.forEach((item) => console.log(`  FAIL ${item.name}: ${item.error}`));
        process.exit(1);
    }
})().catch((error) => {
    console.error(error);
    process.exit(1);
});
