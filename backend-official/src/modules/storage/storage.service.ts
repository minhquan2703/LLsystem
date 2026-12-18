import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { AppErrorCode } from '@/common/errors.enum';
import WebSocket from 'ws';
import * as fs from 'fs';
import * as path from 'path';
import { createHmac, timingSafeEqual } from 'crypto';

const MIME_TYPE_TO_EXTENSION: Record<string, string> = {
    'audio/webm': 'webm',
    'audio/ogg': 'ogg',
    'audio/mp4': 'm4a',
    'audio/mpeg': 'mp3',
    'audio/wav': 'wav',
};

@Injectable()
export class StorageService {
    private readonly logger = new Logger(StorageService.name);
    private readonly supabase: SupabaseClient | null;

    constructor(private readonly configService: ConfigService) {
        const supabaseUrl = this.configService.get<string>('SUPABASE_URL');
        const serviceRoleKey = this.configService.get<string>('SUPABASE_SERVICE_ROLE_KEY');

        //Node < 22 không có WebSocket gốc; supabase-js yêu cầu truyền transport (chỉ dùng "ws" khi thiếu)
        const needsWsTransport = typeof (globalThis as { WebSocket?: object }).WebSocket === 'undefined';
        this.supabase = supabaseUrl && serviceRoleKey
            ? createClient(supabaseUrl, serviceRoleKey, needsWsTransport ? { realtime: { transport: WebSocket as never } } : undefined)
            : null;
    }

    async uploadSpeakingAudio(params: {
        userId: string;
        attemptId: number;
        buffer: Buffer;
        mimeType: string;
    }): Promise<string> {
        if (!this.supabase) {
            this.logger.error('Thiếu SUPABASE_URL hoặc SUPABASE_SERVICE_ROLE_KEY trong .env');
            throw new BadRequestException(AppErrorCode.SPEAKING_STORAGE_FAILED);
        }

        const bucket = this.configService.get<string>('SUPABASE_SPEAKING_BUCKET') ?? 'speaking-audio';
        const normalizedMimeType = params.mimeType.split(';')[0];
        const extension = MIME_TYPE_TO_EXTENSION[normalizedMimeType] ?? 'webm';
        const objectPath = `${params.userId}/${params.attemptId}.${extension}`;

        const { error } = await this.supabase.storage.from(bucket).upload(objectPath, params.buffer, {
            contentType: normalizedMimeType,
            upsert: false,
        });

        if (error) {
            this.logger.error(`Upload speaking audio thất bại: ${error.message}`);
            throw new BadRequestException(AppErrorCode.SPEAKING_STORAGE_FAILED);
        }

        const { data } = this.supabase.storage.from(bucket).getPublicUrl(objectPath);
        return data.publicUrl;
    }

    //xóa file audio theo public URL — best-effort, không chặn việc xóa record nếu thất bại
    async deleteSpeakingAudio(audioUrl: string | null): Promise<void> {
        if (!this.supabase || !audioUrl) {
            return;
        }

        const bucket = this.configService.get<string>('SUPABASE_SPEAKING_BUCKET') ?? 'speaking-audio';
        //object path là phần sau "/public/{bucket}/" trong public URL
        const marker = `/public/${bucket}/`;
        const markerIndex = audioUrl.indexOf(marker);
        if (markerIndex === -1) {
            return;
        }
        const objectPath = decodeURIComponent(audioUrl.slice(markerIndex + marker.length));

        const { error } = await this.supabase.storage.from(bucket).remove([objectPath]);
        if (error) {
            this.logger.warn(`Xóa speaking audio thất bại (bỏ qua): ${error.message}`);
        }
    }

    getListeningBucket(): string {
        return this.configService.get<string>('SUPABASE_LISTENING_BUCKET') ?? 'listening-private';
    }

    private get localRoot(): string | null {
        if (this.configService.get<string>('LISTENING_STORAGE_DRIVER') !== 'local') {
            return null;
        }
        return path.resolve(
            this.configService.get<string>('LISTENING_STORAGE_DIR') ?? path.join(process.cwd(), '..', '.local', 'listening-storage'),
        );
    }

    private localPath(bucket: string, objectPath: string): string | null {
        const root = this.localRoot;
        if (!root) {
            return null;
        }
        const base = path.resolve(root, bucket);
        const full = path.resolve(base, objectPath);
        return full.startsWith(base + path.sep) ? full : null;
    }

    private signLocal(bucket: string, objectPath: string, expires: number): string {
        const secret = this.configService.get<string>('JWT_SECRET') ?? 'llsystem-local-media';
        return createHmac('sha256', secret).update(`${bucket}\n${objectPath}\n${expires}`).digest('hex');
    }

