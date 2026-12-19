import { useEffect, useRef, useState } from "react";
import { Loader2, Mic, Square } from "lucide-react";
import { toast } from "react-toastify";
import { transcribeApi } from "../../features/transcribe/transcribeApi.js";

/**
 * Compact Voice-to-English-Notes button reusing /api/transcribe.
 * Records short audio directly in browser and sends to Groq Whisper + English cleanup.
 */
export default function VoiceNoteButton({
  onTranscript,
  disabled = false,
  format = "clean",
  label = "Voice Note",
  className = "",
}) {
  const [recording, setRecording] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [seconds, setSeconds] = useState(0);

  const recorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const timerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        try {
          recorderRef.current.stop();
        } catch {
          // ignore cleanup stop errors
        }
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const stopStream = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  const handleToggle = async () => {
    if (disabled || processing) return;

    if (recording) {
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        recorderRef.current.stop();
      }
      setRecording(false);
      return;
    }

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      toast.error("Voice recording is not supported in this browser.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];

      const mimeOptions = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4",
        "audio/ogg",
      ];
      const supportedMime =
        mimeOptions.find((m) => MediaRecorder.isTypeSupported?.(m)) || "";
      const recorder = supportedMime
        ? new MediaRecorder(stream, { mimeType: supportedMime })
        : new MediaRecorder(stream);

      recorderRef.current = recorder;

      recorder.ondataavailable = (evt) => {
        if (evt.data && evt.data.size > 0) {
          chunksRef.current.push(evt.data);
        }
      };

      recorder.onstop = async () => {
        stopStream();
        const blobType = recorder.mimeType || "audio/webm";
        const ext = blobType.includes("mp4")
          ? "m4a"
          : blobType.includes("ogg")
            ? "ogg"
            : "webm";
        const blob = new Blob(chunksRef.current, { type: blobType });
        chunksRef.current = [];

        if (!blob || blob.size < 400) {
          toast.info("Recording was too short. Please try again.");
          return;
        }

        try {
          setProcessing(true);
          const file = new File([blob], `voice-note.${ext}`, { type: blobType });
          const formData = new FormData();
          formData.append("audio", file);
          formData.append("format", format);

          const res = await transcribeApi.transcribeAudio(formData);
          const data = res?.data?.data ?? res?.data ?? {};
          const text = String(
            data.formattedText || data.rawEnglish || data.originalTranscript || "",
          ).trim();

          if (!text) {
            toast.warning("No speech detected in recording.");
            return;
          }

          onTranscript?.(text);
          toast.success("Voice note added in English.");
        } catch (err) {
          const msg =
            err?.response?.data?.message ||
            err?.message ||
            "Could not transcribe voice note.";
          toast.error(Array.isArray(msg) ? msg.join(", ") : msg);
        } finally {
          setProcessing(false);
          setSeconds(0);
        }
      };

      setSeconds(0);
      setRecording(true);
      recorder.start(250);
      timerRef.current = setInterval(() => {
        setSeconds((prev) => {
          const next = prev + 1;
          if (next >= 90 && recorder.state !== "inactive") {
            recorder.stop();
            setRecording(false);
          }
          return next;
        });
      }, 1000);
    } catch (err) {
      stopStream();
      setRecording(false);
      toast.error(
        err?.name === "NotAllowedError"
          ? "Microphone permission denied. Please allow mic access."
          : "Unable to access microphone.",
      );
    }
  };

  return (
    <button
      type="button"
      onClick={handleToggle}
      disabled={disabled || processing}
      title={
        recording
          ? "Tap to stop recording and transcribe to English"
          : "Speak in Hindi / any language — auto-converts to English notes"
      }
      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
        recording
          ? "border-rose-300 bg-rose-50 text-rose-700 animate-pulse"
          : processing
            ? "border-blue-200 bg-blue-50 text-blue-700"
            : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
      } ${className}`}
    >
      {processing ? (
        <>
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          <span>Transcribing...</span>
        </>
      ) : recording ? (
        <>
          <Square className="h-3 w-3 fill-current" />
          <span>Stop ({seconds}s)</span>
        </>
      ) : (
        <>
          <Mic className="h-3.5 w-3.5 text-blue-600" />
          <span>{label}</span>
        </>
      )}
    </button>
  );
}
