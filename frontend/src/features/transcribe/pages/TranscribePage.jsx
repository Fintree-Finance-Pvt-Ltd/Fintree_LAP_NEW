import { useEffect, useRef, useState } from "react";
import {
  FaCheck,
  FaChevronDown,
  FaChevronRight,
  FaCopy,
  FaDownload,
  FaEnvelope,
  FaFileAudio,
  FaMicrophone,
  FaPaperPlane,
  FaPause,
  FaPlay,
  FaStop,
  FaTasks,
  FaTrash,
  FaUpload,
} from "react-icons/fa";
import { toast } from "react-toastify";

import { transcribeApi } from "../transcribeApi.js";

const FORMAT_OPTIONS = [
  { key: "clean", label: "Clean English", desc: "Natural English paragraphs" },
  { key: "bullets", label: "Bullet Summary", desc: "Structured key points" },
  { key: "email", label: "Email Format", desc: "Polite email body" },
  { key: "raw", label: "Direct Translation", desc: "Unedited English output" },
];

const MAX_AUDIO_BYTES = 25 * 1024 * 1024;
const ALLOWED_AUDIO_EXTS = [
  ".mp3",
  ".m4a",
  ".wav",
  ".webm",
  ".ogg",
  ".oga",
  ".opus",
  ".flac",
  ".aac",
  ".mpeg",
  ".mpga",
];

function pickSupportedAudioMimeType() {
  if (typeof window === "undefined" || typeof MediaRecorder === "undefined") {
    return "";
  }
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
  ];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type)) || "";
}