    verifyLocalMedia(objectPath: string, expires: number, signature: string): string | null {
        const bucket = this.getListeningBucket();
        if (!Number.isFinite(expires) || expires * 1000 < Date.now() || !/^[0-9a-f]{64}$/.test(signature)) {
            return null;
        }
        const expected = Buffer.from(this.signLocal(bucket, objectPath, expires), 'hex');
        const given = Buffer.from(signature, 'hex');
        if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
            return null;
        }
        const full = this.localPath(bucket, objectPath);
        return full && fs.existsSync(full) ? full : null;
    }

    async ensurePrivateBucket(bucket: string): Promise<void> {
        const root = this.localRoot;
        if (root) {
            await fs.promises.mkdir(path.join(root, bucket), { recursive: true });
            return;
        }
        if (!this.supabase) {
            throw new BadRequestException(AppErrorCode.LISTENING_STORAGE_FAILED);
        }
        const { data, error: listError } = await this.supabase.storage.listBuckets();
        if (listError) {
            this.logger.error(`Liệt kê bucket thất bại: ${listError.message}`);
            throw new BadRequestException(AppErrorCode.LISTENING_STORAGE_FAILED);
        }
        const existing = data?.find((item) => item.name === bucket);
        if (existing) {
            if (existing.public) {
                const { error } = await this.supabase.storage.updateBucket(bucket, { public: false });
                if (error) {
                    this.logger.error(`Đặt bucket ${bucket} về private thất bại: ${error.message}`);
                    throw new BadRequestException(AppErrorCode.LISTENING_STORAGE_FAILED);
                }
            }
            return;
        }
        const { error } = await this.supabase.storage.createBucket(bucket, { public: false });
        if (error && !/already exists/i.test(error.message)) {
            this.logger.error(`Tạo bucket ${bucket} thất bại: ${error.message}`);
            throw new BadRequestException(AppErrorCode.LISTENING_STORAGE_FAILED);
        }
    }

    async uploadPrivateObject(bucket: string, objectPath: string, buffer: Buffer, contentType: string): Promise<void> {
        if (this.localRoot) {
            const full = this.localPath(bucket, objectPath);
            if (!full) {
                throw new BadRequestException(AppErrorCode.LISTENING_STORAGE_FAILED);
            }
            await fs.promises.mkdir(path.dirname(full), { recursive: true });
            await fs.promises.writeFile(full, buffer);
            return;
        }
        if (!this.supabase) {
            throw new BadRequestException(AppErrorCode.LISTENING_STORAGE_FAILED);
        }
        const { error } = await this.supabase.storage.from(bucket).upload(objectPath, buffer, { contentType, upsert: true });
        if (error) {
            this.logger.error(`Upload ${objectPath} thất bại: ${error.message}`);
            throw new BadRequestException(AppErrorCode.LISTENING_STORAGE_FAILED);
        }
    }

    async createSignedUrl(bucket: string, objectPath: string, expiresInSeconds: number, baseUrl?: string): Promise<string> {
        if (this.localRoot) {
            const full = this.localPath(bucket, objectPath);
            if (!full || !fs.existsSync(full)) {
                throw new BadRequestException(AppErrorCode.LISTENING_STORAGE_FAILED);
            }
            const expires = Math.floor(Date.now() / 1000) + expiresInSeconds;
            const base = this.configService.get<string>('PUBLIC_API_URL') ?? baseUrl ?? `http://localhost:${this.configService.get('PORT') ?? 8080}`;
            const query = new URLSearchParams({ p: objectPath, e: String(expires), s: this.signLocal(bucket, objectPath, expires) });
            return `${base}/api/v1/listening/media?${query.toString()}`;
        }
        if (!this.supabase) {
            throw new BadRequestException(AppErrorCode.LISTENING_STORAGE_FAILED);
        }
        const { data, error } = await this.supabase.storage.from(bucket).createSignedUrl(objectPath, expiresInSeconds);
        if (error || !data?.signedUrl) {
            this.logger.error(`Tạo signed URL cho ${objectPath} thất bại: ${error?.message ?? 'không có URL'}`);
            throw new BadRequestException(AppErrorCode.LISTENING_STORAGE_FAILED);
        }
        return data.signedUrl;
    }

    async removePrivateObjects(bucket: string, objectPaths: string[]): Promise<void> {
        if (objectPaths.length === 0) {
            return;
        }
        if (this.localRoot) {
            await Promise.all(
                objectPaths.map(async (objectPath) => {
                    const full = this.localPath(bucket, objectPath);
                    if (full) {
                        await fs.promises.rm(full, { force: true });
                    }
                }),
            );
            return;
        }
        if (!this.supabase) {
            return;
        }
        const { error } = await this.supabase.storage.from(bucket).remove(objectPaths);
        if (error) {
            this.logger.warn(`Xóa ${objectPaths.length} object thất bại (bỏ qua): ${error.message}`);
        }
    }
}
