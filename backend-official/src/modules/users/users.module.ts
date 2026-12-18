import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UsersService } from '@/modules/users/users.service';
import { UsersController } from '@/modules/users/users.controller';
import { AccountController } from '@/modules/users/account.controller';
import { User } from '@/modules/users/entities/user.entity';
import { StorageModule } from '@/modules/storage/storage.module';
import { UserSession } from '@/modules/users/entities/user-session.entity';
import { SessionsService } from '@/modules/users/sessions.service';

@Module({
    imports: [TypeOrmModule.forFeature([User, UserSession]), StorageModule],
    controllers: [UsersController, AccountController],
    providers: [UsersService, SessionsService],
    exports: [UsersService, SessionsService],
})
export class UsersModule {}
