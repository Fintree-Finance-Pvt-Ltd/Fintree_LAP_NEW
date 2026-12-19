import { useState } from "react";
import { useDispatch } from "react-redux";
import { useNavigate } from "react-router-dom";

import { Button } from "../../../components/ui/button.jsx";
import { Card, CardContent } from "../../../components/ui/card.jsx";
import { Input } from "../../../components/ui/input.jsx";
import InstallAppButton from "../../../components/pwa/InstallAppButton.jsx";
import FirstLoginSelfieModal from "../components/FirstLoginSelfieModal.jsx";
import { authApi } from "../authApi.js";
import { setCredentials } from "../authSlice.js";

export default function LoginPage() {
  const [form, setForm] = useState({
    mobile: "",
    password: "",
  });
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [lockInfo, setLockInfo] = useState(null);
  const [unlockReason, setUnlockReason] = useState("");
  const [requestingUnlock, setRequestingUnlock] = useState(false);
  const [unlockMessage, setUnlockMessage] = useState("");

  const [showForgotModal, setShowForgotModal] = useState(false);
  const [forgotStep, setForgotStep] = useState(1);
  const [forgotMobile, setForgotMobile] = useState("");
  const [forgotOtp, setForgotOtp] = useState("");
  const [forgotNewPassword, setForgotNewPassword] = useState("");
  const [forgotBusy, setForgotBusy] = useState(false);
  const [forgotError, setForgotError] = useState("");
  const [forgotSuccess, setForgotSuccess] = useState("");
  const [selfiePromptOpen, setSelfiePromptOpen] = useState(false);
  const [pendingDestination, setPendingDestination] = useState("/dashboard");
  const [loggedInUserName, setLoggedInUserName] = useState("");

  const dispatch = useDispatch();
  const navigate = useNavigate();

  const submit = async (event) => {
    event.preventDefault();
    setErrorMessage("");
    setLockInfo(null);
    setUnlockMessage("");

    const mobileDigits = String(form.mobile || "").replace(/[^\d]/g, "");
    if (mobileDigits.length < 10 || mobileDigits.length > 15) {
      setErrorMessage("Please enter a valid 10 to 15 digit mobile number.");
      return;
    }

    if (!form.password || form.password.length < 8) {
      setErrorMessage("Please enter your password (minimum 8 characters).");
      return;
    }

    try {
      setSubmitting(true);
      const response = await authApi.login({
        mobile: mobileDigits,
        password: form.password,
      });

      const authData = response?.data ?? response;
      dispatch(setCredentials(authData));

      try {
        Object.keys(sessionStorage).forEach((key) => {
          if (key.startsWith("lap_attendance_dismissed")) {
            sessionStorage.removeItem(key);
          }
        });
      } catch {
        // ignore
      }

      try {
        window.localStorage.setItem("loginDetails", JSON.stringify(authData));
      } catch {
        // ignore storage errors
      }

      const roles = Array.isArray(authData?.user?.roles)
        ? authData.user.roles
        : [];

      const destination = roles.includes("RM") ? "/rmDashboard" : "/dashboard";
      if (!authData?.user?.selfieUrl) {
        setLoggedInUserName(authData?.user?.name || "User");
        setPendingDestination(destination);
        setSelfiePromptOpen(true);
        return;
      }
      navigate(destination, { replace: true });
    } catch (error) {
      if (error?.errorCode === "ACCOUNT_LOCKED_MISSED_PUNCH_OUT") {
        setLockInfo(error?.data || { locked: true });
        setErrorMessage(error?.message || "Your account is locked due to missed punch-out.");
      } else {
        const msg =
          error?.message ||
          error?.response?.data?.message ||
          "Invalid mobile number or password.";
        setErrorMessage(Array.isArray(msg) ? msg.join(", ") : String(msg));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestUnlock = async () => {
    const mobileDigits = String(form.mobile || "").replace(/[^\d]/g, "");
    if (mobileDigits.length < 10 || !form.password) {
      setErrorMessage("Enter your mobile number and password to submit an unlock request.");
      return;
    }

    try {
      setRequestingUnlock(true);
      setUnlockMessage("");
      const res = await authApi.requestUnlock({
        mobile: mobileDigits,
        password: form.password,
        reason: unlockReason.trim() || undefined,
      });
      const payload = res?.data ?? res;
      setUnlockMessage(
        res?.message ||
          payload?.message ||
          "Unlock approval request sent to your reporting manager.",
      );
      if (payload?.request) {
        setLockInfo((prev) => ({
          ...(prev || {}),
          pendingRequest: payload.request,
        }));
      }
    } catch (err) {
      setErrorMessage(err?.message || "Failed to submit unlock request.");
    } finally {
      setRequestingUnlock(false);
    }
  };

  const handleSendForgotOtp = async (e) => {
    e.preventDefault();
    setForgotError("");
    setForgotSuccess("");
    const digits = String(forgotMobile || "").replace(/[^\d]/g, "");
    if (digits.length < 10 || digits.length > 15) {
      setForgotError("Enter a valid 10 to 15 digit registered mobile number.");
      return;
    }
    try {
      setForgotBusy(true);
      const res = await authApi.sendForgotPasswordOtp({ mobile: digits });
      setForgotStep(2);
      setForgotSuccess(
        res?.message || "OTP sent to your registered mobile number.",
      );
    } catch (err) {
      setForgotError(err?.message || "Failed to send OTP.");
    } finally {
      setForgotBusy(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setForgotError("");
    setForgotSuccess("");
    const digits = String(forgotMobile || "").replace(/[^\d]/g, "");
    if (!/^\d{6}$/.test(forgotOtp.trim())) {
      setForgotError("Please enter the 6-digit OTP.");
      return;
    }
    if (!forgotNewPassword || forgotNewPassword.length < 8) {
      setForgotError("New password must be at least 8 characters.");
      return;
    }
    try {
      setForgotBusy(true);
      const res = await authApi.resetPasswordWithOtp({
        mobile: digits,
        otp: forgotOtp.trim(),
        newPassword: forgotNewPassword,
      });
      setForgotSuccess(res?.message || "Password reset successfully.");
      setForm({ mobile: digits, password: "" });
      setTimeout(() => {
        setShowForgotModal(false);
        setForgotStep(1);
        setForgotOtp("");
        setForgotNewPassword("");
      }, 1200);
    } catch (err) {
      setForgotError(err?.message || "Failed to reset password.");
    } finally {
      setForgotBusy(false);
    }
  };

  return (
    <div className="flex min-h-[100dvh] w-full overflow-x-hidden bg-[#021933]">
      {/* Left Column: Brand Hero Banner */}
      <div className="relative hidden w-[40%] flex-col justify-between border-r border-slate-900/20 bg-gradient-to-b from-[#031e3d] to-[#010f20] p-8 text-white lg:flex lg:p-12 xl:w-[35%]">
        <div className="absolute inset-0 bg-[url('https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?q=80&w=1200')] bg-cover bg-center opacity-10 mix-blend-overlay" />

        {/* Brand Header */}
        <div className="relative z-10 flex items-center gap-2">
          <div className="ml-40 flex h-25 w-48 items-center justify-start bg-transparent">
            <img
              src="/images/logo-removebg-preview.png"
              alt="Fintree Finance Logo"
              className="h-full w-full object-contain object-left"
            />
          </div>
        </div>

        {/* Hero Central Text */}
        <div className="relative z-[101] flex flex-1 flex-col justify-center">
          <div className="max-w-xl space-y-4">
            <h1 className="text-4xl font-medium leading-tight tracking-tight text-slate-100 lg:text-4xl">
              Loan Against Property
              <br />
              <span className="text-2xl font-normal text-slate-400 lg:text-3xl">
                Origination System
              </span>
            </h1>
          </div>
        </div>

        <div className="relative z-10 text-xs text-slate-500">&nbsp;</div>
      </div>

      {/* Right Column: Glassmorphism Form Wrapper */}
      <div className="relative flex flex-1 flex-col items-center justify-center overflow-y-auto bg-gradient-to-br from-[#021933] to-[#010f20] p-4 pt-16 sm:p-6 sm:pt-20 md:p-12 lg:p-16">
        {/* Top Starting Page Bar with Install App */}
        <div className="absolute inset-x-0 top-0 z-20 flex items-center justify-between px-4 py-3 sm:px-6 sm:py-4">
          <div className="flex items-center gap-2 lg:hidden">
            <img
              src="/images/logo-removebg-preview.png"
              alt="Fintree Finance Logo"
              className="h-8 w-auto object-contain"
            />
          </div>
          <div className="ml-auto flex items-center gap-2">
            <InstallAppButton variant="dark" />
          </div>
        </div>

        <div className="w-full max-w-md transition-all duration-300 lg:max-w-lg">
          <Card className="w-full rounded-2xl border border-white/10 bg-white/5 shadow-2xl backdrop-blur-xl">
            <CardContent className="p-5 sm:p-8 md:p-10">
              <div className="mb-8 text-center">
                <h2 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl md:text-4xl">
                  Secure login
                </h2>
                <p className="mt-2 text-base text-slate-400">
                  Sign in with your registered mobile number
                </p>
              </div>

              <form className="space-y-5" onSubmit={submit}>
                {/* Mobile Number Field */}
                <div className="space-y-2">
                  <label
                    htmlFor="mobile"
                    className="text-sm font-medium tracking-wide text-slate-300"
                  >
                    Mobile Number
                  </label>
                  <div className="relative">
                    <span className="absolute inset-y-0 left-0 flex items-center pl-4 text-slate-400">
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        fill="none"
                        viewBox="0 0 24 24"
                        strokeWidth={1.5}
                        stroke="currentColor"
                        className="h-5 w-5"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M10.5 1.5H8.25A2.25 2.25 0 0 0 6 3.75v16.5a2.25 2.25 0 0 0 2.25 2.25h7.5A2.25 2.25 0 0 0 18 20.25V3.75a2.25 2.25 0 0 0-2.25-2.25H13.5m-3 0V3h3V1.5m-3 0h3m-3 18.75h3"
                        />
                      </svg>
                    </span>
                    <Input
                      id="mobile"
                      type="tel"
                      inputMode="numeric"
                      autoComplete="tel"
                      className="h-12 rounded-xl border-white/10 bg-white/5 pl-11 text-base text-white transition-all placeholder:text-slate-500 focus-visible:border-transparent focus-visible:ring-2 focus-visible:ring-blue-500"
                      placeholder="Enter mobile number (e.g. 9999990001)"
                      value={form.mobile}
                      onChange={(event) => {
                        setErrorMessage("");
                        setLockInfo(null);
                        setUnlockMessage("");
                        setForm({ ...form, mobile: event.target.value });
                      }}
                    />
                  </div>
                </div>

                {/* Password Field */}
                <div className="space-y-2">
                  <label
                    htmlFor="password"
                    className="text-sm font-medium tracking-wide text-slate-300"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <span className="absolute inset-y-0 left-0 flex items-center pl-4 text-slate-400">
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        fill="none"
                        viewBox="0 0 24 24"
                        strokeWidth={1.5}
                        stroke="currentColor"
                        className="h-5 w-5"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M16.5 10.5V6.75a4.5 4.5 0 1 0-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 0 0 2.25-2.25v-6.75a2.25 2.25 0 0 0-2.25-2.25H6.75a2.25 2.25 0 0 0-2.25 2.25v6.75a2.25 2.25 0 0 0 2.25 2.25Z"
                        />
                      </svg>
                    </span>
                    <Input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      className="h-12 rounded-xl border-white/10 bg-white/5 pl-11 pr-11 text-base text-white transition-all placeholder:text-slate-500 focus-visible:border-transparent focus-visible:ring-2 focus-visible:ring-blue-500"
                      placeholder="Enter password"
                      value={form.password}
                      onChange={(event) => {
                        setErrorMessage("");
                        setLockInfo(null);
                        setUnlockMessage("");
                        setForm({ ...form, password: event.target.value });
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute inset-y-0 right-0 flex items-center pr-4 text-slate-400 transition-colors hover:text-slate-200"
                    >
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        fill="none"
                        viewBox="0 0 24 24"
                        strokeWidth={1.5}
                        stroke="currentColor"
                        className="h-5 w-5"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M2.036 12.322a1.012 1.012 0 0 1 0-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178Z"
                        />
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z"
                        />
                      </svg>
                    </button>
                  </div>
                </div>

                {errorMessage && (
                  <div className="rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-sm font-medium text-red-200">
                    {errorMessage}
                  </div>
                )}

                {lockInfo && (
                  <div className="space-y-3 rounded-xl border border-amber-400/30 bg-amber-500/10 p-4 text-sm text-amber-100">
                    <div className="font-bold text-amber-300">
                      ID Locked — Missed Punch-Out ({lockInfo.missedDate})
                    </div>
                    <div className="text-xs text-slate-200">
                      Reporting Authority:{" "}
                      <span className="font-semibold text-white">
                        {lockInfo.reportingManager?.name
                          ? `${lockInfo.reportingManager.name} (${lockInfo.reportingManager.roleName || lockInfo.reportingManager.roleCode})`
                          : "Admin"}
                      </span>
                    </div>

                    {lockInfo.pendingRequest ? (
                      <div className="rounded-lg border border-blue-400/30 bg-blue-500/15 px-3 py-2 text-xs text-blue-100">
                        Unlock request is <span className="font-bold">PENDING</span> approval from{" "}
                        <span className="font-semibold">{lockInfo.pendingRequest.approverName}</span>.
                      </div>
                    ) : (
                      <>
                        <input
                          type="text"
                          value={unlockReason}
                          onChange={(e) => setUnlockReason(e.target.value)}
                          placeholder="Reason for missing End Work (optional)"
                          className="h-10 w-full rounded-lg border border-white/15 bg-white/10 px-3 text-xs text-white placeholder:text-slate-400 outline-none focus:border-amber-400"
                        />
                        <Button
                          type="button"
                          onClick={handleRequestUnlock}
                          disabled={requestingUnlock}
                          className="h-10 w-full rounded-lg bg-amber-500 text-xs font-bold text-slate-950 hover:bg-amber-400"
                        >
                          {requestingUnlock
                            ? "Sending Unlock Request..."
                            : "Request Approval from Reporting Person"}
                        </Button>
                      </>
                    )}

                    {unlockMessage && (
                      <div className="rounded-lg border border-emerald-400/30 bg-emerald-500/15 px-3 py-2 text-xs text-emerald-200">
                        {unlockMessage}
                      </div>
                    )}
                  </div>
                )}

                {/* Remember + Forgot */}
                <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:items-center sm:justify-between">
                  <label className="flex cursor-pointer select-none items-center gap-2 text-sm text-slate-300">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="h-4 w-4 rounded border-white/10 bg-white/5 text-blue-500 accent-blue-500 focus:ring-blue-500/50"
                    />
                    <span>Remember me</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setForgotMobile(form.mobile || "");
                      setForgotStep(1);
                      setForgotOtp("");
                      setForgotNewPassword("");
                      setForgotError("");
                      setForgotSuccess("");
                      setShowForgotModal(true);
                    }}
                    className="text-left text-sm font-medium text-blue-400 transition-colors hover:text-blue-300 hover:underline sm:text-right"
                  >
                    Forgot Password?
                  </button>
                </div>

                <Button
                  type="submit"
                  disabled={submitting}
                  className="mt-2 h-12 w-full rounded-xl bg-blue-600 text-base font-medium tracking-wide text-white shadow-lg shadow-blue-600/20 transition-all hover:bg-blue-500 disabled:opacity-60"
                >
                  {submitting ? "Signing in..." : "Sign In"}
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>

      {showForgotModal && (
        <div className="fixed inset-0 z-[200] flex items-end justify-center bg-slate-950/75 p-3 backdrop-blur-sm sm:items-center sm:p-4">
          <div className="w-full max-w-md rounded-3xl border border-white/15 bg-[#061d3a] p-6 text-white shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold">Reset Password via OTP</h3>
                <p className="text-xs text-slate-400">
                  Verify your registered mobile number to set a new password
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowForgotModal(false)}
                className="rounded-lg bg-white/10 px-2.5 py-1 text-xs font-bold text-slate-300 hover:bg-white/20"
              >
                Close
              </button>
            </div>

            {forgotStep === 1 ? (
              <form onSubmit={handleSendForgotOtp} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-300">
                    Registered Mobile Number
                  </label>
                  <Input
                    type="tel"
                    inputMode="numeric"
                    value={forgotMobile}
                    onChange={(e) => setForgotMobile(e.target.value)}
                    placeholder="Enter 10-digit mobile number"
                    className="h-11 rounded-xl border-white/15 bg-white/5 text-white placeholder:text-slate-500"
                  />
                </div>
                {forgotError && (
                  <p className="rounded-xl border border-red-400/30 bg-red-500/15 px-3 py-2 text-xs text-red-200">
                    {forgotError}
                  </p>
                )}
                <Button
                  type="submit"
                  disabled={forgotBusy}
                  className="h-11 w-full rounded-xl bg-blue-600 text-sm font-bold text-white hover:bg-blue-500"
                >
                  {forgotBusy ? "Sending OTP..." : "Send OTP"}
                </Button>
              </form>
            ) : (
              <form onSubmit={handleResetPassword} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-300">
                    6-Digit OTP
                  </label>
                  <Input
                    type="text"
                    inputMode="numeric"
                    value={forgotOtp}
                    onChange={(e) => setForgotOtp(e.target.value)}
                    placeholder="Enter 6-digit OTP"
                    className="h-11 rounded-xl border-white/15 bg-white/5 text-white placeholder:text-slate-500"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-300">
                    New Password (min 8 chars)
                  </label>
                  <Input
                    type="password"
                    value={forgotNewPassword}
                    onChange={(e) => setForgotNewPassword(e.target.value)}
                    placeholder="Enter new password"
                    className="h-11 rounded-xl border-white/15 bg-white/5 text-white placeholder:text-slate-500"
                  />
                </div>
                {forgotError && (
                  <p className="rounded-xl border border-red-400/30 bg-red-500/15 px-3 py-2 text-xs text-red-200">
                    {forgotError}
                  </p>
                )}
                {forgotSuccess && (
                  <p className="rounded-xl border border-emerald-400/30 bg-emerald-500/15 px-3 py-2 text-xs text-emerald-200">
                    {forgotSuccess}
                  </p>
                )}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setForgotStep(1)}
                    className="h-11 rounded-xl border border-white/15 px-4 text-xs font-bold text-slate-300 hover:bg-white/10"
                  >
                    Back
                  </button>
                  <Button
                    type="submit"
                    disabled={forgotBusy}
                    className="h-11 flex-1 rounded-xl bg-blue-600 text-sm font-bold text-white hover:bg-blue-500"
                  >
                    {forgotBusy ? "Resetting..." : "Verify & Reset Password"}
                  </Button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      <FirstLoginSelfieModal
        open={selfiePromptOpen}
        userName={loggedInUserName}
        onSuccess={() => {
          setSelfiePromptOpen(false);
          navigate(pendingDestination || "/dashboard", { replace: true });
        }}
      />
    </div>
  );
}
