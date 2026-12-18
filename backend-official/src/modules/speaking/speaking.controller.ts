import { Controller, Post, Get, Delete, Body, Param, Query, Req } from '@nestjs/common';
import { ParseIdPipe } from '@/core/parse-id.pipe';
import { Request } from 'express';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { SpeakingService } from '@/modules/speaking/speaking.service';
import { SubmitSpeakingAttemptDto } from '@/modules/speaking/dto/submit-speaking-attempt.dto';
import { ResponseMessage } from '@/decorator/customize';

interface IAuthRequest extends Request {
    user: { _id: string; username: string }
}

@Controller('speaking')
export class SpeakingController {
    constructor(private readonly speakingService: SpeakingService) {}

    @Get('questions')
    @ResponseMessage('Lấy danh sách câu hỏi speaking thành công')
    getQuestions(@Query('part') part?: string) {
        const parsedPart = part ? parseInt(part, 10) : undefined;
        return this.speakingService.getQuestions(parsedPart);
    }

    @Post('attempts')
    @ResponseMessage('Chấm bài speaking thành công')
    //giới hạn riêng vì mỗi lần gọi tốn 1 request Gemini (chi phí + rủi ro spam)
    @Throttle({ default: { limit: 10, ttl: 60000 } })
    submitAttempt(@Req() req: IAuthRequest, @Body() submitSpeakingAttemptDto: SubmitSpeakingAttemptDto) {
        return this.speakingService.submitAttempt(req.user._id, submitSpeakingAttemptDto);
    }

    @Get('attempts')
    @ResponseMessage('Lấy lịch sử speaking thành công')
    getHistory(@Req() req: IAuthRequest) {
        return this.speakingService.getHistory(req.user._id);
    }

    @Get('attempts/:id')
    @ResponseMessage('Lấy attempt speaking thành công')
    //frontend poll endpoint này mỗi 3s để chờ prosody xử lý xong — không nên giới hạn
    @SkipThrottle()
    getAttemptById(@Req() req: IAuthRequest, @Param('id', ParseIdPipe) id: number) {
        return this.speakingService.getAttemptById(req.user._id, id);
    }

    @Get('progress')
    @ResponseMessage('Lấy tiến độ speaking thành công')
    getProgress(@Req() req: IAuthRequest, @Query('weeks') weeks?: string) {
        //giá trị không phải số hoặc ngoài khoảng hợp lý thì dùng mặc định / kẹp lại, tránh ngày không hợp lệ gây lỗi 500
        const parsed = Number.parseInt(weeks ?? '', 10);
        const parsedWeeks = Number.isFinite(parsed) ? Math.min(Math.max(parsed, 1), 104) : 12;
        return this.speakingService.getProgress(req.user._id, parsedWeeks);
    }

    @Delete('attempts/:id')
    @ResponseMessage('Xóa bài speaking thành công')
    deleteAttempt(@Req() req: IAuthRequest, @Param('id', ParseIdPipe) id: number) {
        return this.speakingService.deleteAttempt(req.user._id, id);
    }
}
