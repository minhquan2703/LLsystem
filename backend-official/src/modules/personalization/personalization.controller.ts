import { Controller, Get, Req } from '@nestjs/common';
import { Request } from 'express';
import { PersonalizationService } from '@/modules/personalization/personalization.service';
import { ResponseMessage } from '@/decorator/customize';

interface IAuthRequest extends Request {
    user: { _id: string; username: string };
}

@Controller('personalization')
export class PersonalizationController {
    constructor(private readonly personalizationService: PersonalizationService) {}

    @Get('profile')
    @ResponseMessage('Lấy hồ sơ điểm yếu thành công')
    getProfile(@Req() req: IAuthRequest) {
        return this.personalizationService.getProfile(req.user._id);
    }

    @Get('recommendations')
    @ResponseMessage('Lấy gợi ý luyện tập thành công')
    getRecommendations(@Req() req: IAuthRequest) {
        return this.personalizationService.getRecommendations(req.user._id);
    }
}
