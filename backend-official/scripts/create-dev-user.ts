import * as fs from 'fs';
import * as path from 'path';

const { Client } = require('pg');
const bcrypt = require('bcrypt');

const args = process.argv.slice(2);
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

const main = async (): Promise<void> => {
    const env = loadEnv();
    const email = option('--email', 'dev@llsystem.local');
    const password = option('--password', 'Dev@2026');
    const name = option('--name', 'Dev Learner');
    const db = new Client({
        host: env.DB_HOST,
        port: Number(env.DB_PORT),
        user: env.DB_USERNAME,
        password: env.DB_PASSWORD,
        database: env.DB_NAME,
        ssl: env.DB_SSL === 'false' ? false : { rejectUnauthorized: false },
    });
    await db.connect();
    if (args.includes('--remove')) {
        const owner = 'SELECT id::text FROM users WHERE email = $1';
        for (const table of ['dictation_attempts', 'dictation_sessions']) {
            await db.query(`DELETE FROM ${table} WHERE "userId"::text IN (${owner})`, [email]);
        }
        const removed = await db.query('DELETE FROM users WHERE email = $1', [email]);
        console.log(`Đã xóa ${removed.rowCount} người dùng ${email}`);
        await db.end();
        return;
    }
    const hash = await bcrypt.hash(password, 10);
    await db.query(
        `INSERT INTO users (name, email, password, role, "accountType", "learnLang", "transLang", "isActive")
         VALUES ($1, $2, $3, 'USER', 'LOCAL', 'en', 'vi', true)
         ON CONFLICT (email) DO UPDATE SET password = EXCLUDED.password, name = EXCLUDED.name, "isActive" = true`,
        [name, email, hash],
    );
    console.log(`Tài khoản sẵn sàng: ${email} / ${password}`);
    await db.end();
};

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
