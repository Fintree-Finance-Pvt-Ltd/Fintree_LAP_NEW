import { useState } from "react";
import { useDispatch } from "react-redux";
import { ShieldCheck } from "lucide-react";
import CameraSelfieCapture from "../../../components/common/CameraSelfieCapture.jsx";
import { authApi } from "../authApi.js";
import { updateUserSelfie } from "../authSlice.js";

export default function FirstLoginSelfieModal({ open, userName, onSuccess }) {
  const dispatch = useDispatch();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!open) return null;

  const handleConfirmFile = async (file) => {
    try {
      setBusy(true);
      setError("");
      const formData = new FormData();
      formData.append("file", file);

      const response = await authApi.uploadSelfie(formData);
      const data = response?.data?.data ?? response?.data ?? response ?? {};

      dispatch(
        updateUserSelfie({
          selfieUrl: data.selfieUrl,
          selfieCapturedAt: data.selfieCapturedAt,
        }),
      );

      if (typeof onSuccess === "function") {
        onSuccess(data);
      }
    } catch (err) {
      const msg =
        err?.response?.data?.message ||
        err?.message ||
        "Unable to save your baseline selfie. Please try again.";
      setError(Array.isArray(msg) ? msg.join(", ") : String(msg));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[160] flex items-end justify-center bg-slate-950/75 p-3 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-5 text-slate-800 shadow-2xl sm:p-6">
        <div className="mb-3 flex items-center gap-2 rounded-xl border border-blue-100 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700">
          <ShieldCheck className="h-4 w-4 shrink-0" />
          <span>First-Time Employee Identity Setup</span>
        </div>

        <CameraSelfieCapture
          title={`Welcome, ${userName || "User"} — Capture Your Selfie`}
          subtitle="This one-time selfie is stored on your employee profile so Admin & BM can verify your identity on field leads."
          initialFacingMode="user"
          allowCameraSwitch={false}
          confirmLabel="Save Selfie & Continue"
          busy={busy}
          error={error}
          onConfirmFile={handleConfirmFile}
        />
      </div>
    </div>
  );
}
