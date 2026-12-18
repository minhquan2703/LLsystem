import * as fs from 'fs';
import * as path from 'path';
import { createClient } from '@supabase/supabase-js';
import WebSocket from 'ws';
import { countWords, splitUnits } from '../src/modules/listening/dictation-grader';

const { Client } = require('pg');

interface BuiltWord {
    t: string;
}

interface BuiltSegment {
    idx: number;
    speaker: string | null;
    text: string;
    startMs: number;
    endMs: number;
    clip: string;
    confidence: number;
    words: BuiltWord[];
}

interface BuiltLesson {
    key: string;
    title: string;
    section: number;
    level: string | null;
    source: string;
    license: string;
    fullAudio: string;
    fullDurationMs: number;
    segments: BuiltSegment[];
}

const args = process.argv.slice(2);
const flag = (name: string): boolean => args.includes(name);
const option = (name: string, fallback: string): string => {
    const at = args.indexOf(name);
    return at >= 0 && args[at + 1] ? args[at + 1] : fallback;
};

const loadEnv = (): Record<string, string> => {
    const file = path.join(__dirname, '..', '.env');
    const env: Record<string, string> = { ...(process.env as Record<string, string>) };
    if (fs.existsSync(file)) {
        for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
            const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
            if (match && env[match[1]] === undefined) env[match[1]] = match[2].replace(/^["']|["']$/g, '');
        }
    }
    return env;
};

const fail = (message: string): never => {
    console.error(`LỖI: ${message}`);
    process.exit(1);
};

const coreWord = (unit: string): string =>
    unit.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '').replace(/[’']s$/, '');

const markNames = (lesson: BuiltLesson, names: string[]): number => {
    let marked = 0;
    const phrases = names.map((name) => name.split(' '));
    for (const segment of lesson.segments) {
        const units = splitUnits(segment.text).map(coreWord);
        for (const phrase of phrases) {
            for (let i = 0; i + phrase.length <= units.length; i++) {
                if (!phrase.every((word, k) => units[i + k] === word)) continue;
                phrase.forEach((_, k) => {
                    (segment.words[i + k] as BuiltWord & { name?: boolean }).name = true;
                    marked++;
                });
            }
        }
    }
    return marked;
};

const validate = (lesson: BuiltLesson, dir: string): void => {
    if (!lesson.key || !lesson.title || !lesson.segments?.length) fail(`lesson.json thiếu key/title/segments (${dir})`);
    lesson.segments.forEach((segment, position) => {
        if (segment.idx !== position) fail(`idx câu không liên tục tại vị trí ${position}`);
        if (segment.endMs <= segment.startMs) fail(`câu ${segment.idx}: endMs <= startMs`);
        const units = splitUnits(segment.text).length;
        if (units !== segment.words.length)
            fail(`câu ${segment.idx}: số từ đặc trưng (${segment.words.length}) khác số từ văn bản (${units})`);
        if (!fs.existsSync(path.join(dir, segment.clip))) fail(`thiếu file clip ${segment.clip}`);
    });
    if (!fs.existsSync(path.join(dir, lesson.fullAudio))) fail(`thiếu file ${lesson.fullAudio}`);
};

const main = async (): Promise<void> => {
    const env = loadEnv();
    const root = path.resolve(__dirname, option('--dir', '../../listening-private/build'));
    const bucket = env.SUPABASE_LISTENING_BUCKET || 'listening-private';
    const removeKey = option('--remove', '');
    const dryRun = flag('--dry-run');

    const db = new Client({
        host: env.DB_HOST,
        port: Number(env.DB_PORT),
        user: env.DB_USERNAME,
        password: env.DB_PASSWORD,
        database: env.DB_NAME,
        ssl: env.DB_SSL === 'false' ? false : { rejectUnauthorized: false },
    });
    const localRoot =
        env.LISTENING_STORAGE_DRIVER === 'local'
            ? path.resolve(env.LISTENING_STORAGE_DIR || path.join(__dirname, '..', '..', '.local', 'listening-storage'))
            : null;
    const supabase = localRoot
        ? null
        : createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { realtime: { transport: WebSocket as never } });

    const removeObjects = async (objectPaths: string[]): Promise<void> => {
        if (localRoot) {
            for (const objectPath of objectPaths) fs.rmSync(path.join(localRoot, bucket, objectPath), { force: true });
            return;
        }
        await supabase!.storage.from(bucket).remove(objectPaths);
    };

    if (removeKey) {
        await db.connect();
        const found = await db.query('SELECT id FROM listening_lessons WHERE key = $1', [removeKey]);
        if (found.rowCount === 0) fail(`không có bài key=${removeKey}`);
        const paths = (await db.query('SELECT "clipPath" FROM listening_segments WHERE "lessonId" = $1', [found.rows[0].id])).rows.map(
            (row: { clipPath: string }) => row.clipPath,
        );
        const lessonRow = (await db.query('SELECT "audioPath" FROM listening_lessons WHERE id = $1', [found.rows[0].id])).rows[0];
        await db.query('DELETE FROM listening_lessons WHERE id = $1', [found.rows[0].id]);
        await removeObjects([...paths, lessonRow.audioPath]);
        console.log(`Đã xóa bài ${removeKey} (${paths.length} clip).`);
        await db.end();
        return;
    }

    const namesFile = path.join(root, '..', 'names.json');
    const names: Record<string, string[]> = fs.existsSync(namesFile) ? JSON.parse(fs.readFileSync(namesFile, 'utf8')) : {};
    const only = option('--only', '').split(',').filter(Boolean);
    const skipUpload = flag('--no-upload');

    const dirs = fs
        .readdirSync(root, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && fs.existsSync(path.join(root, entry.name, 'lesson.json')))
        .filter((entry) => only.length === 0 || only.includes(entry.name))
        .map((entry) => path.join(root, entry.name));
    if (dirs.length === 0) fail(`không tìm thấy lesson.json trong ${root}`);

    const lessons = dirs.map((dir) => ({ dir, lesson: JSON.parse(fs.readFileSync(path.join(dir, 'lesson.json'), 'utf8')) as BuiltLesson }));
    lessons.forEach(({ dir, lesson }) => validate(lesson, dir));
    lessons.forEach(({ lesson }) => markNames(lesson, names[lesson.key] ?? []));
    lessons.forEach(({ lesson }) => {
        const low = lesson.segments.filter((s) => s.confidence < 0.55).length;
        console.log(`- ${lesson.key}: ${lesson.segments.length} câu, ${low} câu độ tin cậy thấp`);
    });
    if (dryRun) {
        console.log('Dry-run: dữ liệu hợp lệ, không ghi gì.');
        return;
    }

    if (localRoot) {
        fs.mkdirSync(path.join(localRoot, bucket), { recursive: true });
    } else {
        const buckets = await supabase!.storage.listBuckets();
        if (buckets.error) fail(`không liệt kê được bucket: ${buckets.error.message}`);
        const existing = buckets.data?.find((item) => item.name === bucket);
        if (!existing) {
            const created = await supabase!.storage.createBucket(bucket, { public: false });
            if (created.error) fail(`không tạo được bucket ${bucket}: ${created.error.message}`);
            console.log(`Đã tạo bucket private ${bucket}`);
        } else if (existing.public) {
            const updated = await supabase!.storage.updateBucket(bucket, { public: false });
            if (updated.error) fail(`không đặt được bucket ${bucket} về private: ${updated.error.message}`);
            console.log(`Đã đặt bucket ${bucket} về private`);
        }
    }

    await db.connect();
    const tables = await db.query(`SELECT to_regclass('public.listening_lessons') AS t`);
    if (!tables.rows[0].t) fail('chưa có bảng listening_lessons: hãy chạy backend một lần để TypeORM tạo bảng rồi chạy lại');

    for (const { dir, lesson } of lessons) {
        const upload = async (objectPath: string, file: string, contentType: string): Promise<void> => {
            if (skipUpload) return;
            const content = fs.readFileSync(path.join(dir, file));
            if (localRoot) {
                const target = path.join(localRoot, bucket, objectPath);
                fs.mkdirSync(path.dirname(target), { recursive: true });
                fs.writeFileSync(target, content);
                return;
            }
            for (let attempt = 1; ; attempt++) {
                const { error } = await supabase!.storage.from(bucket).upload(objectPath, content, { contentType, upsert: true });
                if (!error) return;
                if (attempt >= 5) fail(`upload ${objectPath} thất bại sau ${attempt} lần: ${error.message}`);
                console.log(`  thử lại ${objectPath} (lần ${attempt + 1}): ${error.message}`);
                await new Promise((resolve) => setTimeout(resolve, 2000 * attempt));
            }
        };
        const audioPath = `${lesson.key}/full.mp3`;
        await upload(audioPath, lesson.fullAudio, 'audio/mpeg');
        for (const segment of lesson.segments) {
            await upload(`${lesson.key}/clips/${String(segment.idx + 1).padStart(3, '0')}.mp3`, segment.clip, 'audio/mpeg');
        }

        const wordCount = lesson.segments.reduce((sum, segment) => sum + countWords(segment.text), 0);
        try {
            await db.query('BEGIN');
            const upserted = await db.query(
                `INSERT INTO listening_lessons (key, title, section, level, source, license, "audioPath", "durationMs", "segmentCount", "wordCount", status)
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'published')
                 ON CONFLICT (key) DO UPDATE SET title = EXCLUDED.title, section = EXCLUDED.section, level = EXCLUDED.level,
                   source = EXCLUDED.source, license = EXCLUDED.license, "audioPath" = EXCLUDED."audioPath",
                   "durationMs" = EXCLUDED."durationMs", "segmentCount" = EXCLUDED."segmentCount",
                   "wordCount" = EXCLUDED."wordCount", status = 'published', "updatedAt" = now()
                 RETURNING id`,
                [
                    lesson.key,
                    lesson.title,
                    lesson.section,
                    lesson.level,
                    lesson.source,
                    lesson.license,
                    audioPath,
                    lesson.fullDurationMs,
                    lesson.segments.length,
                    wordCount,
                ],
            );
            const lessonId: number = upserted.rows[0].id;
            for (const segment of lesson.segments) {
                await db.query(
                    `INSERT INTO listening_segments ("lessonId", idx, speaker, text, "startMs", "endMs", "clipPath", "wordCount", confidence, words)
                     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb)
                     ON CONFLICT ("lessonId", idx) DO UPDATE SET speaker = EXCLUDED.speaker, text = EXCLUDED.text, "startMs" = EXCLUDED."startMs",
                       "endMs" = EXCLUDED."endMs", "clipPath" = EXCLUDED."clipPath", "wordCount" = EXCLUDED."wordCount",
                       confidence = EXCLUDED.confidence, words = EXCLUDED.words`,
                    [
                        lessonId,
                        segment.idx,
                        segment.speaker,
                        segment.text,
                        segment.startMs,
                        segment.endMs,
                        `${lesson.key}/clips/${String(segment.idx + 1).padStart(3, '0')}.mp3`,
                        countWords(segment.text),
                        segment.confidence,
                        JSON.stringify(segment.words),
                    ],
                );
            }
            const removed = await db.query('DELETE FROM listening_segments WHERE "lessonId" = $1 AND idx >= $2', [
                lessonId,
                lesson.segments.length,
            ]);
            await db.query('COMMIT');
            console.log(
                `Đã nạp ${lesson.key}: ${lesson.segments.length} câu, ${wordCount} từ${removed.rowCount ? `, xóa ${removed.rowCount} câu thừa` : ''}`,
            );
        } catch (error) {
            await db.query('ROLLBACK');
            throw error;
        }
    }
    await db.end();
};

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
