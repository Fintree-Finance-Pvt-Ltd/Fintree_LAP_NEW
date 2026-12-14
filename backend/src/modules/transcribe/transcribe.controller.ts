import {
  BadRequestException,
  Body,
  Controller,
  Post,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { ApiBearerAuth, ApiConsumes, ApiTags } from "@nestjs/swagger";
import { memoryStorage } from "multer";
import { extname } from "path";
import { TranscribeService } from "./transcribe.service";

const ALLOWED_AUDIO_EXTENSIONS = new Set([
  ".mp3",
  ".mp4",
  ".m4a",
  ".mpeg",
  ".mpga",
  ".wav",
  ".webm",
  ".ogg",
  ".oga",
  ".opus",
  ".flac",
  ".aac",
]);

@ApiTags("Transcribe")
@ApiBearerAuth()
@Controller("transcribe")
export class TranscribeController {
  constructor(private readonly transcribeService: TranscribeService) {}

  @Post()
  @ApiConsumes("multipart/form-data")
  @UseInterceptors(
    FileInterceptor("audio", {
      storage: memoryStorage(),
      limits: {
        fileSize: 25 * 1024 * 1024, // 25 MB Groq limit
      },
      fileFilter: (_req, file, callback) => {
        const mime = String(file.mimetype || "").toLowerCase();
        const ext = extname(file.originalname || "").toLowerCase();
        const isAudioMime =
          mime.startsWith("audio/") || mime === "application/octet-stream";
        const isAllowedExt = ALLOWED_AUDIO_EXTENSIONS.has(ext);

        // Strictly audio-only (reject video/* uploads)
        if (mime.startsWith("video/")) {
          return callback(
            new BadRequestException(
              "Only audio files are supported (mp3, wav, m4a, ogg, webm, flac, aac).",
            ),
            false,
          );
        }

        if (!isAudioMime && !isAllowedExt) {
          return callback(
            new BadRequestException(
              "Unsupported audio format. Allowed: mp3, wav, m4a, ogg, webm, flac, aac.",
            ),
            false,
          );
        }

        callback(null, true);
      },
    }),
  )
  transcribe(
    @UploadedFile() file: Express.Multer.File,
    @Body("format") format?: string,
  ) {
    return this.transcribeService.transcribeAudio(file, format);
  }

  @Post("format")
  formatTranscript(
    @Body() body: { text?: string; format?: string },
  ) {
    return this.transcribeService.formatExistingTranscript(
      body?.text || "",
      body?.format,
    );
  }

  @Post("email-summary")
  emailSummary(
    @Body()
    body: {
      to?: string | string[];
      subject?: string;
      content?: string;
      originalTranscript?: string;
    },
  ) {
    return this.transcribeService.sendSummaryEmail(body);
  }
}
