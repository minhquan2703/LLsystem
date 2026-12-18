import { Controller, Get, Post, Body, Patch, Param, Delete } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { TopicsService } from '@/modules/topics/topics.service';
import { CreateTopicDto } from '@/modules/topics/dto/create-topic.dto';
import { UpdateTopicDto } from '@/modules/topics/dto/update-topic.dto';
import { Public, ResponseMessage, Roles } from '@/decorator/customize';

@Controller('topics')
export class TopicsController {
  constructor(private readonly topicsService: TopicsService) {}

  @Roles('ADMIN')
  @Post()
  @ResponseMessage('Tạo chủ đề thành công')
  create(@Body() createTopicDto: CreateTopicDto) {
    return this.topicsService.create(createTopicDto);
  }

  @Get()
  @Public()
  @SkipThrottle()
  findAll() {
    return this.topicsService.findAll();
  }

  @Get(':id')
  @Public()
  @SkipThrottle()
  findOne(@Param('id') id: string) {
    return this.topicsService.findOne(+id);
  }

  @Roles('ADMIN')
  @Patch(':id')
  @ResponseMessage('Cập nhật chủ đề thành công')
  update(@Param('id') id: string, @Body() updateTopicDto: UpdateTopicDto) {
    return this.topicsService.update(+id, updateTopicDto);
  }

  @Roles('ADMIN')
  @Delete(':id')
  @ResponseMessage('Xóa chủ đề thành công')
  remove(@Param('id') id: string) {
    return this.topicsService.remove(+id);
  }
}