function formatTimer(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export default function TranscribePage() {
  const mediaRecorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const timerRef = useRef(null);
  const audioUrlRef = useRef("");

  const [inputTab, setInputTab] = useState("record"); // "record" | "upload"
  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const [audioFile, setAudioFile] = useState(null);
  const [audioPreviewUrl, setAudioPreviewUrl] = useState("");
  const [outputFormat, setOutputFormat] = useState("clean");

  const [loading, setLoading] = useState(false);
  const [formattingStyle, setFormattingStyle] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  // Cache per audio recording so changing styles/tasks does NOT re-call Whisper
  const [audioKey, setAudioKey] = useState("");
  const [rawEnglish, setRawEnglish] = useState("");
  const [originalTranscript, setOriginalTranscript] = useState("");
  const [detectedLanguage, setDetectedLanguage] = useState("");
  const [styleCache, setStyleCache] = useState({}); // { [format]: string }
  const [cachedForKey, setCachedForKey] = useState("");

  const [resultText, setResultText] = useState("");
  const [showOriginal, setShowOriginal] = useState(false);
  const [copied, setCopied] = useState(false);

  // Email summary inline bar
  const [showEmailBox, setShowEmailBox] = useState(false);
  const [emailTo, setEmailTo] = useState("");
  const [emailSubject, setEmailSubject] = useState("Audio Transcription Summary");
  const [sendingEmail, setSendingEmail] = useState(false);

  const [history, setHistory] = useState([]);

  const cleanupStream = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      cleanupStream();
      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current);
      }
    };
  }, []);

  const setSelectedAudio = (file) => {
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = "";
    }
    if (!file) {
      setAudioFile(null);
      setAudioPreviewUrl("");
      setAudioKey("");
      return;
    }
    const url = URL.createObjectURL(file);
    audioUrlRef.current = url;
    setAudioFile(file);
    setAudioPreviewUrl(url);
    setAudioKey(`${file.name}:${file.size}:${file.lastModified}`);
    setErrorMsg("");
  };

  const startRecording = async () => {
    setErrorMsg("");
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setErrorMsg("Microphone audio recording is not supported in this browser.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
        video: false,
      });

      streamRef.current = stream;
      chunksRef.current = [];

      const mimeType = pickSupportedAudioMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const finalMime = recorder.mimeType || mimeType || "audio/webm";
        const ext = finalMime.includes("mp4")
          ? "m4a"
          : finalMime.includes("ogg")
          ? "ogg"
          : "webm";
        const blob = new Blob(chunksRef.current, { type: finalMime });
        const recordedFile = new File(
          [blob],
          `voice-note-${Date.now()}.${ext}`,
          { type: finalMime },
        );
        setSelectedAudio(recordedFile);
        cleanupStream();
        setIsRecording(false);
        setIsPaused(false);
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setElapsedSeconds(0);
      setIsRecording(true);
      setIsPaused(false);

      timerRef.current = setInterval(() => {
        setElapsedSeconds((prev) => prev + 1);
      }, 1000);
    } catch (err) {
      cleanupStream();
      setErrorMsg(
        err?.message || "Microphone permission denied. Please allow mic access.",
      );
    }
  };

  const togglePause = () => {
    const recorder = mediaRecorderRef.current;
    if (!recorder) return;
    if (recorder.state === "recording") {
      recorder.pause();
      clearInterval(timerRef.current);
      setIsPaused(true);
    } else if (recorder.state === "paused") {
      recorder.resume();
      timerRef.current = setInterval(() => {
        setElapsedSeconds((prev) => prev + 1);
      }, 1000);
      setIsPaused(false);
    }
  };

  const stopRecording = () => {
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      recorder.stop();
    } else {
      cleanupStream();
      setIsRecording(false);
      setIsPaused(false);
    }
  };

  const handleFileUpload = (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    const mime = String(file.type || "").toLowerCase();
    const name = String(file.name || "").toLowerCase();

    if (mime.startsWith("video/")) {
      setErrorMsg("Only audio files are supported (no video files).");
      return;
    }

    const isAudioMime = mime.startsWith("audio/");
    const isAllowedExt = ALLOWED_AUDIO_EXTS.some((ext) => name.endsWith(ext));
    if (!isAudioMime && !isAllowedExt) {
      setErrorMsg(
        "Unsupported file. Allowed audio formats: MP3, WAV, M4A, OGG, WEBM, FLAC, AAC.",
      );
      return;
    }

    if (file.size > MAX_AUDIO_BYTES) {
      setErrorMsg("Audio file exceeds the 25 MB limit.");
      return;
    }

    setElapsedSeconds(0);
    setSelectedAudio(file);
  };

  const applyCachedOrFormatText = async (targetStyle, baseEnglish = rawEnglish) => {
    if (!baseEnglish) return;

    if (targetStyle === "raw") {
      setResultText(baseEnglish);
      setOutputFormat("raw");
      return;
    }

    if (styleCache[targetStyle]) {
      setResultText(styleCache[targetStyle]);
      setOutputFormat(targetStyle);
      return;
    }

    try {
      setFormattingStyle(targetStyle);
      setErrorMsg("");
      const res = await transcribeApi.formatText({
        text: baseEnglish,
        format: targetStyle,
      });
      const formatted = res?.data?.data?.formattedText || baseEnglish;
      setStyleCache((prev) => ({ ...prev, [targetStyle]: formatted }));
      setResultText(formatted);
      setOutputFormat(targetStyle);
    } catch (err) {
      const msg =
        err?.response?.data?.message ||
        err?.message ||
        "Unable to format transcript.";
      setErrorMsg(Array.isArray(msg) ? msg.join(", ") : msg);
    } finally {
      setFormattingStyle("");
    }
  };

  const handleTranscribe = async () => {
    if (!audioFile) {
      setErrorMsg("Please record audio or upload an audio file first.");
      return;
    }

    // If this exact audio was already transcribed, never re-call Whisper!
    if (cachedForKey === audioKey && rawEnglish) {
      await applyCachedOrFormatText(outputFormat, rawEnglish);
      return;
    }

    try {
      setLoading(true);
      setErrorMsg("");
      setCopied(false);

      const formData = new FormData();
      formData.append("audio", audioFile);
      formData.append("format", outputFormat);

      const res = await transcribeApi.transcribeAudio(formData);
      const data = res?.data?.data ?? res?.data ?? {};
      const formatted = data.formattedText || data.rawEnglish || "";
      const rawEn = data.rawEnglish || formatted;
      const orig = data.originalTranscript || "";
      const lang = data.detectedLanguage || "";

      if (!formatted && !rawEn) {
        setErrorMsg("No clear speech was detected in this audio recording.");
        return;
      }

      setCachedForKey(audioKey);
      setRawEnglish(rawEn);
      setOriginalTranscript(orig);
      setDetectedLanguage(lang);
      setStyleCache({
        raw: rawEn,
        [outputFormat]: formatted,
      });
      setResultText(formatted);
      setShowOriginal(false);

      setHistory((prev) => [
        {
          id: Date.now(),
          fileName: audioFile.name,
          format: outputFormat,
          language: lang,
          text: formatted,
          originalText: orig,
          createdAt: new Date().toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          }),
        },
        ...prev.slice(0, 9),
      ]);
      toast.success("Audio transcribed to English.");
    } catch (err) {
      const msg =
        err?.response?.data?.message ||
        err?.message ||
        "Unable to transcribe audio.";
      setErrorMsg(Array.isArray(msg) ? msg.join(", ") : msg);
    } finally {
      setLoading(false);
    }
  };

  const handleStyleSelect = async (styleKey) => {
    setOutputFormat(styleKey);
    if (cachedForKey === audioKey && rawEnglish) {
      await applyCachedOrFormatText(styleKey, rawEnglish);
    }
  };

  const handleSaveTxt = () => {
    if (!resultText) return;
    const content =
      originalTranscript && originalTranscript !== resultText
        ? `${resultText}\n\n---\nOriginal Transcript (${detectedLanguage || "detected"}):\n${originalTranscript}\n`
        : `${resultText}\n`;
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `transcript-${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleSendEmailSummary = async () => {
    if (!resultText) return;
    if (!emailTo.trim()) {
      setErrorMsg("Enter at least one recipient email address.");
      return;
    }

    try {
      setSendingEmail(true);
      setErrorMsg("");
      const res = await transcribeApi.emailSummary({
        to: emailTo.trim(),
        subject: emailSubject.trim() || "Audio Transcription Summary",
        content: resultText,
        originalTranscript,
      });
      toast.success(res?.data?.message || "Email summary sent.");
      setShowEmailBox(false);
    } catch (err) {
      const msg =
        err?.response?.data?.message ||
        err?.message ||
        "Unable to send email summary.";
      setErrorMsg(Array.isArray(msg) ? msg.join(", ") : msg);
    } finally {
      setSendingEmail(false);
    }
  };

  const copyToClipboard = async (textToCopy = resultText) => {
    if (!textToCopy) return;
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      toast.success("Copied to clipboard!");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Could not access clipboard. Please copy manually.");
    }
  };

  const isAudioCached = Boolean(cachedForKey && cachedForKey === audioKey && rawEnglish);

  return (
    <div className="mx-auto max-w-5xl space-y-5 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            Audio Transcription &amp; English Notes
          </h1>
          <p className="mt-1 text-[13px] text-slate-500">
            Record or upload voice audio in Hindi, Hinglish, or any language — convert to English, extract tasks, save .txt, or email summary.
          </p>
        </div>
        <span className="rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] font-medium text-slate-600">
          Audio only • Max 25 MB
        </span>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Input + Output Style (5 cols) */}
        <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] lg:col-span-5">
          {/* Input Mode Switcher */}
          <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-slate-200 bg-slate-50 p-1">
            <button
              type="button"
              onClick={() => setInputTab("record")}
              className={`flex h-9 items-center justify-center gap-1.5 rounded-md text-xs font-semibold transition ${
                inputTab === "record"
                  ? "bg-white text-[#2563eb] shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <FaMicrophone size={11} /> Record Audio
            </button>
            <button
              type="button"
              onClick={() => setInputTab("upload")}
              className={`flex h-9 items-center justify-center gap-1.5 rounded-md text-xs font-semibold transition ${
                inputTab === "upload"
                  ? "bg-white text-[#2563eb] shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <FaUpload size={11} /> Upload Audio
            </button>
          </div>

          {inputTab === "record" ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-blue-50 text-[#2563eb]">
                <FaMicrophone
                  className={`h-5 w-5 ${
                    isRecording && !isPaused ? "animate-pulse text-rose-600" : ""
                  }`}
                />
              </div>

              <div className="mt-2 font-mono text-2xl font-bold text-slate-900">
                {formatTimer(elapsedSeconds)}
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                {isRecording
                  ? isPaused
                    ? "Paused — tap Resume to continue"
                    : "Recording... speak in Hindi or English"
                  : audioFile
                  ? `Ready: ${audioFile.name}`
                  : "Tap Start Recording to capture voice"}
              </p>

              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                {!isRecording ? (
                  <button
                    type="button"
                    onClick={startRecording}
                    disabled={loading}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#2563eb] px-4 text-xs font-semibold text-white hover:bg-[#1d4ed8] disabled:opacity-50"
                  >
                    <FaMicrophone size={11} /> Start Recording
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={togglePause}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                    >
                      {isPaused ? <FaPlay size={10} /> : <FaPause size={10} />}
                      {isPaused ? "Resume" : "Pause"}
                    </button>
                    <button
                      type="button"
                      onClick={stopRecording}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-rose-600 px-4 text-xs font-semibold text-white hover:bg-rose-700"
                    >
                      <FaStop size={10} /> Stop
                    </button>
                  </>
                )}
              </div>
            </div>
          ) : (
            <label className="block cursor-pointer rounded-xl border-2 border-dashed border-slate-200 bg-slate-50/60 p-6 text-center transition hover:border-[#2563eb] hover:bg-blue-50/20">
              <FaUpload className="mx-auto mb-2 text-2xl text-[#2563eb]" />
              <p className="text-xs font-semibold text-slate-800">
                Click to choose an audio file
              </p>
              <p className="mt-1 text-[11px] text-slate-400">
                MP3, WAV, M4A, OGG, WEBM, FLAC, AAC (Max 25 MB)
              </p>
              <input
                type="file"
                accept="audio/*,.mp3,.wav,.m4a,.ogg,.webm,.flac,.aac"
                className="hidden"
                onChange={handleFileUpload}
                disabled={isRecording || loading}
              />
            </label>
          )}

          {audioPreviewUrl && !isRecording && (
            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="truncate font-semibold text-slate-700">
                  {audioFile?.name}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedAudio(null);
                    setElapsedSeconds(0);
                  }}
                  disabled={loading}
                  className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-rose-600 hover:underline"
                >
                  <FaTrash size={10} /> Remove
                </button>
              </div>
              <audio controls src={audioPreviewUrl} className="w-full" />
            </div>
          )}

          {/* Output Style Picker */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-bold text-slate-700">
                Output Format
              </label>
              {isAudioCached && (
                <span className="text-[11px] font-medium text-emerald-700">
                  Audio cached (switches without re-transcribing)
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {FORMAT_OPTIONS.map((opt) => {
                const active = outputFormat === opt.key;
                const busy = formattingStyle === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    disabled={loading || Boolean(formattingStyle)}
                    onClick={() => handleStyleSelect(opt.key)}
                    className={`rounded-lg border p-2.5 text-left transition ${
                      active
                        ? "border-[#2563eb] bg-blue-50/70"
                        : "border-slate-200 bg-white hover:bg-slate-50"
                    }`}
                  >
                    <div
                      className={`text-xs font-semibold ${
                        active ? "text-[#2563eb]" : "text-slate-800"
                      }`}
                    >
                      {busy ? "Formatting..." : opt.label}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500">
                      {opt.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={handleTranscribe}
            disabled={!audioFile || isRecording || loading}
            className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#2563eb] text-xs font-semibold text-white hover:bg-[#1d4ed8] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <FaFileAudio />
            {loading
              ? "Transcribing Audio..."
              : isAudioCached
              ? "Apply Format (Cached Audio)"
              : "Transcribe to English"}
          </button>
        </section>

        {/* Right: Output + Actions (7 cols) */}
        <section className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] lg:col-span-7">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                English Transcript
              </h2>
              {detectedLanguage && (
                <p className="text-[11px] text-slate-500">
                  Detected speech: <span className="font-semibold uppercase">{detectedLanguage}</span>
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => copyToClipboard(resultText)}
                disabled={!resultText}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-45"
              >
                {copied ? <FaCheck size={10} className="text-emerald-600" /> : <FaCopy size={10} />}
                {copied ? "Copied" : "Copy"}
              </button>

              <button
                type="button"
                onClick={handleSaveTxt}
                disabled={!resultText}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-45"
              >
                <FaDownload size={10} /> Save .txt
              </button>

              <button
                type="button"
                onClick={() => applyCachedOrFormatText("tasks", rawEnglish || resultText)}
                disabled={!resultText || loading || Boolean(formattingStyle)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-45"
              >
                <FaTasks size={10} />
                {formattingStyle === "tasks" ? "Extracting..." : "Extract Tasks"}
              </button>

              <button
                type="button"
                onClick={() => setShowEmailBox((prev) => !prev)}
                disabled={!resultText}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#2563eb] px-3 text-xs font-semibold text-white hover:bg-[#1d4ed8] disabled:opacity-45"
              >
                <FaEnvelope size={10} /> Email Summary
              </button>
            </div>
          </div>

          {/* Inline Email Summary Bar */}
          {showEmailBox && resultText && (
            <div className="mb-3 space-y-2 rounded-xl border border-blue-200 bg-blue-50/50 p-3">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <input
                  type="text"
                  value={emailTo}
                  onChange={(e) => setEmailTo(e.target.value)}
                  placeholder="Send summary to: recipient@example.com (comma-separated for multiple)"
                  className="h-9 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-800 outline-none focus:border-[#2563eb]"
                />
                <button
                  type="button"
                  onClick={handleSendEmailSummary}
                  disabled={sendingEmail}
                  className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#2563eb] px-4 text-xs font-semibold text-white hover:bg-[#1d4ed8] disabled:opacity-50"
                >
                  <FaPaperPlane size={10} />
                  {sendingEmail ? "Sending..." : "Send"}
                </button>
              </div>
              <input
                type="text"
                value={emailSubject}
                onChange={(e) => setEmailSubject(e.target.value)}
                placeholder="Email Subject"
                className="h-8 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-700 outline-none focus:border-[#2563eb]"
              />
            </div>
          )}

          <textarea
            rows={11}
            value={resultText}
            onChange={(e) => setResultText(e.target.value)}
            placeholder="Your translated and formatted English output will appear here..."
            className="w-full flex-1 resize-none rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 text-sm leading-relaxed text-slate-800 outline-none focus:border-[#2563eb] focus:bg-white"
          />

          {/* Collapsible Original Language Transcript */}
          {originalTranscript && (
            <div className="mt-3 border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => setShowOriginal((prev) => !prev)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800"
              >
                {showOriginal ? <FaChevronDown size={10} /> : <FaChevronRight size={10} />}
                Show original language transcript ({detectedLanguage || "detected"})
              </button>

              {showOriginal && (
                <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-700">
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="font-semibold text-slate-500">Original Speech</span>
                    <button
                      type="button"
                      onClick={() => copyToClipboard(originalTranscript)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#2563eb] hover:underline"
                    >
                      <FaCopy size={9} /> Copy Original
                    </button>
                  </div>
                  <p className="whitespace-pre-wrap">{originalTranscript}</p>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Session History */}
      {history.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <h3 className="mb-3 text-sm font-bold text-slate-900">
            Recent Session Transcripts ({history.length})
          </h3>
          <div className="divide-y divide-slate-100">
            {history.map((item) => (
              <div
                key={item.id}
                className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                    <span className="font-semibold text-slate-700">{item.fileName}</span>
                    <span>•</span>
                    <span>{item.createdAt}</span>
                    {item.language && (
                      <span className="rounded bg-blue-50 px-1.5 py-0.5 uppercase text-blue-700">
                        {item.language}
                      </span>
                    )}
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 uppercase">
                      {item.format}
                    </span>
                  </div>
                  <p className="mt-1 whitespace-pre-wrap text-xs text-slate-700">
                    {item.text}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => copyToClipboard(item.text)}
                  className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <FaCopy size={10} /> Copy
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
