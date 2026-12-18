import { Module } from '@nestjs/common';
import { AppController } from '@/app.controller';
import { AppService } from '@/app.service';
import { UsersModule } from '@/modules/users/users.module';
import { WordsModule } from '@/modules/words/words.module';
import { TopicsModule } from '@/modules/topics/topics.module';
import { ExamplesModule } from '@/modules/examples/examples.module';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '@/auth/auth.module';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { JwtAuthGuard } from '@/auth/passport/jwt-auth.guard';
import { MailerModule } from '@nestjs-modules/mailer';
import { HandlebarsAdapter } from '@nestjs-modules/mailer/dist/adapters/handlebars.adapter';
import { TransformInterceptor } from '@/core/transform.interceptor';
import { LearningModule } from '@/modules/learning/learning.module';
import { PartsOfSpeechModule } from '@/modules/parts-of-speech/parts-of-speech.module';
import { QuizModule } from '@/modules/quiz/quiz.module';
import { SpeakingModule } from '@/modules/speaking/speaking.module';
import { GeminiModule } from '@/modules/gemini/gemini.module';
import { StorageModule } from '@/modules/storage/storage.module';
import { EnglishWordsModule } from '@/modules/english-words/english-words.module';
import { VocabPracticeModule } from '@/modules/vocab-practice/vocab-practice.module';
import { JobQueueModule } from '@/modules/job-queue/job-queue.module';
import { StudyModule } from '@/modules/study/study.module';
import { PersonalizationModule } from '@/modules/personalization/personalization.module';
import { ListeningModule } from '@/modules/listening/listening.module';
import { ThrottlerModule } from '@nestjs/throttler';
import { UserThrottlerGuard } from '@/core/user-throttler.guard';
import { RolesGuard } from '@/core/roles.guard';
import { ADDRESS_THROTTLER } from '@/core/limit-by-address';
import { AdminModule } from '@/modules/admin/admin.module';

@Module({
  imports: [
    UsersModule,
    WordsModule,
    TopicsModule,
    ExamplesModule,
    AuthModule,
    LearningModule,
    PartsOfSpeechModule,
    QuizModule,
    SpeakingModule,
    GeminiModule,
    StorageModule,
    EnglishWordsModule,
    VocabPracticeModule,
    JobQueueModule,
    PersonalizationModule,
    StudyModule,
    ListeningModule,
    AdminModule,
    //limit mặc định rộng rãi cho hoạt động bình thường (bao gồm polling prosody 20 req/phút/user);
    //endpoint nhạy cảm/tốn phí (login, register, submit speaking...) tự siết chặt hơn bằng @Throttle() riêng
    ThrottlerModule.forRoot([{
      ttl: 60000,
      limit: 100,
    }, ADDRESS_THROTTLER]),
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (config: ConfigService) => ({
        type: 'postgres',
        host: config.get('DB_HOST'),
        port: config.get<number>('DB_PORT'),
        username: config.get('DB_USERNAME'),
        password: config.get('DB_PASSWORD'),
        database: config.get('DB_NAME'),
        autoLoadEntities: true,
        //set DB_SYNCHRONIZE=false in production so a code change cannot alter real tables
        synchronize: config.get('DB_SYNCHRONIZE') !== 'false',
        ssl: config.get('DB_SSL') === 'false' ? false : { rejectUnauthorized: false },
      }),
      inject: [ConfigService],
    }),
    MailerModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (config: ConfigService) => {
        const port = Number(config.get<string>('MAIL_PORT') ?? 465);
        const user = config.get<string>('MAIL_USER');
        return {
          transport: {
            host: config.get<string>('MAIL_HOST') ?? 'smtp.gmail.com',
            port,
            //port 465 uses TLS from the start, other ports upgrade later
            secure: port === 465,
            auth: { user, pass: config.get<string>('MAIL_PASSWORD') },
          },
          defaults: { from: `"${config.get<string>('MAIL_FROM_NAME') ?? 'LLsystem'}" <${user}>` },
          template: {
            dir: process.cwd() + '/src/mail/templates/',
            adapter: new HandlebarsAdapter(),
            options: { strict: true },
          },
        };
      },
      inject: [ConfigService],
    }),
  ],
  controllers: [AppController],
  providers: [
    AppService,
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: UserThrottlerGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_INTERCEPTOR, useClass: TransformInterceptor },
  ],
})
export class AppModule {}
