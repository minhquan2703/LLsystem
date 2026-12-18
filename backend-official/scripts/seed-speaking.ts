import * as fs from 'fs';
import * as path from 'path';

const { Client } = require('pg');

interface Question {
    part: number;
    topic: string;
    text: string;
    points: string[] | null;
}

const DATA_FILE = path.join(__dirname, '..', 'data', 'speaking', 'questions.txt');
const dryRun = process.argv.includes('--dry-run');

//same DB_* variables the app reads from .env
const databaseConfig = () => {
    const file = path.join(__dirname, '..', '.env');
    const env: Record<string, string> = { ...(process.env as Record<string, string>) };
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
        const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
        if (match && env[match[1]] === undefined) env[match[1]] = match[2].replace(/^["']|["']$/g, '');
    }
    return {
        host: env.DB_HOST,
        port: Number(env.DB_PORT),
        user: env.DB_USERNAME,
        password: env.DB_PASSWORD,
        database: env.DB_NAME,
        ssl: env.DB_SSL === 'false' ? false : { rejectUnauthorized: false },
    };
};

//one line per question: part|topic|question|points
const readQuestions = (): Question[] => {
    const questions: Question[] = [];
    const seen = new Set<string>();
    fs.readFileSync(DATA_FILE, 'utf8').split(/\r?\n/).forEach((line, index) => {
        if (!line.trim() || line.startsWith('#')) return;
        const [partText, topic, text, pointText] = line.split('|').map((value) => value.trim());
        const part = Number(partText);
        const points = pointText ? pointText.split(';').map((value) => value.trim()) : null;
        const valid = [1, 2, 3].includes(part) && topic && text && (part === 2) === Boolean(points) && !seen.has(text);
        if (!valid) throw new Error(`questions.txt:${index + 1} is not valid or is repeated`);
        seen.add(text);
        questions.push({ part, topic, text, points });
    });
    return questions;
};

const main = async (): Promise<void> => {
    const questions = readQuestions();
    const client = new Client(databaseConfig());
    await client.connect();
    try {
        await client.query('BEGIN');
        const existing = await client.query('SELECT "questionText", "orderIndex" FROM speaking_questions');
        const known = new Set<string>(existing.rows.map((row: { questionText: string }) => row.questionText));
        const fresh = questions.filter((question) => !known.has(question.text));
        const lastOrder = existing.rows.reduce((max: number, row: { orderIndex: number }) => Math.max(max, row.orderIndex), 0);

        for (const [index, question] of fresh.entries()) {
            await client.query(
                `INSERT INTO speaking_questions (part, topic, "questionText", "cueCardPoints", language, "orderIndex")
                 VALUES ($1, $2, $3, $4, 'en', $5)`,
                [question.part, question.topic, question.text, question.points && JSON.stringify(question.points), lastOrder + index + 1],
            );
        }

        await client.query(dryRun ? 'ROLLBACK' : 'COMMIT');
        console.log(`${questions.length} questions in file, ${questions.length - fresh.length} already in database`);
        console.log(dryRun ? `${fresh.length} would be added (dry run)` : `${fresh.length} added`);
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        await client.end();
    }
};

main().catch((error: Error) => {
    console.error(error.message);
    process.exit(1);
});
