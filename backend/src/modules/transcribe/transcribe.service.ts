import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import * as nodemailer from "nodemailer";

export type TranscribeFormat =
  | "clean"
  | "bullets"
  | "email"
  | "tasks"
  | "raw";

const GROQ_TRANSCRIPTIONS_URL =
  "https://api.groq.com/openai/v1/audio/transcriptions";
const GROQ_TRANSLATIONS_URL =
  "https://api.groq.com/openai/v1/audio/translations";
const GROQ_CHAT_URL = "https://api.groq.com/openai/v1/chat/completions";

const DOMAIN_PROMPT =
  "Loan Against Property (LAP), customer visit, business details, property valuation, monthly income, CIBIL score, LTV, FOIR, PAN, Aadhaar, bank statement, RM, BM, partner.";

@Injectable()
export class TranscribeService {
  private readonly logger = new Logger(TranscribeService.name);

  constructor(private readonly configService: ConfigService) {}

  private getGroqApiKey(): string {
    const key = String(
      this.configService.get<string>("GROQ_API_KEY") ||
        process.env.GROQ_API_KEY ||
        "",
    ).trim();

    if (!key) {
      throw new BadRequestException(
        "GROQ_API_KEY is not configured in backend environment variables.",
      );
    }

    return key;
  }

  private normalizeFormat(format?: string): TranscribeFormat {
    const f = String(format || "clean")
      .trim()
      .toLowerCase();
    if (f === "bullets" || f === "email" || f === "tasks" || f === "raw") {
      return f;
    }
    return "clean";
  }

  private getSafeFilename(file: Express.Multer.File): string {
    const rawName = String(file.originalname || "recording.webm").trim();
    if (/\.[a-z0-9]{2,5}$/i.test(rawName)) {
      return rawName;
    }
    const mime = String(file.mimetype || "").toLowerCase();
    if (mime.includes("mp4") || mime.includes("m4a")) return "recording.m4a";
    if (mime.includes("mpeg") || mime.includes("mp3")) return "recording.mp3";
    if (mime.includes("wav")) return "recording.wav";
    if (mime.includes("ogg")) return "recording.ogg";
    return "recording.webm";
  }

  private async runWhisperOriginalTranscription(
    apiKey: string,
    file: Express.Multer.File,
  ): Promise<{ originalTranscript: string; detectedLanguage: string }> {
    const filename = this.getSafeFilename(file);
    const mimeType = file.mimetype || "audio/webm";
    const audioBlob = new Blob([new Uint8Array(file.buffer)], {
      type: mimeType,
    });

    const formData = new FormData();
    formData.append("file", audioBlob, filename);
    formData.append("model", "whisper-large-v3");
    formData.append("response_format", "verbose_json");
    formData.append("temperature", "0");
    formData.append("prompt", DOMAIN_PROMPT);

    const response = await fetch(GROQ_TRANSCRIPTIONS_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      body: formData,
    });

    if (!response.ok) {
      const errBody = await response.text().catch(() => "");
      this.logger.error(
        `Groq transcription failed (${response.status}): ${errBody}`,
      );
      let parsedMsg = "";
      try {
        const parsed = JSON.parse(errBody);
        parsedMsg = parsed?.error?.message || "";
      } catch {
        // ignore
      }
      throw new BadRequestException(
        parsedMsg || `Audio transcription failed (status ${response.status}).`,
      );
    }

    const data = (await response.json()) as {
      text?: string;
      language?: string;
    };

