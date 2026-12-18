import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { StorageModule } from '@/modules/storage/storage.module';
import { ListeningController } from './listening.controller';
import { ListeningService } from './listening.service';
import { ListeningLesson } from './entities/listening-lesson.entity';
import { ListeningSegment } from './entities/listening-segment.entity';
import { DictationSession } from './entities/dictation-session.entity';
import { DictationAttempt } from './entities/dictation-attempt.entity';

@Module({
    imports: [TypeOrmModule.forFeature([ListeningLesson, ListeningSegment, DictationSession, DictationAttempt]), StorageModule],
    controllers: [ListeningController],
    providers: [ListeningService],
})
export class ListeningModule {}
