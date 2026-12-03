import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.enableCors({ origin: process.env.WEB_ORIGIN?.split(',') ?? (process.env.NODE_ENV === 'production' ? false : ['http://localhost:3000']) });
  await app.listen(Number(process.env.PORT ?? 3001));
}
bootstrap();
