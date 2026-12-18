import { Controller, Get, Post, Body, UseGuards, Request } from '@nestjs/common';
import { Request as ExpressRequest } from 'express';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from '@/auth/auth.service';
import { LocalAuthGuard } from '@/auth/passport/local-auth.guard';
import { JwtRefreshAuthGuard } from '@/auth/passport/jwt-refresh-auth.guard';
import { Public, ResponseMessage } from '@/decorator/customize';
import { ChangePasswordAuthDto, CodeAuthDto, CreateAuthDto, EmailDto } from '@/auth/dto/create-auth.dto';
import { User } from '@/modules/users/entities/user.entity';
import { LimitByAddress } from '@/core/limit-by-address';

interface ILocalAuthRequest extends ExpressRequest {
    user: User
}

interface IJwtAuthRequest extends ExpressRequest {
    user: { _id: string; username: string; sid: string }
}

interface IRefreshRequest extends ExpressRequest {
    user: User & { sid: string; refreshToken: string }
}

@Controller('auth')
export class AuthController {
    constructor(
        private readonly authService: AuthService,
    ) {}

    @Post('login')
    @Public()
    @LimitByAddress()
    @UseGuards(LocalAuthGuard)
    @ResponseMessage('Fetch login')
    //chống brute-force mật khẩu — chỉ 5 lần thử/phút cho mỗi IP
    @Throttle({ default: { limit: 5, ttl: 60000 } })
    handleLogin(@Request() req: ILocalAuthRequest) {
        return this.authService.login(req.user, req.headers['user-agent'] ?? null);
    }

    @Post('register')
    @Public()
    @LimitByAddress()
    //chống spam tạo tài khoản
    @Throttle({ default: { limit: 5, ttl: 60000 } })
    register(@Body() registerDto: CreateAuthDto) {
        return this.authService.handleRegister(registerDto);
    }

    @Post('check-code')
    @Public()
    @LimitByAddress()
    //chống brute-force đoán mã kích hoạt
    @Throttle({ default: { limit: 10, ttl: 60000 } })
    checkCode(@Body() registerDto: CodeAuthDto) {
        return this.authService.checkCode(registerDto);
    }

    @Post('retry-active')
    @Public()
    @LimitByAddress()
    //chống spam gửi lại email kích hoạt
    @Throttle({ default: { limit: 3, ttl: 60000 } })
    retryActive(@Body() dto: EmailDto) {
        return this.authService.retryActive(dto.email);
    }

    @Post('retry-password')
    @Public()
    @LimitByAddress()
    //chống spam gửi lại email quên mật khẩu
    @Throttle({ default: { limit: 3, ttl: 60000 } })
    retryPassword(@Body() dto: EmailDto) {
        return this.authService.retryPassword(dto.email);
    }

    @Post('change-password')
    @Public()
    @LimitByAddress()
    @Throttle({ default: { limit: 5, ttl: 60000 } })
    changePassword(@Body() changePasswordDto: ChangePasswordAuthDto) {
        return this.authService.changePassword(changePasswordDto);
    }

    @Post('refresh')
    @Public()
    @UseGuards(JwtRefreshAuthGuard)
    @ResponseMessage('Refresh token thành công')
    refreshTokens(@Request() req: IRefreshRequest) {
        return this.authService.refreshTokens(req.user, req.user.sid, req.user.refreshToken);
    }

    @Post('logout')
    @ResponseMessage('Logout thành công')
    logout(@Request() req: IJwtAuthRequest) {
        return this.authService.logout(req.user._id, req.user.sid);
    }

    @Get('profile')
    @ResponseMessage('Lấy thông tin người dùng thành công')
    getProfile(@Request() req: IJwtAuthRequest) {
        return this.authService.getProfile(req.user._id);
    }
}
