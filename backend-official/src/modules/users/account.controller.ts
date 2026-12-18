import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Request } from '@nestjs/common';
import { SessionsService } from '@/modules/users/sessions.service';
import { Throttle } from '@nestjs/throttler';
import { UsersService } from '@/modules/users/users.service';
import { ChangeOwnPasswordDto, UpdateProfileDto } from '@/modules/users/dto/update-user.dto';

interface IAuthRequest {
    user: { _id: string; sid: string };
}

@Controller('account')
export class AccountController {
    constructor(
        private readonly usersService: UsersService,
        private readonly sessions: SessionsService,
    ) {}

    @Get()
    get(@Request() req: IAuthRequest) {
        return this.usersService.findOne(req.user._id);
    }

    @Patch()
    update(@Request() req: IAuthRequest, @Body() dto: UpdateProfileDto) {
        return this.usersService.updateProfile(req.user._id, dto);
    }

    @Post('password')
    @Throttle({ default: { limit: 5, ttl: 60000 } })
    changePassword(@Request() req: IAuthRequest, @Body() dto: ChangeOwnPasswordDto) {
        return this.usersService.changeOwnPassword(req.user._id, dto);
    }

    @Get('sessions')
    async listSessions(@Request() req: IAuthRequest) {
        const sessions = await this.sessions.list(req.user._id);
        return sessions.map(({ id, userAgent, createdAt, lastUsedAt }) => ({
            id,
            userAgent,
            createdAt,
            lastUsedAt,
            current: id === req.user.sid,
        }));
    }

    @Delete('sessions')
    async revokeOtherSessions(@Request() req: IAuthRequest) {
        await this.sessions.revokeAll(req.user._id, req.user.sid);
        return { revoked: true };
    }

    @Delete('sessions/:id')
    async revokeSession(@Request() req: IAuthRequest, @Param('id', ParseUUIDPipe) id: string) {
        await this.sessions.revoke(req.user._id, id);
        return { revoked: true };
    }
}