    return {
      originalTranscript: String(data?.text || "").trim(),
      detectedLanguage: String(data?.language || "auto").trim(),
    };
  }

  private async fallbackWhisperTranslation(
    apiKey: string,
    file: Express.Multer.File,
  ): Promise<string> {
    const filename = this.getSafeFilename(file);
    const mimeType = file.mimetype || "audio/webm";
    const audioBlob = new Blob([new Uint8Array(file.buffer)], {
      type: mimeType,
    });

    const formData = new FormData();
    formData.append("file", audioBlob, filename);
    formData.append("model", "whisper-large-v3");
    formData.append("response_format", "json");
    formData.append("temperature", "0");
    formData.append("prompt", DOMAIN_PROMPT);

    const response = await fetch(GROQ_TRANSLATIONS_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      body: formData,
    });

    if (!response.ok) {
      return "";
    }

    const data = (await response.json()) as { text?: string };
    return String(data?.text || "").trim();
  }

  private async translateToDirectEnglish(
    apiKey: string,
    originalTranscript: string,
    detectedLanguage: string,
  ): Promise<string> {
    if (!originalTranscript) return "";
    if (detectedLanguage.toLowerCase() === "english") {
      return originalTranscript;
    }

    try {
      const response = await fetch(GROQ_CHAT_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "llama-3.3-70b-versatile",
          temperature: 0.1,
          max_tokens: 1400,
          messages: [
            {
              role: "system",
              content:
                "Translate the following spoken transcript (which may be Hindi, Hinglish, Kannada, Tamil, Marathi, Gujarati, or mixed languages) accurately into faithful, natural English. Preserve EVERY name, number, rupee amount, phone number, address, and loan/business term accurately without adding or omitting information. Output ONLY the translated English text.",
            },
            {
              role: "user",
              content: originalTranscript,
            },
          ],
        }),
      });

      if (!response.ok) {
        return "";
      }

      const payload = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      return String(payload?.choices?.[0]?.message?.content || "").trim();
    } catch {
      return "";
    }
  }

  private async callFormatLlm(
    apiKey: string,
    sourceText: string,
    format: TranscribeFormat,
  ): Promise<{ formattedText: string; formattedBy: string | null }> {
    if (!sourceText || format === "raw") {
      return { formattedText: sourceText, formattedBy: null };
    }

    const styleInstruction =
      format === "bullets"
        ? "Format the content as clear, concise English bullet points grouped logically."
        : format === "email"
        ? "Format the content as a polite, concise, ready-to-send professional English email body (no placeholder signatures unless spoken)."
        : format === "tasks"
        ? "Extract every actionable task, follow-up, pending document, or next step from this transcript as a clean, numbered English checklist. If no explicit tasks are mentioned, summarize the implied follow-up action items concisely."
        : "Rewrite into clean, natural, well-punctuated professional English paragraphs.";

    try {
      const response = await fetch(GROQ_CHAT_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "llama-3.3-70b-versatile",
          temperature: 0.2,
          max_tokens: 1200,
          messages: [
            {
              role: "system",
              content:
                "You edit English transcripts (translated from Hindi, Hinglish, or Indian languages) for a loan & field operations team. Preserve EVERY number, rupee amount, name, address, phone number, and loan term accurately without inventing facts. Fix grammar, remove filler words, and convert any remaining non-English words into clear English. " +
                styleInstruction +
                " Output ONLY the formatted English text with no preamble.",
            },
            {
              role: "user",
              content: sourceText,
            },
          ],
        }),
      });

      if (!response.ok) {
        const errText = await response.text().catch(() => "");
        this.logger.warn(
          `Groq formatting fallback (${response.status}): ${errText}`,
        );
        return { formattedText: sourceText, formattedBy: null };
      }

      const payload = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = String(
        payload?.choices?.[0]?.message?.content || "",
      ).trim();

      return {
        formattedText: content || sourceText,
        formattedBy: content ? "llama-3.3-70b-versatile" : null,
      };
    } catch (error) {
      this.logger.warn(
        `Groq formatting skipped, returning raw translation: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return { formattedText: sourceText, formattedBy: null };
    }
  }

  async transcribeAudio(
    file: Express.Multer.File,
    formatInput?: string,
  ) {
    if (!file || !file.buffer || file.size === 0) {
      throw new BadRequestException("Audio file is required.");
    }

    const apiKey = this.getGroqApiKey();
    const format = this.normalizeFormat(formatInput);

    try {
      // Single Whisper call returns both original-language text and detected language
      const { originalTranscript, detectedLanguage } =
        await this.runWhisperOriginalTranscription(apiKey, file);

      if (!originalTranscript) {
        return {
          success: true,
          message: "No speech detected in the audio.",
          data: {
            originalTranscript: "",
            detectedLanguage,
            rawEnglish: "",
            formattedText: "",
            format,
            model: "whisper-large-v3",
            formattedBy: null,
            fileName: file.originalname,
            fileSize: file.size,
          },
        };
      }

      let rawEnglish = await this.translateToDirectEnglish(
        apiKey,
        originalTranscript,
        detectedLanguage,
      );

      if (!rawEnglish) {
        rawEnglish =
          (await this.fallbackWhisperTranslation(apiKey, file)) ||
          originalTranscript;
      }

      const { formattedText, formattedBy } = await this.callFormatLlm(
        apiKey,
        rawEnglish,
        format,
      );

      return {
        success: true,
        message: "Audio transcribed to English successfully.",
        data: {
          originalTranscript,
          detectedLanguage,
          rawEnglish,
          formattedText,
          format,
          model: "whisper-large-v3",
          formattedBy,
          fileName: file.originalname,
          fileSize: file.size,
        },
      };
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw error;
      }
      this.logger.error(
        "Unexpected transcription error",
        error instanceof Error ? error.stack : String(error),
      );
      throw new InternalServerErrorException(
        "Unable to transcribe audio right now.",
      );
    }
  }

  /**
   * Text-only reformatting / task extraction using already-transcribed English text
   * (zero extra Whisper audio API calls when switching styles).
   */
  async formatExistingTranscript(text: string, formatInput?: string) {
    const sourceText = String(text || "").trim();
    if (!sourceText) {
      throw new BadRequestException("Transcript text is required.");
    }

    const format = this.normalizeFormat(formatInput);
    if (format === "raw") {
      return {
        success: true,
        data: {
          formattedText: sourceText,
          format,
          formattedBy: null,
        },
      };
    }

    const apiKey = this.getGroqApiKey();
    const { formattedText, formattedBy } = await this.callFormatLlm(
      apiKey,
      sourceText,
      format,
    );

    return {
      success: true,
      data: {
        formattedText,
        format,
        formattedBy,
      },
    };
  }

  /**
   * Email the English transcript / extracted summary using existing Nodemailer SMTP config.
   */
  async sendSummaryEmail(payload: {
    to?: string | string[];
    subject?: string;
    content?: string;
    originalTranscript?: string;
  }) {
    const rawRecipients = Array.isArray(payload?.to)
      ? payload.to
      : String(payload?.to || "").split(/[,;\s]+/);

    const recipients = rawRecipients
      .map((item) => String(item || "").trim())
      .filter((email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email));

    if (!recipients.length) {
      throw new BadRequestException(
        "Please enter at least one valid recipient email address.",
      );
    }

    const content = String(payload?.content || "").trim();
    if (!content) {
      throw new BadRequestException("Summary content cannot be empty.");
    }

    const host = this.configService.get<string>("SMTP_HOST") || process.env.SMTP_HOST;
    const port = Number(
      this.configService.get<string>("SMTP_PORT") || process.env.SMTP_PORT || 587,
    );
    const secure =
      String(
        this.configService.get<string>("SMTP_SECURE") ||
          process.env.SMTP_SECURE ||
          "false",
      ) === "true";
    const user = this.configService.get<string>("SMTP_USER") || process.env.SMTP_USER;
    const pass = this.configService.get<string>("SMTP_PASS") || process.env.SMTP_PASS;
    const from =
      this.configService.get<string>("SMTP_FROM") || process.env.SMTP_FROM || user;

    if (!host || !user || !pass) {
      throw new BadRequestException(
        "SMTP configuration is incomplete (SMTP_HOST / SMTP_USER / SMTP_PASS).",
      );
    }

    const subject =
      String(payload?.subject || "").trim() || "Audio Transcription Summary";

    const escapedContent = content
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\n/g, "<br/>");

    const originalText = String(payload?.originalTranscript || "").trim();
    const escapedOriginal = originalText
      ? originalText
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")
          .replace(/\n/g, "<br/>")
      : "";

    try {
      const transporter = nodemailer.createTransport({
        host,
        port,
        secure,
        auth: { user, pass },
      });

      const info = await transporter.sendMail({
        from,
        to: recipients.join(", "),
        subject,
        text: originalText
          ? `${content}\n\n---\nOriginal Language Transcript:\n${originalText}`
          : content,
        html: `
          <div style="font-family: Inter, Arial, sans-serif; color: #0f172a; line-height: 1.6;">
            <h3 style="margin: 0 0 12px 0; color: #1e3a8a;">${subject}</h3>
            <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px; font-size: 14px;">
              ${escapedContent}
            </div>
            ${
              escapedOriginal
                ? `<div style="margin-top: 16px; font-size: 12px; color: #475569;">
                     <strong>Original Language Transcript:</strong><br/>
                     ${escapedOriginal}
                   </div>`
                : ""
            }
          </div>
        `,
      });

      return {
        success: true,
        message: `Summary emailed to ${recipients.join(", ")}.`,
        data: {
          recipients,
          messageId: info.messageId,
        },
      };
    } catch (error) {
      this.logger.error(
        "Failed to email transcript summary",
        error instanceof Error ? error.stack : String(error),
      );
      throw new InternalServerErrorException(
        error instanceof Error ? error.message : "Failed to send email summary.",
      );
    }
  }
}
