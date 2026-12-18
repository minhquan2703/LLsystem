import * as fs from 'fs';
import * as path from 'path';

const { Client } = require('pg');

interface VocabEntry {
    lemma: string;
    pos: string;
    level: string;
    tier: string;
    glossEn: string;
    glossVi: string;
    synonyms: string[];
    example: string;
    topic: string;
}

const DATA_DIR = path.join(__dirname, '..', 'data', 'vocab');
const POS = ['noun', 'verb', 'adj', 'adv'];
const LEVELS = ['A2', 'B1', 'B2', 'C1', 'C2'];
const TIERS = ['obvious', 'academic'];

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

//one line per sense: lemma|pos|level|tier|glossEn|glossVi|synonyms|example
const readEntries = (): { entries: VocabEntry[]; errors: string[] } => {
    const entries: VocabEntry[] = [];
    const errors: string[] = [];
    const seen = new Map<string, string>();
    for (const file of fs.readdirSync(DATA_DIR).filter((name) => name.endsWith('.txt')).sort()) {
        const topic = path.basename(file, '.txt');
        const lines = fs.readFileSync(path.join(DATA_DIR, file), 'utf8').split(/\r?\n/);
        lines.forEach((line, index) => {
            if (!line.trim() || line.startsWith('#')) return;
            const where = `${file}:${index + 1}`;
            const parts = line.split('|').map((part) => part.trim());
            if (parts.length !== 8 || parts.some((part) => !part)) {
                errors.push(`${where} needs 8 filled columns`);
                return;
            }
            const [lemma, pos, level, tier, glossEn, glossVi, synonymText, example] = parts;
            const synonyms = synonymText.split(',').map((item) => item.trim()).filter(Boolean);
            const key = `${lemma}|${pos}`;
            if (!POS.includes(pos)) errors.push(`${where} unknown pos ${pos}`);
            if (!LEVELS.includes(level)) errors.push(`${where} unknown level ${level}`);
            if (!TIERS.includes(tier)) errors.push(`${where} unknown tier ${tier}`);
            if (synonyms.length < 2) errors.push(`${where} needs at least 2 synonyms`);
            if (synonyms.some((item) => item.toLowerCase() === lemma.toLowerCase())) errors.push(`${where} synonym repeats the word`);
            if (new Set(synonyms.map((item) => item.toLowerCase())).size !== synonyms.length) errors.push(`${where} duplicate synonym`);
            //the stem check also accepts forms like "studies" or "relied"
            const stem = lemma.toLowerCase().slice(0, Math.max(3, lemma.length - 2));
            if (!example.toLowerCase().includes(stem)) errors.push(`${where} example does not use "${lemma}"`);
            if (seen.has(key)) errors.push(`${where} "${lemma}" (${pos}) already in ${seen.get(key)}`);
            seen.set(key, where);
            entries.push({ lemma, pos, level, tier, glossEn, glossVi, synonyms, example, topic });
        });
    }
    return { entries, errors };
};

const main = async (): Promise<void> => {
    const { entries, errors } = readEntries();
    if (errors.length) {
        console.error(errors.join('\n'));
        throw new Error(`${errors.length} problems in the data files, nothing was written`);
    }

    const client = new Client(databaseConfig());
    await client.connect();
    try {
        await client.query('BEGIN');
        const existing = await client.query(
            'SELECT w.lemma, s.pos FROM english_word_senses s JOIN english_words w ON w.id = s."wordId"',
        );
        const known = new Set<string>(existing.rows.map((row: { lemma: string; pos: string }) => `${row.lemma}|${row.pos}`));
        const fresh = entries.filter((entry) => !known.has(`${entry.lemma}|${entry.pos}`));

        for (const entry of fresh) {
            const word = await client.query(
                `INSERT INTO english_words (lemma, level) VALUES ($1, $2)
                 ON CONFLICT (lemma) DO UPDATE SET lemma = EXCLUDED.lemma
                 RETURNING id`,
                [entry.lemma, entry.level],
            );
            await client.query(
                `INSERT INTO english_word_senses ("wordId", pos, "glossEn", "glossVi", synonyms, "contextTags", tier, "exampleEn")
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
                [word.rows[0].id, entry.pos, entry.glossEn, entry.glossVi, entry.synonyms, [entry.topic], entry.tier, entry.example],
            );
        }

        await client.query(dryRun ? 'ROLLBACK' : 'COMMIT');
        console.log(`${entries.length} entries in files, ${entries.length - fresh.length} already in database`);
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
