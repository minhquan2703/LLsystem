import { Body, Controller, Get, Param, ParseIntPipe, Post, Query, Request } from '@nestjs/common';
import { IsIn } from 'class-validator';
import { CardKind, StudyService } from './study.service';

interface IAuthRequest {
    user: { _id: string };
}

export class CardAnswerDto {
    //1 forgot, 2 hard, 3 remembered, 4 easy
    @IsIn([1, 2, 3, 4])
    rating: number;
}

@Controller('study')
export class StudyController {
    constructor(private readonly study: StudyService) {}

    @Get('today')
    today(@Request() req: IAuthRequest) {
        return this.study.getToday(req.user._id);
    }

    @Get('cards')
    cards(@Request() req: IAuthRequest, @Query('kind') kind: CardKind) {
        return this.study.getCards(req.user._id, kind === 'new' ? 'new' : 'review');
    }

    @Post('cards/:senseId')
    answer(@Request() req: IAuthRequest, @Param('senseId', ParseIntPipe) senseId: number, @Body() dto: CardAnswerDto) {
        return this.study.answer(req.user._id, senseId, dto.rating);
    }
}
