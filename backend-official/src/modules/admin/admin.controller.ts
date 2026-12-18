import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { Roles } from '@/decorator/customize';
import { ParseIdPipe } from '@/core/parse-id.pipe';
import { AdminService } from './admin.service';
import { LessonDto, QuestionDto, SenseDto, WordDto } from './admin.dto';

@Controller('admin')
@Roles('ADMIN')
export class AdminController {
    constructor(private readonly adminService: AdminService) {}

    @Get('stats')
    stats() {
        return this.adminService.stats();
    }

    @Get('speaking-questions')
    questions(@Query('search') search: string, @Query('part') part: string, @Query('current') current: string, @Query('pageSize') pageSize: string) {
        return this.adminService.questions(search, +part, +current, +pageSize);
    }

    @Post('speaking-questions')
    createQuestion(@Body() dto: QuestionDto) {
        return this.adminService.saveQuestion(dto);
    }

    @Patch('speaking-questions/:id')
    updateQuestion(@Param('id', ParseIdPipe) id: number, @Body() dto: QuestionDto) {
        return this.adminService.saveQuestion(dto, id);
    }

    @Delete('speaking-questions/:id')
    deleteQuestion(@Param('id', ParseIdPipe) id: number) {
        return this.adminService.deleteQuestion(id);
    }

    @Get('words')
    words(@Query('search') search: string, @Query('current') current: string, @Query('pageSize') pageSize: string) {
        return this.adminService.words(search, +current, +pageSize);
    }

    @Post('words')
    createWord(@Body() dto: WordDto) {
        return this.adminService.createWord(dto);
    }

    @Delete('words/:id')
    deleteWord(@Param('id', ParseIdPipe) id: number) {
        return this.adminService.deleteWord(id);
    }

    @Post('words/:id/senses')
    addSense(@Param('id', ParseIdPipe) id: number, @Body() dto: SenseDto) {
        return this.adminService.addSense(id, dto);
    }

    @Patch('senses/:id')
    updateSense(@Param('id', ParseIdPipe) id: number, @Body() dto: SenseDto) {
        return this.adminService.updateSense(id, dto);
    }

    @Delete('senses/:id')
    deleteSense(@Param('id', ParseIdPipe) id: number) {
        return this.adminService.deleteSense(id);
    }

    @Get('lessons')
    lessons() {
        return this.adminService.lessons();
    }

    @Get('lessons/:id/segments')
    segments(@Param('id', ParseIdPipe) id: number) {
        return this.adminService.segments(id);
    }

    @Patch('lessons/:id')
    updateLesson(@Param('id', ParseIdPipe) id: number, @Body() dto: LessonDto) {
        return this.adminService.updateLesson(id, dto);
    }

    @Get('jobs')
    jobs(@Query('status') status: string, @Query('current') current: string, @Query('pageSize') pageSize: string) {
        return this.adminService.jobs(status, +current, +pageSize);
    }

    @Post('jobs/:id/retry')
    retryJob(@Param('id', ParseIdPipe) id: number) {
        return this.adminService.retryJob(id);
    }

    @Delete('jobs/done')
    clearDoneJobs() {
        return this.adminService.clearDoneJobs();
    }
}
