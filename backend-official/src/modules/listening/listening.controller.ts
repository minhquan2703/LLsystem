import { Body, Controller, Delete, Get, NotFoundException, Param, Patch, Post, Query, Req, Res } from '@nestjs/common';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { Request, Response } from 'express';
import { ParseIdPipe } from '@/core/parse-id.pipe';
import { ParseIndexPipe } from '@/core/parse-index.pipe';
import { Public, ResponseMessage } from '@/decorator/customize';
import { AppErrorCode } from '@/common/errors.enum';
import { StorageService } from '@/modules/storage/storage.service';
import { ListeningService } from './listening.service';
import { ListLessonsQueryDto } from './dto/list-lessons.query.dto';
import { StartSessionDto } from './dto/start-session.dto';
import { UpdateSessionDto } from './dto/update-session.dto';
import { RevealDto, SubmitAttemptDto } from './dto/attempt-telemetry.dto';

interface IAuthRequest extends Request {
    user: { _id: string; username: string };
}

const requestOrigin = (req: Request): string => {
    const forwardedHost = req.headers['x-forwarded-host'];
    const forwardedProto = req.headers['x-forwarded-proto'];
    const host = (Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost) ?? req.get('host') ?? 'localhost';
    const proto = (Array.isArray(forwardedProto) ? forwardedProto[0] : forwardedProto) ?? req.protocol;
    return `${proto.split(',')[0].trim()}://${host.split(',')[0].trim()}`;
};

@Controller('listening')
export class ListeningController {
    constructor(
        private readonly listeningService: ListeningService,
        private readonly storage: StorageService,
    ) {}

    @Public()
    @SkipThrottle()
    @Get('media')
    streamMedia(@Query('p') objectPath: string, @Query('e') expires: string, @Query('s') signature: string, @Res() res: Response) {
        const file =
            typeof objectPath === 'string' ? this.storage.verifyLocalMedia(objectPath, Number(expires), String(signature ?? '')) : null;
        if (!file) {
            throw new NotFoundException(AppErrorCode.LISTENING_STORAGE_FAILED);
        }
        res.sendFile(file, {
            headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'private, max-age=3600', 'Accept-Ranges': 'bytes' },
        });
    }

    @Get('lessons')
    @ResponseMessage('Lấy danh sách bài nghe chép thành công')
    listLessons(@Req() req: IAuthRequest, @Query() query: ListLessonsQueryDto) {
        return this.listeningService.listLessons(req.user._id, query);
    }

    @Post('lessons/:lessonId/sessions')
    @ResponseMessage('Bắt đầu hoặc tiếp tục phiên nghe chép thành công')
    @Throttle({ default: { limit: 30, ttl: 60000 } })
    startSession(@Req() req: IAuthRequest, @Param('lessonId', ParseIdPipe) lessonId: number, @Body() dto: StartSessionDto) {
        return this.listeningService.startSession(req.user._id, lessonId, dto.mode, dto.difficulty);
    }

    @Post('lessons/:lessonId/sessions/restart')
    @ResponseMessage('Làm lại bài nghe chép thành công')
    @Throttle({ default: { limit: 10, ttl: 60000 } })
    restartLesson(@Req() req: IAuthRequest, @Param('lessonId', ParseIdPipe) lessonId: number, @Body() dto: StartSessionDto) {
        return this.listeningService.restartLesson(req.user._id, lessonId, dto.mode, dto.difficulty);
    }

    @Get('profile')
    @ResponseMessage('Lấy hồ sơ nghe thành công')
    getProfile(@Req() req: IAuthRequest) {
        return this.listeningService.getProfile(req.user._id);
    }

    @Get('sessions/:id')
    @ResponseMessage('Lấy phiên nghe chép thành công')
    getSession(@Req() req: IAuthRequest, @Param('id', ParseIdPipe) id: number) {
        return this.listeningService.getSessionState(req.user._id, id);
    }

    @Patch('sessions/:id')
    @ResponseMessage('Cập nhật phiên nghe chép thành công')
    updateSession(@Req() req: IAuthRequest, @Param('id', ParseIdPipe) id: number, @Body() dto: UpdateSessionDto) {
        return this.listeningService.updateSession(req.user._id, id, dto);
    }

    @Delete('sessions/:id')
    @ResponseMessage('Xóa phiên nghe chép thành công')
    deleteSession(@Req() req: IAuthRequest, @Param('id', ParseIdPipe) id: number) {
        return this.listeningService.deleteSession(req.user._id, id);
    }

    @Get('sessions/:id/summary')
    @ResponseMessage('Lấy tổng kết nghe chép thành công')
    getSummary(@Req() req: IAuthRequest, @Param('id', ParseIdPipe) id: number) {
        return this.listeningService.getSummary(req.user._id, id);
    }

    @Get('sessions/:id/full-audio')
    @ResponseMessage('Lấy audio cả bài thành công')
    getFullAudio(@Req() req: IAuthRequest, @Param('id', ParseIdPipe) id: number) {
        return this.listeningService.getFullAudio(req.user._id, id, requestOrigin(req));
    }

    @Get('sessions/:id/segments/:idx/audio')
    @ResponseMessage('Lấy audio câu thành công')
    @Throttle({ default: { limit: 240, ttl: 60000 } })
    getSegmentAudio(@Req() req: IAuthRequest, @Param('id', ParseIdPipe) id: number, @Param('idx', ParseIndexPipe) idx: number) {
        return this.listeningService.getSegmentAudio(req.user._id, id, idx, requestOrigin(req));
    }

    @Get('sessions/:id/segments/:idx/hint')
    @ResponseMessage('Lấy gợi ý thành công')
    getHint(@Req() req: IAuthRequest, @Param('id', ParseIdPipe) id: number, @Param('idx', ParseIndexPipe) idx: number) {
        return this.listeningService.getHint(req.user._id, id, idx);
    }

    @Post('sessions/:id/segments/:idx/attempts')
    @ResponseMessage('Chấm câu nghe chép thành công')
    @Throttle({ default: { limit: 60, ttl: 60000 } })
    submitAttempt(
        @Req() req: IAuthRequest,
        @Param('id', ParseIdPipe) id: number,
        @Param('idx', ParseIndexPipe) idx: number,
        @Body() dto: SubmitAttemptDto,
    ) {
        const { typedText, answers, ...telemetry } = dto;
        return this.listeningService.submitAttempt(req.user._id, id, idx, typedText ?? '', telemetry, answers);
    }

    @Post('sessions/:id/segments/:idx/reveal')
    @ResponseMessage('Xem đáp án thành công')
    @Throttle({ default: { limit: 60, ttl: 60000 } })
    revealSegment(
        @Req() req: IAuthRequest,
        @Param('id', ParseIdPipe) id: number,
        @Param('idx', ParseIndexPipe) idx: number,
        @Body() dto: RevealDto,
    ) {
        const { typedText, answers, ...telemetry } = dto;
        return this.listeningService.revealSegment(req.user._id, id, idx, typedText, telemetry, answers);
    }
}
