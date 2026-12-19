import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, RefreshCw, RotateCcw, SwitchCamera, Upload } from "lucide-react";

/**
 * Reusable mobile-first camera capture widget with live WebRTC preview
 * and native mobile `<input capture>` fallback when webcam/HTTPS is unavailable.
 */
export default function CameraSelfieCapture({
  title = "Capture Live Photo",
  subtitle = "Center clearly in frame before taking the photo.",
  initialFacingMode = "user",
  allowCameraSwitch = false,
  confirmLabel = "Save Photo",
  busy = false,
  error = "",
  onConfirmFile,
  onCancel,
}) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);

  const [facingMode, setFacingMode] = useState(initialFacingMode);
  const [cameraError, setCameraError] = useState("");
  const [cameraReady, setCameraReady] = useState(false);
  const [capturedFile, setCapturedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState("");

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraReady(false);
  }, []);

  const startCamera = useCallback(async () => {
    stopStream();
    setCameraError("");

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setCameraError(
        "Live camera preview is unavailable in this browser/context. Use the camera button below to take or upload a photo.",
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: facingMode },
          width: { ideal: 1280 },
          height: { ideal: 960 },
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setCameraReady(true);
    } catch {
      setCameraError(
        "Camera permission was blocked or no webcam detected. Use the Take Photo / Upload button below.",
      );
    }
  }, [facingMode, stopStream]);

  useEffect(() => {
    if (!capturedFile) {
      startCamera();
    }
    return () => stopStream();
  }, [capturedFile, startCamera, stopStream]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleSnapshot = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    const maxW = 1080;
    const scale = video.videoWidth > maxW ? maxW / video.videoWidth : 1;
    const width = Math.round(video.videoWidth * scale);
    const height = Math.round(video.videoHeight * scale);

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    if (facingMode === "user") {
      ctx.translate(width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, width, height);

    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `capture-${Date.now()}.jpg`, {
          type: "image/jpeg",
        });
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        setPreviewUrl(URL.createObjectURL(blob));
        setCapturedFile(file);
        stopStream();
      },
      "image/jpeg",
      0.88,
    );
  };

  const handleFallbackFile = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!/^image\/(jpeg|jpg|png|webp)$/i.test(file.type)) {
      setCameraError("Only JPG, PNG, or WEBP image files are allowed.");
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(URL.createObjectURL(file));
    setCapturedFile(file);
    stopStream();
  };

  const handleRetake = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl("");
    setCapturedFile(null);
  };

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-base font-bold text-slate-900">{title}</h3>
        <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>
      </div>

      {/* Camera / Preview Viewport */}
      <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-950 aspect-[4/3] max-h-[340px] w-full flex items-center justify-center">
        {previewUrl ? (
          <img
            src={previewUrl}
            alt="Captured preview"
            className="h-full w-full object-cover"
          />
        ) : cameraError ? (
          <div className="p-6 text-center text-xs text-slate-300 space-y-3">
            <Camera className="mx-auto h-10 w-10 text-slate-400" />
            <p className="leading-relaxed">{cameraError}</p>
          </div>
        ) : (
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className={`h-full w-full object-cover ${facingMode === "user" ? "-scale-x-100" : ""}`}
          />
        )}

        {!previewUrl && allowCameraSwitch && !cameraError && (
          <button
            type="button"
            onClick={() =>
              setFacingMode((prev) => (prev === "user" ? "environment" : "user"))
            }
            className="absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-xl bg-slate-900/75 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur hover:bg-slate-900"
          >
            <SwitchCamera className="h-3.5 w-3.5" />
            Flip Camera
          </button>
        )}
      </div>

      {(error || (!cameraReady && !cameraError && !previewUrl)) && (
        <div className="text-xs font-medium">
          {error ? (
            <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">
              {error}
            </p>
          ) : (
            <p className="flex items-center gap-1.5 text-slate-500">
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              Starting camera...
            </p>
          )}
        </div>
      )}

      {/* Action Controls */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        {!capturedFile ? (
          <>
            <div className="flex flex-1 gap-2">
              {!cameraError && (
                <button
                  type="button"
                  disabled={!cameraReady}
                  onClick={handleSnapshot}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-blue-700 disabled:opacity-50"
                >
                  <Camera className="h-4 w-4" />
                  Capture Photo
                </button>
              )}

              <label className="inline-flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100">
                <Upload className="h-4 w-4" />
                <span>{cameraError ? "Take / Choose Photo" : "Camera File"}</span>
                <input
                  type="file"
                  accept="image/*"
                  capture={facingMode}
                  onChange={handleFallbackFile}
                  className="hidden"
                />
              </label>
            </div>

            {onCancel && (
              <button
                type="button"
                onClick={() => {
                  stopStream();
                  onCancel();
                }}
                className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
            )}
          </>
        ) : (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={handleRetake}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RotateCcw className="h-4 w-4" />
              Retake
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => onConfirmFile(capturedFile)}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-50"
            >
              {busy ? "Uploading..." : confirmLabel}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
