import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UserWeaknessProfile } from '@/modules/personalization/entities/user-weakness-profile.entity';
import { UserSenseProgress } from '@/modules/vocab-practice/entities/user-sense-progress.entity';
import { EnglishWordSense } from '@/modules/english-words/entities/english-word-sense.entity';
import { PersonalizationService } from '@/modules/personalization/personalization.service';
import { PersonalizationController } from '@/modules/personalization/personalization.controller';
import { JobQueueModule } from '@/modules/job-queue/job-queue.module';

@Module({
    imports: [TypeOrmModule.forFeature([UserWeaknessProfile, UserSenseProgress, EnglishWordSense]), JobQueueModule],
    controllers: [PersonalizationController],
    providers: [PersonalizationService],
    exports: [PersonalizationService],
})
export class PersonalizationModule {}
