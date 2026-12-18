import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from '@/app.module';
import { ConfigService } from '@nestjs/config';
import { ValidationPipe } from '@nestjs/common';
import { json, urlencoded } from 'express';
import helmet from 'helmet';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false });
  //read the real client address, but only from a proxy running on this machine
  app.set('trust proxy', process.env.TRUST_PROXY || 'loopback');
  //the web app plays audio from another origin, so resources must stay loadable there
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  //speaking gửi audio base64 trong JSON body nên cần limit lớn hơn mặc định 100kb
  app.use(json({ limit: '12mb' }));
  app.use(urlencoded({ extended: true, limit: '12mb' }));
  const configService = app.get(ConfigService);
  const port = configService.get('PORT');
  app.setGlobalPrefix('api/v1', { exclude: [''] });

  app.useGlobalPipes(new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true
  }));

  //config cors
  //set CORS_ORIGINS (comma separated) in production to allow only your own sites
  const allowedOrigins = configService.get<string>('CORS_ORIGINS')?.split(',').map((origin) => origin.trim()).filter(Boolean);
  app.enableCors({
    origin: allowedOrigins?.length ? allowedOrigins : true,
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE',
  });

  await app.listen(port);
}
bootstrap();
