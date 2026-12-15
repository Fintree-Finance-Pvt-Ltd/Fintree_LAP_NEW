// Ensure Node.js runtime timezone defaults to Indian Standard Time (IST)
process.env.TZ = process.env.TZ || 'Asia/Kolkata';

import {
  Logger,
  ValidationPipe,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import {
  DocumentBuilder,
  SwaggerModule,
} from "@nestjs/swagger";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import * as path from "path";

import { AppModule } from "./app.module";
import { GlobalExceptionFilter } from "./common/filters/global-exception.filter";
import { ResponseInterceptor } from "./common/interceptors/response.interceptor";
import { TimeoutInterceptor } from "./common/interceptors/timeout.interceptor";
import { NestExpressApplication } from '@nestjs/platform-express';
import { join } from 'path';

async function bootstrap() {
  const logger = new Logger("Application");

  // const app = await NestFactory.create(AppModule);
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const config = app.get(ConfigService);

  const port = config.get<number>("PORT") ?? 3000;
  const apiPrefix = config.get<string>("API_PREFIX") ?? "api";

  app.setGlobalPrefix(apiPrefix);
  const uploadDir =
    config.get<string>("UPLOAD_DIR") ?? "uploads";

  // app.setGlobalPrefix(apiPrefix);

  // app.use(helmet());
  app.use(
  helmet({
    crossOriginResourcePolicy: false,
  }),
);

  app.use(cookieParser());
  const configuredOrigins = [
    config.get<string>("FRONTEND_URL"),
    config.get<string>("SANDBOX_URL"),
  ]
    .filter(Boolean)
    .flatMap((value) => String(value).split(","))
    .map((origin) => origin.trim())
    .filter(Boolean);

  const devOrigins =
    config.get<string>("NODE_ENV") !== "production"
      ? [
          "http://localhost:5173",
          "http://127.0.0.1:5173",
          "http://localhost:3000",
          "http://127.0.0.1:3000",
        ]
      : [];

  const allowedOrigins = new Set([...configuredOrigins, ...devOrigins]);

  app.enableCors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.has(origin)) {
        callback(null, true);
        return;
      }
      callback(new Error(`Origin ${origin} not allowed by CORS`));
    },
    credentials: true,
    optionsSuccessStatus: 204,
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  app.useGlobalFilters(
    new GlobalExceptionFilter(),
  );

  app.useGlobalInterceptors(
    new ResponseInterceptor(),
    new TimeoutInterceptor(),
  );

  const express = (await import("express")).default;

  const staticUploadsMiddleware = express.static(
    path.join(process.cwd(), uploadDir),
    {
      etag: true,
      lastModified: true,
      setHeaders: (res) => {
        res.setHeader("Cache-Control", "public, max-age=86400");
        res.setHeader("Access-Control-Allow-Origin", "*");
        res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
      },
    },
  );

  app.use("/uploads", staticUploadsMiddleware);
  if (apiPrefix) {
    app.use(`/${apiPrefix.replace(/^\/+|\/+$/g, '')}/uploads`, staticUploadsMiddleware);
  }

  const swaggerConfig = new DocumentBuilder()
    .setTitle("LAP Documentation API")
    .setVersion("1.0")
    .addBearerAuth()
    .build();

  const swaggerDocument =
    SwaggerModule.createDocument(
      app,
      swaggerConfig,
    );

  SwaggerModule.setup(
    "docs",
    app,
    swaggerDocument,
  );

  await app.listen(port, "0.0.0.0");

  logger.log(
    `Application running at http://localhost:${port}/${apiPrefix}`,
  );

  logger.log(
    `Swagger available at http://localhost:${port}/docs`,
  );
}

bootstrap();