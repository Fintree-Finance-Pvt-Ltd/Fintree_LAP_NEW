import { useEffect, useState } from "react";
import { Download, Share, Smartphone, X } from "lucide-react";

function isRunningStandalone() {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true
  );
}

function detectPlatform() {
  if (typeof navigator === "undefined") return "desktop";
  const ua = navigator.userAgent || "";
  if (/iPad|iPhone|iPod/.test(ua)) return "ios";
  if (/Android/i.test(ua)) return "android";
  return "desktop";
}

export default function InstallAppButton({ variant = "primary", className = "" }) {
  const [installed, setInstalled] = useState(() => isRunningStandalone());
  const [hasPrompt, setHasPrompt] = useState(() =>
    Boolean(typeof window !== "undefined" && window.__pwaDeferredPrompt),
  );
  const [showGuide, setShowGuide] = useState(false);

  useEffect(() => {
    const syncPrompt = () => {
      setHasPrompt(Boolean(window.__pwaDeferredPrompt));
    };
    const handleInstalled = () => {
      window.__pwaDeferredPrompt = null;
      setHasPrompt(false);
      setInstalled(true);
      setShowGuide(false);
    };

    window.addEventListener("pwa-prompt-available", syncPrompt);
    window.addEventListener("appinstalled", handleInstalled);
    return () => {
      window.removeEventListener("pwa-prompt-available", syncPrompt);
      window.removeEventListener("appinstalled", handleInstalled);
    };
  }, []);

  if (installed) {
    return null;
  }

  const handleInstallClick = async () => {
    const promptEvent = window.__pwaDeferredPrompt;
    if (promptEvent) {
      try {
        await promptEvent.prompt();
        const choice = await promptEvent.userChoice;
        if (choice?.outcome === "accepted") {
          window.__pwaDeferredPrompt = null;
          setHasPrompt(false);
        }
        return;
      } catch {
        // Fallback to manual install instructions
      }
    }
    setShowGuide(true);
  };

  const platform = detectPlatform();

  const btnClasses =
    variant === "dark"
      ? "border border-white/20 bg-white/10 text-white hover:bg-white/20"
      : "bg-blue-600 text-white shadow-xs hover:bg-blue-700";

  return (
    <>
      <button
        type="button"
        onClick={handleInstallClick}
        title={
          hasPrompt
            ? "Install Fintree LAP on your device"
            : "Add Fintree LAP as a mobile web app"
        }
        className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition active:scale-95 ${btnClasses} ${className}`}
      >
        <Download className="h-3.5 w-3.5 shrink-0" />
        <span>Install App</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-[120] flex items-end justify-center bg-slate-950/60 p-4 backdrop-blur-xs sm:items-center">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 text-slate-800 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-blue-50 text-blue-600">
                  <Smartphone className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Install Fintree LAP App
                  </h3>
                  <p className="text-xs text-slate-500">
                    Use Fintree LAP like a native mobile app
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close install guide"
                onClick={() => setShowGuide(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 rounded-xl bg-slate-50 p-3.5 text-xs text-slate-700">
              {platform === "ios" ? (
                <ol className="list-decimal space-y-2 pl-4">
                  <li>
                    Open this page in <strong>Safari</strong> on your iPhone/iPad.
                  </li>
                  <li className="flex items-center gap-1">
                    Tap the <strong>Share</strong> icon{" "}
                    <Share className="inline h-3.5 w-3.5 text-blue-600" /> in the
                    bottom bar.
                  </li>
                  <li>
                    Scroll down and tap <strong>Add to Home Screen</strong>, then
                    tap <strong>Add</strong>.
                  </li>
                </ol>
              ) : (
                <ol className="list-decimal space-y-2 pl-4">
                  <li>
                    Open browser menu (<strong>⋮</strong> in Chrome/Edge at top
                    right).
                  </li>
                  <li>
                    Tap <strong>Install app</strong> or{" "}
                    <strong>Add to Home screen</strong>.
                  </li>
                  <li>
                    Note: Direct 1-tap install requires <strong>HTTPS</strong> or{" "}
                    <code>localhost</code>. Once hosted on your HTTPS domain, the
                    native install prompt pops up automatically.
                  </li>
                </ol>
              )}
            </div>

            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
