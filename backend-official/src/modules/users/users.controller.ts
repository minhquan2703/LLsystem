import { Controller, Get, Post, Body, Patch, Param, Delete, Query, Request, ParseUUIDPipe } from '@nestjs/common';
import { UsersService } from '@/modules/users/users.service';
import { CreateUserDto } from '@/modules/users/dto/create-user.dto';
import { UpdateUserDto } from '@/modules/users/dto/update-user.dto';
import { Roles } from '@/decorator/customize';

interface IAuthRequest {
    user: { _id: string };
}

@Controller('users')
@Roles('ADMIN')
export class UsersController {
    constructor(private readonly usersService: UsersService) {}

    @Post()
    create(@Body() createUserDto: CreateUserDto) {
        return this.usersService.create(createUserDto);
    }

    @Get()
    findAll(
        @Query('search') search: string,
        @Query('current') current: string,
        @Query('pageSize') pageSize: string,
        @Query('role') role: string,
        @Query('status') status: string,
    ) {
        return this.usersService.findAll(search, +current, +pageSize, role, status);
    }

    @Get(':id')
    findOne(@Param('id', ParseUUIDPipe) id: string) {
        return this.usersService.findDetail(id);
    }

    @Patch()
    update(@Request() req: IAuthRequest, @Body() updateUserDto: UpdateUserDto) {
        return this.usersService.update(updateUserDto, req.user._id);
    }

    @Delete(':id')
    remove(@Request() req: IAuthRequest, @Param('id', ParseUUIDPipe) id: string) {
        return this.usersService.remove(id, req.user._id);
    }
}
