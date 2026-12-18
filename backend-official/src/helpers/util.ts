import * as bcrypt from 'bcrypt';
import { createHash, timingSafeEqual } from 'crypto';

const SALT_ROUNDS = 10;

export const hashPasswordHelper = async (plainPassword: string) => {
    return await bcrypt.hash(plainPassword, SALT_ROUNDS);
}

export const comparePasswordHelper = async (plainPassword: string, hashedPassword: string) => {
    return await bcrypt.compare(plainPassword, hashedPassword);
}

//bcrypt only reads the first 72 bytes, and two tokens of the same user start the same way,
//so tokens are hashed with SHA-256 over the whole string
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export const isSameToken = (token: string, storedHash: string) => {
    const given = Buffer.from(hashToken(token));
    const stored = Buffer.from(storedHash);
    return given.length === stored.length && timingSafeEqual(given, stored);
}
