import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Job } from '@/modules/job-queue/entities/job.entity';
import { JobQueueService } from '@/modules/job-queue/job-queue.service';

@Module({
    imports: [TypeOrmModule.forFeature([Job])],
    providers: [JobQueueService],
    exports: [JobQueueService],
})
export class JobQueueModule {}
